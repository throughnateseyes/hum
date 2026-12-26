/** Things a picture can't show: the same twice, the renderer left alone, nonsense survived. paint.html?check, dev only */
import * as THREE from 'three';
import type { Shape } from '../format';
import { PAINT_KINDS } from '../format';
import { Painter, type Painted } from './index';
import { SHEETS } from './sheets';

function pixels(r: THREE.WebGLRenderer, t: Painted): Uint8Array {
  const gl = r.getContext() as WebGL2RenderingContext;
  const tex = (r.properties.get(t.colour) as { __webglTexture: WebGLTexture }).__webglTexture;
  const { width, height } = t.colour.image as { width: number; height: number };
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const out = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(f);
  r.resetState();
  return out;
}

function state(r: THREE.WebGLRenderer): string {
  const v = r.getViewport(new THREE.Vector4()).toArray();
  const s = r.getScissor(new THREE.Vector4()).toArray();
  return JSON.stringify([v, s, r.getScissorTest(), r.autoClear, r.getRenderTarget()?.texture.uuid ?? null, r.getClearColor(new THREE.Color()).getHex(), r.getClearAlpha(), r.toneMapping, r.outputColorSpace]);
}

const ODD: [string, Shape[]][] = [
  ['nothing', []],
  ['empty path', [{ d: '', fill: { colour: 'red', paint: 'p' } }]],
  ['rubbish path', [{ d: 'hello M L 4 z z NaN', fill: { colour: 'red', paint: 'p' }, line: { colour: 'dark' } }]],
  ['one point', [{ d: 'M5 5', fill: { colour: 'red', paint: 'p' }, line: { colour: 'dark' } }]],
  ['no area', [{ d: 'M0 0 L100 0 L0 0 Z', fill: { colour: 'red', paint: 'p', shade: 1 }, line: { colour: 'dark' } }]],
  ['tiny', [{ d: 'M0 0 h1 v1 h-1 Z', fill: { colour: 'red', paint: 'p', shade: 1 }, line: { colour: 'dark' } }]],
  ['hair thin', [{ d: 'M0 0 h900 v0.3 h-900 Z', fill: { colour: 'red', paint: 'p', shade: 1 } }]],
  ['huge', [{ d: 'M-90000 -90000 H90000 V90000 H-90000 Z', fill: { colour: 'red', paint: 'p', shade: 1 }, line: { colour: 'dark' } }]],
  ['crossing itself', [{ d: 'M0 0 L100 100 L100 0 L0 100 Z', fill: { colour: 'red', paint: 'p', shade: 1 }, line: { colour: 'dark' } }]],
  ['unknown colour and paint', [{ d: 'M0 0 h90 v90 h-90 Z', fill: { colour: 'nope', paint: 'nope' }, line: { colour: 'nope' } }]],
  ['end without start', [{ d: '', inside: 'end' }, { d: 'M0 0 h90 v90 h-90 Z', fill: { colour: 'red', paint: 'p' } }]],
  ['start without end', [{ d: 'M0 0 h90 v90 h-90 Z', fill: { colour: 'red', paint: 'p' }, inside: 'start' }, { d: 'M40 40 h90 v90 h-90 Z', fill: { colour: 'gold', paint: 'p' } }]],
  ['start on nothing', [{ d: '', inside: 'start' }, { d: 'M40 40 h90 v90 h-90 Z', fill: { colour: 'gold', paint: 'p' } }]],
];

export async function check(log: string[]): Promise<void> {
  const r = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
  r.outputColorSpace = THREE.LinearSRGBColorSpace;
  const card = SHEETS.swatches.cards(new URLSearchParams())[0];
  const target = new THREE.WebGLRenderTarget(64, 64);
  r.setViewport(3, 5, 70, 80);
  r.setScissor(1, 2, 30, 40);
  r.setScissorTest(true);
  r.setClearColor(0x123456, 0.4);
  r.setRenderTarget(target);
  for (const kind of PAINT_KINDS) {
    const st = { ...card.style, paints: { p: { kind } }, line: { ...card.style.line, kind: 'ink' as const } };
    const shapes = card.items[0].shapes.map((s) => ({ ...s, line: { colour: 'dark' } }));
    const was = state(r);
    const a = new Painter(r, st);
    let moved = 0;
    const steps = a.paintSteps(shapes, card.light, { px: 1, seed: 4 });
    let n = steps.next();
    while (!n.done) {
      if (state(r) !== was) moved++;
      n = steps.next();
    }
    if (state(r) !== was) moved++;
    const one = n.value;
    // a second painter, and other work before it, must not change the picture
    const b = new Painter(r, st);
    b.paint(shapes.slice(1), card.light, { px: 2, seed: 9 }).dispose();
    const two = b.paint(shapes, card.light, { px: 1, seed: 4 });
    const p1 = pixels(r, one);
    const p2 = pixels(r, two);
    r.setRenderTarget(target);
    let worst = 0;
    for (let i = 0; i < p1.length; i++) worst = Math.max(worst, Math.abs(p1[i] - p2[i]));
    log.push(`${kind}: ${p1.some((v) => v > 0) ? 'painted' : 'EMPTY'}, twice the same within ${worst}/255, renderer changed at ${moved} pauses`);
    // stopped half way
    const half = a.paintSteps(shapes, card.light, { px: 1, seed: 4 });
    half.next();
    half.next();
    half.return(undefined as never);
    if (state(r) !== was) log.push(`${kind}: stopping half way left the renderer changed`);
    a.paint(shapes, card.light, { px: 1, seed: 4 }).dispose();
    for (const x of [one, two]) x.dispose();
    for (const [name, odd] of ODD) {
      try {
        const o = a.paint(odd, card.light, { px: 1, seed: 1 });
        if (!o.box.every(Number.isFinite) || o.bytes > 1.2e8) log.push(`${kind}, ${name}: box ${o.box.join(' ')}, ${o.bytes} bytes`);
        o.dispose();
      } catch (e) {
        log.push(`${kind}, ${name}: ${(e as Error).message}`);
      }
    }
    a.dispose();
    b.dispose();
  }
  const err = (r.getContext() as WebGL2RenderingContext).getError();
  log.push(`GL error ${err}; left ${r.info.memory.textures} textures, ${r.info.memory.geometries} geometries (one of each is this page's own)`);
  target.dispose();
  r.dispose();
}
