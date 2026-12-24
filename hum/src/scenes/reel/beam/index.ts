/**
 * Projection: a dark room, a projector, and a wall that has come apart. White blocks hang all along the
 * beam and each catches its own piece of the clip, sized so that from the lens the picture is whole, and
 * from anywhere else it is in pieces, with coloured light streaming between them through the dust.
 *
 * Story: the lamp strikes. The camera moves among the pieces; as the song builds they spread further along
 * the beam while it comes round to the one place where the picture closes up. On the drop they fly
 * together into a wall, in relief, and that is how it stays: the picture is whole from everywhere now, more
 * of the person's clips open on the walls round it, and the blocks of the wall are struck out by the kick.
 * In quiet parts after that it loosens a little. At the end the side pictures go, then the lamp.
 *
 * Every piece keeps to its own ray from the lens and grows with its distance from it, so nothing in the
 * room can cover a piece of the picture as the projector sees it.
 *
 * Palette roles: muted = the plaster and concrete, bg = the dark at the far end of the room.
 */
import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../../../core/glsl';
import { createFullscreenQuad } from '../../../core/sceneHelpers';
import type { FrameContext, ParamDef, PrepareContext, SceneDef, SceneInstance, TrackAnalysis } from '../../../core/types';
import { num } from '../../../core/uniforms';
import { quality } from '../../../render/quality';
import { Coverage, takesFor, type Pose, type Setup } from '../../three/coverage';
import { Lens, sceneTarget } from '../lens';
import { Reel, SLOTS } from '../reel';
import { SongReader, clamp01, dice, lastBefore, mix, smooth, type SongNow } from '../song';
import { blockGeometry, cutWall, pictureSize, type Block } from './parts';
import { AIR_FRAG, BLOCK_FRAG, BLOCK_VERT, DEPTH_FRAG, DEPTH_VERT, DUST_FRAG, DUST_VERT, GLASS_FRAG, GLASS_VERT, HUNG_FRAG, HUNG_VERT, PICS, ROOM_FRAG, ROOM_VERT } from './shaders';

type Cam =
  | 'az' // round from straight in front of the picture (radians)
  | 'axis' // 0 there .. 1 at the projector's own lens, where the picture is whole
  | 'dist' // how far off, 1: as far as the projector
  | 'fill' // how much of the frame the picture takes
  | 'cover' // 0 fits all of it in .. 1 fills the frame with it
  | 'h' // the camera's height (m)
  | 'up' // 0 at that height .. 1 level with the middle of the picture
  | 'ahead' // what it looks at: 0 where the picture belongs .. 1 the projector
  | 'tilt' // 0 uprights stay upright .. 1 looks up at it
  | 'sx'
  | 'sy'
  | 'roll'
  | 'open' // how shallow the focus is
  | 'back'; // 1: from behind the blocks, looking back into the lamp

const base: Pose<Cam> = { az: 0, axis: 0, dist: 1, fill: 0.6, cover: 0, h: 1.4, up: 0, ahead: 0, tilt: 0, sx: 0, sy: 0.1, roll: 0, open: 0, back: 0 };

