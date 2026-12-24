/// <reference lib="webworker" />
/**
 * Goes through a whole clip, every frame of it, away from the page: decoded in order (shot/mp4In.ts says
 * where its pictures are), so ten seconds of footage take about one. The file stays where it is; only
 * the pieces being decoded are read.
 *
 * in:  { type: 'read', id, file, width, height, duration }  · { type: 'cancel', id } · { type: 'hold', on } (stand still, or carry on)
 *      · { type: 'alike', id, sets } (which files show nearly the same: set.ts)
 * out: { type: 'done', id, log, motion } · { type: 'done', id, groups } · { type: 'error', id, message }
 *
 * A clip it can't take apart is refused ('not this way') and read by asking a player instead (seek.ts).
 */
import { readMp4, type Mp4Video } from '../shot/mp4In';
import type { Frame } from '../timing/events';
import { frameOf } from '../timing/events';
import { CutFinder, SH, SW, smallOf } from './cuts';
import { lookAt } from './look';
import { Pass, finishPass, lookFor, motionFrom, pin, reachOf, stepFor } from './pass';
import { groupAlike, type AlikeIn } from './set';

type Msg =
  | { type: 'read'; id: number; file: Blob; width: number; height: number; duration: number }
  | { type: 'alike'; id: number; sets: AlikeIn[] }
  | { type: 'hold'; id: number; on: boolean }
  | { type: 'cancel'; id: number };

const post = (m: Record<string, unknown>) => (self as unknown as Worker).postMessage(m);
const gone = new Set<number>();
let held = false;

/** the longest side of the picture that is judged, and of the one movement is read from (as depth/frames.ts has it) */
const LARGE = 640;
const MOVES = 384;
/** pictures drawn before they are read back together (reading back is what takes the time) */
const TOGETHER = 9;
/** bytes read from the file at once */
const READ = 8 << 20;
/** pictures given to the decoder ahead of what has come out */
const AHEAD = 16;

const size = (w: number, h: number, long: number): [number, number] => {
  const k = long / Math.max(w, h);
  return [Math.max(2, Math.round((w * k) / 2) * 2), Math.max(2, Math.round((h * k) / 2) * 2)];
};

/**
 * The reader (shot/mp4In.ts) rightly leaves some files to a player when every colour and pixel matters: iPhone HDR
 * clips carry a box for Dolby Vision, others one for pixels that aren't quite square, or for a trimmed edge.
 * For seeing what moves and what is sharp the ordinary picture in them is all that is needed, so in the
 * description of the picture those boxes are hidden.
 */
const HIDE = ['dvcC', 'dvvC', 'pasp', 'clap'].map((t) => [...t].map((c) => c.charCodeAt(0)));
const isAt = (b: Uint8Array, i: number, t: number[]) => b[i] === t[0] && b[i + 1] === t[1] && b[i + 2] === t[2] && b[i + 3] === t[3];
const STSD = [0x73, 0x74, 0x73, 0x64];

async function plain(file: Blob): Promise<Blob> {
  for (let at = 0, n = 0; at + 16 <= file.size && n < 64; n++) {
    const d = new DataView(await file.slice(at, at + 16).arrayBuffer());
    let len = d.getUint32(0);
    if (len === 1) len = Number(d.getBigUint64(8));
    else if (len === 0) len = file.size - at;
    if (len < 8) break;
    if (d.getUint32(4) === 0x6d6f6f76 && len < 64 << 20) {
      const b = new Uint8Array(await file.slice(at, at + len).arrayBuffer());
      let hid = false;
      for (let i = 4; i + 4 <= b.length; i++) {
        if (!isAt(b, i, STSD)) continue;
        const end = Math.min(b.length - 4, i - 4 + new DataView(b.buffer).getUint32(i - 4));
        for (let k = i + 4; k < end; k++)
          if (HIDE.some((t) => isAt(b, k, t))) {
            b.set([0x66, 0x72, 0x65, 0x65], k);
            hid = true;
          }
      }
      return hid ? new Blob([file.slice(0, at), b, file.slice(at + len)]) : file;
    }
    at += len;
  }
  return file;
}

class Reader {
  private dec: VideoDecoder | null = null;
  private keys: number[] = [];
  private bytes: { from: number; data: Uint8Array } = { from: 0, data: new Uint8Array(0) };

  constructor(
    private file: Blob,
    private v: Mp4Video,
    private id: number,
  ) {
    v.key.forEach((k, i) => k && this.keys.push(i));
  }

  private async piece(i: number): Promise<Uint8Array> {
    const { offset, size: len } = this.v;
    const at = offset[i];
    if (at < this.bytes.from || at + len[i] > this.bytes.from + this.bytes.data.length) {
      const to = Math.min(this.file.size, at + Math.max(READ, len[i]));
      this.bytes = { from: at, data: new Uint8Array(await this.file.slice(at, to).arrayBuffer()) };
    }
    return this.bytes.data.subarray(at - this.bytes.from, at - this.bytes.from + len[i]);
  }

