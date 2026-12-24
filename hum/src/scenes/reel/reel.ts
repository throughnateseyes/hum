/**
 * The person's clips and photos as light in a place.
 *
 * A `Reel` belongs to one scene on one renderer. It knows which pictures are on (deal.ts), keeps their
 * players on the right second (the same players the footage look uses, so a clip is only ever opened
 * once), and draws each picture on show into a target of its own, in linear light and with mipmaps, so it
 * stays clean seen small, far off or at a steep angle. It also keeps a tiny blurred copy of each: what the
 * picture casts on the things round it.
 *
 * At most two clips play at once (and the next one waits on its first frame); the rest are stills.
 * In a render `prepare` puts every clip on the very frame and waits for it.
 */
import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../../core/glsl';
import { createFullscreenQuad } from '../../core/sceneHelpers';
import type { ClipPalette, FrameContext, PhotoAsset, PrepareContext, TrackAnalysis } from '../../core/types';
import { notesOf } from '../../director/media';
import { allLogged, clipLogOf } from '../../log';
import { developOn, developUsers } from '../../shot/developPass';
import { STILL_AT } from '../../shot/stills';
import { patiently } from '../patiently';
import { developDeck, developReady, type DevelopDeck } from '../../state/develop';
import { useStudio } from '../../state/store';
import { clipStill, lease, newPicture, prune, release, stillClip, type Player } from '../footage';
import { dealTurns, deckOf, partsOf, secondOf, turnAt, type Cue, type Pic, type Turn } from './deal';

/** pictures on show at once */
export const SLOTS = 4;
/** the ones that may be moving (the first two) */
const MOVING = 2;
/** width and height of one picture's cast light (px) */
const CAST = 32;

const COPY = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
void main() { gl_FragColor = vec4(pow(max(texture2D(tMap, vUv).rgb, 0.0), vec3(2.2)), 1.0); }
`;
const SOFTEN = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform float uLod;
void main() {
  vec3 c = vec3(0.0);
  float n = 0.0;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    vec2 o = vec2(float(x), float(y));
    float w = exp(-dot(o, o) * 0.16);
    c += w * textureLod(tMap, clamp(vUv + o / 22.0, 0.02, 0.98), uLod).rgb;
    n += w;
  }
  // a dark clip still lights the place, and a blown-out one doesn't drown it
  float lum = dot(textureLod(tMap, vec2(0.5), 12.0).rgb, vec3(0.2126, 0.7152, 0.0722));
  c /= n;
  // averaged over a whole picture any clip goes grey: its colour is what should fall on the place
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(grey), c, 1.9), vec3(0.0));
  gl_FragColor = vec4(c * clamp(0.2 / max(lum, 0.01), 0.75, 3.0), lum);
}
`;

/** reading the pictures in a shader: `picture(slot, uv)`, `thrown(slot, uv)` and `thrownAll(slot)` */
export const PICTURES = /* glsl */ `
uniform sampler2D tPic0, tPic1, tPic2, tPic3, tCast;
vec3 picture(float slot, vec2 uv) {
  // (every one is read, so the mip each asks for is right on both sides of an edge between two of them)
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  uv = clamp(uv, 0.001, 0.999);
  if (slot < 0.5) return textureGrad(tPic0, uv, dx, dy).rgb;
  if (slot < 1.5) return textureGrad(tPic1, uv, dx, dy).rgb;
  if (slot < 2.5) return textureGrad(tPic2, uv, dx, dy).rgb;
  return textureGrad(tPic3, uv, dx, dy).rgb;
}
/** the light a picture throws, soft; uv across the picture */
vec3 thrown(float slot, vec2 uv) {
  return textureLod(tCast, vec2((floor(slot + 0.5) + clamp(uv.x, 0.03, 0.97)) / ${SLOTS}.0, clamp(uv.y, 0.03, 0.97)), 0.0).rgb;
}
/** a clip filmed in the dark is shown a little brighter, as anyone would turn a screen up for it */
float lifted(float slot) {
  return clamp(0.075 / max(textureLod(tCast, vec2((floor(slot + 0.5) + 0.5) / ${SLOTS}.0, 0.5), 0.0).a, 0.01), 1.0, 1.7);
}
vec3 thrownAll(float slot) {
  return 0.25 * (thrown(slot, vec2(0.27)) + thrown(slot, vec2(0.73, 0.27)) + thrown(slot, vec2(0.27, 0.73)) + thrown(slot, vec2(0.73)));
}
`;

interface Slot {
  rt: THREE.WebGLRenderTarget | null;
  /** what is in it: a still is drawn once */
  holds: string;
  aspect: number;
  cue: Cue | null;
  pic: Pic | null;
}