/** while the wall is in pieces */
const APART: Setup<Cam>[] = [
  {
    // from the side: the beam all the way across, the pieces hanging in it
    id: 'across',
    size: 1,
    serves: { hush: 3, reveal: 3, aftermath: 2, float: 2, drift: 1 },
    from: { ...base, az: 0.95, dist: 0.86, fill: 0.5, h: 1.2, ahead: 0.45, sy: 0.08 },
    to: { az: 0.8, h: 1.5, fill: 0.58, ahead: 0.32 },
  },
  {
    // just beside the lens: nearly a picture
    id: 'beside',
    size: 3,
    serves: { ache: 2, drift: 3, reveal: 2, glow: 2, hush: 1 },
    from: { ...base, az: 0.34, dist: 0.8, fill: 0.86, up: 0.85, ahead: 0.08, sy: 0 },
    to: { az: 0.14 },
  },
  {
    // in among them
    id: 'among',
    size: 5,
    serves: { ache: 3, rush: 3, drift: 2, fury: 1 },
    from: { ...base, az: -0.62, dist: 0.62, fill: 1.35, up: 0.8, ahead: 0.24, tilt: 1, sy: 0, open: 0.5 },
    to: { az: -0.4, ahead: 0.16 },
  },
  {
    // from the far wall, beside the beam, looking back toward the lamp: the pieces dark against their own light
    id: 'lamp',
    size: 2,
    serves: { float: 3, glow: 3, hush: 2, ache: 1, rush: 2 },
    from: { ...base, back: 1, az: 0.96, fill: 0.62, h: 1.5, up: 0, ahead: 0.55, sy: 0.02 },
    to: { az: 0.8, h: 1.9 },
  },
  {
    // the lens on the floor
    id: 'floor',
    size: 2,
    serves: { hush: 2, float: 2, aftermath: 3, glow: 1, rush: 1 },
    from: { ...base, az: -0.4, dist: 0.95, fill: 0.58, h: 0.28, ahead: 0.12, sy: 0.34 },
    to: { az: -0.28 },
  },
  {
    // round to the one place where it closes up
    id: 'round',
    size: 3,
    move: 'creep',
    serves: { lift: 3, held: 3 },
    from: { ...base, az: 0.86, dist: 0.85, fill: 0.76, up: 0.3, ahead: 0.14, sy: 0.05 },
    to: { az: 0, axis: 1, dist: 1, fill: 1.0, up: 1, ahead: 0, sy: 0 },
  },
];

/** once it is a wall */
const WHOLE: Setup<Cam>[] = [
  {
    // the drop: they fly together
    id: 'close-up',
    size: 1,
    move: 'settle',
    serves: { release: 3, fury: 1 },
    from: { ...base, az: 0.62, dist: 0.98, fill: 0.82, h: 0.8, tilt: 0.2, sy: 0.12, roll: -0.03 },
    to: { az: 0.36, fill: 0.62, roll: 0 },
  },
  {
    // the whole room, a picture on every side
    id: 'room',
    size: 1,
    serves: { glow: 3, aftermath: 3, reveal: 2, float: 2, hush: 2, release: 1 },
    from: { ...base, az: -0.04, dist: 0.98, fill: 0.42, h: 1.3, sy: 0.12 },
    to: { az: 0.04, fill: 0.46 },
  },
  {
    // the picture itself
    id: 'picture',
    size: 4,
    serves: { ache: 3, rush: 2, drift: 3, reveal: 2, float: 2 },
    from: { ...base, az: -0.2, dist: 0.8, fill: 1.1, cover: 1, up: 1, tilt: 1, sy: 0 },
    to: { az: -0.06, fill: 1.18 },
  },
  {
    // along the wall, its blocks standing out toward us
    id: 'relief',
    size: 5,
    serves: { fury: 3, rush: 3, ache: 1 },
    from: { ...base, az: 1.12, dist: 0.56, fill: 1.5, cover: 0.5, up: 0.7, ahead: 0.02, tilt: 1, sy: 0, open: 0.4 },
    to: { az: 0.94, fill: 1.6 },
  },
  {
    id: 'shine',
    size: 2,
    serves: { float: 3, glow: 2, aftermath: 2, hush: 3, drift: 2 },
    from: { ...base, az: 0.26, dist: 0.95, fill: 0.56, h: 0.22, sy: 0.32 },
    to: { az: 0.12, fill: 0.6 },
  },
  {
    id: 'under',
    size: 3,
    serves: { fury: 3, rush: 2, release: 2, glow: 1 },
    from: { ...base, az: -0.6, dist: 0.66, fill: 0.86, h: 0.5, tilt: 0.9, sy: 0, sx: 0.08, roll: 0.06 },
    to: { az: -0.42, roll: 0.02, sx: 0 },
  },
  {
    id: 'in',
    size: 3,
    move: 'creep',
    serves: { lift: 3, held: 3 },
    from: { ...base, az: -0.5, dist: 0.95, fill: 0.55, h: 0.9, sy: 0.16 },
    to: { az: 0, fill: 1.04, cover: 1, up: 1, tilt: 1, sy: 0 },
  },
];

