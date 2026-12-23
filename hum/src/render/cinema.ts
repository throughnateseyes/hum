import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../core/glsl';
import { createFullscreenQuad, makeRenderTarget } from '../core/sceneHelpers';

/**
 * Cinema, the quiet finish (finishPass.ts draws it with the others): what one colourist and one good
 * lens do to footage shot by different people. Nobody should be able to point at it.
 *
 * Before the picture is graded it is looked at, in small copies of THIS frame only (never the frames
 * before it, so scrubbing, playing and a render all grade a moment the same way):
 *
 *   small   the frame at 270 lines, averaged
 *   glow    its highlights, blurred at four sizes and added up again
 *   read    two pixels that say how the frame is lit: see READ
 *
 * The small copies are the same number of lines whatever the picture's size, so a 4K render glows as
 * wide as the preview did.
 */

const LINES = 270;

const LIB = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tIn;
uniform sampler2D tAdd;
uniform vec2 uTexel;    // one texel of tIn
uniform vec2 uCell;     // one pixel of what is drawn, in uv
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

/** the frame made small: every pixel under a cell counts. Alpha is 1 where the picture is shaded
 *  (soft light, skin, sky, mist) and 0 where it is flat colour or a hard edge */
const SMALL = /* glsl */ `${LIB}
void main(){
  vec3 sum = vec3(0.0);
  float lo = 9.0, hi = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec3 c = texture2D(tIn, vUv + (vec2(float(i), float(j)) - 1.5) * 0.25 * uCell).rgb;
    // one broken pixel in a scene must not spoil the reading of the whole frame
    if (any(isnan(c))) c = vec3(0.0);
    c = clamp(c, 0.0, 4.0);
    float l = lum(c);
    lo = min(lo, l);
    hi = max(hi, l);
    sum += c;
  }
  float d = hi - lo;
  gl_FragColor = vec4(sum / 16.0, smoothstep(0.0012, 0.004, d) * (1.0 - smoothstep(0.05, 0.12, d)));
}`;

/** left half: key (log), mean, mean square, how much of it is black. Right half: how much is white, how much is shaded */
const TALLY = /* glsl */ `${LIB}
void main(){
  bool left = vUv.x < 0.5;
  vec2 uv = vec2(fract(vUv.x * 2.0), vUv.y);
  vec2 cell = vec2(uCell.x * 2.0, uCell.y);
  vec4 sum = vec4(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec4 c = texture2D(tIn, uv + (vec2(float(i), float(j)) - 1.5) * 0.25 * cell);
    float l = min(lum(c.rgb), 1.0);
    sum += left ? vec4(log2(l + 0.04), l, l * l, exp(-40.0 * l)) : vec4(smoothstep(0.7, 0.88, l), c.a, 0.0, 0.0);
  }
  gl_FragColor = sum / 16.0;
}`;

/** the tally added up into two pixels */
const READ = /* glsl */ `${LIB}
void main(){
  float x0 = vUv.x < 0.5 ? 0.0 : 0.5;
  vec4 sum = vec4(0.0);
  for (int j = 0; j < 18; j++) for (int i = 0; i < 32; i++) sum += texture2D(tIn, vec2(x0 + (float(i) + 0.5) / 64.0, (float(j) + 0.5) / 18.0));
  gl_FragColor = sum / 576.0;
}`;

/** the light that scatters: every tone gives some, bright ones far more, so nothing switches on */
const GLOW = /* glsl */ `${LIB}
void main(){
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec3 c = min(texture2D(tIn, vUv + (vec2(float(i), float(j)) - 0.5) * 2.0 * uTexel).rgb, 1.6);
    float l = lum(c);
    sum += c * c * (l * l / (l * l + 0.45));
  }
  gl_FragColor = vec4(sum * 0.25, 1.0);
}`;

const DOWN = /* glsl */ `${LIB}
void main(){
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) sum += texture2D(tIn, vUv + (vec2(float(i), float(j)) - 0.5) * 2.0 * uTexel).rgb;
  gl_FragColor = vec4(sum * 0.25, 1.0);
}`;