export class Reel {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sceneId: string;
  private readonly cuts: (a: TrackAnalysis) => readonly number[];
  private readonly who = newPicture();
  private readonly held = new Map<string, Player>();
  private w = 1;
  private h = 1;
  private deck: Pic[] = [];
  /** how each picture is developed (state/develop.ts); null: shown as it was filmed */
  private dev: DevelopDeck | null = null;
  private song: TrackAnalysis | null = null;
  private develops = false;
  /** the song time on show */
  private at = 0;
  private readyFor = '';
  private turns: Turn[] = [];
  private key: unknown[] = [];
  private liveFrom = 0;
  private preparedFor: number | null = null;
  private readonly copy = new THREE.ShaderMaterial({ uniforms: { tMap: { value: null } }, vertexShader: FULLSCREEN_VERT, fragmentShader: COPY, depthTest: false, depthWrite: false });
  private readonly soften = new THREE.ShaderMaterial({ uniforms: { tMap: { value: null }, uLod: { value: 4 } }, vertexShader: FULLSCREEN_VERT, fragmentShader: SOFTEN, depthTest: false, depthWrite: false });
  private readonly copyQuad = createFullscreenQuad(this.copy);
  private readonly softQuad = createFullscreenQuad(this.soften);
  private readonly castRT = new THREE.WebGLRenderTarget(CAST * SLOTS, CAST, { type: THREE.HalfFloatType, depthBuffer: false });
  readonly slots: Slot[] = Array.from({ length: SLOTS }, () => ({ rt: null, holds: '', aspect: 16 / 9, cue: null, pic: null }));
  /** for the materials that read the pictures */
  readonly uniforms = { tPic0: { value: null as THREE.Texture | null }, tPic1: { value: null as THREE.Texture | null }, tPic2: { value: null as THREE.Texture | null }, tPic3: { value: null as THREE.Texture | null }, tCast: { value: this.castRT.texture as THREE.Texture } };
  /** how many different pictures are on show (1 with a single clip) */
  count = 1;
  /** the turn on now, and which one it is */
  turn: Turn | null = null;
  index = -1;

  constructor(renderer: THREE.WebGLRenderer, sceneId: string, cuts: (a: TrackAnalysis) => readonly number[]) {
    this.renderer = renderer;
    this.sceneId = sceneId;
    this.cuts = cuts;
  }

  private keyOf(id: string) {
    return `${id}|main|${this.w}x${this.h}`;
  }

  /** the deck and the deal, worked out again when anything they are made from changes */
  private sync(a: TrackAnalysis | null, photos: PhotoAsset[], w: number, h: number) {
    if (w !== this.w || h !== this.h) {
      for (const k of this.held.keys()) release(this.renderer, k);
      this.held.clear();
      this.w = w;
      this.h = h;
    }
    const s = useStudio.getState();
    const key = [a, s.clips, s.photos, s.photos.length ? null : photos[0], s.plan, s.planOn, s.partShot, s.soloShot, ...s.clips.map((c) => notesOf(c.id)), ...s.clips.map((c) => clipLogOf(c.id)), ...s.photos.map((p) => notesOf(p.id))];
    if (key.length === this.key.length && key.every((x, i) => x === this.key[i])) return;
    this.key = key;
    this.deck = deckOf(s.clips, s.photos, photos[0]);
    const parts = a ? partsOf(this.sceneId, a) : null;
    this.turns = a ? dealTurns(a, this.deck, this.cuts(a), parts, parts ? null : (s.soloShot ?? null)) : [];
  }

  /** with no song to read ahead in, a new picture every so often, and on a drop */
  private liveTurn(t: number, landed: boolean): Turn | null {
    if (!this.deck.length) return null;
    if (this.turn && t >= this.liveFrom && t - this.liveFrom < 9 && !(landed && t - this.liveFrom > 1.5)) return this.turn;
    this.liveFrom = t;
    this.index++;
    const at = (k: number): Cue => ({ pic: (this.index + k) % this.deck.length, from: 0.05, rate: 1, x: 0.5, y: 0.52, zoom: 1 });
    return { start: t, end: t + 9, main: at(0), side: [1, 2, 3].filter((k) => k < this.deck.length).map(at) };
  }

  private pick(a: TrackAnalysis | null, t: number, landed: boolean) {
    if (a) {
      this.index = turnAt(this.turns, t);
      this.turn = this.turns[this.index] ?? null;
    } else this.turn = this.liveTurn(t, landed);
    const cues = this.turn ? [this.turn.main, ...this.turn.side] : [];
    this.count = Math.max(1, cues.length);
    this.slots.forEach((s, i) => {
      s.cue = cues[i] ?? null;
      s.pic = s.cue ? (this.deck[s.cue.pic] ?? null) : null;
      if (s.pic) s.aspect = s.pic.aspect;
    });
  }