/** a tall frame: the picture runs from side to side and past it, more of it above and below */
const tallOf = (list: Setup<Cam>[]): Setup<Cam>[] =>
  list.map((s) => {
    const wide = (f: number) => (f >= 1 ? f : mix(f, 1.05, 0.62));
    return { ...s, from: { ...s.from, fill: wide(s.from.fill), az: s.from.az * 0.8, ahead: s.from.ahead * (s.from.back ? 1 : 0.6) }, to: { ...s.to, ...(s.to.fill ? { fill: wide(s.to.fill) } : {}), ...(s.to.az !== undefined ? { az: s.to.az * 0.8 } : {}), ...(s.to.ahead !== undefined ? { ahead: s.to.ahead * 0.6 } : {}) } };
  });

const params: ParamDef[] = [
  { id: 'smoke', label: 'Haze', group: 'Light', type: 'number', min: 0, max: 2, step: 0.01, default: 1, hint: 'How much of the beam you see in the air.' },
  { id: 'bounce', label: 'Light in the room', group: 'Light', type: 'number', min: 0, max: 2, step: 0.01, default: 1, hint: 'How strongly the picture lights the floor and walls.' },
  { id: 'apart', label: 'Pieces', group: 'Place', type: 'number', min: 0.2, max: 1, step: 0.01, default: 0.85, hint: 'How far apart the wall hangs before the drop.' },
  { id: 'glow', label: 'Glow', group: 'Light', type: 'number', min: 0, max: 1, step: 0.01, default: 0.35, hint: 'How far bright things glow.' },
  { id: 'punch', label: 'Kick', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'How far the kick strikes blocks out of the wall.' },
];

const PACE = 1;
const MOST = 72;
const DUST = 700;
const lin = (c: THREE.Color, out: THREE.Color) => out.setRGB(c.r ** 2.2, c.g ** 2.2, c.b ** 2.2);

