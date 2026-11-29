/**
 * Draws a run of shots (see src/shot/sequence.ts; used by the footage looks and src/dev/shot.ts).
 *
 * For any song time it finds the shot on screen and draws, back to front:
 *   the mask   the style's windows (red and green), when it cuts any
 *   the bed    the footage, region by region in the tones the style asks for; one of Hum's looks full
 *              frame; or a flat ink card
 *   the frame  the style's shapes and type, pinned to the picture on its grid
 *
 * Every shot has its own colours (a footage shot's come from its clip; a card or a look borrows the
 * colours of the footage next to it), its own style arrangement and its own speed curve.
 */
import type { CameraId } from '../inside/cameraIds';
import * as THREE from 'three';
import type { Rect } from '../render/legibility';
import { finished, lyricsOn, noteCut, noteType } from '../render/typeRoom';
import { dryRun } from '../render/warmup';
import { FULLSCREEN_VERT } from '../core/glsl';
import type { Palette, TrackAnalysis } from '../core/types';
import type { Footage, FootageState } from './footage';
import { FootagePass } from './footage';
import { Ground } from './ground';
import { frameGrid } from './grid';
import { CAM_Z, FOV, frameSize, toneOf, type Bed, type Labels, type StyleContext, type StyleShot } from './kit';
import { lean } from '../feeling';
import { cameraOf } from '../moments';
import { LookPlayer } from './lookPlayer';
import { inkInside, inkScheme } from './inkDress';
import type { InkSet } from './inks';
import { schemeFor, type Scheme, type ShotPalette } from './palette';
import { usesRing, withMotion, type MotionCurve, type MotionId } from './motion';
import { FrameRing, RATE, type RingFrame } from './ring';
import { planFootage, shownOf, type Sequence, type Shot } from './sequence';
import { SLOW, slowMotionOf, slowMotionUsers, stepping, type SlowMotion } from './slowmo';
import { STILL_AT, type Anchor } from './stills';
import { STYLES } from './styles';
import { GROUND, inkBox, isOverPicture, isType } from './type';
import { clamp01, dice, easeInCubic, smooth } from './time';
import type { TreatmentId } from './treatments';
import { unit, type TreatFrame } from './treatments/common';
import type { MoshPlan, MoshSegment } from './treatments/mosh';
import { TreatPass } from './treatments/pass';
import { isSubjectTreatment } from './treatments';
import type { SubjectPicture } from './treatments/subject';
import { maskFor } from '../cutout/mask';
import { InsidePass } from '../inside/pass';
import type { InsidePalette } from '../inside/palettes';
import { insidePalette } from '../inside/palettes';
import { hasEdges } from '../depth/edges';
import { hasRange, noteInside, type Reading } from '../inside/reading';
import { InsideShot } from '../inside/shot';
import type { SungWord } from '../inside/layout';
import type { Drawn } from '../inside/drawn';
import type { FormWish } from '../inside/formIds';
import { drawnKey, type Room } from '../inside/drawnIds';

export interface StageClip {
  /** the clip's or photo's id in the library (the cut-out model reads its file by it) */
  id?: string;
  /** the video behind it; null for a still stand-in picture */
  footage: Footage | null;
  texture: THREE.Texture;
  aspect: number;
  /** seconds (a still lasts for ever) */
  duration: number;
  palette: ShotPalette;
  /** a still of a video clip at full size (its library thumbnail until that is ready), for the
   *  treatments that lay several pictures out at once (Collage, Trace) */
  still?: THREE.Texture | null;
  /** the points of the picture worth pointing at (stills.ts), for Trace */
  anchors?: Anchor[];
  /** the file's name, for Trace's readouts */
  name?: string;
  /** how far away things in it are, for Inside (null: not being read) */
  reading?: Reading | null;
}

export interface StageOptions {
  seq: Sequence;
  analysis: TrackAnalysis;
  /** at least one; footage shots take them in turn */
  clips: StageClip[];
  /** the song's title, for small type */
  title: string;
  /** the built-in look a 'look' shot cuts to full frame */
  lookId: string;
  /** false inside the app, where the store already knows the song (the dev page has to tell it) */
  tellStore?: boolean;
  /**
   * The shot's own clip opened a second time, for a style that shows two moments of it at once (Split)
   * when there is only one clip. `index` is the clip's place in `clips`. Null: no second player.
   */
  echo?: (index: number) => StageClip | null;
  /** true inside the app: a look starts from the moment it is first drawn, not from the start of its
   *  shot (replaying seconds of a look to catch up would stall the cut) */
  live?: boolean;
  /** Inside: the colours of the whole video, and the words that stand in a shot */
  inside?: { palette: InsidePalette; words: (shot: Shot) => { words: SungWord[]; sung: boolean; hush?: boolean }; drawn?: (shot: Shot) => Drawn | null; form?: (shot: Shot, clip: StageClip) => FormWish | null; camera?: (shot: Shot) => CameraId | undefined };
  /** the inks a drawn or printed finish prints this clip's shots in, at song time t (null: the clip's own scheme) */
  inks?: (p: ShotPalette, t: number) => InkSet | null;
  /** do the song's lyrics show over a shot? (its type then keeps to the top of the frame) */
  lyrics?: (shot: Shot) => boolean;
  /** the footage shot just before this run, when it is one (a moshed cut is pushed by its motion) */
  before?: { start: number; end: number; layout: number; treatment: TreatmentId };
}

interface Rig {
  shot: Shot;
  /** the shot's speed curve, with its motion laid over it (motion.ts) */
  curve: MotionCurve;
  /** what the clip does in time; undefined for a still, a card or a look, and for plain playing */
  motion: MotionId | undefined;
  palette: ShotPalette;
  scheme: Scheme;
  clip: StageClip | null;
  /** the second clip some of the style's regions show (Split), or null */
  alt: StageClip | null;
  look: LookPlayer | null;
  frame: THREE.Group;
  mask: THREE.Group | null;
  style: StyleShot | null;
  /** how the picture is broken down ('none' for a card or a look) */
  treatment: TreatmentId;
  /** Collage and Trace: the other pictures they lay out */
  pieces: StageClip[];
  /** Inside: the shot's place, made when it is first drawn (`key`: what it was made from) */
  inside: { shot: InsideShot; key: string } | null;
  /** the style's lines of type, how far each has left for a lyric (0..1), and is any straight on the picture? */
  type: { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; away: number }[];
  over: boolean;
}

