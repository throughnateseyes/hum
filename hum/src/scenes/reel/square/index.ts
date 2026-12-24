/**
 * Night Square: the person's clips on great screens over a wet square at night. The screens are the only
 * lamps in the place, so whatever was filmed colours the stone, the windows, the rain and the people.
 *
 * Story: it begins with one screen waking in the rain and one person under an umbrella in front of it. A few
 * more come to watch. On the last half beat before a strong drop the power goes; on the drop it is back and
 * the other screens light one after another round the square, each with another of the clips and photos. The
 * rain eases to almost nothing and the ground settles into a mirror: from then on there is a crowd and two
 * squares, one upside down under the other. At the end the screens go out one by one, and one person is
 * left with the first.
 *
 * With one clip every screen shows it, each closer on another part of it. The big screen takes the clip's own
 * shape, so nothing is cut off it. In a tall frame the screens stand on top of one another.
 *
 * Palette roles: bg = the night, muted = stone and concrete, accent = lit windows, accent2 = far cold lamps.
 */
import * as THREE from 'three';
import type { FrameContext, ParamDef, PrepareContext, SceneDef, SceneInstance, TrackAnalysis } from '../../../core/types';
import { num } from '../../../core/uniforms';
import { quality } from '../../../render/quality';
import { Coverage, takesFor, type Pose, type Setup } from '../../three/coverage';
import { Lens, sceneTarget } from '../lens';
import { Reel, SLOTS } from '../reel';
import { SongReader, clamp01, dice, lastBefore, mix, smooth, turnsIn, type SongNow } from '../song';
import { folkGeometry, squareFor, type Square } from './parts';
import { BOX_FRAG, BOX_VERT, FOLK_FRAG, FOLK_VERT, GROUND_FRAG, GROUND_VERT, MAX_SCREENS, RAIN_FRAG, RAIN_VERT, SCREEN_FRAG, SCREEN_VERT, SKY_FRAG, SKY_VERT } from './shaders';

type Cam =
  | 'az' // round from straight in front of the big screen (radians)
  | 'fill' // how much of the frame the big screen takes: 1 just fits
  | 'cover' // 0 fits all of it in .. 1 fills the frame with it
  | 'fov'
  | 'h' // the camera's height (m)
  | 'up' // 0 at that height .. 1 level with the middle of the screen
  | 'tilt' // 0 looks level, uprights stay upright .. 1 looks up at it
  | 'sx' // where the middle of the screen sits in the frame, -1..1
  | 'sy'
  | 'roll'
  | 'open' // how shallow the focus is
  | 'near' // the one who came first: how far along from the camera to the screen they stand, 0..1
  | 'side'; // and how far to the side (m)