export const beam: SceneDef = {
  id: 'reel-beam',
  name: 'Projection',
  description: 'Your clips thrown across a dark room onto a wall that hangs in pieces, and comes together on the drop.',
  category: 'photo',
  style: 'photo',
  tags: ['footage', 'video', 'photo', 'cinematic', 'dark', 'projection', 'sculptural', 'minimal', 'personal', '3d'],
  params,
  usesClips: true,
  ownPlace: true,
  prefersClean: true,
  create(init): SceneInstance {
    let width = init.width;
    let height = init.height;
    const reel = new Reel(init.renderer, 'reel-beam', (a: TrackAnalysis) => takesFor(a, APART, PACE).map((t) => t.start));
    const song = new SongReader();
    const setups = { wide: [APART, WHOLE], tall: [tallOf(APART), tallOf(WHOLE)] };
    const directed = { wide: setups.wide.map((s) => new Coverage(s, PACE)), tall: setups.tall.map((s) => new Coverage(s, PACE)) };

    const v4s = () => Array.from({ length: PICS }, () => new THREE.Vector4());
    const U = {
      ...reel.uniforms,
      uNoiseTex: { value: init.shared.noiseTex as THREE.Texture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uCam: { value: new THREE.Vector3() },
      uNight: { value: new THREE.Color() },
      uStone: { value: new THREE.Color() },
      uWarm: { value: new THREE.Color() },
      uCold: { value: new THREE.Color() },
      uAt: { value: v4s() },
      uU: { value: v4s() },
      uV: { value: v4s() },
      uCrop: { value: v4s() },
      uFrom: { value: v4s() },
      uEye: { value: new THREE.Vector3() },
      uPlane: { value: new THREE.Vector4() },
      uHalf: { value: new THREE.Vector2() },
      uLamp: { value: 1 },
      uWhole: { value: 0 },
      uHaze: { value: 0.3 },
      uClock: { value: 0 },
      uDust: { value: 1 },
      uSmoke: { value: 0.05 },
      uUnproject: { value: new THREE.Matrix4() },
      tDepth: { value: null as THREE.Texture | null },
      tMirror: { value: null as THREE.Texture | null },
      tScene: { value: null as THREE.Texture | null },
    };
    const mats: THREE.ShaderMaterial[] = [];
    const make = (vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}) => {
      const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, ...more });
      mats.push(m);
      return m;
    };
    const adds: THREE.ShaderMaterialParameters = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

    const scene = new THREE.Scene();
    const shade = new THREE.Scene(); // what the lens sees
    const geos: THREE.BufferGeometry[] = [];
    const put = (to: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.renderOrder = order;
      to.add(m);
      geos.push(geo);
      return m;
    };
    const many = (from: THREE.BufferGeometry, n: number, attrs: Record<string, number>) => {
      const g = new THREE.InstancedBufferGeometry();
      if (from.index) g.setIndex(from.index);
      for (const k of Object.keys(from.attributes)) g.setAttribute(k, from.attributes[k]);
      for (const [k, size] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
      return g;
    };
    const attr = (g: THREE.BufferGeometry, k: string) => g.attributes[k] as THREE.InstancedBufferAttribute;

    const blockGeo = many(blockGeometry(), MOST + 2, { aAt: 3, aSize: 3 });
    put(scene, blockGeo, make(BLOCK_VERT, BLOCK_FRAG, { side: THREE.DoubleSide }));
    put(shade, blockGeo, make(DEPTH_VERT, DEPTH_FRAG, { side: THREE.DoubleSide }));
    const room = put(scene, new THREE.BoxGeometry(1, 1, 1), make(ROOM_VERT, ROOM_FRAG, { side: THREE.BackSide }));
    const hungGeo = many(new THREE.PlaneGeometry(2, 2), PICS - 1, { aI: 1 });
    for (let i = 1; i < PICS; i++) attr(hungGeo, 'aI').setX(i - 1, i);
    put(scene, hungGeo, make(HUNG_VERT, HUNG_FRAG, { side: THREE.DoubleSide }), 1);
    const dustGeo = many(new THREE.PlaneGeometry(2, 2), DUST, { aDrop: 4 });
    for (let i = 0; i < DUST; i++) attr(dustGeo, 'aDrop').setXYZW(i, dice(i, 1), dice(i, 2), dice(i, 3), dice(i, 4));
    const dust = put(scene, dustGeo, make(DUST_VERT, DUST_FRAG, adds), 20);
    const glass = put(scene, new THREE.PlaneGeometry(2, 2), make(GLASS_VERT, GLASS_FRAG, adds), 21);

    const sceneRT = sceneTarget();
    const mirrorRT = sceneTarget(2);
    const airRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const depthRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    U.tDepth.value = depthRT.texture;
    U.tMirror.value = mirrorRT.texture;
    U.tScene.value = sceneRT.texture;
    const airQuad = createFullscreenQuad(make(FULLSCREEN_VERT, AIR_FRAG, { depthTest: false, depthWrite: false }));
    const lens = new Lens();
    const beyond = new THREE.Color(1.3, 0, 0);
    const clear = new THREE.Color();

    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 200);
    const mirrorCam = new THREE.PerspectiveCamera(35, 1, 0.05, 200);
    mirrorCam.matrixAutoUpdate = false;
    mirrorCam.matrixWorldAutoUpdate = false;
    const flip = new THREE.Matrix4().makeScale(1, -1, 1);

    /** the room, for a picture of this shape and a wide frame or a tall one; the picture belongs at z = 0 */
    const place = { w: 7, h: 4, y: 3, reach: 11, side: 8, top: 7, blocks: [] as Block[] };
    let placeKey = '';
    function build(aspect: number, tall: boolean) {
      const key = `${aspect.toFixed(3)}|${tall}`;
      if (key === placeKey) return;
      placeKey = key;
      const [w, h] = pictureSize(aspect, tall);
      Object.assign(place, { w, h, y: 0.75 + h / 2, reach: 11, side: w / 2 + (tall ? 2.4 : 4.4), top: tall ? 13 : Math.max(7.2, h + 2.4), blocks: cutWall(w, h, 5).slice(0, MOST) });
      room.scale.set(place.side * 2, place.top, place.reach + 6);
      room.position.set(0, place.top / 2, (place.reach + 6) / 2 - 1.1);
      room.updateMatrixWorld();
      U.uEye.value.set(0, place.y, place.reach);
      U.uPlane.value.set(0, place.y, 0, place.reach);
      U.uHalf.value.set(w / 2, h / 2);
      blockGeo.instanceCount = place.blocks.length + 2;
    }

    /** the other pictures: which wall each opens on */
    function hang(i: number, tall: boolean, shape: number, on: number, gain: number) {
      const at = U.uAt.value[i];
      const u = U.uU.value[i];
      const v = U.uV.value[i];
      const from = U.uFrom.value[i];
      const slot = reel.count > 1 ? 1 + ((i - 1) % Math.min(SLOTS - 1, reel.count - 1)) : 0;
      if (tall) {
        // one over the other above the big picture, and one on the floor before it
        if (i === 3) {
          const w = place.w * 0.92;
          const d = Math.min(4.6, w / shape);
          at.set(0, 0.012, 1.5 + d / 2, on);
          u.set(w / 2, 0, 0, slot);
          v.set(0, 0, -d / 2, gain);
          from.set(0, place.top - 0.4, 1.5 + d / 2, on);
        } else {
          const h = i === 1 ? place.w * 0.56 : place.w * 0.42;
          const y = i === 1 ? place.y + place.h / 2 + 0.4 + h / 2 : place.y + place.h / 2 + 0.8 + place.w * 0.56 + h / 2;
          at.set(0, y, -1.08, on);
          u.set(place.w / 2, 0, 0, slot);
          v.set(0, h / 2, 0, gain);
          from.set(0, place.y + 1, place.reach, on);
        }
      } else if (i < 3) {
        const s = i === 1 ? -1 : 1;
        const h = Math.min(place.top - 2, 4.1);
        const w = Math.min(7.4, h * shape);
        const z = 1.4 + w / 2;
        at.set(s * (place.side - 0.015), 1.1 + h / 2, z, on);
        u.set(0, 0, (s * w) / 2, slot);
        v.set(0, h / 2, 0, gain);
        from.set(-s * place.side * 0.5, place.top - 0.3, z, on);
      } else {
        at.set(0, -50, 0, 0);
        from.set(0, 0, 0, 0);
        return;
      }
      reel.crop(slot, u.length() ? Math.hypot(u.x, u.y, u.z) / Math.hypot(v.x, v.y, v.z) : 1, reel.count > 1 ? 1 : 1.7, U.uCrop.value[i], reel.count > 1 ? undefined : (reel.slots[0].cue?.x ?? 0.5) + (i === 2 ? 0.22 : -0.22));
    }

    /** how far apart the wall is just now (1: as far as it goes) */
    function apartness(s: SongNow, most: number) {
      if (!s.turns) return most * (s.until < 90 ? mix(0.72, 1, smooth(12, 0.5, s.until)) : 0.8);
      // together at once, a touch too far, and still
      const flying = s.since < 1.6 ? Math.exp(-s.since * 5.5) * Math.cos(s.since * 8.5) : 0;
      const loose = 0.24 * smooth(0.42, 0.18, s.level) * smooth(2, 7, s.since);
      const letGo = 0.7 * smooth(5.5, 0, s.left) ** 1.5;
      return most * Math.max(flying, loose, letGo, flying < 0 ? flying : 0);
    }

    function setBlocks(s: SongNow, most: number, punch: number) {
      const A = apartness(s, most);
      const at = attr(blockGeo, 'aAt');
      const size = attr(blockGeo, 'aSize');
      const kicks = s.a?.layers?.kick.length ? s.a.layers.kick : null;
      const k = kicks ? lastBefore(kicks, s.t) : Math.floor(s.t / s.beat);
      const ago = kicks ? (k < 0 ? 9 : s.t - kicks[k]) : s.t % s.beat;
      const hit = s.turns ? Math.min(1, ago / 0.05) * Math.exp(-Math.max(0, ago - 0.05) * 4.5) * punch * smooth(0.35, 0.75, s.level) * smooth(1.2, 2.4, s.since) : 0;
      const whole = 1 - clamp01(A * 3);
      U.uWhole.value = whole;
      // on the drop it lands flat, so the picture is seen whole; the relief comes up out of it after
      const relief = s.turns ? mix(0.12, 1, smooth(1.2, 4, s.since)) : 1;
      place.blocks.forEach((b, i) => {
        // each breathes on its ray while it hangs, and stands out of the wall by a hand or two once it is whole
        let near = A * (1 - b.s) + 0.012 * A * Math.sin(s.t * (0.35 + 0.3 * b.seed) + b.seed * 40);
        near += (whole * relief * (0.62 * b.out * b.out)) / place.reach;
        if (hit > 0.004 && dice(k, i, 3) < 0.3) near += (hit * (0.35 + 0.5 * dice(k, i, 4))) / place.reach;
        const m = 1 - near;
        const deep = mix(b.d, 0.5 + 0.6 * b.out, whole);
        const x = (b.x - 0.5) * place.w * m;
        const y = place.y + (b.y - 0.5) * place.h * m;
        // (a hair less than its share, so there is a dark joint between two of them)
        const gap = 0.012 * m;
        at.setXYZ(i, x, y, place.reach * (1 - m) - deep / 2);
        size.setXYZ(i, b.w * place.w * m - gap, b.h * place.h * m - gap, deep);
      });
      // the projector itself, on a pole from the ceiling
      const n = place.blocks.length;
      at.setXYZ(n, 0, place.y + 0.02, place.reach + 0.3);
      size.setXYZ(n, 0.4, 0.2, 0.5);
      at.setXYZ(n + 1, 0, (place.y + place.top) / 2, place.reach + 0.3);
      size.setXYZ(n + 1, 0.05, place.top - place.y, 0.05);
      at.needsUpdate = size.needsUpdate = true;
    }

    const aim = new THREE.Vector3();
    const from = new THREE.Vector3();
    /** where the camera stands for a pose, measured against the picture */
    function stand(c: Pose<Cam>, aspect: number, t: number) {
      const { w, h, y, reach, side } = place;
      const cue = reel.slots[0].cue;
      const fit = Math.max(w / aspect, h);
      const over = Math.min(w / aspect, h);
      let high = mix(fit, over, c.cover) / c.fill;
      let dist = c.dist * reach;
      if (c.back > 0.5) {
        aim.set(-w * 0.1, y, reach * c.ahead);
        from.set(Math.min(side - 0.5, c.az * w), c.h, -0.4);
        dist = from.distanceTo(aim);
        high = Math.max(h, w / aspect) / c.fill;
      } else {
        const roomX = Math.max(0, w / 2 - (high * aspect) / 2);
        const roomY = Math.max(0, h / 2 - high / 2);
        aim.set(Math.max(-roomX, Math.min(roomX, ((cue?.x ?? 0.5) - 0.5) * w)), y + Math.max(-roomY, Math.min(roomY, ((cue?.y ?? 0.5) - 0.5) * h)), 0);
        from.set(aim.x + Math.sin(c.az) * dist, mix(c.h, aim.y, c.up), Math.cos(c.az) * dist);
        // round to the lens itself (a hand's breadth before it)
        from.lerp(aim.clone().set(0, y, reach * 0.985), c.axis * c.axis * (3 - 2 * c.axis));
        aim.z = c.ahead * reach;
        aim.x *= 1 - c.ahead;
        from.x = Math.max(-side + 0.5, Math.min(side - 0.5, from.x));
        from.z = Math.max(0.6, from.z);
        dist = from.distanceTo(aim);
      }
      const hand = 0.0018 * dist * (1 - c.axis);
      from.x += hand * (Math.sin(t * 0.53) + 0.6 * Math.sin(t * 1.13 + 1));
      from.y = Math.max(0.12, from.y + hand * 0.5 * Math.sin(t * 0.71 + 2));
      camera.position.copy(from);
      camera.fov = Math.min(78, (Math.atan(high / 2 / dist) * 360) / Math.PI);
    }

    const p3 = new THREE.Vector3();
    function update(f: FrameContext) {
      const tall = f.aspect < 0.95;
      const s = song.at(f);
      const p = f.params;
      reel.show(f, s.since < 0.1);
      const big = reel.slots[0];
      build(big.pic ? big.aspect : 16 / 9, tall);
      const punch = num(p, 'punch', 0.6);
      const bounce = num(p, 'bounce', 1);
      const since = s.turns ? s.since : 99;

      /* the lamp: it strikes, catches, and at the end is switched off */
      let lamp = 1;
      if (s.a && s.t < 1.6) lamp = s.t < 0.25 ? 0 : s.t < 0.4 ? 0.35 : s.t < 0.62 ? 0.05 : smooth(0.62, 1.5, s.t);
      if (s.left < 1.5) lamp *= smooth(0.25, 1.1, s.left);
      if (s.until < s.beat * 0.5) lamp *= 0.02;
      lamp *= 1 + 0.45 * Math.exp(-since * 4) + 0.1 * s.kick * punch * smooth(0.3, 0.75, s.level);
      U.uLamp.value = lamp;
      const turnLen = Math.max(1, (reel.turn?.end ?? 8) - (reel.turn?.start ?? 0));
      const into = clamp01((s.t - (reel.turn?.start ?? s.t)) / turnLen);
      reel.crop(0, place.w / place.h, big.pic && !big.pic.clip ? 1.02 + 0.1 * into : 1, U.uCrop.value[0]);
      const A = num(p, 'apart', 0.85);
      setBlocks(s, A, punch);
      const whole = U.uWhole.value;
      // the picture as a lamp: in pieces its light starts nearer to us
      U.uAt.value[0].set(0, place.y, mix(2.4, 0.1, whole), lamp);
      U.uU.value[0].set(place.w / 2, 0, 0, 0);
      U.uV.value[0].set(0, place.h / 2, 0, 6 * bounce);

      /* the others, from the drop on */
      const shapes = [1.6, 1.6, 2.2];
      for (let i = 1; i < PICS; i++) {
        const slot = reel.count > 1 ? 1 + ((i - 1) % Math.min(SLOTS - 1, reel.count - 1)) : 0;
        let on = 0;
        if (s.turns) {
          on = smooth(0, 0.35, since - i * s.beat);
          if (s.turns > 1) on = 1;
          on *= mix(0.55, 0.85, smooth(0.2, 0.6, s.level));
          const out = 2.2 + (PICS - i) * 0.9;
          if (s.left < out) on *= smooth(out - 0.3, out, s.left);
          if (s.until < s.beat * 0.5) on = 0;
        }
        hang(i, tall, tall ? shapes[i - 1] : Math.max(0.62, Math.min(1.8, reel.slots[slot].aspect)), on, 3.4 * bounce);
      }

      /* the palette */
      const c = f.palette.c;
      lin(c.bg, U.uNight.value);
      const dark = U.uNight.value.r + U.uNight.value.g + U.uNight.value.b;
      if (dark > 0.03) U.uNight.value.multiplyScalar(0.03 / dark);
      lin(c.muted, U.uStone.value);
      // (plaster: only a breath of the palette in it)
      const sum = Math.max(0.02, U.uStone.value.r + U.uStone.value.g + U.uStone.value.b);
      U.uStone.value.multiplyScalar(2.1 / sum).lerp(WHITE, 0.6);
      U.uClock.value = s.t;
      U.uDust.value = 0.55 * num(p, 'smoke', 1);

      /* the camera */
      const now = directed[tall ? 'tall' : 'wide'][s.turns ? 1 : 0].at(f);
      const pose = now.pose;
      stand(pose, f.aspect, s.t);
      camera.aspect = f.aspect;
      camera.up.set(Math.sin(pose.roll), Math.cos(pose.roll), 0);
      camera.lookAt(aim.x, mix(camera.position.y, aim.y, pose.back > 0.5 ? 0 : pose.tilt), aim.z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // slid, not tipped, to put the picture where the shot wants it
      p3.copy(aim).project(camera);
      camera.projectionMatrix.elements[8] += p3.x - pose.sx;
      camera.projectionMatrix.elements[9] += p3.y - pose.sy;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      // at the lens itself the beam is all round us, and hides nothing
      const inIt = pose.back > 0.5 ? 0.6 : (1 - 0.85 * pose.axis) * mix(0.4, 1, smooth(0.15, 0.75, Math.abs(pose.az)));
      U.uSmoke.value = 0.2 * num(p, 'smoke', 1) * inIt * (1 + 0.4 * Math.exp(-since * 2));
      glass.visible = pose.back > 0.5 || camera.position.z < place.reach * 0.8;
      dust.visible = true;
      lens.set(camera.position.distanceTo(aim), pose.open, 0.3 * num(p, 'glow', 0.35) * (1 + 0.6 * Math.exp(-since * 2)));
    }

    return {
      render(f, out) {
        update(f);
        const r = f.renderer;
        const lite = quality.current().sceneScale < 1;
        const { width: W, height: H } = f;
        if (sceneRT.width !== W || sceneRT.height !== H) sceneRT.setSize(W, H);
        const half = (rt: THREE.WebGLRenderTarget, k: number) => {
          const w = Math.max(2, Math.round(W * k));
          const h = Math.max(2, Math.round(H * k));
          if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
        };
        half(mirrorRT, lite ? 0.35 : 0.5);
        half(airRT, lite ? 0.35 : 0.5);
        U.uRes.value.set(W, H);
        const auto = r.autoClear;
        r.autoClear = true;
        // what the projector's light reaches first
        r.getClearColor(clear);
        const alpha = r.getClearAlpha();
        r.setClearColor(beyond, 1);
        r.setRenderTarget(depthRT);
        r.render(shade, camera);
        r.setClearColor(clear, alpha);
        // the room upside down, for the floor
        mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
        mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        mirrorCam.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, flip);
        mirrorCam.matrixWorld.multiplyMatrices(flip, camera.matrixWorld);
        U.uCam.value.copy(camera.position);
        U.uCam.value.y *= -1;
        const roomMat = room.material as THREE.ShaderMaterial;
        const had = [dust.visible, glass.visible];
        room.visible = dust.visible = glass.visible = false;
        r.setRenderTarget(mirrorRT);
        r.render(scene, mirrorCam);
        room.visible = true;
        [dust.visible, glass.visible] = had;
        U.uCam.value.y *= -1;
        roomMat.side = THREE.BackSide;
        r.setRenderTarget(sceneRT);
        r.render(scene, camera);
        U.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
        airQuad.render(r, airRT);
        lens.render(r, sceneRT, out, airRT);
        r.autoClear = auto;
      },
      prepare(t: number, f: PrepareContext) {
        return reel.prepare(t, f, width, height);
      },
      resize(w: number, h: number) {
        width = w;
        height = h;
      },
      shown: () => reel.palette(),
      dispose() {
        reel.dispose();
        for (const g of geos) g.dispose();
        for (const m of mats) m.dispose();
        for (const rt of [sceneRT, mirrorRT, airRT, depthRT]) rt.dispose();
        airQuad.dispose();
        lens.dispose();
      },
    };
  },
};
const WHITE = new THREE.Color().setRGB(0.8, 0.8, 0.8);
