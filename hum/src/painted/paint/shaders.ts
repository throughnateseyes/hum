/**
 * The painter's shaders. A shape is painted in its own tile:
 *   SOFTEN         the shape, and the shape softened twice (the softened ones tell how near an edge is)
 *   FILL           the materials that are laid in one go: wash, ink, cut paper, spray, flat, and the ground under strokes
 *   STROKE         ribbons: brush, crayon, pencil, marker, pen
 *   LAY, LAY_INFO  the tile goes down on the picture (lit if the paint is thick, or as a stain if it is transparent)
 */
import { HEAD, SHAPE } from './glsl';

export const SOFTEN_FRAG = /* glsl */ `${HEAD}
in vec2 vP;
uniform sampler2D uA;
uniform vec2 uPix;      // 1 / size of what is read
uniform vec2 uGo;       // which way, in uv a pixel
uniform vec2 uWide;     // how wide the two are, in pixels
uniform vec2 uMost;     // the last texel of the tile, in uv
uniform float uFirst;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uPix;
  vec3 c = texture(uA, uv).rgb;
  if (uFirst > 0.5) c = c.rrr;
  float s = 0.0, m = 0.0, w = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) / 8.0 * 2.2;
    float g = exp(-0.5 * x * x);
    vec3 a = texture(uA, clamp(uv + uGo * x * uWide.x, vec2(0.0), uMost)).rgb;
    vec3 b = texture(uA, clamp(uv + uGo * x * uWide.y, vec2(0.0), uMost)).rgb;
    s += g * (uFirst > 0.5 ? a.r : a.g);
    m += g * (uFirst > 0.5 ? b.r : b.b);
    w += g;
  }
  o = vec4(c.r, s / w, m / w, 1.0);
}
`;