/** the wider glow, smoothed, laid over the tighter one */
const UP = /* glsl */ `${LIB}
uniform vec3 uWide, uTight;
void main(){
  vec3 sum = texture2D(tIn, vUv).rgb * 4.0;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.5708;
    vec2 e = vec2(cos(a), sin(a));
    sum += texture2D(tIn, vUv + e * uTexel).rgb * 2.0 + texture2D(tIn, vUv + vec2(e.x - e.y, e.x + e.y) * uTexel).rgb;
  }
  gl_FragColor = vec4(sum / 16.0 * uWide + texture2D(tAdd, vUv).rgb * uTight, 1.0);
}`;

/** the grade worked out once for the whole frame, from the two pixels of READ */
export const CINEMA_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vGrade;    // gain, contrast, black to take off
varying vec2 vKind;     // how white the page is, how photographic the picture
uniform sampler2D tRead;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
  vec4 a = texture2D(tRead, vec2(0.25, 0.5));
  vec4 b = texture2D(tRead, vec2(0.75, 0.5));
  float paper = smoothstep(0.25, 0.6, b.x);
  float photo = smoothstep(0.04, 0.25, b.y);
  float spread = sqrt(max(a.z - a.y * a.y, 0.0));

  // exposure: part of the way to a common key. The pull is strongest a stop or so either side of it
  // and lets go again further out, so a black picture stays black and a white-out stays white.
  // Bright pictures are held back less than dim ones are helped: dimmed daylight only looks dull
  float u = (a.x + 1.8) / 1.1;
  float ev = (u > 0.0 ? -0.1 : -0.18) * u * exp(-0.5 * u * u) * (1.0 - paper);
  // contrast: murky pictures get a little more, harsh ones a little less. It turns about one fixed
  // tone: turning about the frame's own middle would make every hit push the highlights down
  float k = clamp((0.2 - spread) * 0.5, -0.04, 0.06) * photo * (1.0 - paper);
  // the darkest twentieth of the frame, brought down toward black where it is nearly there already
  float dark = -log(clamp(a.w / 0.05, 1e-4, 1.0)) / 40.0;
  float off = 0.6 * dark * (1.0 - smoothstep(0.05, 0.16, dark)) * photo;
  vGrade = vec3(exp2(ev), 1.0 + k, off);
  vKind = vec2(paper, photo);
}`;

export const CINEMA = /* glsl */ `
varying vec3 vGrade;
varying vec2 vKind;
uniform sampler2D tGlow;
/* the frame's own clock for the grain: the song's, so a scrub back finds the same grain */
uniform float uSong;
/* the palette's five colours */
uniform vec3 uOwn[5];
vec3 finish(){
  float s = min(uRes.x, uRes.y) / 1080.0;
  vec2 fc = gl_FragCoord.xy;
  float paper = vKind.x, photo = vKind.y;
  vec3 c = texture2D(tMap, vUv).rgb;

  // the lens: past the middle of the picture it gives up a little sharpness and parts the colours by
  // less than a pixel. Flat, drawn pictures are spared: their lines are meant to be hard
  vec2 p = (vUv - 0.5) * uRes / (0.5 * length(uRes));
  float r = length(p);
  float edge = smoothstep(0.55, 1.0, r) * photo * (1.0 - paper);
  if (edge > 0.004) {
    vec2 px = 1.0 / uRes;
    vec2 off = p * edge * 1.0 * s * px;
    vec3 q = vec3(texture2D(tMap, vUv + off).r, c.g, texture2D(tMap, vUv - off).b);
    vec2 d = edge * s * px;
    vec3 soft = texture2D(tMap, vUv + d).rgb + texture2D(tMap, vUv - d).rgb + texture2D(tMap, vUv + vec2(d.x, -d.y)).rgb + texture2D(tMap, vUv + vec2(-d.x, d.y)).rgb;
    c = mix(q, soft * 0.25, 0.45 * edge);
  }
  c = clamp(c, 0.0, 4.0);
  vec3 raw = c;

  // glow: only the light that comes from somewhere else (a bright patch doesn't light itself, so it
  // keeps its colour), and mostly into the dark, so daylight gets no halo and nothing gets haze
  float l0 = lum(c);
  vec3 g = max(texture2D(tGlow, vUv).rgb - c * c * (l0 * l0 / (l0 * l0 + 0.45)), 0.0);
  c += g * (1.0 - min(c, 1.0)) * (1.0 - 0.7 * min(l0, 1.0)) * 0.45 * (1.0 - paper);

  // light falling off to the corners
  c *= 1.0 - r * r * r * 0.1 * (0.3 + 0.7 * photo) * (1.0 - 0.8 * paper);

  // levels, exposure and contrast for the whole frame
  c = max(c - vGrade.z, 0.0) / (1.0 - vGrade.z);
  c *= mix(vGrade.x, 1.0, smoothstep(0.55, 0.95, lum(c)));   // whites are left where they are
  float L = max(lum(c), 1e-4);
  float Lk = 0.35 * pow(L / 0.35, vGrade.y);
  // the print: a gentle S
  float Lc = min(Lk, 1.0);
  Lk += (Lc * Lc * (3.0 - 2.0 * Lc) - Lc) * 0.14 * (1.0 - paper);
  c *= Lk / L;
  // the shoulder: highlights lean into white instead of hitting it, and still get there, so a
  // white-out is white. A white page keeps its white
  float knee = mix(0.88, 0.98, paper);
  vec3 t = clamp((c - knee) / (2.0 * (1.0 - knee)), 0.0, 1.0);
  c = min(c, knee) + 2.0 * (1.0 - knee) * (t - 0.5 * t * t);

  // the stock's colour: the loudest screen colours settle a little and gain weight, and colour thins
  // out in the deepest shadows. More than anything this is what makes strangers look related. The
  // palette's own colours are let through as they are, so a flat orange stays that orange
  L = lum(c);
  float loud = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
  float own = 9.0;
  for (int i = 0; i < 5; i++) own = min(own, distance(raw, uOwn[i]));
  loud = smoothstep(0.4, 1.0, loud) * photo * (1.0 - 0.6 * paper) * (0.2 + 0.8 * smoothstep(0.02, 0.16, own));
  c = mix(vec3(L), c, (1.0 - 0.09 * loud) * mix(0.86, 1.0, smoothstep(0.0, 0.2, L)));
  c *= 1.0 - 0.03 * loud * (1.0 - smoothstep(0.4, 0.8, L));

  // the split: shadows and highlights lean toward the palette's own, black and white stay neutral
  L = lum(c);
  float sh = (1.0 - L) * (1.0 - L) * smoothstep(0.0, 0.18, L);
  float hi = smoothstep(0.2, 0.6, L) * smoothstep(1.0, 0.65, L);
  c += uInkA * sh + uInkB * hi;
  // every scene's black is the same black
  c = uInkC + c * (1.0 - uInkC);

  // grain: one pixel fine, a new one each film frame, mostly in the mid-tones; what is left of it in
  // the darks is only enough to break up banding
  float fr = floor(uSong * 24.0 + 1e-3);
  vec2 go = floor(vec2(h21(vec2(fr, 11.0)), h21(vec2(fr, 23.0))) * 256.0);
  float gs = max(1.0, s);
  vec3 n1 = nz(fc / gs + go).rba;
  vec3 n2 = nz(fc / gs + go.yx + 91.0).bar;
  float n = n1.x + n2.x - 1.0;
  L = lum(c);
  c += (n + (n1 - n2) * 0.25) * (0.0045 + 0.034 * sqrt(max(L, 0.0)) * (1.0 - L));
  return c;
}`;

type Sized = [w: number, h: number];

/** the small copies of the frame that Cinema grades by */
export class CinemaRead {
  private quad = createFullscreenQuad(new THREE.MeshBasicMaterial());
  private mats: Record<'small' | 'tally' | 'read' | 'glow' | 'down' | 'up', THREE.ShaderMaterial>;
  private small = makeRenderTarget(1, 1);
  private tally = makeRenderTarget(128, 36);
  private two = makeRenderTarget(2, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  /** the glow at half, quarter, eighth and sixteenth of `small`, then added back up to `small`'s size */
  private down = [0, 1, 2, 3].map(() => makeRenderTarget(1, 1));
  private up = [0, 1, 2, 3].map(() => makeRenderTarget(1, 1));
  private size: Sized = [0, 0];

  constructor() {
    const mat = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        uniforms: {
          tIn: { value: null },
          tAdd: { value: null },
          uTexel: { value: new THREE.Vector2() },
          uCell: { value: new THREE.Vector2() },
          uWide: { value: new THREE.Vector3(1, 1, 1) },
          uTight: { value: new THREE.Vector3(1, 1, 1) },
        },
        vertexShader: FULLSCREEN_VERT,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    this.mats = { small: mat(SMALL), tally: mat(TALLY), read: mat(READ), glow: mat(GLOW), down: mat(DOWN), up: mat(UP) };
  }

  private fit(w: number, h: number) {
    if (this.size[0] === w && this.size[1] === h) return;
    this.size = [w, h];
    const k = LINES / Math.min(w, h);
    const at = (d: number): Sized => [Math.max(1, Math.round((w * k) / d)), Math.max(1, Math.round((h * k) / d))];
    this.small.setSize(...at(1));
    this.down.forEach((t, i) => t.setSize(...at(2 << i)));
    this.up.forEach((t, i) => t.setSize(...at(1 << i)));
  }

  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, from: THREE.Texture, size: Sized, to: THREE.WebGLRenderTarget, add: THREE.Texture | null = null) {
    m.uniforms.tIn.value = from;
    m.uniforms.tAdd.value = add;
    (m.uniforms.uTexel.value as THREE.Vector2).set(1 / size[0], 1 / size[1]);
    (m.uniforms.uCell.value as THREE.Vector2).set(1 / to.width, 1 / to.height);
    this.quad.mesh.material = m;
    this.quad.render(r, to);
  }

  /** look at `input` (w × h); the answers are `glow` and `read` until the next call */
  look(r: THREE.WebGLRenderer, input: THREE.Texture, w: number, h: number): { glow: THREE.Texture; read: THREE.Texture } {
    this.fit(w, h);
    const { small, tally, read, glow, down, up } = this.mats;
    const sizeOf = (t: THREE.WebGLRenderTarget): Sized => [t.width, t.height];
    this.pass(r, small, input, [w, h], this.small);
    this.pass(r, tally, this.small.texture, sizeOf(this.small), this.tally);
    this.pass(r, read, this.tally.texture, [128, 36], this.two);
    const [d1, d2, d3, d4] = this.down;
    this.pass(r, glow, this.small.texture, sizeOf(this.small), d1);
    this.pass(r, down, d1.texture, sizeOf(d1), d2);
    this.pass(r, down, d2.texture, sizeOf(d2), d3);
    this.pass(r, down, d3.texture, sizeOf(d3), d4);
    // wide to tight: the wider the glow, the warmer and the fainter
    let from = d4;
    for (let i = 3; i >= 0; i--) {
      const wide = up.uniforms.uWide.value as THREE.Vector3;
      const tight = up.uniforms.uTight.value as THREE.Vector3;
      if (i === 0) wide.set(1, 1, 1);
      else wide.set(0.62, 0.58, 0.53);
      tight.setScalar(i === 0 ? 0 : 0.5);
      this.pass(r, up, from.texture, sizeOf(from), this.up[i], i === 0 ? d1.texture : this.down[i - 1].texture);
      from = this.up[i];
    }
    return { glow: this.up[0].texture, read: this.two.texture };
  }

  dispose() {
    for (const m of Object.values(this.mats)) m.dispose();
    for (const t of [this.small, this.tally, this.two, ...this.down, ...this.up]) t.dispose();
    this.quad.dispose();
  }
}
