/**
 * Specimen sheets of the hands, for looking at (dev only, loaded by a check script or from the console):
 *   const m = await import('/src/painted/letters/hands/dev.ts'); await m.sheet({ hand: 'brush', paint: 'gouache' })
 * It puts a canvas on the page. `plain` fills the outlines without the painter, which is quicker and shows the drawing alone.
 */
import * as THREE from 'three';
import { HANDS, type HandId, type PaintKind, type Shape, type Style } from '../../format';
import { Painter } from '../../paint';
import { glyphsFor, usualHand } from './index';

export const LINES = ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', 'abcdefghijklmn', 'opqrstuvwxyz', '0123456789 & ? !', 'Å é è ê ë ç ñ ö ø ü ß œ æ í ï', '. , ’ " “hey” - – — (a) : ; /'];
export const SAY = ['The kettle sings before', 'anyone is awake; quick,', 'fix five jugs & wave.'];

const styleOf = (dark: boolean, kind: PaintKind): Style => ({
  name: 'specimen',
  manner: '',
  people: '',
  paper: { colour: dark ? '#22252e' : '#f1eadb', kind: 'cold', grain: 0.5 },
  colours: { ink: dark ? '#f3e6c8' : '#23314f' },
  paints: { p: { kind } },
  line: { kind: 'none', width: 2, taper: 0.5, wobble: 0.3, dry: 0.3 },
  shade: { kind: 'none', colour: 'ink', strength: 0 },
  boil: { rate: 0, amount: 0 },
  steps: 0,
});

export interface Sheet {
  hand: HandId;
  paint?: PaintKind;
  dark?: boolean;
  /** pixels a capital */
  size?: number;
  lines?: string[];
  width?: number;
  plain?: boolean;
  /** 0..1 part way through being written */
  drawn?: number;
  over?: Partial<ReturnType<typeof usualHand>>;
  /** the same look for every letter, or each its own */
  look?: number;
}

/** the text as shapes on one page, a capital being 100 high */
function set(o: Sheet, style: Style): { items: { shapes: Shape[]; x: number; y: number }[]; w: number; h: number } {
  const hand = { ...usualHand(o.hand), case: 'as-is' as const, paint: 'p', ...o.over };
  const l = glyphsFor(hand, style);
  const items: { shapes: Shape[]; x: number; y: number }[] = [];
  let w = 0;
  (o.lines ?? [...LINES, ...SAY]).forEach((line, r) => {
    let x = 30;
    let last = '';
    [...line].forEach((ch, i) => {
      if (ch === ' ') {
        x += l.space * 1.3 + (last === ' ' ? 0 : hand.gap * 100);
        last = ch;
        return;
      }
      const g = l.glyph(ch, o.look ?? i % 3);
      if (!g) return;
      if (last && last !== ' ') x += l.kern(last, ch);
      items.push({ shapes: l.shapes(g, 'ink', 'p'), x, y: 130 + r * 165 });
      x += g.wide + hand.gap * 100;
      last = ch;
    });
    w = Math.max(w, x + 20);
  });
  return { items, w, h: (o.lines ?? [...LINES, ...SAY]).length * 165 + 20 };
}

export async function sheet(o: Sheet): Promise<{ w: number; h: number; ms: number; letters: number }> {
  const style = styleOf(!!o.dark, o.paint ?? 'gouache');
  const { items, w, h } = set(o, style);
  const k = (o.size ?? 100) / 100;
  const W = Math.ceil((o.width ?? w) * k);
  const H = Math.ceil(h * k);
  const t0 = performance.now();
  if (o.plain) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = style.paper.colour;
    g.fillRect(0, 0, W, H);
    g.fillStyle = style.colours.ink;
    for (const it of items) {
      g.setTransform(k, 0, 0, k, it.x * k, it.y * k);
      for (const s of it.shapes) g.fill(new Path2D(s.d));
    }
    document.body.append(c);
    return { w: W, h: H, ms: performance.now() - t0, letters: items.length };
  }
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.autoClear = false;
  renderer.setClearColor(new THREE.Color(style.paper.colour), 1);
  renderer.clear();
  document.body.append(renderer.domElement);
  const p = new Painter(renderer, style);
  await p.ready();
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  geo.setIndex([0, 2, 1, 2, 3, 1]);
  items.forEach((it, i) => {
    // painted at twice the size it is shown, as the stage does, and brought down by its mipmaps
    const r = p.paint(it.shapes, { from: [-400, -700], colour: '#fff4dd', dark: '#334', strength: 0.6 }, { px: Math.max(1, k), seed: i + 1 });
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: 'uniform vec4 uAt; uniform vec2 uAll; out vec2 vUv; void main() { vUv = position.xy; vec2 q = (uAt.xy + position.xy * uAt.zw) / uAll * 2.0 - 1.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0); }',
      fragmentShader: `precision highp float; in vec2 vUv; uniform sampler2D uPaper, uC, uI; uniform float uT; out vec4 o;\n${p.glsl}\nvoid main() { o = uT < 1.0 ? drawnOn(uC, uI, vUv, uT) : texture(uC, vUv); }`,
      uniforms: { uAt: { value: new THREE.Vector4(it.x + r.box[0], it.y + r.box[1], r.box[2], r.box[3]) }, uAll: { value: new THREE.Vector2(W / k, H / k) }, uC: { value: r.colour }, uI: { value: r.info }, uPaper: { value: p.paper }, uT: { value: o.drawn ?? 1 } },
      depthTest: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    scene.clear();
    scene.add(mesh);
    renderer.render(scene, cam);
    m.dispose();
    r.dispose();
  });
  p.dispose();
  return { w: W, h: H, ms: performance.now() - t0, letters: items.length };
}

/** things a picture doesn't show: every sign there, the same twice, nothing broken */
export function check(): string[] {
  const out: string[] = [];
  const all = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,\'’"“”!?-–—&():;/éèêëáàâäãåçíìîïñóòôöõøúùûüýßœæÉÈÊËÁÀÂÄÃÅÇÍÌÎÏÑÓÒÔÖÕØÚÙÛÜÝŒÆ'];
  const style = styleOf(false, 'gouache');
  for (const id of HANDS)
    for (const weight of [0, 0.5, 1])
      for (const wide of [0.6, 1, 1.5]) {
        const hand = { ...usualHand(id), case: 'as-is' as const, paint: 'p', weight, wide };
        const a = glyphsFor(hand, style);
        for (const ch of all)
          for (const look of [0, 1, 2]) {
            const g = a.glyph(ch, look);
            if (!g || !g.shapes.length || !(g.wide > 0)) out.push(`${id} w${weight} ${wide}: ${ch} ${look}: ${g ? `wide ${g.wide}` : 'nothing'}`);
            else if (g.shapes.some((s) => /NaN|Infinity/.test(s.d))) out.push(`${id}: ${ch} is broken`);
          }
        for (const ch of ['日', 'ж', '@', '😀']) if (a.glyph(ch, 0)) out.push(`${id}: ${ch} should be nothing`);
      }
  return out;
}