export const FILL_FRAG = /* glsl */ `${HEAD}
${SHAPE}
in vec2 vP;
// KIND: 0 ground under strokes, 1 wash, 2 ink, 3 paper, 4 spray, 5 flat, 6 rubbed (crayon, pencil)
uniform vec4 uStroke;   // angle, length, width, how clearly it shows
uniform float uDeep;    // the most any point is from the edge
uniform float uSolid;   // crayon and pencil: 1 hides what is behind
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oMore;   // when, height, -, 1: all times its alpha

// the edge, unsteady by "much" page units
float edge(vec2 p, float much, float seed, out vec3 m) {
  // a small thing is painted with a small, steadier brush
  much *= clamp(uDeep / 14.0, 0.12, 1.0);
  vec2 w = (n4(p / 17.0 + seed).rb - 0.5) * 2.0 * much + (n4(p / 5.3 + seed * 1.7).rb - 0.5) * much * 0.8;
  m = maskAt(p + w);
  return m.r;
}
// where water ran back into a drying wash: x lightens inside, y the dark crinkled rim
vec2 backrun(vec2 p) {
  vec2 r = vec2(0.0);
  float cell = clamp(uDeep * 2.2, 90.0, 420.0);
  // all of them pushed about by the same slow current, so none is a circle
  vec2 q = p + cloud2(p / (cell * 0.45) + uSeed) * cell * 0.55;
  vec2 i = floor(q / cell);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y);
    vec2 h = ptHash2(c + uSeed * 3.1);
    if (ptHash(c * 1.3 + uSeed) > 0.36) continue;
    vec2 d = q - (c + 0.2 + 0.6 * h) * cell;
    float big = cell * (0.16 + 0.26 * h.x);
    // fronds: a crinkled front, finer and finer
    float l = length(d) + (cloud(p / 21.0 + h * 9.0) * 0.26 + cloud(p / 6.5 + h * 5.0) * 0.09) * min(big, 70.0);
    r.x = max(r.x, (1.0 - smoothstep(big * 0.96, big, l)) * (0.35 + 0.65 * smoothstep(0.0, big, l)));
    // it is only seen on the side the water ran to
    float side = smoothstep(0.05, 0.85, 0.5 + 0.5 * dot(normalize(d + 1e-3), vec2(cos(h.y * 6.28), sin(h.y * 6.28))) );
    r.y += (0.8 * exp(-pow((l - big) / 2.6, 2.0)) + 0.5 * exp(-max(0.0, l - big) / 13.0) * step(big, l)) * side;
  }
  return r;
}

void main() {
  vec2 p = vP;
  vec3 m;
  vec4 f = fieldAt(p);
  float tooth = paper(p);
  float order = sweep(p);
  float height = 0.0;
  vec3 col;
  float a;

  if (KIND == 1) {
    // WASH. Three thin layers of water that don't quite agree about the edge, pigment carried to where they dry
    float dens = 0.0, pool = 0.0, sheet = 0.0; a = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      // the first keeps close to the drawing (unless it is meant to be ragged); the next two wander
      float much = 0.35 + uRough * 1.4 + uRough * uRough * 6.0 + k * (0.5 + uVary * 1.2 + uRough * 5.0);
      float c = edge(p, much, uSeed + k * 11.3, m);
      // unless it is ragged on purpose, the first layer fills the drawing right to its line: what is under it never peeps out
      if (i == 0) c = max(c, (1.0 - smoothstep(0.3, 0.7, uRough)) * smoothstep(0.46, 0.58, maskAt(p).g));
      // a dry brush skips the paper's valleys at a rough edge
      float near = 1.0 - smoothstep(0.5, 0.98, m.b);
      float skip = smoothstep(0.30, 0.44, tooth + 0.6 * (1.0 - near * max(0.0, uRough - 0.2) * 1.7));
      c *= skip;
      float w = i == 0 ? 0.72 : 0.14;
      dens += w * c;
      // pigment is carried out to where the puddle ends: a thin dark line, broken where the edge stayed wet
      float rim = c * pow(smoothstep(0.0, 0.5, 1.0 - m.g), 1.6);
      pool += w * rim * (0.25 + 1.5 * smoothstep(0.25, 0.75, n1(p / 44.0 + uSeed + k * 5.0)));
      a = max(a, c);
    }
    // the white under it keeps to the shape: only a thin stain runs past, never a pale rim
    sheet = a * smoothstep(0.46, 0.62, maskAt(p).g);
    // wet into wet: the edge dissolves, in fingers
    // (a little of it only loosens the edge: the glow of a really wet one would put a halo round every part of a face)
    if (uBleed > 0.0) {
      float wet = smoothstep(0.08, 0.40, uBleed);
      float fing = m.b + (cloud(p / 24.0 + uSeed) * 0.30 + cloud(p / 7.0) * 0.10) * 4.0 * m.b * (1.0 - m.b);
      float away = smoothstep(0.03, mix(0.55, 0.97, uBleed), fing);
      dens = mix(dens, away * 0.98, wet);
      a = mix(a, away, wet);
      sheet = mix(sheet, away * away * smoothstep(0.45, 0.8, m.g), wet);
      pool *= 1.0 - wet;
    }
    // the pigment settles in clouds, gathers low, and runs back
    float broad = clamp(uDeep / 150.0, 0.7, 2.6);
    vec2 q = p + cloud2(p / (120.0 * broad) + uSeed) * 60.0 * broad;
    float big = cloud(q / (210.0 * broad) + uSeed * 0.7);
    float mid = cloud(q / (62.0 * sqrt(broad)) + uSeed * 1.9);
    float flow = 0.86 + (0.62 * big + 0.30 * mid) * (0.25 + 1.2 * uVary);
    // the wash dries paler in the middle of a big shape and heavier toward its foot
    flow += (0.16 * (tileUv(p).y - 0.5) - 0.10 * smoothstep(0.0, uDeep, f.x)) * (0.4 + uVary);
    // a broad brush, when one is asked for: lanes, darker where two meet
    if (uStroke.w > 0.0) {
      vec2 l = turn(-uStroke.x) * (p + cloud2(p / 150.0 + uSeed) * uStroke.z * 0.5);
      float lane = l.y / uStroke.z;
      float id = floor(lane), k = fract(lane);
      float end1 = n1(vec2(l.x / uStroke.y + id * 7.3, id * 3.1 + uSeed));
      flow *= 1.0 + uStroke.w * ((ptHash(vec2(id, floor(uSeed * 9.0))) - 0.5) * 0.40 + (end1 - 0.5) * 0.5 + 0.55 * exp(-min(k, 1.0 - k) * uStroke.z / 2.4) * end1
        + (n1(vec2(l.x / 70.0, l.y / 2.6) + uSeed) - 0.5) * 0.30);
    }
    vec2 br = uVary > 0.02 && uDeep > 34.0 ? backrun(p) * smoothstep(34.0, 70.0, uDeep) : vec2(0.0);
    // paint laid into wet paper has no fronts in it
    br *= uVary * (1.0 - 0.92 * smoothstep(0.1, 0.5, uBleed));
    flow -= br.x * 0.30; flow += br.y * 0.40;
    // granulation: heavy grains lie in the valleys, in drifts
    float clump = n1(p / 2.3 + uSeed) * 0.6 + n1(p / 4.9) * 0.4;
    float gran = (0.5 - tooth) * 1.9 + (clump - 0.5) * 0.7;
    flow *= 1.0 + gran * (0.05 + 0.62 * uGrain * uGrain + 0.12 * uGrain) * (0.45 + 1.1 * smoothstep(-0.2, 0.6, mid + 0.3 * big));
    float d = max(0.0, dens * max(flow, 0.12) + pool * (0.10 + 1.25 * uEdge));

    float t = intoAt(p + cloud2(p / 80.0 + uSeed) * 46.0);
    vec3 da = -log(max(uCol, 0.025)), db = -log(max(uInto, 0.025));
    vec3 D = mix(da, db, t) * (1.0 - 0.18 * 4.0 * t * (1.0 - t));
    // two pigments that part a little as they dry
    D *= 1.0 + vec3(0.16, -0.02, -0.14) * (mid + big + 0.5 * gran * uGrain) * (0.3 + uVary);
    D *= d;
    if (uShadeAmt > 0.0) {
      // the shaded side is a second glaze, hard where the brush began and lost where it was let go
      vec2 g = formAt(f.yz + cloud2(p / 40.0 + uSeed) * 0.22);
      float glaze = g.x * (0.75 + 0.35 * n1(p / 24.0 + 7.0)) + 0.35 * exp(-pow((g.x - 0.30) / 0.10, 2.0)) * step(0.02, g.x) * uEdge;
      D += -log(max(uShade, 0.03)) * glaze * uShadeAmt * 0.95 * smoothstep(0.0, 0.9, dens) * (1.0 + 0.5 * gran * uGrain);
      D *= 1.0 - 0.45 * g.y * uShadeAmt;
    }
    oCol = vec4(D, a);
    oMore = vec4(order * a, 0.0, sheet, a);
    return;
  }

  // the colour under everything else: into, the form, a drift
  float drift = cloud(p / 110.0 + uSeed) + 0.5 * cloud(p / 31.0 + uSeed);
  bool even = KIND == 2 || KIND == 3 || KIND == 5;
  if (even) {
    // one flat colour can't fade: it is rubbed or dragged into the next, grain by grain
    float bite = tooth * 0.55 + n1(p / 1.7 + uSeed) * 0.30 + n1(turn(-uStroke.x) * p / vec2(60.0, 2.6) + uSeed) * 0.35 - 0.6;
    float far = intoAt(p + cloud2(p / 90.0 + uSeed) * 30.0);
    float t = smoothstep(-0.07, 0.07, far - clamp(0.5 - bite * 1.55, 0.03, 0.97));
    col = mixPaint(uCol, uInto, t);
    if (uShadeAmt > 0.0) {
      vec2 g = formRaw(f.yz + cloud2(p / 44.0 + uSeed) * (KIND == 3 ? 0.07 : 0.14));
      float dark = smoothstep(0.50, KIND == 3 ? 0.51 : 0.53, g.x + bite * (uBlock > 0.5 || KIND == 3 ? 0.0 : 0.16 + 0.20 * uGrain));
      float lit = KIND == 3 ? 0.0 : smoothstep(0.955, 0.97, g.y + bite * 0.05);
      // the piece laid over it throws the thinnest of shadows
      if (KIND == 3) col *= 1.0 - 0.16 * uShadeAmt * smoothstep(0.455, 0.5, g.x) * (1.0 - dark);
      col = mixPaint(col, uShade, dark * uShadeAmt);
      col = mix(col, lift(col), lit * uShadeAmt * uLit * 0.6);
    }
  } else {
    float t = intoAt(p + cloud2(p / 60.0 + uSeed) * 40.0);
    col = mixPaint(uCol, uInto, t);
    if (uShadeAmt > 0.0) {
      vec2 g = formAt(f.yz + cloud2(p / 38.0 + uSeed) * 0.16);
      col = mixPaint(col, uShade, g.x * uShadeAmt);
      col = mix(col, lift(col), g.y * uShadeAmt * uLit);
    }
  }

  if (KIND == 7) {
    // MARKER, first pass: a dye soaked in evenly. The strokes over it only darken where they overlap
    a = edge(p, 0.5 + uRough * 5.0, uSeed, m);
    float d = 0.80 + 0.08 * drift + (0.5 - tooth) * 0.10 + 0.10 * uEdge * (1.0 - smoothstep(0.55, 0.95, m.g));
    oCol = vec4(-log(max(col, 0.025)) * d * a, a);
    oMore = vec4(order, 0.0, 1.0, 1.0) * a;
    return;
  }
  if (KIND == 0) {
    // the ground: a thin even coat so nothing shows between the strokes
    a = edge(p, 0.5 + uRough * 5.0, uSeed, m);
    a *= mix(1.0, smoothstep(0.28, 0.5, tooth + 0.4 * smoothstep(0.55, 0.95, m.b)), uRough * 0.8);
    col *= 1.0 + drift * 0.10 * uVary;
    height = 0.12;
  } else if (KIND == 2) {
    // INK. Solid, a little greyer where it was thin, dry streaks where the brush ran out
    a = edge(p, 0.35 + uRough * 5.0, uSeed, m);
    vec2 q = turn(-uStroke.x) * p;
    vec2 u = tileUv(p) - 0.5;
    float along = dot(u, vec2(cos(uStroke.x), sin(uStroke.x))) + 0.5;
    float hair = n1(vec2(q.x / 190.0, q.y / 2.1) + uSeed) * 0.62 + n1(vec2(q.x / 90.0, q.y / 6.5) + uSeed) * 0.38;
    float dry = uGrain * smoothstep(0.35, 1.05, along + cloud(p / 130.0 + uSeed) * 0.7);
    float keep = smoothstep(-0.07, 0.07, hair * 0.8 + tooth * 0.45 - 0.16 - dry * 0.62);
    a *= keep;
    col = mix(col, uPaperCol, (0.05 + 0.10 * uVary) * smoothstep(-0.1, 0.8, drift) + 0.05 * (n1(p / 3.0) - 0.4) * uGrain);
    height = 0.05;
  } else if (KIND == 3) {
    // CUT PAPER. Scissors go straight for a while, then turn
    vec2 c = p / 34.0 + uSeed;
    vec2 w = (texture(uNoise, (floor(c) + smoothstep(0.35, 0.65, fract(c)) + 0.5) / 256.0).rb - 0.5) * (1.0 + uRough * 7.0);
    m = maskAt(p + w);
    // torn when rough: the core of the sheet shows white along the edge
    float torn = (n1(p / 3.4 + uSeed) - 0.5) * 0.5 + (n1(p / 9.0) - 0.5) * 0.5;
    float hard = smoothstep(0.42, 0.58, m.r);
    a = mix(hard, smoothstep(0.42, 0.58, m.g + torn * 0.6), smoothstep(0.45, 0.8, uRough));
    float fib = paperFibre(p * 0.83 + uSeed * 31.0);
    float mott = cloud(p / 22.0 + uSeed);
    col *= 1.0 + drift * 0.05 * uVary + mott * 0.030 + (fib - 0.2) * (0.03 + 0.12 * uGrain) + (paper(p * 1.31 + 90.0) - 0.5) * (0.05 + 0.14 * uGrain);
    vec2 gr = vec2(dFdx(m.g), dFdy(m.g)) * uPx;
    float side = dot(normalize(gr + 1e-5), normalize(uLight.xy + 1e-5));
    float rim = (1.0 - smoothstep(0.52, 0.70, m.g)) * hard;
    float core = smoothstep(0.45, 0.8, uRough) * (1.0 - smoothstep(0.60, 0.95, m.g + torn * 0.5));
    col = mix(col, mix(col, vec3(1.0), 0.55) , core * 0.8);
    col *= 1.0 - rim * side * 0.30 * (0.35 + uEdge);
    height = 0.6;
  } else if (KIND == 4) {
    // SPRAY. Fine mist, denser where the can lingered, dots flung past the edge
    float mist = 0.0;
    float dens = 0.94 + 0.30 * drift * (0.3 + uVary);
    m = maskAt(p);
    float soft1 = mix(m.r, smoothstep(0.02, 0.98, m.b), 0.15 + 0.85 * uBleed);
    float fall = mix(soft1, m.b * 0.8, 0.12);
    for (int i = 0; i < 3; i++) {
      float s = i == 0 ? 1.7 : i == 1 ? 3.1 : 8.5;
      vec2 q = p / s + uSeed * (3.0 + float(i));
      vec2 c = floor(q);
      vec2 h = ptHash2(c + float(i) * 17.0);
      float r = (0.16 + 0.34 * ptHash(c + 5.0));
      float dot1 = 1.0 - smoothstep(r - 0.6 / (s * uPx), r + 0.6 / (s * uPx), length(q - c - 0.3 - 0.4 * h));
      float want = i == 2 ? (0.02 + 0.10 * uRough) * smoothstep(0.02, 0.3, m.b) : fall * dens * (i == 0 ? 0.9 : 0.55);
      mist = max(mist, dot1 * step(ptHash(c + 9.1), want));
    }
    float even = clamp(fall * dens * 1.08, 0.0, 1.0);
    a = mix(even, max(even * even, mist), 0.25 + 0.7 * uGrain);
    a = max(a, m.r * (1.0 - uGrain) * 0.55 * dens);
    col *= 1.0 + drift * 0.08 * uVary;
  } else if (KIND == 6) {
    // rubbed ground under crayon and pencil: a breath of colour on the paper's peaks
    a = edge(p, 0.6 + uRough * 4.0, uSeed, m);
    float rub = smoothstep(0.38, 0.75, tooth + 0.16 * drift) * mix(0.72, 0.30, uGrain);
    // full opacity: the sheet itself is under it, so what is behind doesn't come through the wax
    vec3 sheet = mix(mix(uPaperCol, uPaperCol * col, 0.35), col, 0.28 - 0.18 * uGrain);
    float solid = uSolid * smoothstep(0.35, 0.65, m.r);
    col = mix(sheet, col, rub / max(1.0 - (1.0 - rub) * (1.0 - solid), 1e-3));
    a = a * mix(rub, 1.0, solid);
  } else {
    // FLAT, but by hand: poster colour, almost even
    a = edge(p, uRough * 5.0, uSeed, m);
    col *= 1.0 + drift * 0.10 * uVary + (tooth - 0.5) * 0.16 * uGrain;
  }
  a = clamp(a, 0.0, 1.0);
  oCol = vec4(clamp(col, 0.0, 1.0) * a, a);
  oMore = vec4(order, height, 0.0, 1.0) * a;
}
`;

