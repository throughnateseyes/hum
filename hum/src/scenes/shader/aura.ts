import type { FrameContext, TrackAnalysis } from '../../core/types';
import { num } from '../../core/uniforms';
import { Journey } from '../three/telling';
import type { ClockDef, ClockStep } from './lib';
import { HM_LIB, defineClockedShaderScene, sinceKickClock } from './lib';

const fragment = /* glsl */ `
${HM_LIB}
// 0 → ~1 in ~0.15 s after a drop, then a slow ~1.5 s fall
float auBurst(float s) { return clamp((1.0 - exp(-s * 16.0)) * exp(-s * 1.5) * 1.35, 0.0, 1.0); }
float auBand(float x) { return (spectrum(x - 0.03) + spectrum(x) + spectrum(x + 0.03)) / 3.0; }
// colours are blended as light and turned back at the end, or two strong ones meet in grey
vec3 auLin(vec3 c) { return c * c; }

float gBurst, gTens, gKick, gBig, gLight, gSk, gRad;
vec2 gHalf, gHeart;

// the street lamps outside, out of focus: two rows running back to the heart of the light, and their
// long reflections on the wet road under it. soft 1 = through the mist, 0 = through a drop of clear water
vec3 auLamps(vec2 p, float soft) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float row = floor(fi * 0.5);
    float side = mod(fi, 2.0) * 2.0 - 1.0;
    float h = hash11(fi * 5.37 + 2.0);
    float near = 1.0 / (0.42 + row * 0.42 + 0.34 * h);
    vec2 c = gHeart + vec2(side * (0.3 + 0.16 * h), 0.13 + 0.12 * hash11(fi * 9.1 + 3.0)) * near;
    float r = (0.034 + 0.022 * h) * near * (1.0 + 0.1 * gKick + 0.3 * gBurst);
    float band = spectrum(0.05 + 0.055 * fi);
    float lit = (0.3 + 0.9 * band + 0.35 * uFeelIntensity + 0.7 * gBurst) * (0.55 + 0.45 * hash11(fi * 2.13 + 7.0));
    vec3 ink = mod(fi, 3.0) < 1.5 ? uAccent2 : mix(uFg, uAccent2, 0.35);
    if (mod(fi, 5.0) > 3.5) ink = mix(uAccent, uFg, 0.3);
    float d = length(p - c) / r;
    if (d > 6.5 && abs(p.x - c.x) > r * 2.6) continue;
    // a lens gives a lamp a flat disc with a slightly brighter rim
    float w = mix(0.07, 0.34, soft);
    float disc = 1.0 - smoothstep(1.0 - w, 1.0 + w, d);
    float rim = exp(-pow((d - 0.9) / 0.14, 2.0)) * (1.0 - soft) * 0.35;
    sum += auLin(ink) * lit * (disc * 0.95 + rim + 0.13 * exp(-d * d * 0.1));
    // on the road: the same lamp drawn out toward us
    vec2 q = p - vec2(c.x, gHeart.y - 0.11 * near);
    float road = exp(-q.x * q.x / (r * r * 0.9)) * smoothstep(0.03, -0.05, q.y) * exp(q.y * 3.4 / near);
    sum += auLin(ink) * lit * road * 0.42;
  }
  return sum;
}

// the field itself: a heart of light with rings of colour round it, and slower patches of colour about it
vec3 auField(vec2 p, float soft) {
  bool clear = soft < 0.5; // seen through water it is tiny and bent, so the fine weave is left out
  float t = u_clk;
  // kick shockwave: a pressure ring travels out from the heart and shoves the colour ahead of it
  vec2 from = p - gHeart;
  float r = length(from);
  vec2 radial = from / max(r, 0.0001) * smoothstep(0.0, 0.12, r);
  float kx = (r - gSk * 1.25) / 0.16;
  float kAmp = u_punch * u_kickAmp * exp(-gSk * 2.4);
  // drop: a much bigger, slower ring
  float dx = (r - min(uFeelSinceDrop, 9.0) * 0.9) / 0.3;
  float dAmp = gBurst * 0.9;
  vec2 dp = p - radial * (kAmp * 0.1 * exp(-kx * kx) + dAmp * 0.22 * exp(-dx * dx));
  // snare: a quick twist of the fabric
  dp = rot2(0.3 * uSnare * u_punch * exp(-r * 1.4)) * (dp - gHeart) + gHeart;
  // gentle drift so the light reads as cloth, not circles (finer and busier during a build)
  float wf = 1.15 * (1.0 + 1.2 * gTens);
  if (!clear) dp += u_drift * (0.17 + 0.1 * gTens) * vec2(snoise(dp * wf + vec2(t * 0.11, 3.1)),
                                               snoise(dp * wf + vec2(7.4, -t * 0.09)));
  float onPaper = hmIsLight();
  vec3 bg = auLin(uBg);
  vec3 a1 = auLin(uAccent), a2 = auLin(uAccent2);
  // where nothing is lit: the ground deepens away from the light
  vec3 col = mix(bg * mix(0.5, 1.0, onPaper), bg + a1 * 0.05 * (1.0 - onPaper), smoothstep(gHalf.y, -gHalf.y, p.y));

  // patches of colour that wander round the heart, each breathing with its own slice of the sound
  float spread = (1.0 - 0.42 * gTens) * (1.0 + 0.22 * gKick + 1.2 * gBurst);
  float grow = (1.0 - 0.3 * gTens) * (1.0 + 0.25 * gKick + 0.6 * gBurst);
  for (int i = 1; i < 7; i++) {
    if (float(i) >= u_count || clear) break;
    float fi = float(i);
    float h1 = hash11(fi * 7.13 + 1.0);
    float h2 = hash11(fi * 3.71 + 9.0);
    float h3 = hash11(fi * 1.97 + 4.0);
    // they keep to a ring round the heart, so there is always dark left for the light to stand against
    float an = fi * 2.4 + t * (0.1 + 0.08 * h1) * (h2 > 0.5 ? 1.0 : -1.0);
    vec2 c = vec2(cos(an), sin(an)) * gHalf * (0.55 + 0.25 * h3 + 0.12 * sin(t * (0.2 + 0.1 * h2) + h3 * TAU));
    if (gTens > 0.002) c += gTens * 0.02 * vec2(snoise(vec2(fi * 3.3, uTime * 5.0)), snoise(vec2(fi * 5.1 + 9.0, uTime * 5.0)));
    c = mix(c, gHeart, 0.25) * spread;
    float bx = 0.05 + 0.72 * fi / 6.0;
    float band = auBand(bx) * (1.0 + 1.2 * bx);
    float rr = u_softness * (0.3 + 0.24 * h3) * grow * (1.0 + u_bands * 0.9 * band);
    vec2 d = dp - c;
    float wgt = exp(-dot(d, d) / (rr * rr));
    vec3 ci = mod(fi, 3.0) < 0.5 ? mix(a2, a1, 0.4) : mod(fi, 3.0) < 1.5 ? a1 : mix(a1, auLin(uMuted), 0.45);
    col = mix(col, ci, wgt * mix((0.24 + 0.3 * uFeelIntensity + 0.35 * band * u_bands) * gLight, 0.5, onPaper));
  }

  // the heart: deep colour far out, a ring of the second colour, and the light itself in the middle
  float d = length(dp - gHeart) / gRad;
  float far = exp(-d * d * 0.16), body = exp(-d * d * 0.42), ring = exp(-pow((d - 0.98) / 0.42, 2.0)), core = exp(-pow(d * 1.35, 2.6));
  vec3 light = auLin(mix(uAccent2, hmLight(), mix(0.72, 0.42, onPaper)));
  col = mix(col, a1 * mix(0.45, 1.0, onPaper), far * mix(0.55 * gLight, 0.35, onPaper));
  col = mix(col, a1, body * mix(0.85 * gLight, 0.7, onPaper));
  // (behind the glass there is no ring: it is the glow at the far end of the street)
  col = mix(col, a2, mix(ring, 0.8 * exp(-d * d * 1.1), u_glass) * mix(0.8 * gLight, 0.8, onPaper));
  core = mix(core, exp(-d * d * 3.4), u_glass);
  col = mix(col, light * mix(1.35, 1.0, onPaper), core * mix(0.35 + 0.65 * gLight, 0.95, onPaper));
  // a hair of darker air between the core and its ring keeps the shape when everything is bright
  col *= 1.0 - 0.14 * exp(-pow((d - 0.62) / 0.12, 2.0)) * (1.0 - gBurst) * (1.0 - onPaper) * (1.0 - u_glass);

  // the beat blooms in the heart, and the shock fronts catch a little light as they pass
  float pulse = (0.7 * uKick + 0.5 * exp(-uBeatPhase * 6.0) * uLevel) * u_bloom;
  float front = kAmp * exp(-kx * kx) * 0.4 + dAmp * exp(-dx * dx) * 0.6;
  vec3 glow = auLin(mix(uAccent2, hmLight(), 0.4));
  col += glow * (body * pulse * 0.22 + front * 0.16 * exp(-r * 0.8)) * mix(1.0, 0.25, onPaper);
  if (u_glass > 0.001) col = mix(col, col * 0.7 + auLamps(p, soft), u_glass);
  return col;
}

/* ───────── the wet glass (u_glass) ───────── */

// what the water does at one place: xy = where the water shows the world from, z = how much water, w = its shade
vec4 gWet;
void auBead(vec2 d, float r, vec2 centre, float a) {
  if (r <= 0.0) return;
  float q = length(d) / r;
  float m = (1.0 - smoothstep(0.86, 1.04, q)) * a;
  if (m <= gWet.z * 0.6) return;
  // a drop is a little lens: the whole street stands in it, upside down
  vec2 see = centre - d / r * (0.3 + 0.32 * q * q);
  // darker where it turns away at the top, light gathered along the bottom
  float shade = 1.0 - 0.75 * smoothstep(0.55, 1.0, q) * smoothstep(-0.3, 0.8, d.y / r) + 0.55 * smoothstep(0.35, 0.85, q) * smoothstep(0.1, -0.8, d.y / r);
  gWet = vec4(see, max(gWet.z, m), shade);
}
// small drops sitting on the glass: each comes, stays a while and dries
void auStill(vec2 p, float size, float seed, float amount) {
  vec2 g = p / size;
  vec2 id = floor(g);
  float h = hash21(id + seed);
  float life = u_rain * (0.045 + 0.06 * h) + h * 17.0;
  float n = floor(life), f = life - n;
  vec2 k = id + seed * 1.7 + n * 3.13;
  if (hash21(k + 4.1) > amount) return;
  vec2 j = (hash22(k) - 0.5) * 0.5;
  float r = (0.09 + 0.16 * pow(hash21(k + 9.7), 1.6)) * smoothstep(0.0, 0.04, f) * (1.0 - smoothstep(0.75, 1.0, f));
  vec2 d = g - id - 0.5 - j;
  // not quite round
  d *= 1.0 + 0.16 * vec2(sin(d.y * 9.0 + h * 30.0), sin(d.x * 8.0 + h * 50.0));
  auBead(d, r, p - d * size, 1.0);
}
// where a running drop's track lies at one height: it feels its way down
float auTrack(float x, float y, float h) { return x + 0.006 * sin(y * 15.0 + h * 40.0) + 0.0035 * sin(y * 39.0 + h * 90.0); }
// big drops that gather and run, leaving a clear track with beads in it
float auRuns(vec2 p, float width, float seed, float amount) {
  float col = floor(p.x / width);
  float h = hash11(col * 1.93 + seed);
  float s = u_rain * (0.07 + 0.09 * h) + h * 13.0;
  float n = floor(s), f = s - n;
  float k = hash11(col * 3.1 + n * 7.7 + seed);
  if (hash11(k * 91.0 + 3.0) > amount) return 0.0;
  float x = (col + 0.5 + (k - 0.5) * 0.5) * width;
  // stick and slip: it hangs, then lets go
  float go = f - sin(f * TAU * 5.0) / (TAU * 5.0) * 0.92;
  float y = gHalf.y + 0.06 - go * (2.0 * gHalf.y + 0.5);
  float size = (0.014 + 0.011 * k);
  float up = p.y - y;
  float tx = auTrack(x, p.y, k);
  float track = 0.0;
  if (up > 0.0) {
    track = (1.0 - smoothstep(size * 0.55, size * 0.85, abs(p.x - tx))) * exp(-up * 1.7) * smoothstep(0.0, 0.02, up);
    float step1 = size * 2.6;
    float row = floor(p.y / step1);
    float hr = hash21(vec2(row, col + seed + n));
    vec2 c = vec2(0.0, (row + 0.5 + (hr - 0.5) * 0.4) * step1);
    c.x = auTrack(x, c.y, k) + (hr - 0.5) * size * 0.7;
    float br = size * (0.16 + 0.42 * hr * hr) * exp(-max(0.0, c.y - y) * 0.8);
    auBead(p - c, br, c, 0.95);
  }
  // the head: round below, drawn out above
  vec2 d = p - vec2(auTrack(x, y, k), y);
  if (d.y > 0.0) d *= vec2(1.0 + d.y * 16.0, 0.62);
  auBead(d, size, vec2(x, y), 1.0);
  return track;
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  // the short side of the frame is 1, so the light is as big in a tall picture as in a wide one
  vec2 full = vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0));
  vec2 p = (vUv - 0.5) * full;
  gHalf = full * 0.5;
  float t = u_clk;

  gBurst = u_burst * auBurst(min(uFeelSinceDrop, 60.0));
  gTens = clamp(uBuild * u_tension, 0.0, 1.0);
  gKick = uKick * u_punch;
  gSk = u_sinceKick;
  // quiet: a small light low down to one side. Big: it stands in the middle and fills the frame
  gBig = smoothstep(0.35, 0.85, uFeelIntensity);
  gLight = clamp(0.5 + 0.5 * gBig + 0.3 * gBurst, 0.0, 1.0);
  gHeart = gHalf * vec2(mix(-0.34, 0.0, gBig) + 0.1 * sin(t * 0.23), mix(-0.26, -0.03, gBig) + 0.07 * cos(t * 0.19));
  float breathe = 1.0 + 0.12 * uMid + 0.22 * uSub + 0.06 * sin(t * 0.7);
  gRad = u_softness * (0.25 + 0.14 * gBig) * breathe * (1.0 - 0.36 * gTens) * (1.0 + 0.14 * gKick + 0.75 * gBurst);

  vec3 col = auField(p, 1.0);
  if (u_glass > 0.001) {
    // more rain where the song is bigger; a drop throws a handful at the glass
    float amount = clamp(0.3 + 0.45 * uFeelIntensity + 0.35 * gBurst, 0.0, 1.0);
    gWet = vec4(p, 0.0, 1.0);
    auStill(p, 0.036, 3.0, 0.35 + 0.4 * amount);
    auStill(p + 0.017, 0.075, 11.0, 0.25 + 0.5 * amount);
    float track = auRuns(p, 0.15, 5.0, amount) + auRuns(p + vec2(0.06, 0.0), 0.23, 17.0, amount * 0.9);
    // the mist on the glass: it lies over everything, thickens through a build and is gone where water has run
    vec3 air = mix(auLin(uBg), auLin(mix(uAccent, uAccent2, 0.25)), 0.16 + 0.16 * uFeelIntensity);
    float mist = (0.12 + 0.3 * gTens + 0.05 * tnoise(p * 9.0)) * (1.0 - 0.85 * min(1.0, track)) * (1.0 - 0.6 * gBurst);
    vec3 wet = col;
    if (gWet.z > 0.01 || track > 0.01) wet = auField(gWet.z > 0.01 ? gWet.xy : p - vec2(0.0, 0.1), 0.0);
    col = mix(mix(col, air, mist * u_glass), wet * 1.05, min(1.0, track) * 0.8 * u_glass);
    col = mix(col, wet * (0.3 + 1.1 * gWet.w) + air * 0.1, gWet.z * u_glass);
  }
  // too much light rolls off toward white by its brightest channel, so an orange lamp stays orange
  col = max(col, 0.0);
  float top = max(col.r, max(col.g, col.b));
  if (u_glass > 0.001 && top > 0.7) {
    float held = 0.7 + 0.3 * (1.0 - exp(-(top - 0.7) / 0.45));
    col = mix(col * held / top, vec3(held), 0.35 * smoothstep(0.9, 2.4, top));
  }
  col = sqrt(col);

  // warmth: lean toward accent2
  col = mix(col, mix(col, uAccent2, 0.35) * mix(0.75 + 0.25 * luma(col), 1.0, hmIsLight()), u_warmth * 0.6);
  // energy raises saturation
  col = hmSat(col, u_saturation * (0.85 + 0.35 * uEnergy + 0.2 * gBurst));
  // film grain + soft vignette
  col += hmGrain(fc, uTime) * u_grain;
  float vig = smoothstep(0.35, 1.0, length((vUv - 0.5) * vec2(1.25, 1.2)));
  col *= 1.0 - vig * mix(0.4, 0.1, hmIsLight());
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/**
 * How far the drift and the rain have come. For a known song both are worked out for the whole of it at once
 * (Journey), so a jump to any moment lands on the picture that playing up to it would show.
 */
const journeys = new WeakMap<TrackAnalysis, Journey>();
const travelled = (which: 0 | 1, live: (f: FrameContext) => number): ClockStep => (v, f) => {
  const song = f.analysis?.sections.length ? f.analysis : null;
  if (!song) return (v + f.dt * live(f)) % 10000;
  let j = journeys.get(song);
  if (!j) {
    j = new Journey([0, 0], (s, m, dt) => {
      s[0] += dt * (0.5 + 1.5 * m.energy + 1.2 * m.build + 2 * m.gust);
      s[1] += dt * (0.5 + 0.9 * m.energy + 0.5 * m.build + 1.2 * m.gust);
    });
    journeys.set(song, j);
  }
  return j.at(song, f.audio.time)[which] * (which === 0 ? num(f.params, 'speed', 0.2) : 1);
};

/** Strength of the last kick (already shaped by Impact), held until the next one. */
const kickAmpClock: ClockDef = { step: (v, f) => (f.audio.kickHit ? f.audio.kick : v) };

export const aura = defineClockedShaderScene(
  {
    id: 'aura',
    name: 'Aura',
    description:
      'A soft heart of light with rings of colour round it and slow patches of colour about it, on film grain, for sad, ambient or romantic music. It waits small and low to one side in the quiet parts and fills the frame in the big ones; kicks breathe it out and send a soft pressure ring through it, snares twist it, build-ups draw it tight and a drop blows it open. Wet glass puts it outside a window on a rainy night. Pastel on paper palettes, glowing on dark ones.',
    category: 'field',
    style: 'light',
    fragment,
    tags: ['ambient', 'sad', 'romantic', 'dreamy', 'calm', 'soft', 'melancholic', 'warm', 'minimal'],
    light: true,
    params: [
      { id: 'count', label: 'Blobs', group: 'Shape', type: 'number', min: 2, max: 7, step: 1, default: 5 },
      { id: 'softness', label: 'Softness', group: 'Shape', type: 'number', min: 0.2, max: 1.6, step: 0.01, default: 0.7 },
      { id: 'glass', label: 'Wet glass', group: 'Shape', type: 'number', min: 0, max: 1, step: 0.01, default: 0, hint: 'Puts the light outside a window on a wet night: street lamps out of focus, mist on the glass and rain running down it' },
      { id: 'drift', label: 'Drift warp', group: 'Shape', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.45 },
      { id: 'speed', label: 'Speed', group: 'Motion', type: 'number', min: 0, max: 1, step: 0.01, default: 0.2 },
      { id: 'punch', label: 'Kick breath', group: 'Reactivity', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.8, hint: 'Kicks push the blobs out and send a pressure ring; snares twist' },
      { id: 'bands', label: 'Spectrum breath', group: 'Reactivity', type: 'number', min: 0, max: 1.5, step: 0.01, default: 0.7, hint: 'Each blob swells with its own frequency band' },
      { id: 'burst', label: 'Drop burst', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.8 },
      { id: 'tension', label: 'Build tension', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7, hint: 'Build-ups pull the blobs into a tight, shivering knot' },
      { id: 'saturation', label: 'Saturation', group: 'Color', type: 'number', min: 0, max: 1.6, step: 0.01, default: 0.9 },
      { id: 'warmth', label: 'Warmth', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.15 },
      { id: 'bloom', label: 'Beat bloom', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.4 },
      { id: 'grain', label: 'Film grain', group: 'Color', type: 'number', min: 0, max: 0.25, step: 0.005, default: 0.06 },
    ],
    modulations: [
      { source: 'sub', param: 'drift', amount: 0.15 },
      { source: 'energy', param: 'saturation', amount: 0.2 },
      { source: 'sway', param: 'warmth', amount: 0.1 },
    ],
  },
  {
    clk: { step: travelled(0, (f) => num(f.params, 'speed', 0.2) * (0.4 + 1.4 * f.audio.energy + 0.3 * f.audio.mid + 1.2 * f.audio.build)) },
    rain: { step: travelled(1, (f) => 0.5 + 0.9 * f.audio.energy + 0.5 * f.audio.build) },
    sinceKick: sinceKickClock,
    kickAmp: kickAmpClock,
  },
);
