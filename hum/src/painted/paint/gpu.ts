/** The painter's bench: its shaders, its scratch canvases, and one way to draw into them that puts the renderer back as it was. */
import * as THREE from 'three';
import { createNoiseTexture } from '../../core/noise';
import { QUAD_VERT, RIBBON_VERT } from './glsl';
import { CLIP_FRAG, FILL_FRAG, LAY_FRAG, LAY_INFO_FRAG, OUT_FRAG, PAPER_FRAG, SOFTEN_FRAG, STROKE_FRAG } from './shaders';
import type { Ribbons } from './strokes';

export type Blend = 'write' | 'over' | 'add' | 'multiply' | 'under' | 'cut' | 'info' | 'least';
type Program = 'soften' | 'fill' | 'stroke' | 'lay' | 'info' | 'clip' | 'out' | 'paper';

const FRAG: Record<Program, string> = {
  soften: SOFTEN_FRAG,
  fill: FILL_FRAG,
  stroke: STROKE_FRAG,
  lay: LAY_FRAG,
  info: LAY_INFO_FRAG,
  clip: CLIP_FRAG,
  out: OUT_FRAG,
  paper: PAPER_FRAG,
};

const { AddEquation, MinEquation, ZeroFactor: Z, OneFactor: O, SrcColorFactor, SrcAlphaFactor, OneMinusSrcAlphaFactor, OneMinusDstAlphaFactor } = THREE;
/** equation, source, target, then the same for alpha */
const BLENDS: Record<Exclude<Blend, 'write'>, [THREE.BlendingEquation, THREE.BlendingSrcFactor, THREE.BlendingDstFactor, THREE.BlendingEquation, THREE.BlendingSrcFactor, THREE.BlendingDstFactor]> = {
  over: [AddEquation, O, OneMinusSrcAlphaFactor, AddEquation, O, OneMinusSrcAlphaFactor],
  add: [AddEquation, O, O, AddEquation, O, O],
  multiply: [AddEquation, Z, SrcColorFactor, AddEquation, Z, O],
  under: [AddEquation, OneMinusDstAlphaFactor, O, AddEquation, OneMinusDstAlphaFactor, O],
  cut: [AddEquation, Z, OneMinusSrcAlphaFactor, AddEquation, Z, OneMinusSrcAlphaFactor],
  info: [AddEquation, SrcAlphaFactor, OneMinusSrcAlphaFactor, AddEquation, Z, O],
  least: [AddEquation, Z, O, MinEquation, O, O],
};