  /** every picture shown between two seconds, in order; `each` must be done with it when it returns */
  async run(from: number, to: number, each: (f: VideoFrame, t: number) => void): Promise<void> {
    const { v, keys } = this;
    let first = 0;
    for (const k of keys) if (v.pts[k] / 1e6 <= from + 1e-4) first = k;
    let failed: unknown = null;
    let wake: (() => void) | null = null;
    let last = -1;
    let given = 0;
    let out = 0;
    const dec = new VideoDecoder({
      output: (f) => {
        const t = f.timestamp / 1e6;
        out++;
        if (t > last && t >= from - 1e-4 && t < to) {
          last = t;
          try {
            each(f, t);
          } catch (e) {
            failed = e;
          }
        }
        f.close();
        wake?.();
      },
      error: (e) => {
        failed = e;
        wake?.();
      },
    });
    this.dec = dec;
    const wait = () => new Promise<void>((r) => { wake = r; setTimeout(r, 50); });
    try {
      dec.configure(v.config);
      for (let i = first; i < v.size.length; i++) {
        // past the end, only a whole picture says nothing earlier is still to come
        if (v.key[i] && v.pts[i] / 1e6 >= to) break;
        while (!failed && (dec.decodeQueueSize > AHEAD || (given - out > 64 && dec.decodeQueueSize))) await wait();
        while (held && !gone.has(this.id)) await new Promise((r) => setTimeout(r, 200));
        if (failed) throw failed;
        if (gone.has(this.id)) throw new DOMException('Cancelled', 'AbortError');
        dec.decode(new EncodedVideoChunk({ type: v.key[i] ? 'key' : 'delta', timestamp: v.pts[i], data: await this.piece(i) }));
        given++;
      }
      await dec.flush();
      if (failed) throw failed;
    } finally {
      this.close();
    }
  }

  close() {
    if (this.dec && this.dec.state !== 'closed') this.dec.close();
    this.dec = null;
  }
}

const VERT = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0.0, 1.0); }`;
/** (rows top to bottom, as they come out of a canvas) */
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D pic; uniform vec2 size; uniform float top; uniform float lod; uniform int turn; out vec4 o;
void main() {
  vec2 p = vec2(gl_FragCoord.x / size.x, (gl_FragCoord.y - top) / size.y);
  p = turn == 1 ? vec2(p.y, 1.0 - p.x) : turn == 2 ? 1.0 - p : turn == 3 ? vec2(1.0 - p.y, p.x) : p;
  o = vec4(textureLod(pic, p, lod).rgb, 1.0);
}`;

/**
 * Makes the small pictures. A canvas picks single pixels when it shrinks a video frame this far, and thin
 * wires and shaking then flicker as if the picture had changed; here every pixel of the frame counts.
 */
class Shrinker {
  readonly gl: WebGL2RenderingContext;
  private tex: WebGLTexture;
  private at: Record<'size' | 'top' | 'lod' | 'turn', WebGLUniformLocation | null>;
  private w = 1;
  private h = 1;
  private quarters = 0;

  constructor() {
    const gl = new OffscreenCanvas(2, 2).getContext('webgl2', { antialias: false, depth: false });
    if (!gl) throw new Error('not this way');
    this.gl = gl;
    const prog = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(kind)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('not this way');
    gl.useProgram(prog);
    this.at = { size: gl.getUniformLocation(prog, 'size'), top: gl.getUniformLocation(prog, 'top'), lod: gl.getUniformLocation(prog, 'lod'), turn: gl.getUniformLocation(prog, 'turn') };
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** quarter turns (clockwise) the clip asks for. Turned here: a frame that carries its own turn can't be made a texture of. */
  turned(quarters: number) {
    this.quarters = quarters;
    this.gl.uniform1i(this.at.turn, quarters);
  }

  /** the frame the next pictures are made of */
  take(f: VideoFrame) {
    const { gl } = this;
    this.w = f.displayWidth;
    this.h = f.displayHeight;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  draw(to: WebGLFramebuffer, w: number, h: number, top: number) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.viewport(0, top, w, h);
    gl.uniform2f(this.at.size, w, h);
    gl.uniform1f(this.at.top, top);
    const [fw, fh] = this.quarters % 2 ? [this.h, this.w] : [this.w, this.h];
    gl.uniform1f(this.at.lod, Math.max(0, Math.log2(Math.max(fw / w, fh / h))));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  close() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** pictures made small, several to a sheet, and read back a sheet at a time */
class Sheet {
  private fb: WebGLFramebuffer;
  private px: Uint8Array;
  private jobs: ((px: Uint8Array) => void)[] = [];

  constructor(
    private s: Shrinker,
    private w: number,
    private h: number,
    private most: number,
  ) {
    const { gl } = s;
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h * most);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    this.px = new Uint8Array(w * h * most * 4);
  }

  /** the frame taken last, small; `use` is given its pixels, w x h of them from the start of the list on */
  add(use: (px: Uint8Array) => void) {
    this.s.draw(this.fb, this.w, this.h, this.jobs.length * this.h);
    this.jobs.push(use);
    if (this.jobs.length === this.most) this.empty();
  }

  empty() {
    if (!this.jobs.length) return;
    const { gl } = this.s;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.readPixels(0, 0, this.w, this.h * this.jobs.length, gl.RGBA, gl.UNSIGNED_BYTE, this.px);
    if (gl.isContextLost()) throw new Error('not this way');
    const { jobs } = this;
    this.jobs = [];
    jobs.forEach((use, k) => use(this.px.subarray(k * this.w * this.h * 4, (k + 1) * this.w * this.h * 4)));
  }
}

/** brightness 0..255; `up`: rows bottom to top */
function lumaOf(px: Uint8Array, w: number, h: number, up: boolean): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let p = (up ? h - 1 - y : y) * w * 4;
    for (let x = 0, o = y * w; x < w; x++, p += 4) out[o + x] = 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2];
  }
  return out;
}

