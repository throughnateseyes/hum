/**
 * Drawing a picture at another size without losing its detail.
 *
 * The graphics card's own way of reading a picture looks at the four pixels round a point. A 4K clip in a
 * 1080p frame then skips pixels, more of them at one push-in than the next, and fine things (hair, wires,
 * leaves) sparkle as the camera moves; a 1080p clip cropped into a tall frame comes out soft. SCALED reads
 * the picture the way a photo editor resizes it: every pixel under the one being drawn counts (cubic, the
 * same curve either way), so smaller stays steady and larger stays crisp.
 *
 *   SCALED     a shader function, `scaled(picture, uv, per)`: `per` is how many of the picture's pixels go
 *              into one pixel drawn, each way
 *   keepSize   how large a copy of a clip has to be kept for the picture being made
 */
import type * as THREE from 'three';
import { quality } from '../render/quality';

export const SCALED = /* glsl */ `
/* the cubic's weight at a distance (Catmull-Rom) */
vec4 scaledCubic(vec4 d) {
  d = abs(d);
  return mix((((-0.5 * d + 2.5) * d - 4.0) * d + 2.0) * step(d, vec4(2.0)), (1.5 * d - 2.5) * d * d + 1.0, step(d, vec4(1.0)));
}
vec3 scaled(sampler2D t, vec2 uv, vec2 per) {
  vec2 size = vec2(textureSize(t, 0));
  // larger than it was: between its own pixels; smaller: the curve is as wide as what goes into one pixel
  vec2 wide = clamp(per, 1.0, 8.0);
  // eight reads each way: every pixel up to half size, then every two or more together (the card averages them)
  vec2 gap = max(vec2(1.0), ceil(wide * 0.5 - 0.01));
  vec2 at = uv * size;
  vec2 from = (floor(at / gap - 0.5) - 2.5) * gap;
  vec2 d = (from - at) / wide;
  vec2 s = gap / wide;
  vec4 x0 = scaledCubic(d.x + s.x * vec4(0.0, 1.0, 2.0, 3.0)), x1 = scaledCubic(d.x + s.x * vec4(4.0, 5.0, 6.0, 7.0));
  vec4 y0 = scaledCubic(d.y + s.y * vec4(0.0, 1.0, 2.0, 3.0)), y1 = scaledCubic(d.y + s.y * vec4(4.0, 5.0, 6.0, 7.0));
  vec4 sum = vec4(0.0);
  for (int j = 0; j < 8; j++) {
    float wy = j < 4 ? y0[j] : y1[j - 4];
    if (wy == 0.0) continue;
    for (int i = 0; i < 8; i++) {
      float w = wy * (i < 4 ? x0[i] : x1[i - 4]);
      if (w == 0.0) continue;
      sum += vec4(textureLod(t, (from + vec2(float(i), float(j)) * gap) / size, 0.0).rgb, 1.0) * w;
    }
  }
  return clamp(sum.rgb / sum.w, 0.0, 1.0);
}
`;

/** a shot pushes in on its clip by about this much, and that has to stay sharp as well */
const PUSH = 1.12;
/** a copy hardly smaller than the clip is not worth making: then it is the clip's own size */
const NEARLY = 0.8;

/**
 * How large a copy of a clip (`sw` x `sh`) has to be for the picture this renderer is making: enough to fill it
 * when the clip is cropped to its shape, never more than the clip has, and at most `most` pixels.
 */
export function keepSize(renderer: THREE.WebGLRenderer, sw: number, sh: number, most: number): [number, number] {
  const gl = renderer.getContext();
  const need = Math.max(gl.drawingBufferWidth / sw, gl.drawingBufferHeight / sh) * PUSH;
  let k = need >= NEARLY ? 1 : need;
  k = Math.min(k, Math.sqrt(most / (sw * sh)));
  return [Math.max(2, Math.round(sw * k)), Math.max(2, Math.round(sh * k))];
}

/** a render is being made: the full picture, whatever it takes (live, memory and time are kept for the rest) */
export const rendering = (): boolean => quality.isFrozen;

/** a texture's size in pixels, whatever it holds */
export function sizeOf(t: THREE.Texture): [number, number] {
  const i = t.image as { videoWidth?: number; videoHeight?: number; displayWidth?: number; displayHeight?: number; width?: number; height?: number } | null;
  return [i?.videoWidth || i?.displayWidth || i?.width || 0, i?.videoHeight || i?.displayHeight || i?.height || 0];
}
