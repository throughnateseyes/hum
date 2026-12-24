import * as THREE from 'three';
import type { ParamDef, SceneDef } from '../../core/types';
import { num } from '../../core/uniforms';
import { approach, stepDt } from '../three/common';
import { Journey } from '../three/telling';
import { DropTimer, VolumePipeline, dirFromAngles, linColor, tempoRate } from './volume';

/**
 * Gilded Clouds: realistic volumetric cumulus lit by a low, golden sun on a dusty blue sky,
 * seen from the ground looking up. The bottom of the frame is the hazy horizon (calm for
 * lyrics), the big towers are overhead.
 *
 * The sun stands off to one side, out of the picture, so every tower has a gold flank and a blue
 * one. On the drop the wind gets up and the sun swings into the frame behind the clouds, then it all
 * settles again.
 *
 * Palette roles: bg = zenith sky, muted = horizon haze, fg = deep sky / shadow, accent = cloud
 * highlight, accent2 = the gold in the sunlight.
 */
const params: ParamDef[] = [
  { id: 'cover', label: 'Cloud cover', group: 'Shape', type: 'number', min: 0.2, max: 0.9, step: 0.01, default: 0.52 },
  { id: 'size', label: 'Cloud size', group: 'Shape', type: 'number', min: 0.5, max: 2, step: 0.01, default: 1 },
  { id: 'speed', label: 'Drift', group: 'Motion', type: 'number', min: 0, max: 2, step: 0.01, default: 0.7, hint: 'Follows the tempo' },
  { id: 'swell', label: 'Kick swell', group: 'Reactivity', type: 'number', min: 0, max: 2, step: 0.01, default: 1, hint: 'The clouds swell and glow on the kick' },
  { id: 'dusk', label: 'Quiet dusk', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7, hint: 'The sun sinks and the sky deepens in quiet parts' },
  { id: 'dropGlow', label: 'Drop sunburst', group: 'Reactivity', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.8 },
  { id: 'gold', label: 'Gold', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.85, hint: 'How golden the sunlight is' },
  { id: 'grain', label: 'Film grain', group: 'Color', type: 'number', min: 0, max: 0.1, step: 0.002, default: 0.03 },
];