const WIDE: Setup<Cam>[] = [
  {
    // small in the night, one person in front of it
    id: 'alone',
    size: 1,
    serves: { hush: 3, reveal: 3, aftermath: 3, float: 1 },
    from: { az: -0.1, fill: 0.36, cover: 0, fov: 30, h: 1.1, up: 0, tilt: 0, sx: 0.08, sy: 0.3, roll: 0, open: 0, near: 0.42, side: -1.6 },
    to: { az: 0.02, fill: 0.43, sx: 0 },
  },
  {
    // the lens at the water's edge: the picture stands on itself
    id: 'mirror',
    size: 2,
    serves: { float: 3, glow: 2, ache: 2, aftermath: 2, hush: 2, drift: 1 },
    from: { az: 0.14, fill: 0.46, cover: 0, fov: 36, h: 0.32, up: 0, tilt: 0, sx: 0, sy: 0.5, roll: 0, open: 0, near: 0.5, side: 4.2 },
    to: { az: 0.04, fill: 0.5 },
  },
  {
    // from among the ones watching
    id: 'watching',
    size: 3,
    serves: { drift: 3, glow: 3, ache: 2, reveal: 1, rush: 1 },
    from: { az: -0.2, fill: 0.68, cover: 0, fov: 26, h: 1.75, up: 0, tilt: 0, sx: 0.1, sy: 0.28, roll: 0, open: 0.55, near: 0.16, side: -1.3 },
    to: { az: -0.1, fill: 0.76, sx: 0.02 },
  },
  {
    // the picture itself, all of the frame
    id: 'picture',
    size: 4,
    serves: { ache: 3, rush: 3, reveal: 2, drift: 2, float: 2, fury: 1 },
    from: { az: 0.14, fill: 1.13, cover: 1, fov: 28, h: 2, up: 1, tilt: 1, sx: 0, sy: 0, roll: 0, open: 0, near: 0.6, side: 9 },
    to: { az: 0.02, fill: 1.19 },
  },
  {
    // along the wall of lamps, the picture running away from the lens
    id: 'lamps',
    size: 5,
    serves: { rush: 3, fury: 3, ache: 1 },
    from: { az: 0.98, fill: 1.5, cover: 0.75, fov: 44, h: 2, up: 0.86, tilt: 1, sx: 0.1, sy: 0, roll: 0.03, open: 0.5, near: 0.6, side: 9 },
    to: { az: 0.76, fill: 1.62, roll: 0 },
  },
  {
    // over the wet stone toward it, all the way in
    id: 'walk',
    size: 3,
    move: 'creep',
    serves: { lift: 3, held: 3 },
    from: { az: -0.12, fill: 0.56, cover: 0, fov: 38, h: 0.8, up: 0, tilt: 0.2, sx: 0, sy: 0.34, roll: 0, open: 0, near: 0.5, side: 2.4 },
    to: { az: 0, fill: 1.06, cover: 1, up: 0.92, tilt: 1, sy: 0 },
  },
  {
    // the drop: thrown back, every screen in sight
    id: 'all',
    size: 1,
    move: 'settle',
    serves: { release: 3, fury: 2, glow: 1 },
    from: { az: 0.05, fill: 0.52, cover: 0, fov: 58, h: 0.55, up: 0, tilt: 0.25, sx: 0, sy: 0.22, roll: -0.035, open: 0, near: 0.55, side: -2.2 },
    to: { az: -0.04, fill: 0.36, sy: 0.1, roll: 0 },
  },
  {
    // under the side screens, looking up at everything
    id: 'under',
    size: 3,
    serves: { fury: 3, release: 2, glow: 2, rush: 2 },
    from: { az: -0.42, fill: 0.78, cover: 0, fov: 60, h: 1.2, up: 0, tilt: 0.9, sx: 0.22, sy: -0.06, roll: 0.07, open: 0, near: 0.4, side: 2 },
    to: { az: -0.28, fill: 0.7, sx: 0.12, roll: 0.02 },
  },
];

/** a tall frame: the same places, with the lens nearer and the frame filled from top to bottom */
const TALL_EDITS: Record<string, { from: Partial<Pose<Cam>>; to?: Partial<Pose<Cam>> }> = {
  alone: { from: { fill: 0.66, fov: 40, sy: 0.12, sx: 0.04 }, to: { fill: 0.76, sx: 0, az: 0.02 } },
  mirror: { from: { fill: 0.86, fov: 44, sy: 0.24, side: 2.6 }, to: { fill: 0.92, az: 0.04 } },
  watching: { from: { fill: 1.05, fov: 38, sy: 0.12, sx: 0, near: 0.2, side: -0.8 }, to: { fill: 1.14, az: -0.08, sx: 0 } },
  picture: { from: { fill: 1.02 }, to: { fill: 1.1, az: 0.03 } },
  lamps: { from: { fill: 1.2, cover: 0.9, az: 0.7 }, to: { fill: 1.3, az: 0.5, roll: 0 } },
  walk: { from: { fill: 0.86, fov: 46, sy: 0.14 } },
  all: { from: { fill: 0.92, fov: 68, sy: -0.12, tilt: 0.3 }, to: { fill: 0.72, sy: -0.2, az: -0.04, roll: 0 } },
  under: { from: { fill: 1.0, fov: 70, sy: -0.24, sx: 0.1 }, to: { fill: 0.9, sx: 0, az: -0.2, roll: 0.02 } },
};
const TALL: Setup<Cam>[] = WIDE.map((s) => ({ ...s, from: { ...s.from, ...TALL_EDITS[s.id].from }, to: { ...s.to, ...TALL_EDITS[s.id].to } }));

