/**
 * Marble machine: every marble lands exactly on the music.
 *
 * Hum hears the whole song before it draws a frame, so the machine can do what nothing listening along
 * could: let a marble go half a second before the hit it is meant for. marbles/score.ts turns the song's
 * hits into the whole life of every marble; this file draws the machine at one moment of that score.
 *
 * What you see: two tall arches over a long plinth. Marbles climb the inside of the arches and hang under
 * the beams, then the beam lets go. Kicks are steel balls on a drum whose skin dips and rings; snares
 * land on a taut board that bends; hats are one bead running down a flight of small steps; the melody
 * hops along tuned bars placed by pitch, which light and sink; the bass is one big ball rolling on a
 * rail from stop to stop. Before a drop a row of marbles gathers under the beam, one over every bar and
 * a heavy one over the drum, and they are all let go together. Marbles that have played come back to
 * queue in a groove on the plinth's front edge, so the end of a song has a full groove and the start an
 * empty one, and the last marble bounces lower and lower and lies still on the drum.
 *
 * The files: marbles/layout.ts where the parts stand (a wide plan and a tall one), marbles/score.ts the
 * song as flights, marbles/live.ts the same for a microphone, marbles/parts.ts the shapes,
 * marbles/shaders.ts the light and the lens.
 *
 * Palette roles: bg = the room, fg = the drum's skin (white on a light palette), accent = the arches, bars
 * and hoops, accent2 = the first marble colour, muted = the plinth and the drum's shell.
 */
import * as THREE from 'three';
import { bool, num, str } from '../../core/uniforms';
import type { FrameContext, ParamDef, SceneDef, SceneInstance } from '../../core/types';
import { quality } from '../../render/quality';
import { isLightPalette, makeMaterial, syncMaterial } from '../three/common';
import { Coverage, type Setup } from '../three/coverage';
import { PLANS, type Plan, type V3 } from './marbles/layout';
import { bassAt, hash, lastBefore, marbleAt, press, rolled, writeScore, type Marble, type Score, type Strike } from './marbles/score';
import { LiveScore } from './marbles/live';
import { barGeometry, box, buildStill, rod, roomGeometry, skinGeometry, type Stuff } from './marbles/parts';
import { DEPTH_FRAG, DEPTH_VERT, FOCUS_FRAG, MARBLE_FRAG, MARBLE_VERT, MAX_NEAR, PART_FRAG, PART_VERT, PRINT_FRAG, ROOM_FRAG, SKIN_FRAG, SKIN_VERT, STREAK_FRAG, STREAK_VERT, STUDIO } from './marbles/shaders';
import { FULLSCREEN_VERT } from '../../core/glsl';
import { createFullscreenQuad } from '../../core/sceneHelpers';

/* ───────────────────────── settings ───────────────────────── */

const params: ParamDef[] = [
  {
    id: 'material',
    label: 'Made of',
    group: 'Look',
    type: 'select',
    default: 'brass',
    options: [
      { value: 'brass', label: 'Brass and wood' },
      { value: 'plaster', label: 'Plaster and glass' },
      { value: 'night', label: 'Glowing marbles' },
    ],
  },
  { id: 'shots', label: 'Directed camera', group: 'Motion', type: 'bool', default: true, hint: 'Cuts between camera angles with the song: close on the drum, riding with the melody, looking up at the marbles held for the drop' },
  { id: 'camera', label: 'Camera drift', group: 'Motion', type: 'number', min: 0, max: 1.5, step: 0.01, default: 1, hint: 'How far the camera wanders when it is not directed' },
  { id: 'give', label: 'Give', group: 'Motion', type: 'number', min: 0, max: 1.5, step: 0.01, default: 1, hint: 'How far the drum, the board and the bars dip when they are struck' },
  { id: 'light', label: 'Light from hits', group: 'Light', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.5, hint: 'How much the parts light up when a marble lands' },
  { id: 'lens', label: 'Soft focus', group: 'Light', type: 'number', min: 0, max: 1.5, step: 0.01, default: 1, hint: 'How quickly things blur in front of and behind the focus' },
  { id: 'trail', label: 'Motion blur', group: 'Light', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.7, hint: 'How long a trail a falling marble leaves' },
];

/* ───────────────────────── camera setups ───────────────────────── */

type Cam =
  | 'az' // round the machine from the front (radians)
  | 'el' // up from level (radians)
  | 'near' // how far away
  | 'fov'
  | 'x' // what it looks at
  | 'y'
  | 'z'
  | 'ride' // 0..1: how much it goes along with the melody's marble
  | 'open' // how shallow the focus is
  | 'roll';

