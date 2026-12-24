import * as THREE from 'three';
import type { ParamDef, SceneDef } from '../../core/types';
import { num } from '../../core/uniforms';
import { approach, stepDt } from '../three/common';
import { Journey } from '../three/telling';
import { DropTimer, VolumePipeline, dirFromAngles, linColor, tempoRate } from './volume';

/**
 * Above the Clouds: flying just over a sea of volumetric clouds at golden hour, under a dark,
 * heavy deck lit from below by a sun sitting on the horizon. Columns of light stand in the
 * cloud sea: they rise with a build and blaze on the drop. Where the clouds part there is open water
 * far below, with the sun laid down it as a road of light.
 *
 * The song moves the whole flight: low over the tops under a shut deck in the quiet, climbing and
 * faster as it grows, and on the drop the deck opens and the light comes through.
 *
 * Palette roles: bg = the dark deck / upper sky, fg = the hottest light (pillars, horizon),
 * accent = the sun's gold, accent2 = rose glow, muted = violet shadow in the cloud sea.
 */
const PILLARS = 6;

const params: ParamDef[] = [
  { id: 'sea', label: 'Cloud sea', group: 'Shape', type: 'number', min: 0.4, max: 1, step: 0.01, default: 0.78 },
  { id: 'deck', label: 'Dark deck', group: 'Shape', type: 'number', min: 0, max: 1, step: 0.01, default: 0.62 },
  { id: 'speed', label: 'Flight speed', group: 'Motion', type: 'number', min: 0, max: 2, step: 0.01, default: 0.6, hint: 'Follows the tempo' },
  { id: 'pillars', label: 'Light pillars', group: 'Reactivity', type: 'number', min: 0, max: 1.5, step: 0.01, default: 1, hint: 'Rise with a build, blaze on the drop' },
  { id: 'glow', label: 'Kick glow', group: 'Reactivity', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.7, hint: 'The sea and the deck glow brighter on the kick' },
  { id: 'sun', label: 'Sun height', group: 'Color', type: 'number', min: -1, max: 6, step: 0.1, default: 1.6, hint: 'Degrees above the horizon' },
  { id: 'grain', label: 'Film grain', group: 'Color', type: 'number', min: 0, max: 0.1, step: 0.002, default: 0.03 },
];