const fragment = /* glsl */ `
uniform vec3 uSunCol, uZenith, uHorizon, uAmbTop, uAmbBot;
uniform float uCover, uDensity, uSize, uSunGlow, uErosion;

vec3 gcSky(vec3 rd) {
  float y = max(rd.y, 0.0);
  vec3 sky = mix(uHorizon, uZenith, pow(y, 0.42));
  float mu = dot(rd, uSunDir);
  // warm Mie glow around the sun, spreading low along the horizon
  sky += uSunCol * (0.012 * ntHG(mu, 0.8) + 0.04 * pow(max(mu, 0.0), 3.0) * (1.0 - y)) * uSunGlow;
  // sun disc
  sky += uSunCol * 40.0 * smoothstep(0.9997, 0.99985, mu);
  return sky;
}

void main() {
  vec3 ro = uCamPos;
  vec3 rd = ntRay(ntUv());
  vec3 sky = gcSky(rd);
  vec3 col = sky;
  Slab s = Slab(1.3, 3.6, uCover, uDensity, 0.075 / uSize, 0.9 / uSize, 0.018 / uSize, uErosion, 1.0);
  if (rd.y > 0.012) {
    float t0 = (s.lo - ro.y) / rd.y;
    float t1 = min((s.hi - ro.y) / rd.y, t0 + 14.0);
    if (t0 < 70.0) {
      float tHit;
      int steps = int(mix(48.0, 30.0, smoothstep(5.0, 40.0, t0)));
      vec4 c = ntMarch(ro, rd, t0, t1, s, uSunCol, uAmbTop, uAmbBot, 38.0, ntIGN(ntPix()), steps, tHit);
      // aerial perspective: distant clouds melt into the horizon haze
      float fog = 1.0 - exp(-max(tHit > 0.0 ? tHit : t0, 0.0) * 0.045);
      vec3 cl = mix(c.rgb, sky * (1.0 - c.a), fog);
      col = sky * c.a + cl;
    }
  }
  // haze band right on the horizon
  col = mix(col, uHorizon * 1.05, (1.0 - smoothstep(0.0, 0.06, rd.y)) * 0.6);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const gildedClouds: SceneDef = {
  id: 'gilded-clouds',
  name: 'Gilded Clouds',
  description:
    'Realistic volumetric cumulus lit by a low golden sun on a dusty blue sky, seen from the ground looking up. The clouds swell and glow on the kick and drift with the tempo, the sun sinks and the sky deepens in quiet parts, a build piles them higher, and on the drop the wind gets up and the sun swings in behind them. The hazy horizon along the bottom keeps lyrics readable.',
  category: 'form',
  style: 'world',
  tags: ['dreamy', 'calm', 'romantic', 'tender', 'ambient', 'spacious', 'warm', 'soft', 'nature', 'organic', 'acoustic', 'indie', 'realistic'],
  light: true,
  params,
  modulations: [{ source: 'sway', param: 'cover', amount: 0.02 }],
  create(init) {
    const extra = {
      uSunCol: { value: new THREE.Vector3() },
      uZenith: { value: new THREE.Vector3() },
      uHorizon: { value: new THREE.Vector3() },
      uAmbTop: { value: new THREE.Vector3() },
      uAmbBot: { value: new THREE.Vector3() },
      uCover: { value: 0.5 },
      uDensity: { value: 1 },
      uSize: { value: 1 },
      uSunGlow: { value: 1 },
      uErosion: { value: 0.6 },
    };
    const vol = new VolumePipeline({ init, params, fragment, clouds: true, extra });
    const drop = new DropTimer();
    const wind = new THREE.Vector3();
    // how far the clouds have drifted and how far the sun has swung in, worked out for a whole song at once:
    // a jump to any moment finds the same sky that playing up to it would
    const sky = new Journey([0, 0], (st, m, dt) => {
      st[0] += dt * m.rate * (0.6 + 0.5 * m.energy + 0.8 * m.build + 4.5 * m.gust * Math.exp(-m.since * 0.25));
      st[1] = approach(st[1], Math.max(m.gust, m.hush ? 0 : 0.55 * Math.min(1, Math.max(0, (m.energy - 0.7) / 0.2))), m.since < 2 ? 4 : 0.3, dt);
    });
    let gone = 0;
    let swung = 0;
    let dusk = 0.5;
    let swellS = 0;
    const col = new THREE.Color();
    return {
      render(frame, target) {
        const dt = stepDt(frame);
        const a = frame.audio;
        const p = frame.params;
        const pal = frame.palette.c;
        drop.step(frame);
        const dEnv = drop.env * num(p, 'dropGlow', 0.8);
        const quiet = 1 - THREE.MathUtils.smoothstep(a.energy, 0.08, 0.55);
        dusk = approach(dusk, quiet * num(p, 'dusk', 0.7), 0.6, dt);
        swellS = approach(swellS, a.kick * num(p, 'swell', 1), 14, dt);
        const feel = frame.feel;
        // tension also rises in the seconds before a drop the analysis knows about, so the clouds pile up ahead of it
        const build = Math.min(1, Math.max(0, a.build, feel.tension));

        // camera: on the ground, tilted up so the frame's bottom edge sits just above the horizon
        const tall = Math.min(1, Math.max(0, (1 - frame.aspect) / 0.44));
        const fov = vol.fitCamera(frame.aspect, 52, 64 - 13 * tall);
        const pitch = fov / 2 + 1.2;
        vol.camera.position.set(0, 0.03, 0);
        vol.camera.rotation.set((pitch * Math.PI) / 180, 0, 0, 'YXZ');

        // sun: low and golden; sinks toward dusk in quiet parts
        const u = vol.march.uniforms;
        const song = frame.analysis?.sections.length ? frame.analysis : null;
        if (song) [gone, swung] = sky.at(song, a.time);
        else {
          gone += dt * tempoRate(frame) * (0.6 + 0.5 * a.energy + 0.8 * build + 4.5 * drop.env * Math.exp(-Math.min(60, drop.since) * 0.25));
          swung = approach(swung, drop.env, drop.env > swung ? 4 : 0.3, dt);
        }
        // it stands to the left and a little behind us, so the towers are lit and turn blue away from it; the drop swings it in
        const come = swung * Math.min(1, num(p, 'dropGlow', 0.8) / 0.8);
        const edge = (Math.atan(Math.tan((fov * Math.PI) / 360) * frame.aspect) * 180) / Math.PI;
        const out = edge + 66 + 10 * Math.cos(feel.light);
        dirFromAngles(23 - 9 * dusk + 3 * Math.sin(feel.light) + 4 * come, -(out + (edge * 0.52 - out) * come), u.uSunDir.value as THREE.Vector3);

        // drift with the tempo; a build pushes the wind and the drop lets it go
        const far = gone * num(p, 'speed', 0.7);
        wind.set(far * 0.1, 0, far * 0.035);
        (u.uWind.value as THREE.Vector3).copy(wind);
        u.uDetailT.value = far * 0.02;

        col.copy(pal.accent).lerp(pal.accent2, num(p, 'gold', 0.85));
        const sunI = 9.5 * (1 - 0.33 * dusk) * (1 + 0.25 * swellS + 0.5 * dEnv);
        const sun = linColor(col, u.uSunCol.value as THREE.Vector3).multiplyScalar(sunI);
        // a low sun is gold because the air has taken its blue: deeper at dusk and when it stands behind the clouds
        const gold = num(p, 'gold', 0.85);
        sun.y *= 1 - gold * (0.1 + 0.1 * dusk + 0.08 * come);
        sun.z *= 1 - gold * (0.42 + 0.2 * dusk + 0.12 * come);
        // the sky deepens in quiet parts
        col.copy(pal.bg).lerp(pal.fg, 0.18 + 0.4 * dusk);
        linColor(col, u.uZenith.value as THREE.Vector3).multiplyScalar(0.95);
        col.copy(pal.muted).lerp(pal.accent2, 0.15 + 0.2 * build);
        linColor(col, u.uHorizon.value as THREE.Vector3).multiplyScalar(1.3 - 0.5 * dusk);
        linColor(pal.bg, u.uAmbTop.value as THREE.Vector3).multiplyScalar(0.8 - 0.3 * dusk);
        col.copy(pal.fg).lerp(pal.bg, 0.4);
        linColor(col, u.uAmbBot.value as THREE.Vector3).multiplyScalar(0.35);
        u.uCover.value = num(p, 'cover', 0.52) + 0.07 * swellS + 0.1 * build - 0.05 * dEnv;
        u.uDensity.value = 1 + 0.25 * a.bass;
        u.uSize.value = num(p, 'size', 1);
        u.uSunGlow.value = 1 + 2 * dEnv;
        u.uErosion.value = 0.7;

        const c = vol.composite.uniforms;
        c.uExposure.value = 0.76 + 0.12 * swellS + 0.14 * dEnv;
        c.uGrain.value = num(p, 'grain', 0.03);
        c.uSat.value = 1.1;
        c.uLift.value = 0.02;
        vol.render(frame, target);
      },
      dispose() {
        vol.dispose();
      },
    };
  },
};
