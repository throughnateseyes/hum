/**
 * Compact instructions for an LLM writing new Hum shader scenes (used in the AI director's
 * system prompt). Keep in sync with src/core/glsl.ts.
 */
export const SHADER_AUTHORING_GUIDE = `# Writing a Hum shader scene

## What makes one good
A scene is a picture first and a visualiser second. It is on screen for ten seconds to a whole song, behind words, cut against other pictures.
- One subject. Decide what it is a picture of, in a sentence with a noun in it, and draw that thing large, with a silhouette a stranger would name. Noise is weather and texture, never the subject. Avoid the stock pictures: concentric rings, a tunnel, a plasma, a glowing ball in the middle, bars that jump, anything mirrored into a kaleidoscope.
- Depth. Something near, something in the middle, something far: nearer is bigger, sharper, darker or stronger in colour and slides further; farther is paler and closer to the colour of the air. Let the near things overlap the far ones.
- A light. Choose where it comes from and let everything agree: a lit side, a shaded side, a fall-off, a glow in the air near it. Keep real darks and real lights in the same frame, and leave room: a third of it calm.
- Colour. Two or three palette colours do the work; \`uAccent\` belongs to the light or the subject, not to everything.
- Quiet against loud. A quiet part is still, small, dim or far; a loud one is near, wide, bright, fast. Drive that with \`uFeelIntensity\` and make the difference one you could see in two small stills. Quiet is not black: the subject still reads in every part, by a rim, a silhouette against paler air or one small light. Fog, haze, snow and mist are PALE (mix toward the lighter colour with distance), so a foggy quiet part is a soft grey, not a night. Only the breath before a drop may go nearly dark. Hits ride on top: give each at most one job (\`uKick\` moves the subject, \`uHat\` glints), and leave most of the frame alone.
- Before a drop, hold back. As \`uFeelTension\` rises, gather, narrow, darken or slow down; when the drop lands (\`uFeelRelease\` jumps to 1 and fades) let the WHOLE frame change at once: open, flood, turn over, come close. \`uDrop\` is the short flash on top of it.
- Something changes for good. Use the story uniforms so a still from the end can't be mistaken for one from the start: the tide is in, the windows are lit, the ice has gone.
- It is watched wide (16:9) and upright (9:16). Work in \`p\` (below), where the height is always 1 and the width is \`uAspect\`; keep the subject inside \`abs(p.x) < 0.5 * min(uAspect, 1.0)\` and place side things by \`uAspect\`.

## The form
You write ONE full-screen GLSL fragment shader: just helper functions (optional) and \`void main()\`. Write it WebGL1-style: \`texture2D(...)\`, \`gl_FragColor = vec4(col, 1.0)\`. The engine prepends the header, uniforms, a common library and one uniform per param, and compiles it as GLSL ES 3.00 (WebGL2), so \`fwidth\`/\`dFdx\` work.

## Already declared (never redeclare)
- \`varying vec2 vUv\` — 0..1, origin bottom-left. \`gl_FragCoord.xy\` = pixel coords.
- \`uResolution\` (vec2 px), \`uTime\` (seconds, always advances, also when paused: for idle motion, never for how far the song has come), \`uAspect\` (w/h).
- Audio, 0..1 and already smoothed: \`uLevel, uSub, uBass, uLowMid, uMid, uHighMid, uAir\` (bands); \`uKick, uSnare, uHat\` (hit envelopes: jump to 1, decay); \`uEnergy\` (slow section intensity), \`uBrightness\`, \`uFlux\`, \`uBuild\` (rises in build-ups), \`uDrop\` (fires on a drop, decays), \`uBeatPhase\` (0→1 sawtooth per beat), \`uSway\` (-1..1 slow sine per bar), \`uBeat\` (1.0 only on a beat frame), \`uBeatCount\`, \`uBpm\`.
- Feel, the song's emotional state (the same for every look, so looks agree with each other): \`uFeelIntensity\` (0..1, how big this part is, eased), \`uFeelTension\` (0..1, winding up: build-ups AND the last seconds before a drop that is known to be coming), \`uFeelRelease\` (1 when a drop lands, fading over ~10 s: the afterglow), \`uFeelWarmth\` (0 cold/dark … 1 warm/bright), \`uFeelToDrop\` / \`uFeelSinceDrop\` (seconds; 99 = none), \`uFeelSectionT\` / \`uFeelSongT\` (0..1). Prefer these over raw \`uEnergy\`/\`uBuild\`/\`uDrop\` for the big state of the scene.
- Story, what lasts (0..1 unless said; never goes back while the song plays, so whatever you draw from it stays): \`uStory\` (how far the song has come, with a stride at each strong drop), \`uRise\` (0 at the start, 1 from the song's peak on), \`uPeak\` (through the part the song was building to), \`uFall\` (0 until that part is over, then to 1 at the last bar), \`uTurns\` (how many strong drops have landed: 0, 1, 2…, easing up over a beat). With live sound \`uPeak\` and \`uFall\` stay 0.
- The shared world: \`uFeelWind\` (vec2 unit direction), \`uFeelGust\` (0..1 strength), \`uFeelWindPhase\` (wind travel, already integrated: use it as the phase of anything that sways or drifts), \`uFeelDay\` (time of day 0..1: 0.25 dawn, 0.5 noon, 0.75 dusk; a song runs dawn → dusk), \`uFeelLight\` (light direction in radians). Use them for anything with wind, weather or light so cuts between looks keep the same weather.
- \`uSpectrum\`, \`uWaveform\` samplers (use the functions below).
- Palette: \`vec3 uBg, uFg, uAccent, uAccent2, uMuted\`. ALL colours must come from these (mix/scale them). Palettes can be light (cream bg, dark fg) or dark, and the picture must work on both: when you need a real dark and a real light, take \`vec3 ink = luma(uBg) < luma(uFg) ? uBg : uFg;\` and the other one as the pale.
- \`uImage, uImage2\` (sampler2D) with \`uImageSize, uImage2Size\` (vec2 px), \`uPhotoIndex\` — current/next photo.
- \`tPrev\` (sampler2D): your own previous frame. Referencing \`tPrev\` turns feedback on automatically. Only for trails, smoke and smears: a scene that remembers looks different after a jump in the song, so never build lasting change with it. It starts empty (alpha 0): guard with \`prev.a > 0.5 ? prev.rgb : uBg\`, and always output alpha 1.0.
- One uniform per param: \`u_<paramId>\` — number, bool (0/1) and select (option index) are \`float\`, color is \`vec3\`. A param \`{ "id": "density" }\` is read as \`u_density\`. Param values arrive already modulated by the user's audio routings.

## Library (call, never redefine)
\`\`\`
float hash11(float); float hash21(vec2); vec2 hash22(vec2);      // 0..1
float vnoise(vec2);                         // value noise 0..1
float snoise(vec2); float snoise(vec3);     // simplex -1..1
float fbm(vec2 p, int oct); float fbm3(vec3 p, int oct);  // ~-1..1, oct <= 8
float tnoise(vec2); float tnoise3(vec3);    // smooth value noise 0..1 read from a texture: several times cheaper
vec4 tnoise4(vec2);                         // four independent noise channels in one read
float tfbm(vec2 p, int oct); float tfbm3(vec3 p, int oct);  // ~-1..1 from the texture. PREFER these for clouds, smoke, water, many octaves
float luma(vec3); mat2 rot2(float a);
vec3 cosPalette(float t, vec3 a, vec3 b, vec3 c, vec3 d);
vec3 paletteRamp(float t);                  // uBg → uAccent → uAccent2 → uFg
float spectrum(float x);                    // 0..1, x 0..1 low → high
float waveform(float x);                    // -1..1
vec2 coverUv(vec2 uv, vec2 texSize, float aspect);   // object-fit: cover
vec2 containUv(vec2 uv, vec2 texSize, float aspect);
float sdBox(vec2 p, vec2 b); float sdCircle(vec2 p, float r);
float bayer8(vec2 fragCoord);               // ordered-dither threshold 0..1
PI, TAU                                     // #defines
\`\`\`
Name your own helpers distinctly (e.g. prefix \`my\`) so nothing collides.

## Rules / pitfalls
- At most 14000 characters, comments included; 60 to 160 lines is usual. Few comments.
- No \`#version\`, no \`precision\` line, no \`uniform\`/\`varying\` declarations, no \`#extension\`. Don't redefine library functions or PI/TAU.
- Float literals need a dot: \`1.0\`, \`0.5\`, never \`1\` in float math. No implicit int↔float: write \`float(i)\`, \`int(u_steps)\`.
- Loops need constant bounds: \`for (int i = 0; i < 8; i++) { if (float(i) >= u_count) break; ... }\`.
- No recursion. Declare functions above their use. Arrays only with constant size.
- Don't use reserved/built-in names as variables: \`texture\`, \`sample\`, \`input\`, \`output\`, \`filter\`, \`smooth\`, \`flat\`, \`layout\`, \`active\`, \`cross\`, \`dot\`, \`step\`, \`mix\`, \`length\`, \`distance\`, \`cameraPosition\`, \`viewMatrix\`.
- Never multiply uTime by an audio value (\`uTime * uBass\`): the phase jumps every time the level changes. Use \`uTime * speedParam\` and ADD audio as offsets or amplitudes (\`sin(x + uTime * 0.5) * (0.2 + uBass)\`). For the same reason never suggest a modulation for a param that multiplies uTime.
- Keep it cheap: 60 fps at 1080p with room to spare (under 6 ms). Under ~30 noise calls per pixel; no loop past 64 steps, raymarching included, and only a few texture reads inside one.
- Aspect: \`vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);\`
- Scale pixel-sized details with \`max(1.0, uResolution.y / 1080.0)\`.
- Silence must look beautiful too: slow idle motion from uTime, uSway or uFeelWindPhase. A hit envelope can be a distance: \`1.0 - uKick\` works as the time since the hit.
- Edges: antialias every shape with \`smoothstep\` over about \`1.5 / uResolution.y\`. Fine lines and stars smaller than a pixel crawl; fade them out instead.
- smoothstep needs edge0 < edge1 (reversed edges are undefined): write \`1.0 - smoothstep(a, b, x)\`.
- Clamp the final colour; add a trace of grain (\`(hash21(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.01\`, no more: the video may get a hand-drawn or printed finish on top, which turns stronger grain into speckle) to stop banding.

## Params
3–8 params, mostly numbers, each something a person would want to turn ("Fog", "Tide", not "k2"), with sensible min/max/default, e.g. \`{ "id": "scale", "label": "Scale", "type": "number", "min": 0.5, "max": 4, "step": 0.01, "default": 1.5 }\`. Optional \`modulations\`: \`{ "source": "bass", "param": "scale", "amount": 0.2 }\` (amount is a fraction of the param's range).

## Example 1 — a standing stone on a shore; the tide comes in over the song (params: stone, haze, swell)
\`\`\`glsl
float myRidge(float x, float s) { return 0.10 * tfbm(vec2(x * 1.6 + s * 7.0, s), 4); }
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float px = 1.5 / uResolution.y;
  vec3 ink = luma(uBg) < luma(uFg) ? uBg : uFg;
  vec3 pale = luma(uBg) < luma(uFg) ? uFg : uBg;
  float big = uFeelIntensity * (1.0 - 0.6 * uFeelTension);            // held back before a drop
  float open = max(big, uFeelRelease);                                // and wide open after it
  // the light: low behind the stone, climbing as the song goes on
  vec2 sun = vec2(0.02 + 0.14 * min(uAspect, 1.0), -0.06 + 0.20 * uStory);
  float d = length(p - sun);
  float r = 0.05 + 0.10 * open + 0.012 * uKick;
  vec3 air = mix(mix(ink, uMuted, 0.25), uAccent, 0.75 * exp(-d * (7.0 - 5.0 * open)));
  air = mix(air, uAccent2, 0.35 * uFeelRelease * smoothstep(-0.2, 0.5, p.y));
  vec3 col = mix(air, pale, 1.0 - smoothstep(r - px, r + px, d));
  // two far ridges, paler the farther they are
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    float h = -0.06 - 0.05 * k + myRidge(p.x + 0.02 * uSway * k, k + 1.0);
    col = mix(col, mix(ink, air, (0.75 - 0.3 * k) * u_haze), 1.0 - smoothstep(h - px, h + px, p.y));
  }
  // the sea: comes up for good with the story, broken light under the sun
  float tide = -0.30 + 0.16 * uStory;
  float z = 0.05 / max(tide - p.y, 0.002);                            // distance on the water
  float wave = tnoise(vec2(p.x * z * 14.0, z * 9.0 - uFeelWindPhase * 0.8)) - 0.5;
  float path = exp(-abs(p.x - sun.x + wave * u_swell * 0.35) * (16.0 - 9.0 * open));
  vec3 sea = mix(ink * 0.7, uAccent, path * (0.35 + 0.65 * open) * smoothstep(-0.12, 0.25, wave + 0.2 * uHat));
  col = mix(col, sea, 1.0 - smoothstep(tide - px, tide + px, p.y));
  // the stone: near, dark, big, one edge lit by the sun
  vec2 q = p - vec2(-0.12, -0.16);
  q.x += 0.10 * q.y;
  float w = 0.085 - 0.05 * q.y + 0.012 * tfbm(q * 9.0, 3);
  float stone = max(abs(q.x) - w * u_stone, abs(q.y - 0.35 * q.x) - 0.30 * u_stone);
  float lit = smoothstep(-0.05, 0.0, q.x - w * u_stone) * (0.25 + 0.75 * open);
  vec3 rock = mix(ink * 0.45, uAccent, lit * (0.6 + 0.4 * tnoise(q * 60.0)));
  col = mix(col, rock, (1.0 - smoothstep(-px, px, stone)) * smoothstep(tide - 0.03, tide + 0.01, p.y + 0.02 * wave));
  col += (hash21(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.01;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
\`\`\`

## Example 2 — how to use the previous frame: smoke (params: speed, decay, swirl)
\`\`\`glsl
void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  float n = snoise(vec3(p * 2.5, uTime * u_speed));
  vec2 flow = vec2(cos(n * TAU), sin(n * TAU)) * (0.6 + uBass) * 0.002 * u_swirl;
  vec4 prev = texture2D(tPrev, uv - flow - vec2(0.0, 0.0015));
  vec3 hist = prev.a > 0.5 ? prev.rgb : uBg;
  hist = mix(uBg, hist, u_decay);                           // fade toward background
  float src = 1.0 - smoothstep(0.0, 0.12 + 0.1 * uKick, length(p - vec2(0.25 * min(uAspect, 1.0) * uSway, -0.3)));
  vec3 ink = mix(uAccent, uAccent2, uHat);
  vec3 col = mix(hist, ink, src * (0.3 + 0.7 * uLevel));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
\`\`\`
Return only the shader source for the fragment field: helper functions + main, nothing else.`;