const WIDE: Setup<Cam>[] = [
  {
    // the whole machine, a little from the left
    id: 'whole',
    size: 1,
    serves: { reveal: 3, drift: 3, aftermath: 2, glow: 2, hush: 2, float: 1 },
    from: { az: -0.3, el: 0.17, near: 22, fov: 25, x: 0, y: 2.75, z: 0, ride: 0, open: 0.5, roll: 0 },
    to: { az: -0.12, near: 20.8 },
  },
  {
    // close on the drum: the ball, the dent, the ring
    id: 'drum',
    size: 4,
    serves: { fury: 3, glow: 3, rush: 2, drift: 2, ache: 1 },
    from: { az: 0.5, el: 0.33, near: 8.4, fov: 30, x: 0.1, y: 1.75, z: 0, ride: 0, open: 1.3, roll: 0 },
    to: { az: 0.3, near: 7.4 },
  },
  {
    // along with the marble that plays the melody
    id: 'ride',
    size: 3,
    serves: { ache: 3, float: 3, drift: 2, hush: 3, rush: 2, glow: 1 },
    from: { az: -0.4, el: 0.13, near: 11.4, fov: 30, x: 0, y: 4.75, z: -1.6, ride: 0.72, open: 1.5, roll: 0 },
    to: { az: -0.2 },
  },
  {
    // under the beam, looking up at what is being held
    id: 'gather',
    size: 3,
    move: 'creep',
    serves: { held: 3, lift: 3 },
    from: { az: -0.5, el: 0.02, near: 13.5, fov: 34, x: -0.2, y: 3.7, z: -0.6, ride: 0, open: 0.7, roll: 0 },
    to: { az: -0.16, el: -0.03, near: 9.6, y: 4.55, x: 0 },
  },
  {
    // the drop: down on the plinth, right in front of the drum
    id: 'slam',
    size: 3,
    move: 'settle',
    serves: { release: 3, fury: 2 },
    from: { az: 0.13, el: 0.1, near: 6.9, fov: 52, x: 0, y: 2.05, z: 0, ride: 0, open: 0.8, roll: -0.03 },
    to: { near: 9.6, y: 2.75, az: 0.26, roll: 0 },
  },
  {
    // from above, the plan of the thing
    id: 'above',
    size: 2,
    serves: { fury: 3, rush: 3, float: 2, glow: 2 },
    from: { az: -0.4, el: 0.98, near: 17, fov: 30, x: 0, y: 1.7, z: -0.2, ride: 0, open: 0.8, roll: 0.05 },
    to: { az: -0.16, el: 0.9, roll: 0 },
  },
  {
    // the bead on the steps
    id: 'steps',
    size: 5,
    serves: { rush: 3, fury: 2 },
    from: { az: -0.62, el: 0.24, near: 6.6, fov: 28, x: -3.2, y: 1.95, z: 0, ride: 0, open: 1.5, roll: 0 },
    to: { x: -3.7, y: 1.75, az: -0.5 },
  },
  {
    // low along the groove where the played marbles queue, the drum behind
    id: 'groove',
    size: 4,
    serves: { aftermath: 3, hush: 1, reveal: 1 },
    from: { az: -0.74, el: 0.13, near: 9.8, fov: 30, x: -0.3, y: 1.1, z: 0.6, ride: 0, open: 1.2, roll: 0 },
    to: { az: -0.5, near: 8.8, x: 0 },
  },
];

const TALL: Setup<Cam>[] = [
  { ...WIDE[0], from: { ...WIDE[0].from, az: -0.26, el: 0.13, near: 24.8, fov: 30, y: 4.55 }, to: { az: -0.1, near: 23.6 } },
  { ...WIDE[1], from: { ...WIDE[1].from, near: 10.4, fov: 40, y: 2.6 }, to: { az: 0.3, near: 9.6 } },
  { ...WIDE[2], from: { ...WIDE[2].from, near: 9.6, fov: 42, y: 6.9 }, to: { az: -0.2 } },
  { ...WIDE[3], from: { ...WIDE[3].from, az: -0.44, near: 15.5, fov: 42, y: 6.2 }, to: { az: -0.18, el: -0.03, near: 10.8, y: 7.5 } },
  { ...WIDE[4], from: { ...WIDE[4].from, near: 7.4, fov: 62, y: 2.6 }, to: { near: 11, y: 4.1, az: 0.24, roll: 0 } },
  { ...WIDE[5], from: { ...WIDE[5].from, el: 0.72, near: 17, fov: 38, y: 3.2 }, to: { az: -0.1, el: 0.62, roll: 0 } },
  { ...WIDE[6], from: { ...WIDE[6].from, near: 8, fov: 40, x: -1.1, y: 4.1 }, to: { x: -1.35, y: 3.6, az: -0.42 } },
  { ...WIDE[7], from: { ...WIDE[7].from, near: 11.5, fov: 40, x: 0, y: 2.0 }, to: { az: -0.44, near: 10.4 } },
];

/* ───────────────────────── colour ───────────────────────── */

const lin = (c: THREE.Color, out: THREE.Color) => out.setRGB(Math.pow(c.r, 2.2), Math.pow(c.g, 2.2), Math.pow(c.b, 2.2));
const WHITE = new THREE.Color(1, 1, 1);
const MATERIALS = ['brass', 'plaster', 'night'] as const;
type Material = (typeof MATERIALS)[number];

/** what a marble is, as the shader knows it */
const METAL = 0;
const GLASS = 1;
const LAMP = 2;
const ENAMEL = 3;

/** how a part takes the light */
interface Finish {
  metal: number;
  rough: number;
  coat: number;
  grain: number;
}
const FINISH: Record<Material, Record<Stuff | 'bars' | 'steps' | 'board', Finish>> = {
  brass: {
    metal: { metal: 1, rough: 0.2, coat: 1, grain: 0 },
    wood: { metal: 0, rough: 0.3, coat: 0.75, grain: 1 },
    dark: { metal: 0, rough: 0.5, coat: 0.4, grain: 0 },
    body: { metal: 0, rough: 0.24, coat: 0.9, grain: 1 },
    bars: { metal: 1, rough: 0.26, coat: 1, grain: 0 },
    steps: { metal: 1, rough: 0.18, coat: 1, grain: 0 },
    board: { metal: 0, rough: 0.35, coat: 0.7, grain: 1 },
  },
  plaster: {
    metal: { metal: 0, rough: 0.75, coat: 0.12, grain: 2 },
    wood: { metal: 0, rough: 0.85, coat: 0.08, grain: 2 },
    dark: { metal: 0, rough: 0.7, coat: 0.2, grain: 0 },
    body: { metal: 0, rough: 0.8, coat: 0.1, grain: 2 },
    bars: { metal: 0, rough: 0.3, coat: 0.7, grain: 0 },
    steps: { metal: 0, rough: 0.3, coat: 0.7, grain: 0 },
    board: { metal: 0, rough: 0.6, coat: 0.3, grain: 2 },
  },
  night: {
    metal: { metal: 1, rough: 0.3, coat: 1, grain: 0 },
    wood: { metal: 0, rough: 0.16, coat: 1, grain: 0 },
    dark: { metal: 0, rough: 0.4, coat: 0.6, grain: 0 },
    body: { metal: 0, rough: 0.2, coat: 1, grain: 0 },
    bars: { metal: 0, rough: 0.12, coat: 1, grain: 0 },
    steps: { metal: 1, rough: 0.2, coat: 1, grain: 0 },
    board: { metal: 0, rough: 0.2, coat: 1, grain: 0 },
  },
};

const MAX_MARBLES = 112;
const MAX_STREAKS = 40;