  /** the players this moment needs: what moves now, and what is about to */
  private open(t: number) {
    const want = new Set<Pic>();
    this.slots.slice(0, MOVING).forEach((s) => s.pic?.clip && want.add(s.pic));
    const next = this.turns[this.index + 1];
    if (next && next.start - t < 3) {
      const p = this.deck[next.main.pic];
      if (p?.clip) want.add(p);
    }
    const keys = new Set([...want].map((p) => this.keyOf(p.id)));
    let changed = false;
    for (const p of want) {
      const k = this.keyOf(p.id);
      if (this.held.has(k)) continue;
      this.held.set(k, lease(this.renderer, k, p.clip!.url, p.clip!.file));
      changed = true;
    }
    for (const k of [...this.held.keys()]) {
      if (keys.has(k)) continue;
      this.held.get(k)!.footage.rest(this.who);
      release(this.renderer, k);
      this.held.delete(k);
    }
    if (changed) prune(this.renderer, new Set(useStudio.getState().clips.map((c) => c.id)), `${this.w}x${this.h}`);
  }

  private player(p: Pic | null | undefined): Player | null {
    return p?.clip ? (this.held.get(this.keyOf(p.id)) ?? null) : null;
  }

  /** put the pictures of this moment in their targets; `landed`: a drop has just come (only needed without an analysis) */
  show(f: FrameContext, landed = false) {
    const a = f.analysis?.sections.length ? f.analysis : null;
    const t = a ? f.audio.time : f.time;
    this.sync(a, f.photos, f.width, f.height);
    this.pick(a, t, landed);
    this.open(t);
    const turn = this.turn;
    if (!turn) return;
    if (this.preparedFor === null || Math.abs(this.preparedFor - t) > 1e-3) {
      for (const s of this.slots.slice(0, MOVING)) {
        const p = this.player(s.pic);
        if (p?.ready && s.cue) p.footage.follow(secondOf(s.cue, s.pic!, Math.max(0, t - turn.start)), s.cue.rate, f.audio.playing, this.who);
      }
      const next = this.turns[this.index + 1];
      const p = next && next.start - t < 2.5 ? this.player(this.deck[next.main.pic]) : null;
      if (p?.ready && !this.slots.slice(0, MOVING).some((s) => s.cue?.pic === next.main.pic)) p.footage.follow(next.main.from, 0, false, this.who);
    }
    this.dev = developDeck(this.deck.map((p) => p.id));
    this.song = a;
    this.at = t;
    this.slots.forEach((s, i) => this.draw(s, i));
  }

  /** a picture with its light and colours put right, as the footage look shows it */
  private developed(tex: THREE.Texture, s: Slot, i: number, second: number, still: boolean, w: number, h: number): { tex: THREE.Texture; key: string } {
    const r = this.song && this.turn ? (this.dev?.recipe(s.pic!.id, second, this.song, this.turn.start + 0.01, 'clean') ?? null) : null;
    if (!r) return { tex, key: '' };
    if (!this.develops) {
      this.develops = true;
      developUsers(this.renderer, 1);
    }
    return { tex: developOn(this.renderer).render(tex, r, { width: w, height: h, zoom: 1, still, slot: `reel ${i}` }), key: `${this.dev!.key}|${this.turn!.start}` };
  }

  /** the second of its clip a player shows (a render's is exact) */
  private secondShown(s: Slot, p: Player): number {
    const want = secondOf(s.cue!, s.pic!, Math.max(0, this.at - this.turn!.start));
    return this.preparedFor === null && Math.abs(p.footage.now - want) < 0.25 ? p.footage.now : want;
  }