const START: Record<string, () => unknown> = {
  float: () => 0,
  int: () => 0,
  vec2: () => new THREE.Vector2(),
  vec3: () => new THREE.Vector3(),
  vec4: () => new THREE.Vector4(),
};

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Bench {
  readonly u: Record<string, THREE.IUniform> = {};
  readonly noise = createNoiseTexture();
  readonly most: number;
  /** half floats where the machine can paint into them */
  readonly deep: THREE.TextureDataType;
  private readonly gl: THREE.WebGLRenderer;
  private readonly mats = new Map<string, THREE.RawShaderMaterial>();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mesh: THREE.Mesh;
  private readonly quad: THREE.BufferGeometry;
  private readonly ribbon = new THREE.BufferGeometry();
  private held: { target: THREE.WebGLRenderTarget | null; face: number; mip: number; auto: boolean; colour: THREE.Color; alpha: number; xr: boolean } | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.gl = renderer;
    this.most = Math.min(renderer.capabilities.maxTextureSize, 4096);
    const ext = renderer.extensions;
    this.deep = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.quad = new THREE.BufferGeometry();
    this.quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
    this.quad.setIndex([0, 1, 2, 2, 1, 3]);
    // two numbers a corner: three would work out nonsense for the bounds, and nobody asks
    this.quad.boundingSphere = new THREE.Sphere();
    this.ribbon.boundingSphere = new THREE.Sphere();
    this.mesh = new THREE.Mesh(this.quad);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.mesh);
    // three notes which uniforms a shader has the first time it is used, so every one must exist by then
    for (const code of [QUAD_VERT, RIBBON_VERT, ...Object.values(FRAG)])
      for (const [, type, names] of code.matchAll(/uniform (\w+) ([^;]+);/g))
        for (const name of names.split(',')) this.u[name.trim()] ??= { value: START[type]?.() ?? null };
    this.u.uNoise.value = this.noise;
  }

  set(values: Record<string, unknown>): void {
    for (const k in values) {
      const held = this.u[k];
      if (held) held.value = values[k];
      else this.u[k] = { value: values[k] };
    }
  }

  /** `kind`: which material the fill and stroke shaders are built for. Each is compiled alone, and only if it is used */
  private material(p: Program, blend: Blend, kind = -1): THREE.RawShaderMaterial {
    const key = `${p}${kind < 0 ? '' : kind}:${blend}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.RawShaderMaterial({
        name: `painter ${key}`,
        glslVersion: THREE.GLSL3,
        vertexShader: p === 'stroke' ? RIBBON_VERT : QUAD_VERT,
        fragmentShader: kind < 0 ? FRAG[p] : `#define ${p === 'fill' ? 'KIND' : 'MEDIA'} ${kind}\n${FRAG[p]}`,
        // one set of uniforms for the whole bench: each shader takes what it knows
        uniforms: this.u,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        transparent: false,
        blending: THREE.NoBlending,
      });
      if (blend !== 'write') {
        const b = BLENDS[blend];
        m.blending = THREE.CustomBlending;
        [m.blendEquation, m.blendSrc, m.blendDst, m.blendEquationAlpha, m.blendSrcAlpha, m.blendDstAlpha] = b;
        m.premultipliedAlpha = true;
      }
      this.mats.set(key, m);
    }
    return m;
  }

  target(w: number, h: number, o: { type?: THREE.TextureDataType; count?: number; mips?: boolean } = {}): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: o.type ?? THREE.UnsignedByteType,
      count: o.count ?? 1,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: !!o.mips,
      minFilter: o.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    });
  }

  /** remember what the renderer was doing */
  begin(): void {
    const r = this.gl;
    const colour = new THREE.Color();
    r.getClearColor(colour);
    this.held = { target: r.getRenderTarget(), face: r.getActiveCubeFace(), mip: r.getActiveMipmapLevel(), auto: r.autoClear, colour, alpha: r.getClearAlpha(), xr: r.xr.enabled };
    r.autoClear = false;
    r.xr.enabled = false;
  }
  end(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const r = this.gl;
    r.autoClear = h.auto;
    r.xr.enabled = h.xr;
    r.setClearColor(h.colour, h.alpha);
    r.setRenderTarget(h.target, h.face, h.mip);
  }

  private aim(t: THREE.WebGLRenderTarget, at: Region | null, only: Region | null): void {
    const v = at ?? { x: 0, y: 0, w: t.width, h: t.height };
    const s = only ?? v;
    t.viewport.set(v.x, v.y, v.w, v.h);
    t.scissor.set(s.x, s.y, s.w, s.h);
    t.scissorTest = true;
    this.gl.setRenderTarget(t);
  }

  clear(t: THREE.WebGLRenderTarget, at: Region | null = null, alpha = 0): void {
    this.aim(t, at, null);
    this.gl.setClearColor(0x000000, alpha);
    this.gl.clear(true, false, false);
  }

  /** `at`: the part of the target that is the view; `only`: the part that may change */
  draw(p: Program, blend: Blend, t: THREE.WebGLRenderTarget, at: Region | null = null, only: Region | null = null, geometry: THREE.BufferGeometry = this.quad, kind = -1): void {
    this.aim(t, at, only);
    const m = this.material(p, blend, kind);
    m.uniformsNeedUpdate = true;
    this.mesh.material = m;
    this.mesh.geometry = geometry;
    this.gl.render(this.scene, this.camera);
  }

  fill(kind: number, t: THREE.WebGLRenderTarget, at: Region, only: Region): void {
    this.draw('fill', 'write', t, at, only, this.quad, kind);
  }

  /** compile ahead, off to the side where the machine can: [program, blend, kind] */
  async ready(list: [Program, Blend, number?][]): Promise<void> {
    const room = new THREE.Scene();
    for (const [p, blend, kind] of list) {
      const m = new THREE.Mesh(p === 'stroke' ? this.ribbon : this.quad, this.material(p, blend, kind));
      m.frustumCulled = false;
      room.add(m);
    }
    await this.gl.compileAsync(room, this.camera);
  }

  /** ribbons, a share of them at a time (`part` of `parts`) */
  strokes(media: number, r: Ribbons, blend: Blend, t: THREE.WebGLRenderTarget, at: Region, part = 0, parts = 1): void {
    if (!r.count) return;
    const g = this.ribbon;
    if (part === 0) {
      const buf = new THREE.InterleavedBuffer(r.data.subarray(0, r.corners * 12), 12);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 2, 0));
      g.setAttribute('aRun', new THREE.InterleavedBufferAttribute(buf, 2, 2));
      g.setAttribute('aHand', new THREE.InterleavedBufferAttribute(buf, 4, 4));
      g.setAttribute('aPaint', new THREE.InterleavedBufferAttribute(buf, 4, 8));
      g.setIndex(new THREE.BufferAttribute(r.index.subarray(0, r.count), 1));
    }
    const step = Math.ceil(r.count / 3 / parts) * 3;
    g.setDrawRange(part * step, Math.max(0, Math.min(step, r.count - part * step)));
    this.draw('stroke', blend, t, at, null, g, media);
    // the buffers are this drawing's alone
    if (part === parts - 1) g.dispose();
  }

  dispose(): void {
    for (const m of this.mats.values()) m.dispose();
    this.mats.clear();
    this.quad.dispose();
    this.ribbon.dispose();
    this.noise.dispose();
  }
}
