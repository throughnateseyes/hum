import { HM_LIB, defineClockedShaderScene, kickCountClock, sinceKickClock, type ClockDef, type ClockStep } from './lib';
import { num } from '../../core/uniforms';
import type { FrameContext, TrackAnalysis } from '../../core/types';
import { Journey } from '../three/telling';

const fragment = /* glsl */ `
${HM_LIB}

// the mountain's place on the map, in frame heights from the middle
vec2 summit() {
  vec2 at = mix(vec2(0.0, 0.07), vec2(-0.16 * uAspect, 0.03), smoothstep(0.8, 1.5, uAspect));
  return at + 0.02 * vec2(sin(u_clk * 0.6), cos(u_clk * 0.47));
}

// The mountain without its small detail: a high peak, a lower one on its shoulder and one across the bay.
// Cheap enough to ask for twice (once for the ground, once for the shadow it throws).
float massif(vec2 d) {
  float r = sqrt(dot(d, d) + 0.0022);
  vec2 e = d - vec2(0.33, -0.17);
  vec2 f = d - vec2(-0.3, -0.3);
  return exp(-r * 3.6) + 0.42 * exp(-sqrt(dot(e, e) + 0.004) * 4.6) + 0.2 * exp(-dot(f, f) * 24.0);
}

// one kick event: a mound that pops up, overshoots into a crater and settles,
// plus a raised ring that runs outward and bunches the contours as it passes
float kickBump(vec2 p, float age, float seed, float amp) {
  if (age > 4.0) return 0.0;
  vec2 kc = (vec2(hash11(seed * 1.37 + 0.11), hash11(seed * 2.71 + 0.53)) - 0.5) * vec2(uAspect * 0.7, 0.7);
  kc = mix(kc, summit(), step(0.5, u_peak));
  vec2 d = p - kc;
  float r2 = dot(d, d);
  float snap = (1.0 - exp(-age * 38.0)) * exp(-age * 3.2) * cos(age * 8.0);
  float h = u_punch * 0.75 * snap * exp(-r2 * 26.0);
  float front = sqrt(r2) - age * 0.85;
  float fade = exp(-age * 1.5);
  h += u_ripple * fade * (0.32 * exp(-front * front * 140.0) + 0.1 * sin(front * 40.0) * exp(-front * front * 45.0));
  return h * amp * (u_peak > 0.5 ? 0.4 : 1.0);
}

// drop shatter: voronoi plates, each jolted to its own height (+ a little slide)
vec3 plates(vec2 p) {
  vec2 g = p * 3.2;
  vec2 i = floor(g);
  vec2 f = fract(g);
  float best = 8.0;
  vec2 id = vec2(0.0);
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 r = o + hash22(i + o) - f;
    float d = dot(r, r);
    if (d < best) { best = d; id = i + o; }
  }
  return vec3(id, hash21(id + 7.3));
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  float pxs = max(1.0, uResolution.y / 1080.0);
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float t = u_clk;

  // build tension: the map winds into a slow whirl around the centre
  float tens = uBuild * (1.0 - uDrop) * u_tension;
  float rr = length(p);
  bool peak = u_peak > 0.5;
  vec2 top = summit();
  if (peak) {
    // with a mountain the build climbs instead: the map comes closer to the summit
    // (a tall page stands further off, to have the sea above and below it)
    p = top + (p - top) * mix(1.62, 1.12, smoothstep(0.6, 1.4, uAspect)) * (1.0 - 0.55 * u_close);
  } else {
    p = rot2(tens * 1.1 * exp(-rr * 2.2)) * p;
    p *= 1.0 + tens * 0.2; // contract (features pulled in)
  }

  // drop shatter: plates jolt apart and slide
  float sh = uDrop * u_shatter;
  vec3 pl = vec3(0.0);
  if (sh > 0.002) {
    pl = plates(p + vec2(t * 0.05, 0.0));
    p += (hash22(pl.xy + 3.1) - 0.5) * sh * 0.08;
  }

  // evolving height field
  vec2 q = p * u_scale;
  float h;
  float rough = 1.0;           // the summit's own ridges, for what the bass and the kicks push up there
  float shade = 0.0;            // how deep in the mountain's shadow
  const float SEA = -0.16;
  vec2 dt = p - top;
  if (peak) {
    // ridges and gullies run down from the summit; far from it the land is low and quiet
    float slope = massif(dt);
    vec2 w = dt * u_scale * 1.5;
    float n = fbm(w * 0.8 + vec2(t * 0.05, -t * 0.03) + 11.3, 4);
    float ridge = 1.0 - abs(snoise(w * 0.95 + n * 0.55 + 4.0));
    rough = 0.25 + 0.8 * ridge + 0.5 * n;
    h = u_rise * (slope * (1.05 + 0.4 * ridge) + 0.12 * n * smoothstep(0.02, 0.45, slope)) + 0.17 * n - 0.1;
    // … and the sea is all round it
    h -= 0.42 * smoothstep(0.42, 0.95, length(dt * vec2(0.82, 1.0)) + 0.4 * n);
    // the light comes in low from the upper left and lower still in a build
    vec2 L = normalize(vec2(-0.75, 0.66));
    for (int i = 1; i <= 2; i++) {
      float s = 0.13 * float(i);
      shade = max(shade, u_rise * 1.2 * massif(dt + L * s) - h - s * mix(2.5, 1.5, u_close));
    }
    shade = smoothstep(0.0, 0.5, shade);
  } else {
    h = fbm(q + vec2(t * 0.13, -t * 0.07), 5);
    h += 0.35 * snoise(q * 0.45 - vec2(t * 0.05, t * 0.03));
  }
  if (sh > 0.002) h += (pl.z - 0.5) * sh * 1.6;

  // bass lifts a broad, wandering hill; the spectrum carves lobes around it
  vec2 hc = vec2(sin(t * 0.21) * 0.35 * uAspect, cos(t * 0.17) * 0.25);
  if (peak) hc = top;
  vec2 dh = p - hc;
  float hr2 = dot(dh, dh);
  h += u_lift * (0.2 + 0.9 * uBass + 0.4 * uSub) * exp(-hr2 * (peak ? 16.0 : 3.5)) * (peak ? 0.55 * rough : 1.0);
  if (u_spectrum > 0.001 && !peak) {
    float bin = abs(atan(dh.y, dh.x)) / PI * 0.8 + 0.03;
    float sp = (spectrum(bin - 0.03) + spectrum(bin) + spectrum(bin + 0.03)) / 3.0;
    float hr = sqrt(hr2);
    h += u_spectrum * 0.75 * sp * exp(-hr2 * (peak ? 9.0 : 4.0)) * smoothstep(0.0, 0.12, hr);
  }

  // kicks (three alive at once so fast patterns overlap instead of cutting off)
  h += rough * kickBump(p, u_k0Age, u_k0Seed, u_k0Amp);
  h += rough * kickBump(p, u_k1Age, u_k1Seed, u_k1Amp);
  h += rough * kickBump(p, u_k2Age, u_k2Seed, u_k2Amp);

  // contour lines (hairline, anti-aliased with screen-space derivatives)
  // (packed tighter in a build, but not so tight that the lines run together)
  float dens = peak ? u_density * 0.8 : u_density * (1.0 + 0.6 * uEnergy) * (1.0 + tens * 0.35);
  float L = h * dens;
  float fw = max(fwidth(L), 0.0001);
  float dl = abs(fract(L + 0.5) - 0.5) / fw;
  float idx = floor(L + 0.5);
  float major = 1.0 - step(0.5, mod(idx, max(u_major, 1.0)));
  float lw = u_lineWidth * pxs * (1.0 + 0.6 * major);
  float line = 1.0 - smoothstep(lw * 0.5 - 0.5, lw * 0.5 + 0.5, dl);
  line *= 1.0 - smoothstep(0.35, 0.9, fw); // fade where lines would merge into grey (also breaks lines at plate edges)

  // the drop turns the sheet over: dark ink runs out from the summit and the lines light up on it
  vec2 sp = (vUv - 0.5) * vec2(uAspect, 1.0) - top;
  float reach = uFeelSinceDrop * (0.9 + uFeelSinceDrop * 1.6);
  float wob = 0.05 * snoise(sp * 5.0);
  float night = peak ? u_flip * smoothstep(reach + 0.01, reach - 0.01, length(sp) + wob) : 0.0;

  // shaded relief: the slope of the ground against a lamp at the upper left
  vec2 gr = vec2(dFdx(h), dFdy(h)) * uResolution.y * (peak ? 0.24 : 0.2);
  vec3 nn = normalize(vec3(-gr, 1.0));
  float sun = dot(nn, normalize(vec3(-0.6, 0.53, 0.75))) - 0.68;
  float lit = clamp(sun, -0.6, 0.4) * u_relief;
  float land = peak ? smoothstep(SEA - 0.012, SEA + 0.012, h) : 1.0;
  lit *= land;
  shade *= land * u_relief;

  vec3 col = uBg;
  col = mix(col, uMuted, u_fill * 0.6 * smoothstep(-0.6, 0.9, h));
  if (peak) {
    // the water, a shade off the paper and a little darker along the shore
    float shore = exp(-max(SEA - h, 0.0) * 16.0);
    col = mix(mix(uBg, mix(uMuted, uAccent, 0.3), 0.3 + 0.3 * shore), col, land);
    col = mix(col, uAccent2, 0.4 * u_fill * smoothstep(0.7, 2.6, h));
  }
  // lit slopes warm, slopes in shade cool toward the ink
  vec3 day = mix(col, mix(uFg, uAccent, 0.45), clamp(-lit * 0.75 + shade * 0.34, 0.0, 0.75));
  day += (uBg * 0.22 + uAccent2 * 0.07) * max(lit, 0.0) * (1.0 - shade);
  if (night > 0.001) {
    vec3 deep = mix(uFg, uAccent, 0.16) * mix(0.75, 1.0, land);
    deep += uAccent * (max(lit, 0.0) * 1.5 * (1.0 - shade) + 0.18 * smoothstep(0.2, 2.2, h));
    deep += uAccent2 * 0.4 * max(lit, 0.0) * smoothstep(0.7, 2.4, h);
    deep *= 1.0 + 0.9 * min(lit, 0.0);
    day = mix(day, deep, night);
  }
  col = day;
  // the ink's own edge, wet and bright, while it is still running
  float wet = (length(sp) + wob - reach) / 0.02;
  if (peak) col = mix(col, uAccent2, u_flip * exp(-wet * wet) * smoothstep(1.6, 0.8, reach));

  vec3 ink = mix(uFg, uAccent, major);
  ink = mix(ink, mix(uBg, uAccent2, major), night);
  if (peak) {
    // out on the water only a few lines follow the shore, and the shore itself is drawn firmly
    line *= mix(exp(-max(SEA - h, 0.0) * 9.0) * 0.6, 1.0, land);
    float fs = max(fwidth(h), 0.0001);
    line = max(line, 1.0 - smoothstep(0.7 * pxs, 0.7 * pxs + 1.0, abs(h - SEA) / fs));
  }
  col = mix(col, ink, line * mix(0.7, 0.95, major));

  // the newest ripple front glows briefly in accent2 where it crosses lines
  vec2 kc = (vec2(hash11(u_kickN * 1.37 + 0.11), hash11(u_kickN * 2.71 + 0.53)) - 0.5) * vec2(uAspect * 0.7, 0.7);
  float age = u_sinceKick;
  float front = length(p - kc) - age * 0.85;
  kc = mix(kc, top, step(0.5, u_peak));
  float ring = exp(-front * front * 200.0) * exp(-age * 1.5);
  if (peak) {
    // on the mountain it runs downhill instead: line after line lights up from the summit to the shore
    float level = mix(u_rise * 1.6 + 0.3, SEA, 1.0 - exp(-age * 2.6));
    float f = (h - level) / (0.1 + 0.12 * age);
    ring = exp(-f * f) * exp(-age * 1.1) * 1.5 * land;
  }
  col = mix(col, uAccent2, clamp(ring * min(u_ripple, 1.0) * line * 0.8, 0.0, 1.0));

  // crosshair + kick counter at the ripple origin
  if (peak) kc = (vUv - 0.5) * vec2(uAspect, 1.0) - sp; // (the summit's place on the page)
  vec2 kpx = (kc / vec2(uAspect, 1.0) + 0.5) * uResolution;
  vec2 dk = fc - kpx;
  float crossA = peak ? 0.9 : clamp(exp(-age * 0.8), 0.0, 1.0);
  float xh = 0.0;
  if ((abs(dk.x) < 0.5 * pxs + 0.25 && abs(dk.y) < 7.0 * pxs && abs(dk.y) > 2.0 * pxs) ||
      (abs(dk.y) < 0.5 * pxs + 0.25 && abs(dk.x) < 7.0 * pxs && abs(dk.x) > 2.0 * pxs)) xh = 1.0;
  xh = max(xh, hmNumber(floor((dk - vec2(9.0, 3.0) * pxs) / (2.0 * pxs)), u_kickN, 3.0));
  col = mix(col, uAccent2, xh * crossA * step(0.01, u_ripple + u_punch));

  // hairline frame inset
  vec2 e = min(fc, uResolution - fc);
  float inset = 18.0 * pxs;
  float frame = (abs(min(e.x, e.y) - inset) < 0.5 * pxs + 0.25 && e.x >= inset - 1.0 && e.y >= inset - 1.0) ? 1.0 : 0.0;
  col = mix(col, mix(uFg, uBg, night), frame * 0.5 * u_frame);

  // paper tooth (static)
  col += (hash21(fc) - 0.5) * 0.025;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/* Three kick slots: kick n lands in slot n % 3 (kickN is stepped first, so slots see the new count). */
const slotHit = (i: number, f: FrameContext, s: Record<string, number>) =>
  f.audio.kickHit && Math.round(s.kickN) % 3 === i;
const kickSlot = (i: number): Record<string, ClockDef> => ({
  [`k${i}Age`]: { init: 100, step: (v, f, s) => (slotHit(i, f, s) ? 0 : Math.min(v + f.dt, 100)) },
  [`k${i}Seed`]: { step: (v, f, s) => (slotHit(i, f, s) ? s.kickN : v) },
  [`k${i}Amp`]: { step: (v, f, s) => (slotHit(i, f, s) ? 0.55 + Math.min(1, f.audio.kick) * 0.45 : v) },
});

/*
 * What the song has done to the map so far, worked out for the whole song at once, so a jump to any moment
 * lands on the same map as playing up to it: the terrain's clock, how high the mountain stands, how much of
 * the dark ink is still there and how close the view is.
 */
const journeys = new WeakMap<TrackAnalysis, Journey>();
const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-rate * dt));
const WALK = 0;
const RISE = 1;
const FLIP = 2;
const CLOSE = 3;
const told = (which: number, live: ClockStep): ClockStep => (v, f, s, mem) => {
  const song = f.analysis?.sections.length ? f.analysis : null;
  if (!song) return live(v, f, s, mem);
  let j = journeys.get(song);
  if (!j) {
    j = new Journey([0, 0.55, 0, 0], (w, m, dt) => {
      w[WALK] += dt * (0.45 + 1.05 * m.energy + m.build + 2.4 * m.gust);
      w[RISE] = ease(w[RISE], 0.45 + 1.15 * m.energy + 0.3 * m.build + 0.45 * m.gust, m.since < 1.5 ? 6 : 0.9, dt);
      if (m.since < 0.08) w[FLIP] = 1;
      // (back to paper in the verses, and in a build, so that every drop has a sheet to turn over)
      else if (m.since > 6 && (m.energy < 0.62 || m.build > 0.1)) w[FLIP] = ease(w[FLIP], 0, 0.8, dt);
      w[CLOSE] = ease(w[CLOSE], m.build > 0 ? 0.25 + 0.75 * m.build : 0.22 * (1 - m.energy), m.since < 1.5 ? 9 : 1.2, dt);
    });
    journeys.set(song, j);
  }
  return j.at(song, f.audio.time)[which] * (which === WALK ? num(f.params, 'speed', 0.08) : 1);
};

export const topo = defineClockedShaderScene(
  {
    id: 'topo',
    name: 'Topo',
    description:
      'Topographic contour lines of an evolving noise terrain — hairline strokes on cream, every Nth line in the accent colour. Bass lifts a wandering hill and the spectrum carves lobes into it, each kick pops a mound and sends a ridge running outward (with a tiny crosshair), builds wind the map into a tightening whirl and a drop shatters it into plates. It can also draw one mountain on an island that the song raises, with shaded slopes and a shadow.',
    category: 'field',
    style: 'data',
    fragment,
    tags: ['minimal', 'editorial', 'calm', 'scientific', 'clean', 'map', 'instrument', 'focused'],
    light: true,
    params: [
      { id: 'peak', label: 'One mountain', group: 'Shape', type: 'bool', default: false, hint: 'The map shows one island with a high peak: it grows with the song, a build climbs it and the drop turns the sheet to night' },
      { id: 'scale', label: 'Scale', group: 'Shape', type: 'number', min: 0.5, max: 4, step: 0.01, default: 1.5 },
      { id: 'density', label: 'Line density', group: 'Shape', type: 'number', min: 4, max: 40, step: 0.1, default: 12 },
      { id: 'lineWidth', label: 'Line width', group: 'Shape', type: 'number', min: 0.5, max: 3, step: 0.05, default: 1 },
      { id: 'major', label: 'Accent every', group: 'Shape', type: 'number', min: 2, max: 10, step: 1, default: 5 },
      { id: 'speed', label: 'Speed', group: 'Motion', type: 'number', min: 0, max: 0.6, step: 0.005, default: 0.08 },
      { id: 'lift', label: 'Bass lift', group: 'Reactivity', type: 'number', min: 0, max: 2, step: 0.01, default: 0.8 },
      { id: 'ripple', label: 'Kick ripple', group: 'Reactivity', type: 'number', min: 0, max: 2, step: 0.01, default: 1, hint: 'A raised ridge that runs outward from each kick' },
      { id: 'punch', label: 'Kick punch', group: 'Reactivity', type: 'number', min: 0, max: 2, step: 0.01, default: 1, hint: 'Each kick pops a mound that rebounds into a crater' },
      { id: 'shatter', label: 'Drop shatter', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7, hint: 'The drop cracks the map into jolted plates that settle back' },
      { id: 'spectrum', label: 'Spectrum lobes', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.5, hint: 'The spectrum carves lobes around the bass hill (by angle)' },
      { id: 'tension', label: 'Build tension', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'Build-ups wind the map into a whirl, pack the lines tighter and speed it up' },
      { id: 'fill', label: 'Elevation tint', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.3 },
      { id: 'relief', label: 'Relief', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.35, hint: 'Shades the slopes as if a low lamp stood at the upper left' },
      { id: 'frame', label: 'Frame', group: 'Color', type: 'bool', default: true },
    ],
    modulations: [
      { source: 'energy', param: 'density', amount: 0.12 },
      { source: 'bass', param: 'lift', amount: 0.2 },
      { source: 'sway', param: 'scale', amount: 0.04 },
    ],
  },
  {
    // integrated terrain time: calm in silence, quicker in builds, a lurch on the drop
    clk: {
      step: told(WALK, (v, f) => (v + f.dt * num(f.params, 'speed', 0.08) * (0.45 + 0.9 * f.audio.energy + 0.3 * f.audio.bass + 1.6 * f.audio.build * (1 - f.audio.drop) * num(f.params, 'tension', 0.6) + 3 * f.audio.drop)) % 10000),
    },
    rise: { init: 0.55, step: told(RISE, (v, f) => ease(v, 0.45 + 1.15 * f.audio.energy + 0.45 * f.audio.drop, 0.9 + 5 * f.audio.drop, f.dt)) },
    flip: { step: told(FLIP, (v, f) => (f.audio.drop > 0.6 ? 1 : f.audio.energy < 0.45 || f.audio.build > 0.3 ? ease(v, 0, 0.8, f.dt) : v)) },
    close: { step: told(CLOSE, (v, f) => ease(v, f.audio.build * (1 - f.audio.drop), 1.2 + 8 * f.audio.drop, f.dt)) },
    sinceKick: sinceKickClock,
    kickN: kickCountClock,
    ...kickSlot(0),
    ...kickSlot(1),
    ...kickSlot(2),
  },
);