async function read(m: Extract<Msg, { type: 'read' }>, s: Shrinker) {
  const file = await plain(m.file);
  const v = typeof VideoDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined' ? null : await readMp4(file).catch(() => null);
  if (v) {
    const { rotation = 0, ...config } = v.config as VideoDecoderConfig & { rotation?: number };
    v.config = config;
    s.turned((((rotation / 90) % 4) + 4) % 4);
  }
  if (!v || !(await VideoDecoder.isConfigSupported(v.config).catch(() => null))?.supported) throw new Error('not this way');
  const r = new Reader(file, v, m.id);
  const { duration } = m;
  const p = new Pass(duration, stepFor(duration), lookFor(duration));
  const cuts = new CutFinder();
  const [lw, lh] = size(m.width, m.height, LARGE);
  const [mw, mh] = size(m.width, m.height, MOVES);
  const small = new Sheet(s, SW, SH, TOGETHER * 3);
  const large = new Sheet(s, lw, lh, TOGETHER / 3);
  const moves = new Sheet(s, mw, mh, TOGETHER);
  let nextLook = 0;
  let nextMove = 0;
  let before = -1;
  const gaps: number[] = [];
  await r.run(0, duration + 1, (f, t) => {
    if (before >= 0 && gaps.length < 600) gaps.push(t - before);
    before = t;
    s.take(f);
    small.add((px) => {
      const one = smallOf(px, t);
      if (cuts.push(one)) p.small(one);
    });
    if (t >= nextLook - 0.004) {
      nextLook = Math.max(nextLook + p.every, t + p.every * 0.5);
      large.add((px) => p.look(lookAt(lumaOf(px, lw, lh, false), lw, lh), t));
    }
    if (t >= nextMove - 0.004) {
      nextMove = Math.max(nextMove + p.step, t + p.step * 0.5);
      moves.add((px) => p.moves(lumaOf(px, mw, mh, true), mw, mh, t));
    }
  });
  for (const x of [small, large, moves]) x.empty();
  if (p.looks.length < 1 || p.steps.length < 1) throw new Error('not this way');
  const done = finishPass(p, cuts.finish(), cuts.opens());
  // the moments again, finely; those near each other in one go
  const reach = reachOf(p.step);
  const found = done.events.filter((e) => e.kind !== 'cut');
  const spans: { from: number; to: number; of: { e: (typeof found)[number]; at: number; fine: Frame[] }[] }[] = [];
  for (const e of found) {
    const from = Math.max(0, e.at - reach);
    const to = Math.min(duration - 0.03, e.at + reach);
    const had = spans[spans.length - 1];
    const one = { e, at: e.at, fine: [] as Frame[] };
    if (had && from < had.to + 0.5) {
      had.to = to;
      had.of.push(one);
    } else spans.push({ from, to, of: [one] });
  }
  for (const q of spans) {
    let last = -1;
    await r.run(q.from, q.to, (f, t) => {
      const mine = q.of.filter((x) => Math.abs(t - x.at) <= reach + 0.002);
      if (!mine.length || t - last < 0.03) return;
      last = t;
      s.take(f);
      moves.add((px) => {
        const fr = frameOf(lumaOf(px, mw, mh, true), mw, mh, t);
        for (const x of mine) x.fine.push(fr);
      });
    });
    moves.empty();
    // (never across one of the clip's own cuts)
    for (const x of q.of) {
      const c = done.log.cuts;
      pin(x.e, x.fine.filter((fr) => !c.some((k) => (x.at < k.in ? fr.t >= k.out - 0.001 : fr.t < k.in - 0.001))));
      x.fine.length = 0;
    }
  }
  gaps.sort((a, b) => a - b);
  const gap = gaps[gaps.length >> 1] ?? 1 / 30;
  post({ type: 'done', id: m.id, log: done.log, motion: motionFrom(done, p, Math.round(1 / Math.max(1 / 60, gap))) });
}

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'cancel') gone.add(m.id);
  else if (m.type === 'hold') held = m.on;
  else if (m.type === 'alike') post({ type: 'done', id: m.id, groups: groupAlike(m.sets) });
  else {
    let s: Shrinker | null = null;
    void (async () => read(m, (s = new Shrinker())))()
      .catch((err) => post({ type: err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : 'error', id: m.id, message: err instanceof Error ? err.message : String(err) }))
      .finally(() => {
        gone.delete(m.id);
        s?.close();
      });
  }
};