export const STROKE_FRAG = /* glsl */ `${HEAD}
in vec2 vP; in vec2 vRun; in vec4 vHand; in vec4 vPaint;
uniform float uPx, uGrain, uVary, uDry, uShow;
// MEDIA: 0 gouache brush, 1 oil brush, 2 crayon, 3 pencil, 4 marker, 5 ink brush, 6 pen
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oMore;

void main() {
  float s = vRun.x, v = vRun.y;
  float len = vHand.x, w = max(vHand.y, 0.05), seed = vHand.z;
  float x = v * w;
  float px = 1.0 / uPx;
  float along = clamp(s / len, 0.0, 1.0);
  float ends = min(s, len - s);
  float tooth = MEDIA == 3 ? paper(vP * 1.9 + 7.0) * 0.7 + paper(vP) * 0.3 : MEDIA == 2 ? paper(vP * 1.45 + 7.0) * 0.6 + paper(vP) * 0.4 : paper(vP);
  vec3 col = vPaint.rgb;
  float load = vPaint.a;
  float a, height = 0.0;

  // how far out of the stroke, 1 at its rim: a flat brush is squarer than a pen
  float cap = max(0.0, 1.0 - ends / w);
  bool brush = MEDIA <= 1 || MEDIA == 5;
  // hairs: fine and coarse, long along the stroke
  float fine = n1(vec2(s / 85.0 + seed * 7.0, x / 1.35 + seed * 31.0));
  float mid = n1(vec2(s / 130.0 + seed * 3.0, x / 4.2 + seed * 17.0));
  float hair = fine * 0.55 + mid * 0.45;
  float rim;
  if (brush) {
    // each hair starts and lets go at its own place
    float late = (n1(vec2(seed * 13.0, x / 2.6 + seed * 5.0)) - 0.35) * w * 1.1;
    float c2 = max(0.0, 1.0 - (ends - max(0.0, late)) / (w * 0.7));
    rim = pow(pow(abs(v), 3.2) + pow(c2, 3.2), 1.0 / 3.2);
    rim += (n1(vec2(s / 23.0 + seed, v * 1.5 + seed * 9.0)) - 0.5) * 0.22;
  } else if (MEDIA == 4) {
    rim = max(abs(v), 1.0 - ends / max(1.5, w * 0.25)) + (n1(vec2(s / 30.0, seed * 9.0 + v)) - 0.5) * 0.10;
  } else {
    rim = length(vec2(v, cap)) + (n1(vP / 1.9 + seed) - 0.5) * (MEDIA == 2 ? 0.55 : MEDIA == 3 ? 0.35 : 0.10);
  }
  float aa = max(px / w, 0.02) * 0.9;
  float body = 1.0 - smoothstep(1.0 - aa * 1.5, 1.0 + aa * 0.5, rim);

  if (MEDIA == 0 || MEDIA == 1) {
    // it leaves the brush thick and runs dry toward the end
    float dry = clamp((1.0 - load) * 0.9 + uDry * smoothstep(0.35, 1.05, along) , 0.0, 1.2);
    // thick paint breaks into streaks where it runs out. (Let the weave do it and a canvas punches rows of dots)
    float skip = MEDIA == 0 ? tooth : n1(vec2(s / 17.0 + seed * 3.0, x / 1.7 + seed * 23.0));
    float hold = hair * 0.75 + mix(0.22, skip * 0.45, MEDIA == 0 ? 1.0 : smoothstep(0.35, 0.8, dry));
    a = body * smoothstep(-0.06, 0.10, hold - dry * 0.80 + 0.02);
    float shift = (mid - 0.5) * 0.7 + (fine - 0.5) * 0.5;
    if (MEDIA == 0) {
      col *= 1.0 + shift * 0.14 * uShow;
      height = 0.25 + 0.25 * hair + 0.35 * smoothstep(0.72, 0.95, abs(v)) ;
      a *= 0.96;
    } else {
      // two paints on one brush, not quite stirred
      vec3 warm = col * vec3(1.13, 1.02, 0.84), cool = col * vec3(0.84, 0.97, 1.13);
      col = mix(col, mix(cool, warm, smoothstep(0.3, 0.7, n1(vec2(s / 160.0 + seed, x / 5.5 + seed * 11.0)))), 0.25 + 0.6 * uVary);
      col *= 1.0 + shift * 0.34 * uShow;
      float ridge = smoothstep(0.55, 0.88, abs(v)) * (1.0 - smoothstep(0.88, 1.02, abs(v)));
      height = (0.30 + 0.75 * hair + 0.55 * ridge + 0.5 * smoothstep(0.78, 0.97, along)) * (1.0 - 0.6 * dry);
      height *= clamp(w / 7.0, 0.35, 1.6);
    }
  } else if (MEDIA == 2) {
    // CRAYON: wax catches the peaks, skips the valleys, crumbs along the way
    float press = load * (1.0 - 0.35 * v * v) + (n1(vec2(s / 38.0 + seed * 5.0, seed)) - 0.5) * 0.35;
    float hold = tooth * 1.15 + (n1(vP / 1.5 + seed) - 0.5) * 0.35;
    a = body * smoothstep(0.0, 0.26, hold - (1.02 - press) * (0.55 + 0.65 * uGrain));
    a *= 0.90;
    col *= 1.0 + (n1(vP / 2.2 + seed * 3.0) - 0.5) * 0.12;
    height = 0.25 * a;
  } else if (MEDIA == 3) {
    // PENCIL: graphite, silvery, finer than the crayon
    float press = load * (1.0 - 0.25 * v * v) + (n1(vec2(s / 26.0 + seed * 5.0, seed)) - 0.5) * 0.25;
    float hold = tooth * 0.9 + (n1(vP / 0.9 + seed * 5.0) - 0.5) * 0.6;
    a = body * smoothstep(-0.10, 0.42, hold - (1.0 - press) * (0.35 + 0.55 * uGrain));
    a *= 0.40 + 0.45 * press;
  } else if (MEDIA == 4) {
    // MARKER: a see-through dye. Colour is laid as density, so strokes that overlap darken
    float d = 0.13 + 0.07 * (hair - 0.5) + 0.10 * smoothstep(0.84, 0.97, abs(v)) + 0.16 * (1.0 - smoothstep(0.0, w * 0.8, ends)) * n1(vec2(seed * 40.0, 2.0));
    d *= 0.25 + 1.1 * uShow;
    float skip = smoothstep(0.0, 0.10, hair + tooth * 0.4 - 1.05 * uGrain * smoothstep(0.55, 1.0, along) + 0.05);
    a = body * mix(1.0, skip, step(0.02, uGrain));
    oCol = vec4(-log(max(col, 0.025)) * d * a, a);
    oMore = vec4(vHand.w, 0.0, 1.0, 1.0) * a;
    return;
  } else if (MEDIA == 5) {
    float dry = clamp((1.0 - load) + uDry * (0.25 + 0.95 * smoothstep(0.25, 1.0, along)), 0.0, 1.2);
    a = body * smoothstep(-0.05, 0.06, hair * 0.8 + tooth * 0.42 - dry * 0.72 + 0.03);
    height = 0.05;
  } else {
    // PEN: wet, sure, a little fuller at the ends; dry: it skips on the peaks
    float skip = smoothstep(-0.05, 0.08, tooth * 0.55 + n1(vec2(s / 15.0 + seed * 9.0, v + seed)) * 0.75 - uDry * 1.02 - (1.0 - load) * 0.5 + 0.10);
    a = body * mix(1.0, skip, step(0.02, uDry));
  }
  a = clamp(a, 0.0, 1.0);
  oCol = vec4(clamp(col, 0.0, 1.0) * a, a);
  oMore = vec4(vHand.w, height, 0.0, 1.0) * a;
}
`;