  private draw(s: Slot, i: number) {
    const u = this.uniforms[`tPic${i}` as 'tPic0'];
    if (!s.pic) {
      u.value = this.slots[0].rt?.texture ?? null;
      return;
    }
    const player = i < MOVING ? this.player(s.pic) : null;
    let tex: THREE.Texture | null;
    let size: [number, number];
    let holds: string;
    let second = 0;
    if (player?.ready) {
      second = s.cue && this.turn ? this.secondShown(s, player) : 0;
      tex = player.footage.texture;
      size = [s.pic.clip!.width, s.pic.clip!.height];
      holds = '';
    } else if (s.pic.clip) {
      const st = clipStill(s.pic.clip);
      tex = st.full ?? st.thumb;
      const img = tex?.image as { width?: number; height?: number } | undefined;
      size = [img?.width ?? 16, img?.height ?? 9];
      holds = tex ? `${s.pic.id}|${tex.uuid}` : '';
      second = s.pic.duration * STILL_AT;
    } else {
      tex = s.pic.photo!.texture;
      size = [s.pic.photo!.width, s.pic.photo!.height];
      holds = `${s.pic.id}|${tex.uuid}`;
    }
    if (!tex) return;
    const most = Math.min(i ? 1024 : 2560, Math.max(this.w, this.h) * (i ? 0.7 : 1.15));
    const k = Math.min(1, most / Math.max(...size, 1));
    const w = Math.max(16, Math.round(size[0] * k));
    const h = Math.max(16, Math.round(size[1] * k));
    if (!s.rt) {
      s.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      s.rt.texture.anisotropy = 8;
    } else if (s.rt.width !== w || s.rt.height !== h) {
      s.rt.setSize(w, h);
      s.holds = '';
    }
    u.value = s.rt.texture;
    const shown = this.developed(tex, s, i, second, !!holds, w, h);
    if (holds) holds += `|${shown.key}`;
    if (holds && holds === s.holds) return;
    s.holds = holds;
    const r = this.renderer;
    this.copy.uniforms.tMap.value = shown.tex;
    this.copyQuad.render(r, s.rt);
    this.soften.uniforms.tMap.value = s.rt.texture;
    this.soften.uniforms.uLod.value = Math.max(0, Math.log2(Math.max(w, h) / 24));
    this.castRT.viewport.set(i * CAST, 0, CAST, CAST);
    this.castRT.scissor.set(i * CAST, 0, CAST, CAST);
    this.castRT.scissorTest = true;
    const auto = r.autoClear;
    r.autoClear = false;
    this.softQuad.render(r, this.castRT);
    r.autoClear = auto;
  }

  /** a render's frame: every clip on show is put on its very frame first */
  async prepare(t: number, f: PrepareContext, w: number, h: number) {
    const a = f.analysis?.sections.length ? f.analysis : null;
    this.preparedFor = t;
    if (!a) return;
    this.sync(a, f.photos, w, h);
    // which seconds are shown, and in what light, is known before the first frame
    const files = this.deck.map((p) => p.id).join();
    if (this.readyFor !== files) {
      this.readyFor = files;
      await f.hold(Promise.all([allLogged(), developReady(this.deck.map((p) => p.id))]));
      this.sync(a, f.photos, w, h);
    }
    this.pick(a, t, false);
    this.open(t);
    const turn = this.turn;
    if (!turn) return;
    const there = Promise.all(
      this.slots.map(async (s, i) => {
        if (!s.pic?.clip || !s.cue) return;
        const { cue, pic } = s;
        const p = i < MOVING ? this.player(pic) : null;
        if (!p) return clipStill(pic.clip!).ready;
        await p.footage.whenLoaded.catch(() => undefined);
        // (its player couldn't be opened: its still stands in)
        if (!p.ready) return clipStill(pic.clip!).ready;
        p.footage.byFrame();
        await p.footage.land(secondOf(cue, pic, Math.max(0, t - turn.start)));
      }),
    );
    await patiently(there, f);
  }

  /** the part of a picture that fills a box of this shape: where it begins and how big it is, 0..1 of the picture */
  crop(slot: number, aspect: number, zoom: number, out: THREE.Vector4, x?: number, y?: number): THREE.Vector4 {
    const s = this.slots[slot];
    const fx = x ?? s.cue?.x ?? 0.5;
    const fy = y ?? s.cue?.y ?? 0.52;
    const k = zoom * (s.cue?.zoom ?? 1);
    const w = Math.min(1, aspect / s.aspect) / k;
    const h = Math.min(1, s.aspect / aspect) / k;
    return out.set(Math.min(1 - w, Math.max(0, fx - w / 2)), Math.min(1 - h, Math.max(0, fy - h / 2)), w, h);
  }

  palette(): ClipPalette | null {
    const p = this.slots[0].pic;
    const own = p && this.dev?.palette(p.id);
    if (own) return own;
    return p?.clip?.palette ?? (p?.photo ? stillClip(p.photo).palette : null);
  }

  dispose() {
    for (const k of this.held.keys()) release(this.renderer, k);
    this.held.clear();
    if (this.develops) developUsers(this.renderer, -1);
    this.develops = false;
    for (const s of this.slots) s.rt?.dispose();
    this.castRT.dispose();
    this.copy.dispose();
    this.soften.dispose();
    this.copyQuad.dispose();
    this.softQuad.dispose();
  }
}
