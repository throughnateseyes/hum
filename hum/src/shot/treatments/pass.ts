/**
 * Runs a shot's treatment: the stage draws the bed (the footage as the style prints it) into this
 * pass's bed target, and the pass breaks it down into the stage's target. One per stage; the
 * treatments' materials are made once and kept, so a cut into a treated part compiles nothing.
 */
import * as THREE from 'three';
import { Cells } from './cells';
import { Collage } from './collage';
import { Quad, subjectAt, type TreatFrame } from './common';
import type { TreatmentId } from './index';
import { Mosh, type MoshPlan } from './mosh';
import { Readout } from './readout';
import { Signature } from './signature';
import { Sort } from './sort';
import { Subject, type SubjectPicture } from './subject';
import { Trace, type TracePicture } from './trace';

export class TreatPass {
  private bedRT: THREE.WebGLRenderTarget | null = null;
  private readonly quad = new Quad();
  readonly mosh = new Mosh();
  private readonly sort = new Sort();
  private readonly cells = new Cells();
  private readonly readout = new Readout();
  private readonly collage = new Collage();
  private readonly trace = new Trace();
  private readonly signature = new Signature();
  private readonly subject = new Subject();
  private maskRT: THREE.WebGLRenderTarget | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly width: number,
    private readonly height: number,
  ) {}

  /** where the stage draws the bed for a treated shot */
  bedTarget(): THREE.WebGLRenderTarget {
    this.bedRT ??= new THREE.WebGLRenderTarget(this.width, this.height, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    return this.bedRT;
  }

  /** where the stage draws the subject's mask for a subject treatment, through the same footage pass as the bed */
  maskTarget(): THREE.WebGLRenderTarget {
    this.maskRT ??= new THREE.WebGLRenderTarget(this.width, this.height, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    return this.maskRT;
  }

  setMoshPlan(plan: MoshPlan, key: string) {
    this.mosh.setPlan(plan, key);
  }

  private head(m: THREE.ShaderMaterial, f: TreatFrame) {
    const u = m.uniforms;
    u.tBed.value = this.bedTarget().texture;
    (u.uRes.value as THREE.Vector2).set(this.width, this.height);
    u.uFlash.value = f.flash;
    (u.uPaper.value as THREE.Color).set(f.scheme.paper);
    const at = subjectAt(f);
    (u.uFocus.value as THREE.Vector2).set(at.x, at.y);
  }

  /** break the bed down into `target` */
  render(kind: TreatmentId, f: TreatFrame, target: THREE.WebGLRenderTarget | null, extra: { still: boolean; pictures: TracePicture[]; subject?: { look: THREE.Texture | null; pictures: SubjectPicture[]; key: string } }) {
    const r = this.renderer;
    const w = this.width;
    const h = this.height;
    const was = r.getRenderTarget();
    let m: THREE.ShaderMaterial;
    switch (kind) {
      case 'mosh':
        this.mosh.advance(r, this.quad, f.t, w, h);
        this.mosh.update(f, w, h, extra.still);
        m = this.mosh.material;
        break;
      case 'sort':
        this.sort.update(f, w, h);
        m = this.sort.material;
        break;
      case 'cells':
        this.cells.update(f, w, h);
        m = this.cells.material;
        break;
      case 'readout':
        this.head(this.readout.coarse, f);
        this.readout.update(f, w, h, r, this.bedTarget().texture, (mat, rt) => this.quad.draw(r, mat, rt));
        m = this.readout.material;
        break;
      case 'collage':
        this.collage.update(f, w, h, extra.pictures);
        m = this.collage.material;
        break;
      case 'trace':
        this.trace.update(f, w, h, extra.pictures);
        m = this.trace.material;
        break;
      case 'signature':
        this.signature.update(f);
        m = this.signature.material;
        break;
      case 'echo':
      case 'stepout':
      case 'cutouts':
        this.subject.update(kind, f, w, h, { renderer: r, quad: this.quad, bed: this.bedTarget().texture, maskBed: this.maskTarget().texture, look: extra.subject?.look ?? null, pictures: extra.subject?.pictures ?? [], key: extra.subject?.key ?? '' });
        m = this.subject.material;
        break;
      default:
        return;
    }
    this.head(m, f);
    r.setRenderTarget(was);
    this.quad.draw(r, m, target);
  }

  /** every treatment's material, for compiling them ahead of the first cut */
  materials(): THREE.Material[] {
    return [this.mosh.material, this.mosh.tick, this.sort.material, this.cells.material, this.readout.coarse, this.readout.material, this.collage.material, this.trace.material, this.signature.material, this.subject.material, this.subject.capture];
  }

  dispose() {
    this.bedRT?.dispose();
    this.bedRT = null;
    this.mosh.dispose();
    this.sort.dispose();
    this.cells.dispose();
    this.readout.dispose();
    this.collage.dispose();
    this.trace.dispose();
    this.signature.dispose();
    this.subject.dispose();
    this.maskRT?.dispose();
    this.maskRT = null;
    this.quad.dispose();
  }
}