export const marbles: SceneDef = {
  id: 'marbles',
  name: 'Marble Machine',
  description:
    'A kinetic sculpture that plays the song: marbles climb two tall arches, hang under the beam and are let go so that each one lands exactly on its hit. Kicks dent a drum, snares bend a board, hats run down a flight of steps, the melody hops along tuned bars. Marbles gather through a build and all fall together on the drop.',
  category: 'form',
  style: 'form',
  tags: ['playful', 'precise', 'rhythmic', 'cinematic', 'mechanical', 'elegant', 'warm', 'satisfying', 'driving', 'groovy'],
  handInks: 4,
  params,
  create(init): SceneInstance {
    const shared = init.shared;
    const scene = new THREE.Scene();
    const machine = new THREE.Group();
    scene.add(machine);
    const camera = new THREE.PerspectiveCamera(28, init.width / Math.max(1, init.height), 0.4, 160);
    const keyCam = new THREE.OrthographicCamera(-9, 9, 9, -9, 1, 41);
    keyCam.layers.set(1);

    /* ── what every shader shares ── */
    const near = Array.from({ length: MAX_NEAR }, () => new THREE.Vector4(0, -99, 0, 0.01));
    const nearTone = Array.from({ length: MAX_NEAR }, () => new THREE.Vector4());
    const U = {
      uM: { value: near },
      uMc: { value: nearTone },
      uMn: { value: 0 },
      uKeyDir: { value: new THREE.Vector3(-0.5, 0.86, 0.46).normalize() },
      uKey: { value: new THREE.Color() },
      uSky: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uRoom: { value: new THREE.Color() },
      uPanel: { value: new THREE.Color() },
      uPlinthLit: { value: new THREE.Color() },
      uPlinthBox: { value: new THREE.Vector4(6, -3, 3, 0.7) },
      uDrumBox: { value: new THREE.Vector4(0, 0, 1.5, 0.3) },
      uShadow: { value: null as THREE.Texture | null },
      uShadowMat: { value: new THREE.Matrix4() },
      uShadowTexel: { value: 1 / 2048 },
      uLamps: { value: 0 },
      uSpot: { value: 1 },
    };
    const mats: THREE.ShaderMaterial[] = [];
    // one full set of uniforms, shared by every material here, so it is only filled in once a frame
    const base = makeMaterial({ params, shared, vertex: PART_VERT, fragment: STUDIO + PART_FRAG, extra: U });
    mats.push(base);
    const partUniforms = () => ({
      uAlb: { value: new THREE.Color() },
      uHot: { value: new THREE.Color(0, 0, 0) },
      uMetal: { value: 0 },
      uRough: { value: 0.4 },
      uCoat: { value: 0.5 },
      uGrain: { value: 0 },
      uSeed: { value: 0 },
      uHotSpread: { value: 0 },
      uBend: { value: new THREE.Vector4(0, 1, 0, 0) },
    });
    type PartUniforms = ReturnType<typeof partUniforms>;
    const head = base.vertexShader.slice(0, base.vertexShader.length - PART_VERT.length);
    const make = (vertex: string, fragment: string, own: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) => {
      const m = new THREE.ShaderMaterial({ ...extra, uniforms: { ...base.uniforms, ...own }, vertexShader: head + vertex, fragmentShader: head + fragment });
      mats.push(m);
      return m;
    };
    const part = () => {
      const own = partUniforms();
      return { own, mat: make(PART_VERT, STUDIO + PART_FRAG, own, { side: THREE.DoubleSide }) };
    };
    const finish = (u: PartUniforms, f: Finish) => {
      u.uMetal.value = f.metal;
      u.uRough.value = f.rough;
      u.uCoat.value = f.coat;
      u.uGrain.value = f.grain;
    };

    /* ── the room ── */
    const roomOwn = { uAlb: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uGlow: { value: new THREE.Vector4(0, 4, 9, 0.5) }, uSun: { value: new THREE.Vector4(0, 5, 5, 0) }, uBend: { value: new THREE.Vector4(0, 1, 0, 0) } };
    const roomMat = make(PART_VERT, STUDIO + ROOM_FRAG, roomOwn, { side: THREE.DoubleSide });
    const room = new THREE.Mesh(roomGeometry(-1.12), roomMat);
    room.frustumCulled = false;
    scene.add(room);

    /* ── the marbles ── */
    const ball = new THREE.SphereGeometry(1, 40, 28);
    const ballGeo = new THREE.InstancedBufferGeometry();
    ballGeo.setIndex(ball.getIndex());
    ballGeo.setAttribute('position', ball.getAttribute('position'));
    const inst = (geo: THREE.InstancedBufferGeometry, name: string, n: number, size: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    const aAt = inst(ballGeo, 'aAt', MAX_MARBLES, 4);
    const aTurn = inst(ballGeo, 'aTurn', MAX_MARBLES, 4);
    const aTone = inst(ballGeo, 'aTone', MAX_MARBLES, 4);
    const ballMat = make(MARBLE_VERT, `#define SCRIM 0.08\n${STUDIO}${MARBLE_FRAG}`, {});
    const balls = new THREE.Mesh(ballGeo, ballMat);
    balls.frustumCulled = false;
    scene.add(balls);

    const streakGeo = new THREE.InstancedBufferGeometry();
    streakGeo.setIndex([0, 1, 3, 0, 3, 2]);
    streakGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    const aFrom = inst(streakGeo, 'aFrom', MAX_STREAKS, 4);
    const aTo = inst(streakGeo, 'aTo', MAX_STREAKS, 4);
    const aHue = inst(streakGeo, 'aHue', MAX_STREAKS, 3);
    // the colour mixes in, the depth kept in alpha stays as it was
    const streakMat = make(STREAK_VERT, STREAK_FRAG, {}, {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const streaks = new THREE.Mesh(streakGeo, streakMat);
    streaks.frustumCulled = false;
    streaks.renderOrder = 5;
    scene.add(streaks);

    /* ── the machine itself, built for the shape of the frame ── */
    interface Piece {
      mesh: THREE.Mesh;
      u: PartUniforms;
      at: V3;
    }
    interface Built {
      plan: Plan;
      still: Record<Stuff, PartUniforms>;
      skin: THREE.Mesh;
      skinU: { uHit: { value: THREE.Vector4[] }; uRing: { value: THREE.Vector4[] }; uSkinR: { value: number }; uMarks: { value: THREE.Vector4[] }; uAlb: { value: THREE.Color }; uLantern: { value: THREE.Color }; uCoat: { value: number }; uRough: { value: number } };
      board: Piece;
      steps: Piece[];
      bars: Piece[];
      stops: Piece[];
      free(): void;
    }
    let built: Built | null = null;

    function build(plan: Plan): Built {
      const meshes: THREE.Mesh[] = [];
      const made: THREE.ShaderMaterial[] = [];
      const add = (geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, casts = true) => {
        const m = new THREE.Mesh(geo, mat);
        m.frustumCulled = false;
        if (casts) m.layers.enable(1);
        machine.add(m);
        meshes.push(m);
        made.push(mat);
        return m;
      };
      const piece = (geo: THREE.BufferGeometry, at: V3, half: number, seed: number): Piece => {
        const { own, mat } = part();
        const mesh = add(geo, mat);
        mesh.position.set(...at);
        own.uBend.value.y = half;
        own.uSeed.value = seed;
        return { mesh, u: own, at };
      };
      const shapes = buildStill(plan);
      const still = {} as Record<Stuff, PartUniforms>;
      for (const k of Object.keys(shapes) as Stuff[]) {
        const { own, mat } = part();
        still[k] = own;
        add(shapes[k], mat);
      }
      const skinU: Built['skinU'] = {
        uHit: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
        uRing: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 99, 0, 0)) },
        uSkinR: { value: plan.drum.r },
        uMarks: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
        uAlb: { value: new THREE.Color() },
        uLantern: { value: new THREE.Color() },
        uCoat: { value: 0.35 },
        uRough: { value: 0.42 },
      };
      const skin = add(skinGeometry(plan.drum.r), make(SKIN_VERT, STUDIO + SKIN_FRAG, skinU as unknown as Record<string, THREE.IUniform>, { side: THREE.DoubleSide }));
      skin.position.set(plan.drum.x, plan.drum.y, plan.drum.z);
      const b = plan.board;
      const board = piece(box(b.w, b.h, b.d, 0.035, 0, -b.h / 2, 0), [b.x, b.y, b.z], b.w / 2, 3.1);
      const steps = plan.steps.at.map((p, i) => piece(box(plan.steps.w, 0.05, plan.steps.d, 0.02, 0, -0.025, 0), p, plan.steps.w / 2, i));
      const bars = plan.bars.at.map((p, i) => piece(barGeometry(plan.bars.w, plan.bars.h, plan.bars.len[i]), p, plan.bars.w / 2, i * 1.7));
      for (const x of bars) x.u.uHotSpread.value = plan.bars.w * 0.75;
      const { bass } = plan;
      const stops = [-1, 1].map((s) => piece(rod(bass.r * 0.8, 0.14, 0, 0, 0, 'x', 48), [s * (bass.half + bass.r + 0.07), bassY(plan), bass.z], 1, 9));
      return {
        plan,
        still,
        skin,
        skinU,
        board,
        steps,
        bars,
        stops,
        free() {
          for (const m of meshes) {
            machine.remove(m);
            m.geometry.dispose();
          }
          for (const m of made) {
            m.dispose();
            mats.splice(mats.indexOf(m), 1);
          }
        },
      };
    }
    /** the big ball sits down between its two rods */
    const bassY = (plan: Plan) => plan.bass.y + Math.sqrt((plan.bass.r + 0.03) ** 2 - (plan.bass.r * 0.5) ** 2);

    /* ── the key light's shadow, the picture before the lens, the lens ── */
    const depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, colorWrite: false });
    const mkShadow = (s: number) => {
      const rt = new THREE.WebGLRenderTarget(s, s, { depthBuffer: true });
      rt.depthTexture = new THREE.DepthTexture(s, s);
      rt.depthTexture.type = THREE.UnsignedIntType;
      return rt;
    };
    let shadowSize = 2048;
    let shadowRT = mkShadow(shadowSize);
    U.uShadow.value = shadowRT.depthTexture;
    const sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const focusRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const pass = (fragment: string, own: Record<string, THREE.IUniform>) => {
      const m = new THREE.ShaderMaterial({ uniforms: { ...base.uniforms, ...own }, vertexShader: FULLSCREEN_VERT, fragmentShader: head + fragment, depthTest: false, depthWrite: false });
      mats.push(m);
      return m;
    };
    const focus = pass(FOCUS_FRAG, { tScene: { value: sceneRT.texture }, uFocus: { value: 10 }, uOpen: { value: 1 }, uMaxBlur: { value: 8 } });
    const print = pass(PRINT_FRAG, { tFocus: { value: focusRT.texture }, uExpose: { value: 1 }, uFade: { value: 0.35 } });
    const focusQuad = createFullscreenQuad(focus);
    const printQuad = createFullscreenQuad(print);

    /* ── the song ── */
    const scores = new Map<boolean, { of: FrameContext['analysis']; score: Score }>();
    const live = new LiveScore();
    const scoreFor = (frame: FrameContext, plan: Plan): Score => {
      const a = frame.analysis;
      if (!a?.sections.length) return live.at(frame, plan);
      const had = scores.get(plan.tall);
      if (had?.of === a) return had.score;
      const score = writeScore(a, plan);
      scores.set(plan.tall, { of: a, score });
      return score;
    };

    const directed = { wide: new Coverage(WIDE), tall: new Coverage(TALL) };

    /* ── colours of the day ── */
    const pal = { bg: new THREE.Color(), fg: new THREE.Color(), accent: new THREE.Color(), accent2: new THREE.Color(), muted: new THREE.Color() };
    const heavyTone = new THREE.Vector4();
    const beadTone = new THREE.Vector4();
    const tones = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
    const hotCol = new THREE.Color();
    const setTone = (v: THREE.Vector4, c: THREE.Color, k: number, kind: number) => v.set(c.r * k, c.g * k, c.b * k, kind);
    const c1 = new THREE.Color();

    function dress(frame: FrameContext, b: Built, material: Material) {
      const p = frame.palette.c;
      lin(p.bg, pal.bg);
      lin(p.fg, pal.fg);
      lin(p.accent, pal.accent);
      lin(p.accent2, pal.accent2);
      lin(p.muted, pal.muted);
      const light = isLightPalette(frame.palette);
      const F = FINISH[material];
      for (const k of Object.keys(b.still) as Stuff[]) finish(b.still[k], F[k]);
      for (const x of b.bars) finish(x.u, F.bars);
      for (const x of b.steps) finish(x.u, F.steps);
      for (const x of b.stops) finish(x.u, F.dark);
      finish(b.board.u, F.board);

      const S = b.still;
      const dark = c1.copy(light ? pal.fg : pal.bg);
      if (material === 'brass') {
        S.metal.uAlb.value.copy(pal.accent);
        S.wood.uAlb.value.copy(pal.muted);
        S.body.uAlb.value.copy(pal.muted).multiplyScalar(0.85);
        S.dark.uAlb.value.copy(dark).multiplyScalar(0.6);
        b.board.u.uAlb.value.copy(pal.muted).lerp(pal.fg, 0.32);
        b.bars.forEach((x) => x.u.uAlb.value.copy(pal.accent).lerp(pal.fg, 0.16));
        b.steps.forEach((x) => x.u.uAlb.value.copy(pal.accent).lerp(pal.fg, 0.3));
        b.skinU.uAlb.value.copy(light ? WHITE : pal.fg).multiplyScalar(0.86);
        setTone(heavyTone, c1.setRGB(0.62, 0.63, 0.66), 1, METAL);
        setTone(beadTone, c1.copy(pal.accent).lerp(pal.fg, 0.45), 1, METAL);
        setTone(tones[0], pal.accent2, 1, ENAMEL);
        setTone(tones[1], c1.copy(pal.fg).multiplyScalar(0.8), 1, ENAMEL);
        setTone(tones[2], c1.copy(pal.accent2).multiplyScalar(0.28), 1, ENAMEL);
        setTone(tones[3], c1.copy(pal.accent), 1, METAL);
      } else if (material === 'plaster') {
        const wall = c1.copy(pal.bg).lerp(WHITE, 0.45);
        S.metal.uAlb.value.copy(wall);
        S.wood.uAlb.value.copy(pal.muted);
        S.body.uAlb.value.copy(wall).multiplyScalar(0.94);
        b.board.u.uAlb.value.copy(wall);
        b.skinU.uAlb.value.copy(WHITE).multiplyScalar(0.86);
        S.dark.uAlb.value.copy(light ? pal.fg : pal.bg).multiplyScalar(0.7);
        const n = b.bars.length;
        b.bars.forEach((x, i) => x.u.uAlb.value.copy(pal.accent).lerp(pal.accent2, i / (n - 1)).lerp(WHITE, 0.12));
        b.steps.forEach((x) => x.u.uAlb.value.copy(pal.accent2).lerp(WHITE, 0.1));
        setTone(heavyTone, pal.accent, 1, GLASS);
        setTone(beadTone, pal.accent2, 1, GLASS);
        setTone(tones[0], pal.accent2, 1, GLASS);
        setTone(tones[1], pal.accent, 1, GLASS);
        setTone(tones[2], c1.copy(pal.muted).lerp(pal.accent, 0.25), 1, GLASS);
        setTone(tones[3], c1.copy(pal.accent).lerp(pal.accent2, 0.5), 1, GLASS);
      } else {
        S.metal.uAlb.value.copy(pal.muted).lerp(pal.fg, 0.1);
        S.wood.uAlb.value.copy(pal.bg).lerp(pal.muted, 0.3);
        S.body.uAlb.value.copy(pal.bg).lerp(pal.muted, 0.35);
        S.dark.uAlb.value.copy(pal.bg).multiplyScalar(0.8);
        b.board.u.uAlb.value.copy(pal.muted).lerp(pal.bg, 0.3);
        b.bars.forEach((x) => x.u.uAlb.value.copy(pal.bg).lerp(pal.muted, 0.7));
        b.steps.forEach((x) => x.u.uAlb.value.copy(pal.muted));
        b.skinU.uAlb.value.copy(pal.fg).multiplyScalar(0.6);
        setTone(heavyTone, pal.accent, 1, LAMP);
        setTone(beadTone, pal.fg, 0.9, LAMP);
        setTone(tones[0], pal.accent2, 1, LAMP);
        setTone(tones[1], pal.accent, 1, LAMP);
        setTone(tones[2], c1.copy(pal.accent2).lerp(pal.fg, 0.4), 1, LAMP);
        setTone(tones[3], c1.copy(pal.accent).lerp(pal.accent2, 0.5), 1, LAMP);
      }

      /* the light in the room follows how big the song is, gently */
      const f = frame.feel;
      const big = Math.min(1, 0.35 + 0.65 * f.intensity) * (1 - 0.3 * f.tension);
      roomOwn.uAlb.value.copy(pal.bg);
      U.uRoom.value.copy(pal.bg);
      roomOwn.uSun.value.w = 0;
      if (material === 'brass') {
        U.uKey.value.setRGB(2.5, 2.3, 2.0).multiplyScalar(0.62 + 0.42 * big);
        U.uSky.value.copy(pal.bg).lerp(pal.fg, 0.2).multiplyScalar(1.1);
        U.uGround.value.copy(pal.muted).multiplyScalar(0.35);
        U.uPanel.value.setRGB(3.4, 3.15, 2.75).multiplyScalar(0.7 + 0.35 * big);
        U.uSpot.value = 1;
        U.uLamps.value = 0;
        roomOwn.uGlow.value.set(-1.5, b.plan.tall ? 6 : 4.4, b.plan.tall ? 8 : 9.5, 1.1 + 1.4 * big);
      } else if (material === 'plaster') {
        U.uKey.value.setRGB(1.0, 0.95, 0.86).multiplyScalar(0.98 + 0.16 * big);
        U.uSky.value.copy(pal.bg).lerp(WHITE, 0.3).multiplyScalar(0.5);
        U.uGround.value.copy(pal.bg).multiplyScalar(0.34);
        U.uPanel.value.setRGB(1.9, 1.88, 1.82);
        U.uSpot.value = 0.25;
        U.uLamps.value = 0;
        roomOwn.uGlow.value.set(0, 5, 14, 0.22);
        roomOwn.uSun.value.set(b.plan.tall ? 1.5 : 4.5, b.plan.tall ? 7.5 : 5.5, b.plan.tall ? 4.6 : 5.2, 0.34 + 0.12 * big);
      } else {
        U.uKey.value.copy(pal.fg).lerp(pal.accent2, 0.45).multiplyScalar(0.5);
        U.uSky.value.copy(pal.bg).lerp(pal.muted, 0.5).lerp(pal.accent2, 0.12).multiplyScalar(1.3);
        U.uGround.value.copy(pal.bg).multiplyScalar(0.6);
        U.uPanel.value.copy(pal.fg).lerp(pal.accent2, 0.5).multiplyScalar(0.85);
        U.uSpot.value = 1;
        U.uLamps.value = 4;
        roomOwn.uGlow.value.set(0, b.plan.tall ? 5.5 : 3.6, b.plan.tall ? 7 : 8.5, 1.6 + 2.4 * big);
      }
      U.uPlinthLit.value.copy(S.wood.uAlb.value).multiply(c1.copy(U.uKey.value).multiplyScalar(0.7).add(U.uSky.value));
      hotCol.copy(material === 'plaster' ? pal.accent2 : pal.accent);
      // deeper than the metal's own colour, as if it were heated
      if (material === 'brass') hotCol.setRGB(Math.pow(hotCol.r, 1.1) * 1.5, Math.pow(hotCol.g, 1.35) * 1.3, Math.pow(hotCol.b, 1.4));
      const lamp = num(frame.params, 'light', 0.5);
      b.skinU.uLantern.value.copy(hotCol).multiplyScalar(lamp * (material === 'night' ? 5 : material === 'brass' ? 1.5 : 1.1));
      b.skinU.uCoat.value = material === 'night' ? 0.8 : 0.3;
      b.skinU.uRough.value = material === 'night' ? 0.25 : 0.45;
      return lamp * (material === 'night' ? 2.4 : material === 'brass' ? 2.4 : 0.4);
    }

    /* ── reading strikes ── */
    /** how a struck part moves at time t: pressed while the marble is on it, then ringing */
    const sprung = (list: readonly Strike[], t: number, depth: number, pitch: number, die: number) => {
      let y = 0;
      const k = lastBefore(list, t);
      for (let i = k; i >= 0 && i > k - 3; i--) {
        const s = list[i];
        const age = t - s.t;
        if (age < s.hold) y += press(age / s.hold, s.vin, s.vout, s.hold);
        const a = age - s.hold * 0.3;
        if (a > 0) y -= depth * s.force * Math.exp(-a * die) * Math.sin(a * pitch);
      }
      return y;
    };
    /** the colour a struck part lights up in: heated brass, its own colour in plaster, the marble's at night */
    const lightOf = (x: Piece, m: Marble | undefined, material: Material) => {
      const c = x.u.uHot.value;
      if (material === 'plaster') c.copy(x.u.uAlb.value).lerp(WHITE, 0.12).multiplyScalar(4);
      else if (material === 'night' && m) {
        const t = m.body === 'heavy' ? heavyTone : m.body === 'bead' ? beadTone : tones[m.tone % 4];
        c.setRGB(t.x, t.y, t.z);
      } else c.copy(hotCol);
    };
    /** strikes of one bar or step, found once per score */
    const byIndex = new WeakMap<Strike[], { n: number; lists: Strike[][] }>();
    const listsOf = (all: Strike[], n: number) => {
      let had = byIndex.get(all);
      if (!had || had.n !== all.length || had.lists.length !== n) {
        const lists: Strike[][] = Array.from({ length: n }, () => []);
        for (const s of all) lists[s.index]?.push(s);
        byIndex.set(all, (had = { n: all.length, lists }));
      }
      return had.lists;
    };

    const P: V3 = [0, 0, 0];
    const Q: V3 = [0, 0, 0];
    const quat = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const axis = new THREE.Vector3();

    /** where the melody is, smoothed so the camera can go along with it */
    const melodyAt = (s: Score, t: number, out: V3) => {
      out[0] = out[1] = out[2] = 0;
      let sum = 0;
      for (let i = -6; i <= 6; i++) {
        const w = Math.exp(-(i * i) / 14);
        const u = t + 0.12 + i * 0.16;
        const list = s.strikes.bars;
        const k = Math.min(list.length - 1, lastBefore(list, u) + 1);
        const next = list[k];
        if (!next) continue;
        const m = s.marbles[next.marble];
        const x = m && u >= m.from && u < m.to ? marbleAt(m, u, s.gravity, Q) : next.p;
        out[0] += w * x[0];
        out[1] += w * x[1];
        out[2] += w * x[2];
        sum += w;
      }
      if (sum) for (let k = 0; k < 3; k++) out[k as 0 | 1 | 2] /= sum;
      else out[1] = s.plan.bars.at[0][1];
      return out;
    };

    function update(frame: FrameContext) {
      const portrait = frame.aspect < 0.95;
      const plan = portrait ? PLANS.tall : PLANS.wide;
      if (built?.plan !== plan) {
        built?.free();
        built = build(plan);
      }
      const b = built;
      const p = frame.params;
      const material = (MATERIALS as readonly string[]).includes(str(p, 'material', 'brass')) ? (str(p, 'material', 'brass') as Material) : 'brass';
      const hotK = dress(frame, b, material);
      const score = scoreFor(frame, plan);
      const t = frame.analysis?.sections.length ? frame.audio.time : frame.time;
      const g = score.gravity;
      const give = num(p, 'give', 1);

      U.uPlinthBox.value.set(plan.plinth.half, plan.plinth.back, plan.plinth.front, plan.plinth.thick);
      U.uDrumBox.value.set(plan.drum.x, plan.drum.z, plan.drum.r, 0.3);

      /* the drum */
      const drum = score.strikes.drum;
      const k = lastBefore(drum, t);
      for (let i = 0; i < 4; i++) {
        const s = drum[k - i];
        const hit = b.skinU.uHit.value[i];
        const ring = b.skinU.uRing.value[i];
        if (!s) {
          hit.set(0, 0, 0, 1);
          ring.set(0, 99, 0, 0);
          continue;
        }
        const age = t - s.t;
        const a = age - s.hold;
        hit.set(s.p[0] - plan.drum.x, s.p[2] - plan.drum.z, age < s.hold ? press(age / s.hold, s.vin, s.vout, s.hold) : 0, score.marbles[s.marble]?.r ?? 0.3);
        ring.set(a > 0 ? 0.075 * s.force * give * Math.exp(-a * 6.5) * Math.sin(a * 34) : 0, age, s.force * give, 0);
      }
      // the skin keeps a mark of its hardest strikes
      const marks = b.skinU.uMarks.value;
      let nMark = 0;
      const heavy = drum.length > 24 ? drum.length / 24 : 1;
      for (let i = 0; i < 24; i++) {
        const s = drum[Math.floor((i + 0.5) * heavy)];
        if (!s || s.t > t) break;
        const age = Math.min(1, (t - s.t) * 4);
        marks[nMark++].set(s.p[0] - plan.drum.x, s.p[2] - plan.drum.z, 0.13 * s.force * age, 0.16 + 0.1 * s.force);
      }
      for (; nMark < 24; nMark++) marks[nMark].set(0, 0, 0, 1);

      /* the board, the steps, the bars */
      const boardY = sprung(score.strikes.board, t, 0.045 * give, 62, 9);
      b.board.u.uBend.value.x = boardY;
      const lastSnare = score.strikes.board[lastBefore(score.strikes.board, t)];
      b.board.u.uHot.value.copy(hotCol).multiplyScalar(lastSnare ? hotK * 0.35 * lastSnare.force * Math.exp(-(t - lastSnare.t) * 9) : 0);
      listsOf(score.strikes.steps, b.steps.length).forEach((list, i) => {
        const x = b.steps[i];
        const s = list[lastBefore(list, t)];
        const age = s ? t - s.t : 99;
        x.mesh.position.y = x.at[1] + sprung(list, t, 0.014 * give, 70, 11);
        if (s) lightOf(x, score.marbles[s.marble], material);
        x.u.uHot.value.multiplyScalar(s ? hotK * 1.1 * Math.exp(-age * 7) : 0);
      });
      listsOf(score.strikes.bars, b.bars.length).forEach((list, i) => {
        const x = b.bars[i];
        const s = list[lastBefore(list, t)];
        const age = s ? t - s.t : 99;
        x.mesh.position.y = x.at[1] + sprung(list, t, 0.05 * give, 38, 5.5);
        if (s) lightOf(x, score.marbles[s.marble], material);
        x.u.uHot.value.multiplyScalar(s ? hotK * s.force * (0.9 * Math.exp(-age * 9) + 0.55 * Math.exp((-age * 2.6) / Math.max(0.3, s.ring))) : 0);
      });

      /* the big ball on its rail */
      const { bass } = plan;
      const bx = bassAt(score, t) * bass.half;
      const kn = score.knocks[lastBefore(score.knocks, t)];
      b.stops.forEach((x, i) => {
        const hit = kn && kn.side === (i ? 1 : -1) ? Math.exp(-(t - kn.t) * 6) * kn.force : 0;
        const a = kn ? t - kn.t : 9;
        x.mesh.position.x = x.at[0] + (i ? 1 : -1) * 0.05 * hit * Math.sin(Math.min(a * 40, 60));
        x.u.uAlb.value.copy(b.still.metal.uAlb.value);
        x.u.uMetal.value = b.still.metal.uMetal.value;
        x.u.uRough.value = 0.25;
        x.u.uCoat.value = 1;
        x.u.uHot.value.copy(hotCol).multiplyScalar(hotK * hit);
      });

      /* every marble in play */
      let n = 0;
      let nNear = 0;
      let nStreak = 0;
      const shutter = 0.024 * num(p, 'trail', 0.7);
      const put = (x: number, y: number, z: number, r: number, q: THREE.Quaternion, tone: THREE.Vector4, nearby: boolean) => {
        if (n >= MAX_MARBLES) return;
        aAt.setXYZW(n, x, y, z, r);
        aTurn.setXYZW(n, q.x, q.y, q.z, q.w);
        aTone.setXYZW(n, tone.x, tone.y, tone.z, tone.w);
        n++;
        if (nearby && nNear < MAX_NEAR) {
          near[nNear].set(x, y, z, r);
          nearTone[nNear].copy(tone);
          nNear++;
        }
      };
      quat.setFromAxisAngle(axis.set(0, 0, 1), -bx / bass.r).multiply(spin.setFromAxisAngle(axis.set(1, 0, 0), 1.2));
      put(bx, bassY(plan), bass.z, bass.r, quat, heavyTone, true);
      score.marbles.forEach((m, i) => {
        if (t < m.from || t >= m.to) return;
        marbleAt(m, t, g, P);
        // climbing, it rolls on the arch; in the air it keeps turning a little
        const leg = m.legs[0];
        const side = leg.kind === 'arch' ? leg.side : 1;
        const air = Math.max(0, t - m.legs[1].to);
        const about = (hash(i) - 0.5) * 2;
        quat.setFromAxisAngle(axis.set(0, 0, 1), (side * rolled(m, t)) / m.r - about * Math.min(air, 6) * 4.5);
        quat.multiply(spin.setFromAxisAngle(axis.set(hash(i + 50) - 0.5, 0.6, hash(i + 90) - 0.5).normalize(), hash(i + 20) * 6.28));
        const tone = m.body === 'heavy' ? heavyTone : m.body === 'bead' ? beadTone : tones[m.tone % 4];
        put(P[0], P[1], P[2], m.r, quat, tone, true);
        if (nStreak < MAX_STREAKS && shutter > 0 && t - shutter > m.from) {
          marbleAt(m, t - shutter, g, Q);
          const l = Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]);
          if (l > m.r * 0.35) {
            aFrom.setXYZW(nStreak, Q[0], Q[1], Q[2], m.r * 0.94);
            aTo.setXYZW(nStreak, P[0], P[1], P[2], Math.min(0.62, 0.2 + (0.3 * l) / m.r));
            const k2 = tone.w === LAMP ? 2 : 0.7;
            aHue.setXYZ(nStreak, tone.x * k2 + 0.02, tone.y * k2 + 0.02, tone.z * k2 + 0.02);
            nStreak++;
          }
        }
      });
      /* the ones that have played, queueing in the groove */
      const gr = plan.groove;
      const gap = gr.r * 2.04;
      score.tally.forEach((m, i) => {
        const age = t - m.t;
        if (age < 0) return;
        const to = gr.half - gr.r - i * gap;
        const from = -gr.half - 0.2;
        // in at the left, slowing, and up against the one before
        const len = Math.max(1.2, (to - from) / 3.4);
        const u = Math.min(1, age / len);
        const e = 1 - (1 - u) * (1 - u);
        const x = from + (to - from) * (0.35 * u + 0.65 * e);
        quat.setFromAxisAngle(axis.set(0, 0, 1), -x / gr.r).multiply(spin.setFromAxisAngle(axis.set(hash(i), 0.4, hash(i + 5)).normalize(), hash(i + 9) * 6.28));
        put(x, -gr.r * 0.42, gr.z, gr.r, quat, tones[m.tone % 4], u < 1 || material === 'night');
      });
      for (let i = nNear; i < MAX_NEAR; i++) near[i].set(0, -99, 0, 0.01);
      U.uMn.value = nNear;
      ballGeo.instanceCount = n;
      streakGeo.instanceCount = nStreak;
      aAt.needsUpdate = aTurn.needsUpdate = aTone.needsUpdate = true;
      aFrom.needsUpdate = aTo.needsUpdate = aHue.needsUpdate = true;

      /* the camera */
      const cov = portrait ? directed.tall : directed.wide;
      const setups = portrait ? TALL : WIDE;
      let c = { ...setups[0].from };
      if (bool(p, 'shots', true)) {
        const now = cov.at(frame);
        c = { ...now.pose };
      } else {
        const drift = num(p, 'camera', 1);
        const f = frame.feel;
        c.az = -0.2 + 0.1 * drift * Math.sin(t * 0.045);
        c.el += 0.025 * drift * Math.sin(t * 0.037 + 1);
        c.near *= 1 - 0.05 * drift * (f.songT + 0.5 * f.release);
      }
      if (c.ride > 0) {
        melodyAt(score, t, P);
        c.x += (P[0] - c.x) * c.ride;
        c.y += (P[1] - 0.1 - c.y) * c.ride * 0.35;
      }
      // a strike on the drum is felt in the camera, a little
      const last = drum[k];
      const thud = last ? last.force * Math.exp(-(t - last.t) * 9) * Math.sin(Math.min(9, (t - last.t) * 45)) * (last.vin > 12 ? 1 : 0.35) : 0;
      const ce = Math.cos(c.el);
      camera.fov = c.fov;
      camera.position.set(c.x + Math.sin(c.az) * ce * c.near, c.y + Math.sin(c.el) * c.near, c.z + Math.cos(c.az) * ce * c.near);
      camera.up.set(Math.sin(c.roll), Math.cos(c.roll), 0);
      camera.lookAt(c.x, c.y - thud * 0.02 * c.near * 0.12, c.z);
      camera.aspect = frame.aspect;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      focus.uniforms.uFocus.value = c.near;
      focus.uniforms.uOpen.value = c.open * 1.6;
      focus.uniforms.uMaxBlur.value = (Math.min(frame.width, frame.height) / 720) * 11 * num(p, 'lens', 1);
      print.uniforms.uFade.value = material === 'plaster' ? 0.12 : 0.4;

      /* the key light looks at the whole machine */
      const mid = plan.tall ? 4.4 : 3;
      const rad = plan.tall ? 6.6 : 8;
      keyCam.left = keyCam.bottom = -rad;
      keyCam.right = keyCam.top = rad;
      keyCam.position.set(0, mid, 0).addScaledVector(U.uKeyDir.value, 20);
      keyCam.up.set(0, 1, 0);
      keyCam.lookAt(0, mid, 0);
      keyCam.updateMatrixWorld();
      keyCam.updateProjectionMatrix();
      U.uShadowMat.value.multiplyMatrices(keyCam.projectionMatrix, keyCam.matrixWorldInverse);

      syncMaterial(base, frame, params);
    }

    return {
      render(frame, target) {
        update(frame);
        const r = frame.renderer;
        const want = quality.current().sceneScale < 1 ? 1024 : 2048;
        if (want !== shadowSize) {
          shadowRT.dispose();
          shadowSize = want;
          shadowRT = mkShadow(want);
          U.uShadow.value = shadowRT.depthTexture;
        }
        U.uShadowTexel.value = 1 / shadowSize;
        if (sceneRT.width !== frame.width || sceneRT.height !== frame.height) {
          sceneRT.setSize(frame.width, frame.height);
          focusRT.setSize(frame.width, frame.height);
        }
        scene.overrideMaterial = depthMat;
        r.setRenderTarget(shadowRT);
        r.clear();
        r.render(scene, keyCam);
        scene.overrideMaterial = null;
        r.setRenderTarget(sceneRT);
        r.clear();
        r.render(scene, camera);
        focusQuad.render(r, focusRT);
        printQuad.render(r, target);
      },
      dispose() {
        built?.free();
        built = null;
        shadowRT.dispose();
        sceneRT.dispose();
        depthMat.dispose();
        focusRT.dispose();
        focusQuad.dispose();
        printQuad.dispose();
        room.geometry.dispose();
        ball.dispose();
        ballGeo.dispose();
        streakGeo.dispose();
        for (const m of mats) m.dispose();
      },
    };
  },
};