/** what both laying shaders agree on: how much of the tile's paint reaches the picture here */
const REACH = /* glsl */ `${HEAD}
${SHAPE}
in vec2 vP;
uniform sampler2D uTile, uMore, uClip;
uniform vec4 uTileUv;      // the tile's first pixel on the picture, 1 / size of the tile's texture
uniform float uHold;       // 1: strokes stop near the shape's edge (0: a line, it is its own shape)
uniform float uOver;       // how far, in softened mask, they may pass it
uniform float uHasClip;
uniform vec2 uWhole;       // 1 / size of the picture
uniform float uOpacity;
uniform float uSoften;     // the edge dissolves (bleed), for paints that don't do it themselves
uniform float uFrag;       // picture pixels a pixel here (the info picture is half as big)
float reach() {
  float r = uHasClip > 0.5 ? texture(uClip, gl_FragCoord.xy * uFrag * uWhole).r : 1.0;
  if (uHold > 0.5) {
    vec3 m = maskAt(vP + (n4(vP / 6.0 + uSeed).rb - 0.5) * (0.6 + uRough * 4.0));
    float wide = 0.5 - uOver;
    float in1 = max(m.r, smoothstep(wide - 0.08, wide + 0.08, m.g + (n1(vP / 3.0 + uSeed) - 0.5) * 0.3 * step(0.01, uOver)));
    // (the paint itself stops at the shape's edge, half way down the blur: it has to be gone by then)
    if (uSoften > 0.0) in1 = mix(in1, smoothstep(0.38, mix(0.66, 0.95, uSoften), m.b + (n1(vP / 2.9 + uSeed) + n1(vec2(vP.x + vP.y, vP.y - vP.x) / 2.3 + uSeed) - 1.0) * 0.36 * m.b * (1.0 - m.b) * 4.0 * uGrain), smoothstep(0.08, 0.40, uSoften));
    r *= in1;
  }
  return r;
}
vec2 here() { return (gl_FragCoord.xy * uFrag - uTileUv.xy) * uTileUv.zw; }
`;

