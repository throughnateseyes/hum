/**
 * HDR clips (what an iPhone films unless told not to) made into ordinary pictures.
 *
 * The browser turns an HDR clip into a normal picture when it draws it on the page or on a 2D canvas, but
 * hands WebGL the numbers as they are in the file: grey, flat and with the colours pulled together. So a clip
 * that says it is HDR (its light curve is HLG or PQ) goes through one pass here first:
 *
 *   light     the file's numbers back to light, with 1 the white of a sheet of paper (203 nits, ITU-R BT.2408)
 *   colour    from HDR's wide colours to the ones screens and video files share; one that is too strong keeps its
 *             hue and gives up some strength
 *   brightness  everything up to a bright wall stays as bright as it would be in an ordinary clip; lamps, skies
 *             and glints above that are bent into what is left, so they still have shape
 *
 *   ClipTexture  a video texture that does this by itself: whoever draws the clip gets the right picture, the
 *                same from a player as from a decoder (a render)
 *   plainFrame, plainPicture  the same for whoever looks at a frame without three.js (stills, measuring)
 *
 * An ordinary clip goes straight through and costs nothing.
 */
import * as THREE from 'three';

type Curve = 'hlg' | 'pq';

const VERT = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 col;
uniform sampler2D tClip;
uniform bool uPq;

