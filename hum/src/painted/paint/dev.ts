/**
 * Dev page for the painter: paint.html?sheet=<name>&px=1&paper=cold. `window.done` turns true when the sheet is up.
 * Sheets are in sheets.ts. ?drawn=0.4 shows it part way through being painted, ?show=info the info picture.
 * ?check runs check.ts instead and prints what it found.
 */
import * as THREE from 'three';
import type { Style } from '../format';
import { Painter, type Painted } from './index';
import { SHEETS, type Card } from './sheets';

THREE.ColorManagement.enabled = false;
const q = new URLSearchParams(location.search);
const sheet = SHEETS[q.get('sheet') ?? 'swatches'];
const px = Number(q.get('px') ?? 1);
const zoom = Number(q.get('zoom') ?? px);
const drawn = Number(q.get('drawn') ?? 1);
const only = q.get('only');
const log: string[] = [];

const VERT = /* glsl */ `
uniform vec4 uAt, uPage; varying vec2 vUv; varying vec2 vPage;
void main() { vUv = position.xy; vPage = uAt.xy + position.xy * uAt.zw; vec2 n = (vPage - uPage.xy) / uPage.zw * 2.0 - 1.0; gl_Position = vec4(n.x, -n.y, 0.0, 1.0); }
`;

async function main() {
  const board = document.getElementById('board')!;
  const cards: Card[] = sheet.cards(q).filter((c) => !only || c.name.includes(only));
  const cols = Number(q.get('cols') ?? sheet.cols);
  const [cw, ch] = sheet.size;
  const rows = Math.ceil(cards.length / cols);
  const W = Math.round(cw * zoom);
  const H = Math.round(ch * zoom);
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);
  renderer.setSize(W * cols, H * rows, false);
  renderer.autoClear = false;
  renderer.debug.onShaderError = (gl, _p, vs, fs) => log.push(`shader: ${gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs)}`);
  board.append(canvas);
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 2, 1, 2, 3, 1]);
  let painters: { style: Style; painter: Painter }[] = [];
  let total = 0;
  let readied = 0;
  let count = 0;
  let bytes = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    let p = painters.find((x) => x.style === c.style)?.painter;
    if (!p) {
      p = new Painter(renderer, c.style);
      const t = performance.now();
      if (!q.has('cold')) await p.ready();
      readied += performance.now() - t;
      painters.push({ style: c.style, painter: p });
    }
    const x = (i % cols) * W;
    const y = Math.floor(i / cols) * H;
    renderer.setViewport(x, (rows - 1) * H - y, W, H);
    renderer.setScissor(x, (rows - 1) * H - y, W, H);
    renderer.setScissorTest(true);
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const page = new THREE.Vector4(-cw / 2, -ch / 2, cw, ch);
    const mat = (frag: string, u: Record<string, unknown>) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERT.replaceAll('varying', 'out'),
        fragmentShader: `precision highp float; in vec2 vUv; in vec2 vPage; uniform sampler2D uPaper, uC, uI; uniform vec3 uPap; uniform float uT, uInfo; out vec4 o;\n${p!.glsl}\n${frag}`,
        uniforms: Object.fromEntries(Object.entries({ uPaper: p!.paper, uPage: page, uPap: new THREE.Color(c.style.paper.colour), ...u }).map(([k, value]) => [k, { value }])),
        depthTest: false,
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
    const put = (m: THREE.ShaderMaterial) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      scene.clear();
      scene.add(mesh);
      renderer.render(scene, cam);
      m.dispose();
    };
    put(mat('void main() { o = vec4(uPap * (1.0 + (paper(vPage) - 0.5) * 0.16 + (paperFibre(vPage) - 0.4) * 0.03), 1.0); }', { uAt: page }));
    let ms = 0;
    for (const it of c.items) {
      gl.finish();
      const t0 = performance.now();
      let r: Painted;
      try {
        const steps = p.paintSteps(it.shapes, c.light, { px, seed: it.seed ?? 1, colour: it.colour });
        for (;;) {
          const a = performance.now();
          const n = steps.next();
          const cpu = performance.now() - a;
          if (q.has('steps')) {
            gl.finish();
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
            const all = performance.now() - a;
            count++;
            if (all > 9) log.push(`${c.name}: a step of ${all.toFixed(0)} ms (${cpu.toFixed(0)} of it before the GPU)`);
          }
          if (n.done) {
            r = n.value;
            break;
          }
        }
      } catch (e) {
        log.push(`${c.name}: ${(e as Error).stack}`);
        continue;
      }
      const b = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
      ms += performance.now() - t0;
      bytes += r.bytes;
      put(mat('void main() { o = uInfo > 0.5 ? vec4(texture(uI, vUv).rgb, 1.0) * step(0.02, texture(uC, vUv).a) : uT < 1.0 ? drawnOn(uC, uI, vUv, uT) : texture(uC, vUv); }', { uAt: new THREE.Vector4(...r.box), uC: r.colour, uI: r.info, uT: drawn, uInfo: q.get('show') === 'info' ? 1 : 0 }));
      r.dispose();
    }
    total += ms;
    const s = document.createElement('span');
    s.textContent = `${c.name} · ${ms.toFixed(0)}ms`;
    s.style.left = `${x + 4}px`;
    s.style.top = `${y + 4}px`;
    if (!q.has('bare')) board.append(s);
  }
  for (const { painter } of painters) painter.dispose();
  painters = [];
  log.unshift(`${cards.length} cards, ${total.toFixed(0)} ms (getting ready ${readied.toFixed(0)}), ${(bytes / 1e6).toFixed(1)} MB${count ? `, ${count} steps` : ''}; left ${renderer.info.memory.textures} textures, ${renderer.info.memory.geometries} geometries`);
}

(q.has('check') ? import('./check').then((m) => m.check(log)) : main())
  .catch((e) => log.push(String((e as Error).stack ?? e)))
  .finally(() => {
    document.getElementById('out')!.textContent = log.join('\n');
    (window as unknown as { log: string[]; done: boolean }).log = log;
    (window as unknown as { done: boolean }).done = true;
  });