export const LAY_FRAG = /* glsl */ `${REACH}
uniform int uMode;         // 0 opaque paint, 1 stain: what is under it, times this, 2 stain on bare page, 3 body under a stain, 4 cut, 5 a cast shadow
uniform float uRelief;     // how strongly light rakes the paint's height
uniform float uGloss;
uniform vec2 uThrow;       // where the shadow falls
out vec4 o;
void main() {
  vec2 uv = here();
  if (uMode == 5) {
    vec3 m = maskAt(vP - uThrow);
    float s = smoothstep(0.05, 0.95, mix(m.g, m.b, 0.45)) * uOpacity;
    if (uHasClip > 0.5) s *= texture(uClip, gl_FragCoord.xy * uFrag * uWhole).r;
    o = vec4(uShade * 0.35 * s, s);
    return;
  }
  vec4 c = texture(uTile, uv);
  float r = reach();
  if (uMode == 4) { o = vec4(0.0, 0.0, 0.0, clamp(c.a * r, 0.0, 1.0)); return; }
  if (uMode == 0) {
    vec3 col = c.a > 1e-4 ? c.rgb / c.a : vec3(0.0);
    if (uRelief > 0.0) {
      vec2 d = uTileUv.zw * max(1.0, uPx * 0.8);
      float hx = texture(uMore, uv + vec2(d.x, 0.0)).g - texture(uMore, uv - vec2(d.x, 0.0)).g;
      float hy = texture(uMore, uv + vec2(0.0, d.y)).g - texture(uMore, uv - vec2(0.0, d.y)).g;
      float lit = -(hx * uLight.x + hy * uLight.y) * uRelief;
      lit = lit / (1.0 + abs(lit) * 1.2);
      col *= 1.0 + lit * 0.62;
      col += uLightCol * pow(max(0.0, lit), 2.0) * uGloss;
    }
    float a = clamp(c.a * r * uOpacity, 0.0, 1.0);
    o = vec4(clamp(col, 0.0, 1.0) * a, a);
    return;
  }
  // a stain. Over bare page it leaves the page's own colour; full opacity leaves the paper white under it
  vec3 T = exp(-c.rgb * r * mix(0.45, 1.0, uOpacity));
  float cov = clamp(texture(uMore, uv).b * r, 0.0, 1.0);
  float body = smoothstep(0.78, 1.0, uOpacity);
  if (uMode == 3) { o = vec4(uPaperCol * cov * body, cov * body); return; }
  if (uMode == 1) { o = vec4(T, 1.0); return; }
  float least = 1.0 - min(T.r, min(T.g, T.b));
  o = vec4(max(vec3(0.0), uPaperCol * (T - (1.0 - least))), least);
}
`;