/* an HLG signal to the light of a 1000 nit screen, in paper whites */
vec3 fromHlg(vec3 e) {
  vec3 s = mix(e * e / 3.0, (exp((e - 0.55991073) / 0.17883277) + 0.28466892) / 12.0, step(0.5, e));
  float y = dot(s, vec3(0.2627, 0.6780, 0.0593));
  return s * pow(max(y, 1e-6), 0.2) * (1000.0 / 203.0);
}
vec3 fromPq(vec3 e) {
  vec3 p = pow(max(e, 0.0), vec3(1.0 / 78.84375));
  return pow(max(p - 0.8359375, 0.0) / (18.8515625 - 18.6875 * p), vec3(1.0 / 0.1593017578125)) * (10000.0 / 203.0);
}
/* as it is up to KNEE, then bent so that the brightest an HDR clip usually goes (1000 nits) is just white */
const float KNEE = 0.55, MOST = 1000.0 / 203.0;
float bent(float x) {
  float a = (1.0 - KNEE) * (MOST - KNEE) / (MOST - 1.0);
  return x < KNEE ? x : KNEE + a * (x - KNEE) / (x - KNEE + a);
}
void main() {
  vec3 e = texture(tClip, vUv).rgb;
  vec3 c = uPq ? fromPq(e) : fromHlg(e);
  c = mat3(1.660491, -0.124550, -0.018151, -0.587641, 1.132900, -0.100579, -0.072850, -0.008349, 1.118730) * c;
  float y = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0);
  float low = min(c.r, min(c.g, c.b));
  if (low < 0.0) c = mix(vec3(y), c, y / max(1e-6, y - low));
  float top = max(c.r, max(c.g, c.b));
  float k = top > 0.0 ? bent(top) / top : 1.0;
  // a light far brighter than paper is on its way to white
  c = mix(c * k, vec3(bent(top)), 0.5 * smoothstep(1.0, MOST, top));
  col = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.4)), 1.0);
}`;

/** the canvas HDR frames are turned into ordinary ones on: one for everybody (a browser only allows a few) */
class Plain {
  readonly canvas = new OffscreenCanvas(2, 2);
  readonly gl: WebGL2RenderingContext;
  private readonly uPq: WebGLUniformLocation | null;
  /** whose picture is on it, and which one */
  by: unknown = null;
  version = -1;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL for HDR clips');
    this.gl = gl;
    const p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'the HDR pass failed to compile');
    gl.useProgram(p);
    this.uPq = gl.getUniformLocation(p, 'uPq');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  }

  draw(src: HTMLVideoElement | VideoFrame, curve: Curve, w: number, h: number) {
    const { gl, canvas } = this;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    // (half floats, so the fine steps of a ten bit clip are still there when it is brightened)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, src);
    gl.viewport(0, 0, w, h);
    gl.uniform1i(this.uPq, curve === 'pq' ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

let plain: Plain | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
/** nobody has drawn an HDR clip for this long: its canvas is let go (ms) */
const IDLE = 15000;

function shared(): Plain {
  if (plain?.gl.isContextLost()) plain = null;
  plain ??= new Plain();
  clearTimeout(idle);
  idle = setTimeout(() => {
    plain?.gl.getExtension('WEBGL_lose_context')?.loseContext();
    plain = null;
  }, IDLE);
  return plain;
}

const curveOf = (f: VideoFrame): Curve | null => {
  const t = f.colorSpace.transfer as string | null;
  return t === 'hlg' || t === 'pq' ? t : null;
};

/** is what this player shows HDR, and which kind? */
function curveOfPlayer(v: HTMLVideoElement): Curve | null {
  if (typeof VideoFrame === 'undefined') return null;
  try {
    const f = new VideoFrame(v);
    const curve = curveOf(f);
    f.close();
    return curve;
  } catch {
    return null;
  }
}

const isPlayer = (x: unknown): x is HTMLVideoElement => x instanceof HTMLVideoElement;
const sizeOf = (x: HTMLVideoElement | VideoFrame) => (isPlayer(x) ? [x.videoWidth, x.videoHeight] : [x.displayWidth, x.displayHeight]);

/** a clip's picture as a texture, in ordinary colours whatever it was filmed in */
export class ClipTexture extends THREE.VideoTexture {
  /** the file the player was asked about, and what it is */
  private file = '';
  private curve: Curve | null = null;
  private failed = false;

  /** what is on show: three.js asks for this when it uploads the texture, in the same breath */
  override get image(): HTMLVideoElement {
    const src = super.image as HTMLVideoElement | VideoFrame | null;
    const curve = src && !this.failed ? this.kind(src) : null;
    if (!src || !curve) return src as HTMLVideoElement;
    try {
      const p = shared();
      if (p.by !== src || p.version !== this.version) {
        const [w, h] = sizeOf(src);
        p.draw(src, curve, w, h);
        p.by = src;
        p.version = this.version;
      }
      return p.canvas as unknown as HTMLVideoElement;
    } catch (err) {
      console.warn('[hum] an HDR clip is shown as it is in its file', err);
      this.failed = true;
      return src as HTMLVideoElement;
    }
  }

  override set image(v: HTMLVideoElement) {
    super.image = v;
  }

  private kind(src: HTMLVideoElement | VideoFrame): Curve | null {
    if (!isPlayer(src)) return curveOf(src);
    if (src.readyState < 2) return null;
    if (src.currentSrc !== this.file) {
      this.file = src.currentSrc;
      this.curve = curveOfPlayer(src);
    }
    return this.curve;
  }
}

/**
 * A frame for anyone who reads it through a 2D canvas or a worker: an HDR one as an ordinary picture (the very
 * same as on the stage), and closed; any other just as it is. What comes back is the caller's to close.
 */
export function plainFrame(f: VideoFrame): VideoFrame | ImageBitmap {
  const curve = curveOf(f);
  if (!curve) return f;
  try {
    const p = shared();
    p.draw(f, curve, f.displayWidth, f.displayHeight);
    p.by = null;
    const bmp = p.canvas.transferToImageBitmap();
    f.close();
    return bmp;
  } catch {
    return f;
  }
}

/** what a player shows, to draw on a 2D canvas (an HDR clip's canvas is only good until the next one is drawn) */
export function plainPicture(v: HTMLVideoElement): HTMLVideoElement | OffscreenCanvas {
  const curve = v.readyState < 2 ? null : curveOfPlayer(v);
  if (!curve) return v;
  try {
    const p = shared();
    p.draw(v, curve, v.videoWidth, v.videoHeight);
    p.by = null;
    return p.canvas;
  } catch {
    return v;
  }
}