const params: ParamDef[] = [
  { id: 'rain', label: 'Rain', group: 'Weather', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7, hint: 'How hard it rains before the drop. It eases off after it.' },
  { id: 'crowd', label: 'People', group: 'Place', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7, hint: 'How many come to watch.' },
  { id: 'spill', label: 'Light on the square', group: 'Light', type: 'number', min: 0.2, max: 2, step: 0.01, default: 1, hint: 'How strongly the screens light the ground, the walls and the rain.' },
  { id: 'glow', label: 'Glow', group: 'Light', type: 'number', min: 0, max: 1, step: 0.01, default: 0.4, hint: 'How far the screens glow into the wet air.' },
  { id: 'punch', label: 'Kick', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'How much the screens and the crowd answer the kick.' },
];

const PACE = 1;
const DROPS = 2600;
const FOLK = 46;
const ROOM = new THREE.Color().setRGB(1, 0.62, 0.3);
const CONCRETE = new THREE.Color().setRGB(0.4, 0.385, 0.37);
const PALE = new THREE.Color().setRGB(0.6, 0.8, 1);
const lin = (c: THREE.Color, out: THREE.Color) => out.setRGB(c.r ** 2.2, c.g ** 2.2, c.b ** 2.2);

export const square: SceneDef = {
  id: 'reel-square',
  name: 'Night Square',
  description: 'Your clips and photos on great screens over a wet square at night, lighting the stone, the rain and the people watching.',
  category: 'photo',
  style: 'photo',
  tags: ['footage', 'video', 'photo', 'cinematic', 'night', 'city', 'neon', 'rain', 'dark', 'personal', '3d'],
  params,
  usesClips: true,
  ownPlace: true,
  prefersClean: true,
  create(init): SceneInstance {
    let width = init.width;
    let height = init.height;
    const reel = new Reel(init.renderer, 'reel-square', (a: TrackAnalysis) => takesFor(a, WIDE, PACE).map((t) => t.start));
    const song = new SongReader();
    const directed = { wide: new Coverage(WIDE, PACE), tall: new Coverage(TALL, PACE) };

    const v4s = () => Array.from({ length: MAX_SCREENS }, () => new THREE.Vector4());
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
      uWake: { value: new Array<number>(MAX_SCREENS).fill(1) },
      uPitch: { value: 0.045 },
      uClock: { value: 0 },
      uRain: { value: 0 },
      uCalm: { value: 0 },
      uRing: { value: new THREE.Vector4() },
      uSwing: { value: 0 },
      uBox: { value: new THREE.Vector3(0, 0, 16) },
      uUnproject: { value: new THREE.Matrix4() },
      tMirror: { value: null as THREE.Texture | null },
    };
    const mats: THREE.ShaderMaterial[] = [];
    const make = (vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}, own: Record<string, THREE.IUniform> = {}) => {
      const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...own }, vertexShader, fragmentShader, side: THREE.DoubleSide, ...more });
      mats.push(m);
      return m;
    };

    /* ── the place ── */
    const scene = new THREE.Scene();
    const geos: THREE.BufferGeometry[] = [];
    const put = (geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.renderOrder = order;
      scene.add(m);
      geos.push(geo);
      return m;
    };
    const instanced = (from: THREE.BufferGeometry, n: number, attrs: Record<string, number>) => {
      const g = new THREE.InstancedBufferGeometry();
      if (from.index) g.setIndex(from.index);
      for (const k of Object.keys(from.attributes)) g.setAttribute(k, from.attributes[k]);
      for (const [k, size] of Object.entries(attrs)) {
        const at = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
        at.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(k, at);
      }
      return g;
    };
    const attr = (g: THREE.BufferGeometry, k: string) => g.attributes[k] as THREE.InstancedBufferAttribute;

    put(new THREE.PlaneGeometry(2, 2), make(SKY_VERT, SKY_FRAG, { depthWrite: false }), 10);
    const boxGeo = instanced(new THREE.BoxGeometry(1, 1, 1), 96, { aAt: 3, aSize: 3, aKind: 4 });
    put(boxGeo, make(BOX_VERT, BOX_FRAG));
    const screenGeo = instanced(new THREE.PlaneGeometry(2, 2), MAX_SCREENS, { aI: 1 });
    for (let i = 0; i < MAX_SCREENS; i++) attr(screenGeo, 'aI').setX(i, i);
    put(screenGeo, make(SCREEN_VERT, SCREEN_FRAG));
    const folkGeo = instanced(folkGeometry(), FOLK, { aAt: 4, aSeed: 4 });
    put(folkGeo, make(FOLK_VERT, FOLK_FRAG));
    const ground = put(new THREE.PlaneGeometry(260, 260, 1, 1), make(GROUND_VERT, GROUND_FRAG));
    const rainGeo = instanced(new THREE.PlaneGeometry(2, 2), DROPS, { aDrop: 4 });
    for (let i = 0; i < DROPS; i++) attr(rainGeo, 'aDrop').setXYZW(i, dice(i, 1), dice(i, 2), dice(i, 3), dice(i, 4));
    const rainMesh = put(rainGeo, make(RAIN_VERT, RAIN_FRAG, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), 20);

    /* ── the picture, its reflection, the lens ── */
    const sceneRT = sceneTarget();
    const mirrorRT = sceneTarget(2);
    U.tMirror.value = mirrorRT.texture;
    const lens = new Lens();

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 500);
    const mirrorCam = new THREE.PerspectiveCamera(35, 1, 0.1, 500);
    mirrorCam.matrixAutoUpdate = false;
    mirrorCam.matrixWorldAutoUpdate = false;
    const flip = new THREE.Matrix4().makeScale(1, -1, 1);

    let place: Square = { screens: [], boxes: [] };
    let placeKey = '';
    function build(aspect: number, tall: boolean) {
      const key = `${aspect.toFixed(3)}|${tall}`;
      if (key === placeKey) return;
      placeKey = key;
      place = squareFor(aspect, tall);
      const at = attr(boxGeo, 'aAt');
      const size = attr(boxGeo, 'aSize');
      const kind = attr(boxGeo, 'aKind');
      place.boxes.slice(0, 96).forEach((b, i) => {
        at.setXYZ(i, b.x, b.y, b.z);
        size.setXYZ(i, b.w, b.h, b.d);
        kind.setXYZW(i, b.kind, b.lit, b.seed, b.yaw);
      });
      boxGeo.instanceCount = Math.min(96, place.boxes.length);
      at.needsUpdate = size.needsUpdate = kind.needsUpdate = true;
      screenGeo.instanceCount = place.screens.length;
    }

    /** where the camera stands for a pose (the aim is left in `aim`), measured against the big screen */
    const aim = new THREE.Vector3();
    const stand = (c: Pose<Cam>, aspect: number, out: THREE.Vector3) => {
      const s = place.screens[0];
      const cue = reel.slots[0].cue;
      const half = Math.tan((c.fov * Math.PI) / 360);
      const fit = Math.max(s.w / aspect, s.h);
      const over = Math.min(s.w / aspect, s.h);
      const high = mix(fit, over, c.cover) / c.fill; // the height of the frame at the screen (m)
      const dist = high / 2 / half;
      // where the frame can't hold all of the picture it goes to its subject
      const roomX = Math.max(0, s.w / 2 - (high * aspect) / 2);
      const roomY = Math.max(0, s.h / 2 - high / 2);
      aim.set(Math.max(-roomX, Math.min(roomX, ((cue?.x ?? 0.5) - 0.5) * s.w)), s.y + Math.max(-roomY, Math.min(roomY, ((cue?.y ?? 0.5) - 0.5) * s.h)), 0);
      out.set(aim.x + Math.sin(c.az) * dist, mix(c.h, aim.y, c.up), Math.cos(c.az) * dist);
      return dist;
    };

    const p3 = new THREE.Vector3();
    const q3 = new THREE.Vector3();
    /** who is there, decided as each shot begins, so nobody comes or goes while it is on */
    function gather(s: SongNow, began: number, from: Pose<Cam>, aspect: number, share: number, tall: boolean) {
      let n: number;
      if (s.a) {
        const turns = turnsIn(s.a);
        const t0 = Math.max(0, s.t - began);
        const done = lastBefore(turns, t0 + 0.05) + 1;
        const wayThere = clamp01(t0 / Math.max(1, turns[0]));
        n = done ? 14 + (22 * done) / turns.length : 1 + 6 * wayThere * wayThere;
        if (s.a.duration - t0 < 14 && done) n = s.a.duration - t0 < 8 ? 1 : 7;
      } else n = s.turns ? 20 : 3;
      n = n <= 1 ? 1 : Math.max(1, Math.round(1 + (n - 1) * share * 1.4));
      n = Math.min(FOLK, n);
      const at = attr(folkGeo, 'aAt');
      const seed = attr(folkGeo, 'aSeed');
      stand(from, aspect, p3);
      // the one who came first stands where this shot wants them
      const one = q3.set(mix(p3.x, aim.x, from.near), 0, mix(p3.z, 0, from.near));
      at.setXYZW(0, one.x + from.side * Math.cos(from.az), Math.max(3, one.z - from.side * Math.sin(from.az)), 1, 0.1);
      seed.setXYZW(0, 0.5, 0.2, 0.3, 0.1);
      let k = 1;
      for (let i = 1; i < 200 && k < n; i++) {
        const spread = tall ? 6.5 : 11;
        const x = (dice(i, 21) - 0.5) * 2 * spread;
        const z = 3.5 + 17 * dice(i, 22) ** 0.8;
        // nobody stands on the lens, nor right in front of the first one
        if (Math.hypot(x - p3.x, z - p3.z) < 2.6 || (Math.abs(x - at.getX(0)) < 1.2 && z > at.getY(0) - 2)) continue;
        let clear = true;
        for (let j = 0; j < k; j++) if (Math.hypot(x - at.getX(j), z - at.getY(j)) < 1.25) clear = false;
        if (!clear) continue;
        // two by two now and then, all facing the big screen
        at.setXYZW(k, x, z, 0.93 + 0.13 * dice(i, 23), Math.atan2(x, z) * 0.7 + (dice(i, 24) - 0.5) * 0.5);
        seed.setXYZW(k, dice(i, 25), dice(i, 26), dice(i, 27), dice(i, 28));
        k++;
      }
      folkGeo.instanceCount = k;
      at.needsUpdate = seed.needsUpdate = true;
    }

    function update(f: FrameContext) {
      const tall = f.aspect < 0.95;
      const s = song.at(f);
      const p = f.params;
      reel.show(f, s.since < 0.1);
      const big = reel.slots[0];
      build(big.pic ? big.aspect : 16 / 9, tall);
      const punch = num(p, 'punch', 0.6);

      /* the screens: which are on, and what they show */
      const dark = s.until < s.beat * 0.55 ? 1 : 0;
      const since = s.turns ? s.since : 99;
      const kick = s.kick * punch * smooth(0.25, 0.7, s.level);
      const nSide = place.screens.length - 1;
      const turnLen = Math.max(1, (reel.turn?.end ?? 8) - (reel.turn?.start ?? 0));
      const into = clamp01((s.t - (reel.turn?.start ?? s.t)) / turnLen);
      // in loud parts the side screens change among themselves every bar
      const swap = s.level > 0.55 && s.a ? Math.floor((s.t - (reel.turn?.start ?? 0)) / (s.beat * 4) + 1e-3) : 0;
      place.screens.forEach((c, i) => {
        let on = 1;
        let wake = 1;
        let slot = 0;
        let zoom = 1;
        if (i === 0) {
          if (s.a) wake = smooth(0.15, 2.4, s.t);
          // a photo is looked into, slowly
          zoom = big.pic && !big.pic.clip ? 1.02 + 0.1 * into : 1;
          on = s.left < 1.6 ? smooth(0.2, 1.6, s.left) : 1;
        } else {
          const k = i - 1;
          const first = Math.ceil(nSide / 2);
          const needs = k < first ? 1 : s.all > 0 ? 1 + Math.ceil(((k - first + 1) / (nSide - first)) * (s.all - 1)) : 2;
          on = s.turns >= needs ? 1 : 0;
          if (on && s.turns === needs) wake = smooth(0, 0.3, since - (k < first ? k : k - first) * s.beat * 0.5);
          // at the end they go out one by one
          const out = 2.4 + (nSide - k) * 0.9;
          if (s.left < out) on *= smooth(out - 0.25, out, s.left);
          slot = reel.count > 1 ? 1 + ((k + Math.floor(k / 3) + swap) % Math.min(SLOTS - 1, reel.count - 1)) : 0;
          if (reel.count === 1) zoom = 1.5 + 0.9 * dice(k, 41);
          on *= 0.86;
        }
        on *= 1 + 0.5 * Math.exp(-since * 4) + 0.14 * kick;
        if (dark) on *= 0.015;
        U.uAt.value[i].set(c.x, c.y, c.z, on);
        const cs = Math.cos(c.yaw);
        const sn = Math.sin(c.yaw);
        U.uU.value[i].set((cs * c.w) / 2, 0, (-sn * c.w) / 2, slot);
        U.uV.value[i].set(0, c.h / 2, 0, wake * num(p, 'spill', 1) * (i ? 9.5 : 21));
        U.uWake.value[i] = wake;
        const cue = reel.slots[slot].cue;
        // with one clip each side screen leans to another part of it
        const lean = i && reel.count === 1 ? 0.55 * (dice(i, 42) - 0.5) : 0;
        reel.crop(slot, c.w / c.h, zoom, U.uCrop.value[i], (cue?.x ?? 0.5) + lean, i && reel.count === 1 ? (cue?.y ?? 0.5) + 0.4 * (dice(i, 43) - 0.5) : undefined);
      });
      for (let i = place.screens.length; i < MAX_SCREENS; i++) U.uAt.value[i].set(0, -50, 0, 0);

      /* the weather */
      const wetness = num(p, 'rain', 0.7);
      const before = wetness * (0.45 + 0.3 * s.level + 0.35 * (s.until < 90 ? smooth(8, 0.5, s.until) : 0));
      const after = wetness * 0.1;
      U.uRain.value = s.turns ? (s.turns > 1 ? after : mix(before + 0.25, after, smooth(0.4, 5, since))) : before;
      U.uCalm.value = s.turns ? (s.turns > 1 ? 1 : smooth(0.3, 6, since)) : 0;
      U.uClock.value = s.t;
      U.uRing.value.set(since * 26, s.turns ? 0.9 * Math.exp(-since * 1.2) : 0, 0, 0);
      U.uSwing.value = s.turns ? kick : 0;

      /* the palette */
      const c = f.palette.c;
      lin(c.bg, U.uNight.value);
      const nightLum = U.uNight.value.r + U.uNight.value.g + U.uNight.value.b;
      if (nightLum > 0.05) U.uNight.value.multiplyScalar(0.05 / nightLum);
      lin(c.muted, U.uStone.value);
      const sum = Math.max(0.02, U.uStone.value.r + U.uStone.value.g + U.uStone.value.b);
      U.uStone.value.multiplyScalar(1.15 / sum).lerp(CONCRETE, 0.55);
      // (lamps are never pure ink: some of the plain warm light of a room in both)
      lin(c.accent, U.uWarm.value).lerp(ROOM, 0.6);
      lin(c.accent2, U.uCold.value).lerp(PALE, 0.4);

      /* the camera */
      const setups = tall ? TALL : WIDE;
      const now = (tall ? directed.tall : directed.wide).at(f);
      const pose = now.pose;
      const from = setups.find((x) => x.id === now.id)!.from;
      gather(s, now.tau, from, f.aspect, num(p, 'crowd', 0.7), tall);
      const dist = stand(pose, f.aspect, camera.position);
      // held by someone: never quite still
      const hand = 0.0022 * dist;
      camera.position.x += hand * (Math.sin(s.t * 0.53) + 0.6 * Math.sin(s.t * 1.13 + 1));
      camera.position.y += hand * 0.5 * Math.sin(s.t * 0.71 + 2);
      camera.fov = pose.fov;
      camera.aspect = f.aspect;
      camera.near = 0.1;
      camera.up.set(Math.sin(pose.roll), Math.cos(pose.roll), 0);
      camera.lookAt(aim.x, mix(camera.position.y, aim.y, pose.tilt), aim.z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // slid, not tipped, to put the screen where the shot wants it
      p3.copy(aim).project(camera);
      camera.projectionMatrix.elements[8] += p3.x - pose.sx;
      camera.projectionMatrix.elements[9] += p3.y - pose.sy;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      U.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      camera.getWorldDirection(q3);
      U.uBox.value.set(camera.position.x + q3.x * 13, camera.position.z + q3.z * 13, 15);
      lens.set(camera.position.distanceTo(aim), pose.open, 0.5 * num(p, 'glow', 0.4) * (1 + 0.5 * Math.exp(-since * 2)));
    }

    return {
      render(f, out) {
        update(f);
        const r = f.renderer;
        const lite = quality.current().sceneScale < 1;
        if (sceneRT.width !== f.width || sceneRT.height !== f.height) sceneRT.setSize(f.width, f.height);
        const mw = Math.max(2, Math.round(f.width * (lite ? 0.35 : 0.5)));
        const mh = Math.max(2, Math.round(f.height * (lite ? 0.35 : 0.5)));
        if (mirrorRT.width !== mw || mirrorRT.height !== mh) mirrorRT.setSize(mw, mh);
        U.uRes.value.set(f.width, f.height);
        const auto = r.autoClear;
        r.autoClear = true;
        // the square upside down, for the wet ground
        mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
        mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        mirrorCam.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, flip);
        mirrorCam.matrixWorld.multiplyMatrices(flip, camera.matrixWorld);
        U.uCam.value.copy(camera.position);
        U.uCam.value.y *= -1;
        U.uUnproject.value.multiplyMatrices(mirrorCam.matrixWorld, camera.projectionMatrixInverse);
        ground.visible = rainMesh.visible = false;
        r.setRenderTarget(mirrorRT);
        r.render(scene, mirrorCam);
        ground.visible = true;
        rainMesh.visible = U.uRain.value > 0.01;
        U.uCam.value.y *= -1;
        U.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
        r.setRenderTarget(sceneRT);
        r.render(scene, camera);
        lens.render(r, sceneRT, out);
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
        sceneRT.dispose();
        mirrorRT.dispose();
        lens.dispose();
      },
    };
  },
};
