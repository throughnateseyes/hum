import { defineShaderScene } from '../core/sceneHelpers';
import type { CustomShaderSpec, FrameContext, SceneDef, SceneInit, SceneInstance } from '../core/types';
import { dryRun } from '../render/warmup';

/** one written shader as a scene of its own, not known to the app (stills are drawn from these) */
export const plainShaderScene = (spec: CustomShaderSpec): SceneDef =>
  defineShaderScene({
    id: spec.id,
    name: spec.name,
    description: spec.description,
    category: 'code',
    tags: ['custom', 'generated'],
    params: spec.params,
    modulations: spec.modulations,
    feedback: /\btPrev\b/.test(spec.fragment),
    fragment: spec.fragment,
  });

/**
 * A written scene that is on stage can be written again while it plays (director/sceneLoop.ts looks at it
 * and improves it). It keeps its id, so parts, projects and undo still find it: the scene the app holds
 * stays the same object, and what it draws with is swapped underneath.
 */
interface Written {
  /** what the app holds */
  def: SceneDef;
  /** the code as it is now, and how many times it has been replaced */
  now: SceneDef;
  code: string;
  rev: number;
}
const written = new Map<string, Written>();

/** Turn an AI- or user-written fragment shader into a live scene. The same id again replaces its code. */
export function makeCustomShaderScene(spec: CustomShaderSpec): SceneDef {
  const now = plainShaderScene(spec);
  const code = JSON.stringify([spec.fragment, spec.params]);
  const had = written.get(spec.id);
  if (had) {
    had.now = now;
    if (had.code !== code) had.rev++;
    had.code = code;
    Object.assign(had.def, now, { create: had.def.create });
    return had.def;
  }
  const w: Written = { def: { ...now }, now, code, rev: 0 };
  w.def.create = (init) => playing(w, init);
  written.set(spec.id, w);
  return w.def;
}

/** draws the code as it was when it came on; new code is compiled in the background and takes over once it's ready */
function playing(w: Written, init: SceneInit): SceneInstance {
  let inst = w.now.create(init);
  let rev = w.rev;
  let next: { inst: SceneInstance; rev: number; ready: boolean } | null = null;
  const drop = () => {
    next?.inst.dispose();
    next = null;
  };
  return {
    render(frame: FrameContext, target) {
      if (next && next.rev !== w.rev) drop();
      if (!next && rev !== w.rev) {
        const made = { inst: w.now.create(init), rev: w.rev, ready: false };
        next = made;
        void dryRun(frame.renderer, () => made.inst.render(frame, target)).then(() => (made.ready = true));
      }
      if (next?.ready) {
        inst.dispose();
        inst = next.inst;
        rev = next.rev;
        next = null;
      }
      inst.render(frame, target);
    },
    dispose() {
      drop();
      inst.dispose();
    },
  };
}

export const CUSTOM_SHADER_EXAMPLE = /* glsl */ `void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  float r = length(p);
  float a = atan(p.y, p.x);
  float rings = sin(r * u_density - uTime * 2.0 - uBass * 6.0);
  float spokes = spectrum(fract(a / TAU + 0.5)) * (0.6 + uKick);
  float m = 1.0 - smoothstep(0.0, 0.02, abs(rings) * r - spokes * 0.05);
  vec3 col = mix(uBg, uAccent, m);
  col = mix(col, uAccent2, (1.0 - smoothstep(0.0, 0.35 + uEnergy * 0.2, r)) * uKick);
  gl_FragColor = vec4(col, 1.0);
}`;