/** a picture as a treatment that lays several out reads it: a clip by its full-size still */
const asPicture = (c: StageClip) => ({ texture: c.still ?? c.texture, aspect: c.aspect, anchors: c.anchors, name: c.name });

/** the shot's colours as one of Hum's palettes, so a look can be dressed in them */
const asLookPalette = (s: Scheme): Palette => ({ id: 'shot', name: 'shot', bg: s.paper, fg: s.ink, accent: s.accent, accent2: s.second, muted: s.mid });

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class ShotStage {
  /** anything that went wrong building the shots (an unknown look id, a look that failed to start) */
  errors: string[] = [];
  /** which picture steers the clips live, when pictures share players (newer pictures get larger numbers) */
  who = 0;
  private rigs: Rig[] = [];
  private readonly looks: LookPool = new Map();
  private seq: Sequence | null = null;
  private active: Rig | null = null;
  private readonly pass = new FootagePass();
  private readonly frameScene = new THREE.Scene();
  private readonly maskScene = new THREE.Scene();
  private readonly frameCam: THREE.PerspectiveCamera;
  private maskRT: THREE.WebGLRenderTarget | null = null;
  private readonly blit: { scene: THREE.Scene; camera: THREE.Camera; material: THREE.ShaderMaterial };
  private readonly clear = new THREE.Color();
  private readonly black = new THREE.Color(0, 0, 0);
  private readonly bed: Bed = { tone: [0, 0, 0], rect: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()], zoom: [1, 1, 1], src: [0, 0, 0] };
  /** breaks a treated shot's picture down; made when a shot first needs it */
  private treat: TreatPass | null = null;
  /** the clip's recent frames, for Echo and Slices; made when a shot first needs it */
  private ring: FrameRing | null = null;
  /** slow motion (shared by the stages on this renderer), once a shot of this stage has used it */
  private slow: SlowMotion | null = null;
  /** the song time settle() last put the clips on (a render), or null when they are followed live */
  private settled: number | null = null;
  /** where follow() last put the clip, to tell a stutter's jump from playback drifting */
  private followed: { rig: Rig; t: number; at: number } | null = null;
  /** draws inside shots; made when a shot first needs it */
  private insidePass: InsidePass | null = null;
  private insideOf: StageOptions['inside'];
  private inkOf: StageOptions['inks'];
  private ground: Ground | null = null;
  /** the shot whose type was last drawn, and when (song time) */
  private typeRig: Rig | null = null;
  private typeAt = 0;
  private analysis: TrackAnalysis | null = null;
  private labels: Labels = { title: '', part: '', time: '', tempo: '' };

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly width: number,
    private readonly height: number,
  ) {
    this.frameCam = new THREE.PerspectiveCamera(FOV, width / height, 0.1, 80);
    const material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `precision highp float; varying vec2 vUv; uniform sampler2D tMap; uniform float uFlash; void main() { gl_FragColor = vec4(mix(texture2D(tMap, vUv).rgb, vec3(1.0), uFlash), 1.0); }`,
      uniforms: { tMap: { value: null }, uFlash: { value: 0 } },
      depthTest: false,
      depthWrite: false,
    });
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.blit = { scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), material };
  }

  get shots(): { shot: Shot; curve: MotionCurve; palette: ShotPalette; scheme: Scheme }[] {
    return this.rigs;
  }

  build(o: StageOptions) {
    this.dispose();
    this.errors = [];
    this.seq = o.seq;
    const { seq } = o;
    const curves = planFootage(
      seq,
      o.clips.map((c) => c.duration),
    );
    const { halfW, halfH } = frameSize(this.width / this.height);
    const grid = frameGrid(halfW, halfH);
    const footageShots = seq.shots.filter((s) => s.kind === 'footage');
    const clipOf = (s: Shot) => o.clips[s.footageIndex % o.clips.length];
    const altOf = (s: Shot): StageClip | null => {
      if (s.kind !== 'footage' || s.alt === undefined) return null;
      const i = s.alt % o.clips.length;
      return s.altEcho ? (o.echo?.(i) ?? null) : o.clips[i];
    };
    const labels: Labels = { title: o.title, part: seq.part, time: clock(seq.partStart), tempo: `${Math.round(60 / seq.beat)} BPM` };
    this.labels = labels;
    this.analysis = o.analysis;
    this.insideOf = o.inside;
    this.inkOf = o.inks;

    for (const shot of seq.shots) {
      // a card takes the colours of the footage it leads into; a look, of the footage it follows
      const neighbour = shot.kind === 'card' ? (footageShots.find((s) => s.start >= shot.end) ?? footageShots[0]) : ([...footageShots].reverse().find((s) => s.end <= shot.start) ?? footageShots[0]);
      const clip = shot.kind === 'footage' ? clipOf(shot) : null;
      const alt = altOf(shot);
      const palette = (clip ?? (neighbour ? clipOf(neighbour) : o.clips[0])).palette;
      const inks = o.inks?.(palette, shot.start + 0.01) ?? null;
      const scheme = inks ? inkScheme(inks, palette) : schemeFor(palette);
      // a clip's motion (a photo has none: it ignores the setting)
      const motion = clip?.footage && shot.motion && shot.motion !== 'play' ? shot.motion : undefined;
      const curve = withMotion(curves[shot.index], shot, seq, motion ?? 'play');

      // one player per look, kept from one build to the next: starting a look costs a scene and its
      // render targets, and a part of the song should not pay that again
      let look: LookPlayer | null = null;
      if (shot.kind === 'look' && o.lookId) {
        // in the app the players are shared by every stage on this renderer (a new look instance is
        // made at every cut, and each would otherwise start the look again); elsewhere, by this stage
        const pool = o.live ? sharedLooks(this.renderer) : this.looks;
        const key = `${o.lookId}|${this.width}x${this.height}`;
        const had = pool.get(key);
        look = had && had.analysis === o.analysis ? had.look : null;
        if (!look) {
          try {
            had?.look.dispose();
            look = new LookPlayer(this.renderer, o.lookId, this.width, this.height, o.analysis, asLookPalette(scheme), o.tellStore ?? true);
            if (o.live) look.catchUp = 0;
            else look.start(shot.start);
            pool.set(key, { look, analysis: o.analysis });
          } catch (err) {
            look = null;
            pool.delete(key);
            this.errors.push(`look "${o.lookId}": ${err instanceof Error ? err.message : String(err)}`);
          }
        }
      }

      const frame = new THREE.Group();
      frame.visible = false;
      this.frameScene.add(frame);
      let style: StyleShot | null = null;
      let mask: THREE.Group | null = null;
      // a style that is one big word needs a real word: without one (the song has lyrics, so its title isn't
      // set) the picture plays plain. The part's name ("CHORUS") is never the word.
      const wordless = (shot.style === 'poster' && !shot.word) || ((shot.style === 'window' || shot.style === 'caption') && !shot.word && !labels.title);
      const factory = shot.kind === 'card' ? STYLES.card : shot.kind === 'footage' && shot.style && !wordless ? STYLES[shot.style] : null;
      if (factory) {
        const ctx: StyleContext = {
          halfW,
          halfH,
          width: this.width,
          height: this.height,
          grid,
          scheme,
          beat: seq.beat,
          start: shot.start,
          end: shot.end,
          partStart: seq.partStart,
          layout: shot.layout,
          rnd: dice(shot.layout + 7),
          words: seq.words,
          word: shot.word,
          labels,
          tone: toneOf(shot.colour),
          colour: shot.colour,
          energy: seq.energy,
          cuts: palette.cuts,
          lyrics: !!o.lyrics?.(shot),
          arrive: shot.arrive,
          leave: shot.leave,
          freeze: curve.freeze,
          clipFrom: curve.footage(shot.start),
          altFrom: alt ? (shot.altFrom ?? (curve.footage(shot.start) + alt.duration * 0.5) % Math.max(0.25, alt.duration - 0.25)) : null,
        };
        try {
          style = factory(ctx);
          frame.add(style.object);
          if (style.mask) {
            mask = new THREE.Group();
            mask.visible = false;
            mask.add(style.mask);
            this.maskScene.add(mask);
          }
        } catch (err) {
          style = null;
          this.errors.push(`style "${shot.style || shot.kind}": ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      const treatment: TreatmentId = shot.kind === 'footage' ? (shot.treatment ?? 'none') : 'none';
      // Collage's fragments and Trace's other tiles: the shot's other pictures, each once
      const pieces = treatment === 'collage' || treatment === 'trace' || treatment === 'cutouts' ? [...new Set((shot.extra ?? []).map((i) => o.clips[i % o.clips.length]))].filter((c) => c && c !== clip) : [];
      const type: Rig['type'] = [];
      style?.object.traverse((m) => {
        if (isType(m)) type.push({ mesh: m, away: 0 });
      });
      this.rigs.push({ shot, curve, motion, palette, scheme, clip, alt, look, frame, mask, style, treatment, pieces, inside: null, type, over: type.some((x) => isOverPicture(x.mesh)) });
    }
    if (this.rigs.some((r) => usesRing(r.motion))) this.ring ??= new FrameRing(this.renderer);
    if (this.rigs.some((r) => r.treatment !== 'none')) {
      this.treat ??= new TreatPass(this.renderer, this.width, this.height);
      const b = o.before;
      this.treat.setMoshPlan(this.moshPlan(o), `${seq.start}|${seq.end}|${seq.shots.map((x) => `${x.start}:${x.layout}:${x.treatment ?? ''}`).join(',')}|${b ? `${b.start}:${b.layout}:${b.treatment}` : ''}`);
    }
  }

  /** the timeline the mosh's drag field is worked along: the shot before this run, and its shots */
  private moshPlan(o: StageOptions): MoshPlan {
    const a = o.analysis;
    const seq = o.seq;
    const segments: MoshSegment[] = [];
    if (o.before && o.before.end <= seq.start + 0.05) segments.push({ start: o.before.start, end: o.before.end, layout: o.before.layout, mosh: o.before.treatment === 'mosh', speed: () => 1 });
    for (const r of this.rigs) {
      if (r.shot.kind !== 'footage') continue;
      segments.push({ start: r.shot.start, end: r.shot.end, layout: r.shot.layout, mosh: r.treatment === 'mosh', speed: (t) => r.curve.speed(t) });
    }
    let kicks = (a.layers?.kick ?? []).filter((k, i, all) => i === 0 || k - all[i - 1] > seq.beat * 0.45);
    if (kicks.length < 4) kicks = seq.kicks;
    return { segments, beat: seq.beat, kicks, loud: (t) => loudAt(a, t) };
  }

  private rigAt(t: number): Rig {
    return this.rigs.find((r) => t < r.shot.end) ?? this.rigs[this.rigs.length - 1];
  }

  /** Live: keep the clip on screen where its curve wants it, and have the next shot's clip waiting on its first frame */
  follow(t: number, playing: boolean) {
    if (!this.rigs.length) return;
    this.settled = null;
    const rig = this.rigAt(t);
    const mine = rig.clip?.footage ?? null;
    const at = rig.curve.footage(t);
    // a stutter's jump back is a real jump, however short: the player seeks rather than slowing down
    const last = this.followed;
    const snap = rig.motion === 'stutter' && !!last && last.rig === rig && Math.abs(at - (last.at + rig.curve.rate(t) * (t - last.t))) > 0.05;
    this.followed = { rig, t, at };
    const slow = mine ? this.slowAt(rig, t) : null;
    if (mine && slow) {
      slow.watch(mine);
      mine.follow(at, rig.curve.rate(t), playing, this.who, snap, slow.ahead(mine, at, rig.curve.rate(t), this.slowNow(rig, t)));
    } else mine?.follow(at, rig.curve.rate(t), playing, this.who, snap);
    const second = rig.alt?.footage ?? null;
    if (second && second !== mine) second.follow(this.altTime(rig, t), rig.curve.rate(t), playing, this.who);
    const next = this.rigs.find((r) => r.shot.index > rig.shot.index && r.clip?.footage);
    const theirs = next?.clip?.footage;
    if (next && theirs && theirs !== mine && theirs !== second && next.shot.start - t < 2.5) this.cue(theirs, next.curve.footage(next.shot.start), this.slowNow(next, next.shot.start));
    slow?.work();
  }

  /** have a clip waiting on the frame its shot opens on (a shot that opens slowly: with the one after it too) */
  cue(f: Footage, at: number, slowly: boolean) {
    const slow = slowly ? this.slowOf(f) : null;
    if (!slow) {
      f.follow(at, 0, false, this.who);
      return;
    }
    slow.watch(f);
    f.follow(at, 0, false, this.who, false, slow.ahead(f, at, 0, true, true));
    slow.opening(f, at);
    slow.work();
  }

  /** the renderer's slow motion, when this clip can use it */
  private slowOf(f: Footage): SlowMotion | null {
    const slow = slowMotionOf(this.renderer);
    if (!slow.works(f)) return null;
    if (!this.slow) {
      this.slow = slow;
      slowMotionUsers(this.renderer, 1);
    }
    return slow;
  }

  /** is the shot's clip running slowly at song time t, or just about to? (a clip that plays plainly; the frames held on a hit stay held) */
  private slowNow(rig: Rig, t: number): boolean {
    const { shot, curve } = rig;
    if (!rig.clip?.footage || rig.motion || t < shot.start + curve.freeze) return false;
    return [0, 0.15, 0.3].some((d) => t + d < shot.end && curve.rate(t + d) < SLOW);
  }

  /** live: slow motion for the clip on screen, while it runs slowly and until the player has fallen back into step with it */
  private slowAt(rig: Rig, t: number): SlowMotion | null {
    const f = rig.clip?.footage;
    if (!f || rig.motion) return null;
    const at = rig.curve.footage(t);
    if (!this.slowNow(rig, t) && !(this.slow && f.now - at > 0.045 && f.now - at < 0.45 && this.slow.holds(f, at))) return null;
    return this.slowOf(f);
  }

  /** the players follow() is steering at song time t (the shot's clips, and the next shot's when cued) */
  steering(t: number): Set<Footage> {
    const out = new Set<Footage>();
    if (!this.rigs.length) return out;
    const rig = this.rigAt(t);
    if (rig.clip?.footage) out.add(rig.clip.footage);
    if (rig.alt?.footage) out.add(rig.alt.footage);
    const next = this.rigs.find((r) => r.shot.index > rig.shot.index && r.clip?.footage);
    if (next?.clip?.footage && next.shot.start - t < 2.5) out.add(next.clip.footage);
    return out;
  }

  /** which second of the second clip is on screen */
  private altTime(rig: Rig, t: number): number {
    if (rig.shot.altFrom !== undefined) return rig.curve.alt(t);
    // a second clip the run didn't place (a section cut by the scene itself): half way along it
    const d = Math.max(0.5, rig.alt?.duration ?? 1);
    return (rig.curve.footage(t) + d * 0.5) % (d - 0.25);
  }

  /** how far the clip on screen is from where its curve wants it (s), or null when the shot has no clip */
  drift(t: number): number | null {
    if (!this.rigs.length) return null;
    const rig = this.rigAt(t);
    const f = rig.clip?.footage;
    return f ? f.now - rig.curve.footage(t) : null;
  }

  /**
   * Stills: put the clip on screen on exactly the right frame, and wait for it. A shot whose motion
   * reads the clip's recent frames (Echo, Slices) first fills the ring with every one this frame reads
   * that it doesn't have yet, each by seeking the clip to it (frames rendered in order need one new
   * one each), then puts the clip on this frame's second.
   */
  async settle(t: number) {
    if (!this.rigs.length) return;
    this.settled = t;
    const rig = this.rigAt(t);
    const f = rig.clip?.footage;
    if (f && this.ring && usesRing(rig.motion)) {
      const ring = this.ring;
      ring.fit(rig.clip!.aspect);
      const key = this.ringKey(rig);
      const now = rig.curve.footage(t);
      for (const tick of FrameRing.needs(rig.motion!, this.ringFrame(rig, t, 1)).slice(1).reverse()) {
        if (ring.has(tick, key)) continue;
        const at = rig.curve.footage(tick / RATE);
        if (Math.abs(at - now) < 1e-3) continue;
        await f.seek(at);
        ring.capture(rig.clip!.texture, tick, key);
      }
    }
    // an inside shot is laid out from the depth of its whole stretch of the clip
    if (rig.shot.style === 'inside' && rig.clip?.reading) await rig.clip.reading.need([this.clipRange(rig)]);
    const second = rig.alt?.footage;
    // in slow motion the clip is put on the two source frames the picture lies between
    const at = rig.curve.footage(t);
    const slow = f && this.slowNow(rig, t) && rig.curve.rate(t) < SLOW ? this.slowOf(f) : null;
    const mine = f ? (slow ? slow.settle(f, at).then((ok) => (ok ? undefined : f.seek(at))) : f.seek(at)) : undefined;
    await Promise.all([mine, second && second !== f ? second.seek(this.altTime(rig, t)) : undefined]);
  }

  /** the seconds of its clip a shot shows */
  private clipRange(rig: Rig): [number, number] {
    return shownOf(rig.shot, rig.curve);
  }

  /** the seconds of each clip the inside shots of this run show */
  insideNeeds(): { clip: StageClip; range: [number, number] }[] {
    const inside = this.rigs.filter((r) => (r.shot.style === 'inside' || isSubjectTreatment(r.treatment)) && r.clip).map((r) => ({ clip: r.clip!, range: this.clipRange(r) }));
    // Cutouts: the moment of each clip its still shows, where its subject is cut from
    const stills = this.rigs.filter((r) => r.treatment === 'cutouts').flatMap((r) => [...(r.clip ? [r.clip] : []), ...r.pieces]).filter((c) => c.footage);
    return [...inside, ...[...new Set(stills)].map((clip) => ({ clip, range: [Math.max(0, clip.duration * STILL_AT - 0.15), clip.duration * STILL_AT + 0.15] as [number, number] }))];
  }

  /** wait for the depth of every inside shot of this run */
  async readInside(): Promise<void> {
    await Promise.all(this.insideNeeds().map(({ clip, range }) => clip.reading?.need([range])));
  }

  /** the room for a drawing in the longest inside shot of this run (null: none, or its depth isn't read) */
  room(focus: { x: number; y: number }, zoom: number, ratio?: number): Room | null {
    const rig = this.rigs.filter((r) => r.shot.style === 'inside' && r.clip).sort((a, b) => b.shot.end - b.shot.start - (a.shot.end - a.shot.start))[0];
    if (!rig) return null;
    const made = this.insideShot(rig, focus, zoom);
    return made.spec.scene ? made.room(ratio) : null;
  }

  /** the shot's place, made again when its clip's depth has come in or the framing changed */
  private insideShot(rig: Rig, focus: { x: number; y: number }, zoom: number): InsideShot {
    const { shot, curve } = rig;
    const clip = rig.clip!;
    const scene = clip.reading?.scene ?? null;
    const [from, to] = this.clipRange(rig);
    const read = hasRange(scene, from, to);
    const drawn = this.insideOf?.drawn?.(shot) ?? null;
    const form = this.insideOf?.form?.(shot, clip) ?? null;
    const camera = this.insideOf?.camera?.(shot);
    const key = `${read ? `${scene!.id}:${scene!.zScale.toFixed(3)}` : '-'}${hasEdges(scene, from, to) ? '+' : ''}|${focus.x.toFixed(3)}|${focus.y.toFixed(3)}|${zoom.toFixed(3)}|${drawn ? `${drawn.asset.id}:${drawnKey(drawn)}` : ''}|${form ? `${form.ids.join()}:${form.level.toFixed(2)}:${form.asked}` : ''}|${camera ?? ''}`;
    if (rig.inside?.key === key) return rig.inside.shot;
    rig.inside?.shot.dispose();
    const seq = this.seq!;
    this.insidePass ??= new InsidePass(this.renderer, this.width, this.height);
    const inks = this.inkOf?.(clip.palette, shot.start + 0.01) ?? null;
    const set = this.insideOf?.words(shot) ?? { words: shot.word ? [{ text: shot.word, t: shot.start, end: shot.end }] : [], sung: false };
    const made = new InsideShot(this.insidePass, {
      scene: read ? scene : null,
      clipAspect: clip.aspect,
      aspect: this.width / this.height,
      start: shot.start,
      end: shot.end,
      beat: seq.beat,
      kicks: seq.kicks,
      snares: seq.snares,
      hats: seq.hats,
      partStart: seq.partStart,
      energy: seq.energy,
      moment: shot.moment,
      layout: shot.layout,
      arrive: shot.arrive,
      leave: shot.leave,
      palette: inks ? inkInside(inks) : (this.insideOf?.palette ?? insidePalette(undefined, 0)),
      cuts: rig.scheme.cuts,
      words: set.words,
      sung: set.sung,
      hush: 'hush' in set && !!set.hush,
      clipAt: (t) => curve.footage(t),
      focus: { ...focus },
      zoom,
      flip: curve.flip,
      growAt: (t) => this.pictureMotion(rig, t, focus.x, zoom).grow,
      drawn,
      form,
      camera,
    });
    rig.inside = { shot: made, key };
    return made;
  }

  /** a ring slot belongs to one shot of one clip */
  private ringKey(rig: Rig): string {
    return `${rig.shot.start}|${rig.shot.footageIndex}|${rig.clip?.duration ?? 0}`;
  }

  private ringFrame(rig: Rig, t: number, zoom: number): RingFrame {
    const seq = this.seq!;
    return { t, beat: seq.beat, kicks: seq.kicks, loud: this.analysis ? loudAt(this.analysis, t) : seq.energy, layout: rig.shot.layout, clipAspect: rig.clip?.aspect ?? 1, frameAspect: this.width / this.height, zoom };
  }

  /**
   * The picture the shot shows this frame: the clip itself; where it runs slowly, the moment between its
   * frames (slowmo.ts); or with Echo or Slices, the clip composed from its ring (live, the frame on
   * screen goes into the ring first, when the ring hasn't got it)
   */
  private source(rig: Rig, t: number, zoom: number): THREE.Texture | null {
    const clip = rig.clip;
    if (!clip) return null;
    if (!clip.footage) return clip.texture;
    if (!rig.motion) {
      const still = this.settled !== null && Math.abs(this.settled - t) < 1e-3;
      const when = still ? this.settled! : t;
      return this.slowAt(rig, when)?.texture(clip.footage, rig.curve.footage(when), stepping(rig.curve.rate(when)), !still) ?? clip.texture;
    }
    if (!this.ring || !usesRing(rig.motion)) return clip.texture;
    this.ring.fit(clip.aspect);
    const key = this.ringKey(rig);
    const tick = Math.floor(t * RATE + 1e-4);
    if (!this.ring.has(tick, key)) this.ring.capture(clip.texture, tick, key);
    return this.ring.compose(rig.motion!, this.ringFrame(rig, t, zoom), clip.texture, key) ?? clip.texture;
  }

  private footageState(rig: Rig, t: number, focusX: number, zoom: number): FootageState {
    const { shot, curve } = rig;
    const tau = t - shot.start;
    const beat = this.seq!.beat;
    const hit = shot.arrive === 'hit';
    const ramp = shot.leave === 'ramp' ? clamp01((t - (shot.end - shot.rampBeats * beat)) / (shot.rampBeats * beat)) : 0;
    const settle = shot.leave === 'settle' ? smooth(shot.end - beat * 2.5, shot.end - beat * 0.5, t) : 0;
    return {
      // a shot opens on the clip as it is and takes its colours within the first fifth of a second
      treat: smooth(0, 0.18, tau - curve.freeze) * (1 - settle),
      blur: clamp01((curve.speed(t) - 1.2) / 2.2),
      // a stutter's jump back lands with a small jolt, so the repeat is seen as well as heard
      punch: (hit ? 0.12 * Math.exp(-tau / 0.3) : 0) + 0.1 * easeInCubic(ramp) + (rig.motion === 'stutter' ? 0.045 * Math.exp(-curve.jolt(t) / 0.06) : 0),
      // a full white-out only where the part lands; the cuts on the beat inside a loud part get a glint
      flash: hit ? (tau < 1 / 30 ? 1 : 0.5 * Math.exp(-(tau - 1 / 30) / 0.05)) * (Math.abs(shot.start - this.seq!.hit) < 1e-3 ? 1 : 0.3) : 0,
      flip: curve.flip,
      ...this.pictureMotion(rig, t, focusX, zoom),
    };
  }

  /**
   * The picture's own movement under the graphics: the shot's moment's camera (src/moments), or, for a
   * photo with none, its own. A still never stands frozen: it pushes in slowly and drifts, faster where the shot speeds up (the
   * curve's clip seconds, which run with the speed), in a direction its arrangement picks.
   */
  private pictureMotion(rig: Rig, t: number, focusX: number, zoom: number): { grow: number; drift: [number, number] } {
    const { shot, curve } = rig;
    if (shot.moment) {
      // a shot with a moment has that moment's camera, whether it's a clip or a photo (a photo a little more of it)
      const beat = this.seq!.beat;
      const tau = Math.max(0, t - shot.start);
      const cam = cameraOf(shot.moment, { u: clamp01(tau / Math.max(1e-3, shot.end - shot.start)), tau, left: shot.end - t, beat });
      const feel = this.seq!.feel;
      if (feel) cam.zoom += lean(feel, t, shot.moment);
      const still = !!rig.clip && !rig.clip.footage;
      const grow = Math.max(1, still ? 1 + (cam.zoom - 1) * 1.25 + Math.min(0.06, tau * 0.006) : cam.zoom);
      // the slide stays inside the room the push-in leaves on that side of the focus, so the picture never runs off its edge
      const room = (1 - 1 / (grow * zoom)) * (cam.x > 0 ? 1 - focusX : focusX);
      return { grow, drift: [cam.x * room * 0.9, 0] };
    }
    if (!rig.clip || rig.clip.footage) return { grow: 1, drift: [0, 0] };
    const run = Math.max(0, curve.footage(t) - curve.footage(shot.start)) + Math.max(0, t - shot.start) * 0.25;
    const grow = 1 + Math.min(0.22, run * 0.016);
    const a = unit(shot.layout, 17) * Math.PI * 2;
    // the drift stays inside the room the push-in makes, so the picture never runs off its edge
    const room = (1 - 1 / grow) * 0.45;
    return { grow, drift: [Math.cos(a) * room, Math.sin(a) * room] };
  }

  private copy(texture: THREE.Texture, target: THREE.WebGLRenderTarget | null, flash = 0) {
    this.blit.material.uniforms.tMap.value = texture;
    this.blit.material.uniforms.uFlash.value = flash;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.blit.scene, this.blit.camera);
  }

  /** the palette of the picture last drawn (null: nothing drawn, or a card or a look) */
  shown(): ShotPalette | null {
    return this.active?.clip?.palette ?? null;
  }

  private maskTarget(): THREE.WebGLRenderTarget {
    this.maskRT ??= new THREE.WebGLRenderTarget(this.width, this.height, { depthBuffer: false });
    return this.maskRT;
  }

  /**
   * Draw song time `t` into `target` (the canvas when null). `focus` is 0..1 from the bottom-left of
   * the picture; `zoom` pushes the picture in (1 fits the frame).
   */
  draw(t: number, focus: { x: number; y: number }, target: THREE.WebGLRenderTarget | null = null, zoom = 1) {
    const r = this.renderer;
    if (!this.rigs.length || !this.seq) return;
    const rig = this.rigAt(t);
    const { shot, scheme } = rig;
    if (rig !== this.active) {
      for (const other of this.rigs) {
        other.frame.visible = other === rig;
        if (other.mask) other.mask.visible = other === rig;
      }
      this.pass.setScheme(scheme);
      if (rig.clip) this.pass.setSource(rig.clip.texture, rig.clip.aspect);
      this.pass.setAlt(rig.alt?.texture ?? null, rig.alt?.aspect ?? 1);
      rig.look?.setPalette(asLookPalette(scheme));
      noteCut(r);
      this.active = rig;
    }
    const tau = t - shot.start;
    const beat = this.seq.beat;
    if (shot.kind === 'footage' && shot.style === 'inside' && rig.clip) {
      this.drawInside(rig, t, focus, zoom, target);
      return;
    }
    // the clip, or the clip composed with its motion
    const source = shot.kind === 'footage' ? this.source(rig, t, zoom) : null;
    if (rig.clip && source) this.pass.setSource(source, rig.clip.aspect);

    // the camera pushes in a little as a shot speeds up into its cut, and snaps back on a hit; the
    // frame's graphics ride it, so they land with the picture
    const ramp = shot.leave === 'ramp' ? clamp01((t - (shot.end - shot.rampBeats * beat)) / (shot.rampBeats * beat)) : 0;
    const push = -0.25 * easeInCubic(ramp) + (shot.arrive === 'hit' ? 0.3 * Math.exp(-tau / 0.25) : 0);
    this.frameCam.position.set(0, 0, CAM_Z + push);

    // the style places its graphics and says how the footage is drawn under them
    const bed = this.bed;
    bed.tone[0] = bed.tone[1] = bed.tone[2] = toneOf(shot.colour);
    for (const v of bed.rect) v.set(0, 0, 1, 1);
    bed.zoom[0] = bed.zoom[1] = bed.zoom[2] = 1;
    bed.src[0] = bed.src[1] = bed.src[2] = 0;
    rig.style?.update({ t, focusU: focus.x, focusV: focus.y }, bed);
    this.clearOfLyrics(rig, t);

    const autoClear = r.autoClear;
    r.autoClear = false;
    let mask: THREE.Texture | null = null;
    if (rig.mask && shot.kind === 'footage') {
      const m = this.maskTarget();
      r.setRenderTarget(m);
      r.setClearColor(this.black, 1);
      r.clear(true, false, false);
      r.render(this.maskScene, this.frameCam);
      mask = m.texture;
    }

    // the bed
    rig.look?.render(t);
    r.setRenderTarget(target);
    r.setClearColor(this.clear.set(shot.kind === 'card' ? scheme.ink : scheme.paper), 1);
    r.clear(true, true, false);
    // a subject treatment draws its mask through the same pass as the picture, so the two line up; with
    // no subject found yet (its depth not read) the shot plays untreated
    const subject = shot.kind === 'footage' && isSubjectTreatment(rig.treatment) && rig.clip && this.treat ? this.subjectOf(rig, t) : null;
    if (subject && this.treat && rig.clip) {
      const state = this.footageState(rig, t, focus.x, zoom);
      const flash = state.flash;
      state.flash = 0;
      r.setRenderTarget(this.treat.bedTarget());
      r.clear(true, false, false);
      this.pass.render(r, this.width, this.height, focus, state, bed, mask, { zoom, alpha: true, raw: false });
      this.pass.setSource(subject.texture, rig.clip.aspect);
      r.setRenderTarget(this.treat.maskTarget());
      r.setClearColor(this.black, 0);
      r.clear(true, false, false);
      this.pass.render(r, this.width, this.height, focus, state, bed, mask, { zoom, alpha: true, raw: true });
      if (source) this.pass.setSource(source, rig.clip.aspect);
      const pictures: SubjectPicture[] = rig.treatment === 'cutouts' ? [rig.clip, ...rig.pieces].flatMap((c) => this.stillSubject(c)) : [];
      this.treat.render(rig.treatment, this.treatFrame(rig, t, focus, flash), target, { still: !rig.clip.footage, pictures: [], subject: { look: null, pictures, key: `${shot.start}|${shot.layout}` } });
      r.setRenderTarget(target);
    } else if (shot.kind === 'footage' && rig.treatment !== 'none' && !isSubjectTreatment(rig.treatment) && this.treat) {
      // a treated shot: the bed goes to the treatment, which breaks it down into the target
      const state = this.footageState(rig, t, focus.x, zoom);
      const flash = state.flash;
      state.flash = 0;
      r.setRenderTarget(this.treat.bedTarget());
      r.clear(true, false, false);
      this.pass.render(r, this.width, this.height, focus, state, bed, mask, { zoom, alpha: true, raw: rig.treatment === 'cells' || rig.treatment === 'readout' });
      // Trace's large tile is the shot's own picture as it plays (with its motion); the rest are stills
      const own = rig.clip ? [{ texture: source ?? rig.clip.texture, aspect: rig.clip.aspect, anchors: rig.clip.anchors, name: rig.clip.name }] : [];
      const pictures = rig.treatment === 'trace' ? [...own, ...rig.pieces.map(asPicture)] : rig.pieces.map(asPicture);
      this.treat.render(rig.treatment, this.treatFrame(rig, t, focus, flash), target, { still: !rig.clip?.footage, pictures });
      r.setRenderTarget(target);
    } else if (shot.kind === 'footage') {
      this.pass.render(r, this.width, this.height, focus, this.footageState(rig, t, focus.x, zoom), bed, mask, { zoom, alpha: false, raw: false });
    } else if (shot.kind === 'look' && rig.look) {
      this.copy(rig.look.texture, target, tau < 1 / 30 ? 0.6 : 0);
    }

    GROUND.uFinish.value = finished(r) ? 1 : 0;
    GROUND.uSize.value.set(this.width, this.height);
    // what the type on the picture stands on
    if (rig.over && rig.type.some((x) => x.mesh.visible)) {
      if (target) (this.ground ??= new Ground()).read(r, target.texture, this.width, this.height);
      else GROUND.uGround.value = 0;
    }

    // the frame
    r.clearDepth();
    r.render(this.frameScene, this.frameCam);
    r.autoClear = autoClear;
  }

  /**
   * Keep the style's type and the lyrics apart: note where its lines are, for the lyrics to be set
   * elsewhere, and where a lyric stands (or the next is about to) all the same, the line of type leaves
   * until the words have passed.
   */
  private clearOfLyrics(rig: Rig, t: number) {
    // at a cut or a jump in the song the type is wherever it should be by now
    const jump = rig !== this.typeRig || Math.abs(t - this.typeAt) > 0.25;
    const step = jump ? 1 : Math.abs(t - this.typeAt) / 0.18;
    this.typeRig = rig;
    this.typeAt = t;
    if (!rig.type.length) return;
    const { halfW, halfH } = frameSize(this.width / this.height);
    const k = CAM_Z / this.frameCam.position.z;
    const noted: Rect[] = [];
    for (const line of rig.type) {
      const { mesh } = line;
      if (!mesh.visible) continue;
      const b = inkBox(mesh);
      const rect = { x0: 0.5 + (b.x0 * k) / (2 * halfW), x1: 0.5 + (b.x1 * k) / (2 * halfW), y0: 0.5 - (b.y1 * k) / (2 * halfH), y1: 0.5 - (b.y0 * k) / (2 * halfH) };
      const to = lyricsOn(this.renderer, rect) ? 1 : 0;
      line.away = to > line.away ? Math.min(to, line.away + step) : Math.max(to, line.away - step);
      mesh.material.uniforms.uAlpha.value = 1 - line.away;
      if (line.away < 0.5) noted.push(rect);
    }
    noteType(this.renderer, noted);
  }

  private drawInside(rig: Rig, t: number, focus: { x: number; y: number }, zoom: number, target: THREE.WebGLRenderTarget | null) {
    const r = this.renderer;
    const autoClear = r.autoClear;
    r.autoClear = false;
    const inside = this.insideShot(rig, focus, zoom);
    const state = this.footageState(rig, t, focus.x, zoom);
    inside.render(t, { footage: this.source(rig, t, zoom) ?? rig.clip!.texture, grow: state.grow, flash: state.flash, speed: rig.curve.speed(t), target });
    r.autoClear = autoClear;
    if (inside.spec.sung || inside.spec.hush) noteInside();
    else noteType(r, inside.wordBoxes());
  }

  /** the subject of the shot's own clip at the frame shown at song time t (null: not found yet) */
  private subjectOf(rig: Rig, t: number) {
    const scene = rig.clip?.reading?.scene ?? null;
    const id = rig.clip?.id ?? scene?.id;
    if (!id) return null;
    // a sticker is one person; the other treatments take everyone found
    const m = maskFor({ id, scene }, rig.clip!.footage ? rig.curve.footage(t) : 0, { one: rig.treatment === 'cutouts' });
    return m && m.area > 0.004 ? m : null;
  }

  /** a clip's still with its subject, for Cutouts (none while its depth there is not read) */
  private stillSubject(c: StageClip): SubjectPicture[] {
    const scene = c.reading?.scene ?? null;
    const id = c.id ?? scene?.id;
    if (!id) return [];
    const m = maskFor({ id: `${id}#still`, scene }, c.footage ? c.duration * STILL_AT : 0, { one: true });
    if (!m || m.area < 0.004) return [];
    return [{ texture: c.footage ? (c.still ?? c.texture) : c.texture, aspect: c.aspect, mask: m.texture, box: m.box }];
  }

  private treatFrame(rig: Rig, t: number, focus: { x: number; y: number }, flash: number): TreatFrame {
    const seq = this.seq!;
    const { shot } = rig;
    return {
      t,
      tau: t - shot.start,
      beat: seq.beat,
      shotStart: shot.start,
      shotEnd: shot.end,
      partStart: seq.partStart,
      layout: shot.layout,
      kicks: seq.kicks,
      snares: seq.snares,
      hats: seq.hats ?? seq.kicks,
      loud: this.analysis ? loudAt(this.analysis, t) : seq.energy,
      scheme: rig.scheme,
      palette: rig.palette,
      colour: shot.colour,
      flash,
      labels: this.labels,
      focus,
      taken: (b) => lyricsOn(this.renderer, b, false),
      speed: rig.curve.speed(t),
    };
  }

  /** how many drag-field ticks the last moshed frame worked (for checks) */
  get moshTicks(): number {
    return this.treat?.mosh.lastTicks ?? 0;
  }

  /** Draw every shot once into `target`: compiles everything the shots are made of */
  drawAll(target: THREE.WebGLRenderTarget) {
    for (const rig of this.rigs) this.draw(rig.shot.start + (rig.shot.end - rig.shot.start) * 0.5, { x: 0.5, y: 0.5 }, target);
  }

  /** free what the stage itself holds (after dispose(), when the stage is finished with) */
  release() {
    for (const { look } of this.looks.values()) look.dispose();
    this.looks.clear();
    this.maskRT?.dispose();
    this.maskRT = null;
    this.blit.material.dispose();
    this.treat?.dispose();
    this.treat = null;
    this.ring?.release();
    this.ring = null;
    if (this.slow) slowMotionUsers(this.renderer, -1);
    this.slow = null;
    this.insidePass?.dispose();
    this.insidePass = null;
    this.ground?.dispose();
    this.ground = null;
  }

  /** compile the motion's materials (Echo, Slices, slow motion) ahead of the first cut, on a tiny ring */
  warmMotion(texture: THREE.Texture) {
    this.ring ??= new FrameRing(this.renderer);
    this.ring.warm(texture);
    slowMotionOf(this.renderer).warm(texture);
  }

  dispose() {
    for (const rig of this.rigs) {
      rig.style?.dispose();
      rig.inside?.shot.dispose();
      this.frameScene.remove(rig.frame);
      if (rig.mask) this.maskScene.remove(rig.mask);
    }
    this.rigs = [];
    this.active = null;
  }
}

/** how loud the song is at t, 0..1 (its energy curve) */
export function loudAt(a: TrackAnalysis, t: number): number {
  const e = a.energyCurve;
  if (!e?.length || !a.duration) return 0.5;
  const x = Math.min(e.length - 1, Math.max(0, (t / a.duration) * e.length));
  const i = Math.floor(x);
  const j = Math.min(e.length - 1, i + 1);
  return Math.min(1, Math.max(0, e[i] + (e[j] - e[i]) * (x - i)));
}

/* ───────── compiled once, kept ───────── */

/** look players by look id and size, with the song each was started for */
type LookPool = Map<string, { look: LookPlayer; analysis: TrackAnalysis }>;
const lookPools = new WeakMap<THREE.WebGLRenderer, LookPool>();
/** the look players every stage on this renderer shares; they live as long as the renderer does */
function sharedLooks(renderer: THREE.WebGLRenderer): LookPool {
  let pool = lookPools.get(renderer);
  if (!pool) lookPools.set(renderer, (pool = new Map()));
  return pool;
}

const anchors = new WeakMap<THREE.WebGLRenderer, { stage: ShotStage; target: THREE.WebGLRenderTarget }>();

/**
 * Compile, once per renderer, every shader a shot can use, and keep them: three.js frees a program
 * when the last material using it is disposed, and shots are rebuilt for every part of the song, so
 * without this each part would compile its styles again and the cut would stall. A small stage with
 * one shot of every style (and a card) is drawn once and then held on to for as long as the renderer
 * lives.
 *
 * Inside the app's warm-up (render/warmup.ts, dryRun) the draw calls become background compiles.
 */
export function warmShots(renderer: THREE.WebGLRenderer, analysis: TrackAnalysis, clip: StageClip) {
  if (anchors.has(renderer)) return;
  const stage = new ShotStage(renderer, 96, 96);
  const target = new THREE.WebGLRenderTarget(96, 96, { depthBuffer: true });
  anchors.set(renderer, { stage, target });
  const ids = Object.keys(STYLES).filter((id) => id !== 'card') as Shot['style'][];
  // one shot of every style, and one of every treatment (each on a style, so the pair compiles too)
  const treats: TreatmentId[] = ['mosh', 'sort', 'cells', 'readout', 'collage', 'trace', 'echo', 'signature'];
  const shots: Shot[] = [
    ...ids.map((style, i): Shot => ({ index: 0, kind: 'footage', start: i, end: i + 1, footageIndex: 0, arrive: 'hit', leave: 'ramp', rampBeats: 1, colour: 'tinted', style, layout: i, word: 'HUM' })),
    ...treats.map((treatment, i): Shot => ({ index: 0, kind: 'footage', start: ids.length + i, end: ids.length + i + 1, footageIndex: 0, arrive: 'cold', leave: 'cut', rampBeats: 1, colour: 'clean', style: ids[i % ids.length], layout: i, word: 'HUM', treatment, extra: [0] })),
  ];
  shots.push({ index: 0, kind: 'card', start: shots.length, end: shots.length + 1, footageIndex: -1, arrive: 'cold', leave: 'cut', rampBeats: 1, colour: 'clean', style: '', layout: 0, word: 'HUM HUM' });
  shots.forEach((s, i) => (s.index = i));
  const end = shots.length;
  try {
    stage.build({ seq: { start: 0, hit: 0, end, beat: 0.25, kicks: [], snares: [], hats: [], shots, part: 'HUM', partStart: 0, energy: 0.8, words: ['HUM'] }, analysis, clips: [clip], title: 'HUM', lookId: '', tellStore: false, live: true });
    const was = renderer.getRenderTarget();
    // compile in the background (KHR_parallel_shader_compile) rather than on this frame: every style and
    // treatment at once is dozens of programs, which on Windows/Direct3D can hold a frame for seconds.
    // The warm stage stays anchored to the renderer, so the programs stay alive for the real shots.
    void dryRun(renderer, () => {
      stage.drawAll(target);
      stage.warmMotion(clip.texture);
    });
    renderer.setRenderTarget(was);
  } catch (err) {
    console.warn('[hum] could not warm the footage shots', err);
  }
}