const fragment = /* glsl */ `
uniform vec3 uSunCol, uSkyHot, uSkyRose, uSkyTop, uSeaAmbTop, uSeaAmbBot, uDeckAmbTop, uDeckAmbBot, uPillarCol;
uniform float uSeaCov, uDeckCov, uPillarH, uPillarI, uDeckSun, uSunSize;
uniform vec4 uPil[${PILLARS}];
uniform float uPilBand[${PILLARS}];

const float SEA_LO = 0.5;
const float SEA_HI = 1.9;
const float DECK_LO = 4.4;
const float DECK_HI = 5.8;

// sky without the sun itself (also the colour distant clouds fade into)
vec3 acHaze(vec3 rd) {
  float y = rd.y;
  float az = max(dot(normalize(rd.xz), normalize(uSunDir.xz)), 0.0);
  // a hot band on the horizon, rose above it, then the dark sky under the deck
  vec3 sky = mix(uSkyHot, uSkyRose, smoothstep(0.0, 0.07, y));
  sky = mix(sky, uSkyTop, smoothstep(0.05, 0.3, y));
  // brighter toward the sun
  return sky * (0.5 + 1.0 * pow(az, 6.0));
}
vec3 acSky(vec3 rd) {
  float mu = dot(rd, uSunDir);
  vec3 sky = acHaze(rd);
  sky += uSunCol * (0.0015 * ntHG(mu, 0.85) + 0.025 * pow(max(mu, 0.0), 24.0));
  // a big low sun, a little deeper in colour toward its foot
  sky += uSunCol * 10.0 * smoothstep(uSunSize, uSunSize + 0.00022, mu) * mix(vec3(1.0, 0.62, 0.4), vec3(1.0), smoothstep(-0.01, 0.05, rd.y));
  return sky;
}

// far below, where the clouds part: dark water under their shade, and the sun's road down it
vec3 acWater(vec3 ro, vec3 rd, vec3 haze) {
  float t = (ro.y + 2.6) / max(-rd.y, 0.004);
  vec2 q = ro.xz + rd.xz * t + uWind.xz;
  float far = 1.0 / (1.0 + t * 0.05);
  vec4 a = tnoise4(q * vec2(5.2, 7.4) + uDetailT * 4.0);
  vec4 b = tnoise4(q * vec2(13.0, 19.0) - uDetailT * 7.0 + 31.0);
  vec2 n = ((a.xy - 0.5) + (b.xy - 0.5) * 0.9 * far) * mix(0.34, 0.2, far);
  vec3 r = reflect(rd, normalize(vec3(n.x, 1.0, n.y)));
  float mu = max(dot(r, uSunDir), 0.0);
  float shade = mix(0.35, 1.0, smoothstep(0.3, 0.75, tnoise(q * 0.22 + 7.0)));
  vec3 c = uSeaAmbBot * 0.5 + haze * 0.13 * pow(1.0 - abs(rd.y), 4.0);
  return c + uSunCol * shade * (0.05 * pow(mu, 10.0) + 0.1 * pow(mu, 60.0) + 0.4 * pow(mu, 700.0) * (1.0 - 0.6 * far));
}

// shafts of light standing in the cloud sea (analytic, no march): soft, brightest where they leave the cloud
vec3 acPillars(vec3 ro, vec3 rd, float tStop) {
  vec3 acc = vec3(0.0);
  vec2 d2 = rd.xz;
  float dd = max(dot(d2, d2), 1e-5);
  for (int i = 0; i < ${PILLARS}; i++) {
    vec4 P = uPil[i];
    float tc = dot(P.xy - ro.xz, d2) / dd;
    if (tc <= 0.0 || tc > tStop) continue;
    float dist = length(ro.xz + d2 * tc - P.xy);
    float y = ro.y + rd.y * tc - SEA_HI + 0.25;
    if (y <= 0.0) continue;
    float top = uPillarH * (0.7 + 0.6 * P.w);
    float up = clamp(y / max(top, 0.05), 0.0, 1.0);
    // they open a little as they climb, and thin away to nothing
    float w = P.z * (0.7 + 0.9 * up);
    float hm = smoothstep(0.0, 0.3, y) * pow(1.0 - up, 1.6);
    float x = dist / w;
    acc += uPillarCol * (0.6 * exp(-x * x * 3.0) + 0.4 * exp(-x * x * 0.7) + 0.1 * exp(-x * x * 0.09)) * hm * (0.5 + 1.0 * uPilBand[i]);
  }
  return acc * uPillarI;
}
// the cloud round the foot of each shaft, lit from inside
float acFeet(vec2 q) {
  float g = 0.0;
  for (int i = 0; i < ${PILLARS}; i++) {
    vec2 d = q - uPil[i].xy;
    g += exp(-dot(d, d) * 0.9) * (0.5 + 1.0 * uPilBand[i]);
  }
  return g;
}

void main() {
  vec3 ro = uCamPos;
  vec3 rd = ntRay(ntUv());
  vec3 sky = acSky(rd);
  vec3 col = sky;
  float jit = ntIGN(ntPix());
  float tStop = 200.0;
  if (rd.y < -0.004) {
    // the cloud sea below
    Slab s = Slab(SEA_LO, SEA_HI, uSeaCov, 1.0, 0.1, 1.25, 0.03, 0.64, 0.9);
    float t0 = (SEA_HI - ro.y) / rd.y;
    float t1 = min((SEA_LO - ro.y) / rd.y, t0 + 6.0);
    if (t0 < 90.0) {
      float tHit;
      int steps = int(mix(44.0, 18.0, smoothstep(1.0, 30.0, t0)));
      vec4 c = ntMarch(ro, rd, t0, t1, s, uSunCol, uSeaAmbTop, uSeaAmbBot, 30.0, jit, steps, tHit);
      float tt = tHit > 0.0 ? tHit : t0;
      float fog = 1.0 - exp(-tt * 0.014);
      vec3 haze = acHaze(normalize(vec3(rd.x, 0.0, rd.z)));
      vec3 below = c.a > 0.02 ? acWater(ro, rd, haze) : vec3(0.0);
      if (uPillarI > 0.02) c.rgb += uPillarCol * uPillarI * 0.3 * acFeet(ro.xz + rd.xz * tt) * (1.0 - c.a);
      col = mix(below * c.a + c.rgb, haze, fog);
      tStop = tt + 0.4;
    }
  } else if (rd.y > 0.004) {
    // the dark deck above, lit from underneath
    Slab s = Slab(DECK_LO, DECK_HI, uDeckCov, 1.4, 0.06, 0.7, 0.02, 0.45, 1.0);
    float t0 = (DECK_LO - ro.y) / rd.y;
    float t1 = min((DECK_HI - ro.y) / rd.y, t0 + 6.0);
    if (t0 < 110.0) {
      float tHit;
      int steps = int(mix(22.0, 14.0, smoothstep(4.0, 40.0, t0)));
      vec4 c = ntMarch(ro, rd, t0, t1, s, uSunCol * uDeckSun, uDeckAmbTop, uDeckAmbBot, 34.0, jit, steps, tHit);
      float tt = tHit > 0.0 ? tHit : t0;
      float fog = 1.0 - exp(-tt * 0.008);
      vec3 haze = acHaze(normalize(vec3(rd.x, 0.02, rd.z)));
      col = mix(sky * c.a + c.rgb, haze, fog);
      tStop = tt;
    }
  }
  // pillars stand in front of whatever the ray hits beyond them; the sea in front hides their feet
  col += acPillars(ro, rd, tStop);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const aboveClouds: SceneDef = {
  id: 'above-clouds',
  name: 'Above the Clouds',
  description:
    'Flying just over a realistic sea of clouds at golden hour, under a dark deck lit from below by a sun on the horizon. Columns of light stand in the cloud sea: they rise with a build and blaze on the drop; kicks make the sea glow.',
  category: 'form',
  style: 'world',
  tags: ['euphoric', 'cinematic', 'epic', 'spacious', 'dreamy', 'uplifting', 'warm', 'ambient', 'nature', 'organic', 'realistic', 'emotional'],
  params,
  modulations: [],
  create(init) {
    const pil = Array.from({ length: PILLARS }, () => new THREE.Vector4());
    const extra = {
      uSunCol: { value: new THREE.Vector3() },
      uSkyHot: { value: new THREE.Vector3() },
      uSkyRose: { value: new THREE.Vector3() },
      uSkyTop: { value: new THREE.Vector3() },
      uSeaAmbTop: { value: new THREE.Vector3() },
      uSeaAmbBot: { value: new THREE.Vector3() },
      uDeckAmbTop: { value: new THREE.Vector3() },
      uDeckAmbBot: { value: new THREE.Vector3() },
      uPillarCol: { value: new THREE.Vector3() },
      uDeckSun: { value: 0.12 },
      uSeaCov: { value: 0.78 },
      uDeckCov: { value: 0.6 },
      uSunSize: { value: 0.9989 },
      uPillarH: { value: 0.3 },
      uPillarI: { value: 0.2 },
      uPil: { value: pil },
      uPilBand: { value: new Array(PILLARS).fill(0) },
    };
    const vol = new VolumePipeline({ init, params, fragment, clouds: true, extra });
    vol.scale = 0.38;
    const drop = new DropTimer();
    const wind = new THREE.Vector3();
    // how far we have flown, how high we are and how wide the deck has opened, worked out for a whole song
    // at once: a jump to any moment finds the same clouds that flying there would
    const flight = new Journey([0, 0.2, 0], (st, m, dt) => {
      st[0] += dt * m.rate * (0.45 + 0.7 * m.energy + 0.7 * m.build + 1.5 * m.gust);
      const up = m.hush ? 0.1 : Math.min(1, Math.max(0, (m.energy - 0.3) / 0.55)) * 0.75 + 0.25 * m.gust;
      st[1] = approach(st[1], up, m.since < 1.5 ? 1.6 : 0.35, dt);
      st[2] = approach(st[2], Math.max(m.gust, m.hush ? 0 : 0.75 * Math.min(1, Math.max(0, (m.energy - 0.7) / 0.2))), m.since < 1.5 ? 3 : 0.4, dt);
    });
    let glowS = 0;
    let buildS = 0;
    let gone = 0;
    let high = 0.2;
    let opened = 0;
    const bands = new Array(PILLARS).fill(0);
    const col = new THREE.Color();
    // fixed pillar layout, spread across the view; z = km ahead
    const layout = Array.from({ length: PILLARS }, (_, i) => {
      const h = Math.sin(i * 91.7) * 43758.5453;
      const r = h - Math.floor(h);
      return { u: (i + 0.5) / PILLARS - 0.5 + (r - 0.5) * 0.1, z: 5 + r * 12, w: 0.09 + r * 0.14, seed: r };
    });
    return {
      render(frame, target) {
        const dt = stepDt(frame);
        const a = frame.audio;
        const p = frame.params;
        const pal = frame.palette.c;
        drop.step(frame);
        const dEnv = drop.env;
        glowS = approach(glowS, a.kick * num(p, 'glow', 0.7), 12, dt);
        const feel = frame.feel;
        // tension also rises in the seconds before a drop the analysis knows about
        buildS = approach(buildS, Math.min(1, Math.max(0, a.build, feel.tension)), 3, dt);

        const song = frame.analysis?.sections.length ? frame.analysis : null;
        if (song) [gone, high, opened] = flight.at(song, a.time);
        else {
          gone += dt * tempoRate(frame) * (0.45 + 0.7 * a.energy + 0.7 * buildS + 1.5 * dEnv);
          high = approach(high, Math.min(1, Math.max(0, (feel.intensity - 0.3) / 0.55)) * 0.75 + 0.25 * dEnv, 0.35, dt);
          opened = approach(opened, dEnv, dEnv > opened ? 3 : 0.4, dt);
        }

        // camera: skimming the tops in the quiet, up over the whole sea in the big parts, leaning as it goes.
        // a tall picture looks up a little, so the sky and its deck fill what would only be more cloud below
        const tall = Math.min(1, Math.max(0, (1 - frame.aspect) / 0.44));
        const fov = vol.fitCamera(frame.aspect, 46, 50 - 8 * tall);
        vol.camera.position.set(0, 2.24 + 0.75 * high, 0);
        vol.camera.rotation.set(((-1.2 - 4.4 * high + 6 * tall) * Math.PI) / 180, 0, ((1.6 * Math.sin(gone * 0.16) + 0.8 * a.sway) * Math.PI) / 180, 'YXZ');
        const u = vol.march.uniforms;
        // the sun sits on the horizon ahead; the shared light slides it from left of centre to right over the song
        dirFromAngles(num(p, 'sun', 1.6) + 0.9 * opened, -12 * Math.cos(feel.light), u.uSunDir.value as THREE.Vector3);
        u.uSunSize.value = 0.99915 - 0.00035 * opened - 0.0001 * glowS;

        // fly forward over the sea
        const far = gone * num(p, 'speed', 0.6);
        wind.set(far * 0.02, 0, -far * 0.42);
        (u.uWind.value as THREE.Vector3).copy(wind);
        u.uDetailT.value = far * 0.03;

        const sunI = (4.6 + 3.4 * high) * (1 + 0.35 * glowS + 0.7 * dEnv);
        linColor(pal.accent, u.uSunCol.value as THREE.Vector3).multiplyScalar(sunI);
        col.copy(pal.fg).lerp(pal.accent, 0.35);
        linColor(col, u.uSkyHot.value as THREE.Vector3).multiplyScalar((0.85 + 0.6 * high) * (1 + 0.3 * dEnv));
        linColor(pal.accent2, u.uSkyRose.value as THREE.Vector3).multiplyScalar(0.55 + 0.25 * opened);
        // what shows where the deck opens: dusk going up into night
        col.copy(pal.muted).lerp(pal.accent2, 0.18);
        linColor(col, u.uSkyTop.value as THREE.Vector3).multiplyScalar(0.55);
        col.copy(pal.accent2).lerp(pal.accent, 0.3);
        linColor(col, u.uSeaAmbTop.value as THREE.Vector3).multiplyScalar((0.26 + 0.16 * high) * (1 + 0.6 * glowS));
        linColor(pal.muted, u.uSeaAmbBot.value as THREE.Vector3).multiplyScalar(0.55);
        linColor(pal.bg, u.uDeckAmbTop.value as THREE.Vector3).multiplyScalar(0.02);
        col.copy(pal.accent).lerp(pal.accent2, 0.5);
        linColor(col, u.uDeckAmbBot.value as THREE.Vector3).multiplyScalar(0.12 * (1 + 0.5 * glowS + 0.25 * a.snare + 0.8 * dEnv));
        col.copy(pal.fg).lerp(pal.accent, 0.25);
        linColor(col, u.uPillarCol.value as THREE.Vector3).multiplyScalar(1.6);
        u.uDeckSun.value = 0.08 + 0.1 * opened;
        (u.uMs.value as THREE.Vector2).set(0.3, 0.25);
        u.uSeaCov.value = num(p, 'sea', 0.78) + 0.04 * glowS;
        u.uDeckCov.value = num(p, 'deck', 0.62) * (1.08 - 0.42 * opened);

        // pillars: low and faint until a build lifts them; the drop makes them blaze
        const pk = num(p, 'pillars', 1);
        u.uPillarH.value = 0.4 + (1.8 * buildS + 3.2 * Math.max(dEnv, 0.6 * opened)) * pk;
        u.uPillarI.value = (0.03 + 0.5 * buildS + 1.1 * dEnv + 0.35 * opened + 0.15 * a.kick * opened) * pk;
        const tanX = Math.tan((fov * Math.PI) / 360) * frame.aspect;
        const spec = a.spectrum;
        for (let i = 0; i < PILLARS; i++) {
          const L = layout[i];
          pil[i].set(L.u * 2 * tanX * L.z * 0.85, -L.z, L.w, L.seed);
          const bin = Math.floor(8 + (i / (PILLARS - 1)) * 90);
          bands[i] = approach(bands[i], spec ? spec[bin] ?? 0 : 0, 10, dt);
        }
        (u.uPilBand.value as number[]).splice(0, PILLARS, ...bands);

        const c = vol.composite.uniforms;
        c.uExposure.value = 0.74 * (1 + 0.1 * glowS + 0.12 * dEnv);
        c.uGrain.value = num(p, 'grain', 0.03);
        c.uSat.value = 1.05;
        c.uLift.value = 0.01;
        vol.render(frame, target);
      },
      dispose() {
        vol.dispose();
      },
    };
  },
};