export const LAY_INFO_FRAG = /* glsl */ `${REACH}
uniform float uGlow, uGround;   // uGround: there is a solid ground under the strokes, laid first
uniform int uMode;         // 0: when, glow, height over what is there; 1: the first paint here
out vec4 o;
void main() {
  vec4 c = texture(uTile, here());
  vec4 i = texture(uMore, here());
  float a = clamp(c.a * reach() * 1.4, 0.0, 1.0);
  vec3 v = i.a > 1e-4 ? i.rgb / i.a : vec3(uTime.x, 0.0, 0.0);
  float t0 = min(v.r, uGround > 0.5 ? sweep(vP) : 1.0);
  if (uMode == 1) o = vec4(0.0, 0.0, 0.0, a > 0.12 ? t0 : 1.0);
  else o = vec4(v.r, uGlow, min(1.0, v.g * 0.6), a);
}
`;

export const CLIP_FRAG = /* glsl */ `${REACH}
out vec4 o;
void main() {
  float a = uHold > 0.5 ? smoothstep(0.35, 0.65, reach()) : 0.0;
  o = vec4(a, a, a, 1.0);
}
`;

/** the finished picture, small numbers, its outermost texels empty */
export const OUT_FRAG = /* glsl */ `${HEAD}
uniform sampler2D uA;
uniform vec2 uWhole;
uniform float uIsInfo;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uWhole;
  vec4 c = texture(uA, uv);
  if (uIsInfo > 0.5) { o = c; return; }
  vec2 e = min(gl_FragCoord.xy, 1.0 / uWhole - gl_FragCoord.xy);
  if (min(e.x, e.y) < 1.0) { o = vec4(0.0); return; }
  float d = (ptHash(gl_FragCoord.xy) - 0.5) / 255.0;
  o = clamp(c + d * step(0.002, c.a), 0.0, 1.0);
  o.rgb = min(o.rgb, o.a);
}
`;

/** one tile of paper that repeats: r how high it stands, g its fibres */
export const PAPER_FRAG = /* glsl */ `
precision highp float;
uniform float uPaperKind, uPaperGrain, uSize;
out vec4 o;
vec2 grad(vec2 i, vec2 per, float s) {
  i = mod(i, per) + s;
  vec3 q = fract(vec3(i.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33);
  float a = fract((q.x + q.y) * q.z) * 6.2831853;
  return vec2(cos(a), sin(a));
}
// gradient noise that repeats every "per" cells, -1..1
float g(vec2 p, vec2 per, float s) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.5 * mix(mix(dot(grad(i, per, s), f), dot(grad(i + vec2(1, 0), per, s), f - vec2(1, 0)), u.x),
    mix(dot(grad(i + vec2(0, 1), per, s), f - vec2(0, 1)), dot(grad(i + vec2(1, 1), per, s), f - vec2(1, 1)), u.x), u.y);
}
float at(vec2 uv, float cells, float s) { return g(uv * cells, vec2(cells), s); }
vec2 pick(vec2 i, float per, float s) {
  i = mod(i, per) + s;
  vec3 q = fract(vec3(i.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// bumps with no direction to them: a sheet pressed against felt
float bumps(vec2 uv, float cells, float s) {
  vec2 w = vec2(at(uv, cells * 0.5, s + 4.0), at(uv, cells * 0.5, s + 6.0)) * 0.5 / cells;
  float h = at(uv + w, cells, s) * 0.62 + at(uv - w, cells * 2.0, s + 1.0) * 0.40 + at(uv, cells * 0.5, s + 2.0) * 0.30;
  return h > 0.0 ? h * 0.8 : h * 1.15;   // broad tops, narrower dips
}
// single fibres, short and bent, a few in every cell
float hairs(vec2 uv, float cells, float s) {
  float h = 0.0;
  vec2 p = uv * cells;
  vec2 i = floor(p);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 c = i + vec2(x, y);
    vec2 r = pick(c, cells, s), q = pick(c, cells, s + 40.0);
    if (q.y > 0.28) continue;
    vec2 d = p - c - r;
    float a = q.x * 6.2831853;
    d = vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a));
    d.y += (d.x * d.x - 0.4) * (r.x - 0.5) * 0.9;
    float l = 0.35 + 0.75 * r.y;
    h = max(h, (1.0 - smoothstep(0.03, 0.11, abs(d.y))) * (1.0 - smoothstep(l * 0.7, l, abs(d.x))) * (0.35 + 0.65 * q.y / 0.28));
  }
  return h;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float h, f = max(hairs(uv, 40.0, 5.0), hairs(uv, 64.0, 9.0) * 0.7);
  if (uPaperKind < 0.5) h = at(uv, 128.0, 1.0) * 0.5 + at(uv, 220.0, 2.0) * 0.4;                          // smooth
  else if (uPaperKind < 1.5) {                                                                          // cold pressed: pebbles
    h = bumps(uv, 88.0, 1.0) + at(uv, 230.0, 3.0) * 0.30;
  } else if (uPaperKind < 2.5) {                                                                        // rough: bigger, deeper
    h = bumps(uv, 58.0, 1.0) * 1.3 + at(uv, 190.0, 3.0) * 0.36;
  } else if (uPaperKind < 3.5) {                                                                        // canvas: threads over and under
    vec2 q = uv * 96.0 + vec2(at(uv, 24.0, 1.0), at(uv, 24.0, 2.0)) * 0.22;
    vec2 c = floor(q), k = fract(q) - 0.5;
    float over = mod(c.x + c.y, 2.0);
    float warp = (1.0 - 3.2 * k.x * k.x) * (0.62 + 0.38 * cos(k.y * 3.14159) * (over > 0.5 ? 1.0 : -1.0));
    float weft = (1.0 - 3.2 * k.y * k.y) * (0.62 + 0.38 * cos(k.x * 3.14159) * (over > 0.5 ? -1.0 : 1.0));
    h = (max(warp, weft) - 0.62) * 1.7 + at(uv, 40.0, 3.0) * 0.35 + at(uv, 200.0, 7.0) * 0.18;
  } else if (uPaperKind < 4.5) {                                                                        // newsprint: pulp, laid lines
    h = g(uv * vec2(60.0, 180.0), vec2(60.0, 180.0), 1.0) * 0.35 + at(uv, 200.0, 2.0) * 0.45 + (f - 0.2) * 0.30;
    f = max(f * 0.6, smoothstep(0.55, 0.8, at(uv, 110.0, 9.0)));
  } else h = at(uv, 150.0, 1.0) * 0.45 + at(uv, 64.0, 2.0) * 0.30 + (f - 0.2) * 0.35;                     // card
  o = vec4(clamp(0.5 + 0.5 * h * (0.55 + 0.75 * uPaperGrain), 0.0, 1.0), clamp(f, 0.0, 1.0), 0.0, 1.0);
}
`;
