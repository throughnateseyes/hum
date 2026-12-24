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
import type { Recipe } from './develop';
import { developOn, developUsers } from './developPass';
import type { Footage, FootageState } from './footage';
import { FootagePass } from './footage';
import { coverOf, onBox, pushedIn, windowOf, type Aim, type Window } from './frame';
import { FitShape, fitFor } from './fit';
import { Framing, type Focus, type Framer, type FramerOptions } from './framer';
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
import { photoDepth, photoMove, PhotoPass } from './photoMove';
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
import { maskFor, needMask } from '../cutout/mask';
import { InsidePass } from '../inside/pass';
import type { InsidePalette } from '../inside/palettes';
import { insidePalette } from '../inside/palettes';
import { hasEdges } from '../depth/edges';
import { hasRange, noteInside, type Reading } from '../inside/reading';
import type { SightSource } from '../sight/types';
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
  /** where the people in it are and how its own camera moved, for following and steadying (none: the shot stays on its focus) */
  sight?: SightSource | null;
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
  /** how a clip or photo is developed at a second of it (develop.ts; null: shown as it was filmed) */
  develop?: (clip: StageClip, second: number, shot: Shot) => Recipe | null;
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
  /** where the shot's camera points, and the second clip's */
  framing: Framing;
  altFraming: Framing;
  /** a picture of quite another shape than the frame, laid out in it (null: it fills the frame) */
  fit: { key: string; shape: FitShape | null } | null;
  /** is this photo looked at in depth? (null: not decided since it came on screen) */
  deep: boolean | null;
  /** the style's lines of type, how far each has left for a lyric (0..1), and is any straight on the picture? */
  type: { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; away: number }[];
  over: boolean;
}

/** the shot's colours as one of Hum's palettes, so a look can be dressed in them */
const asLookPalette = (s: Scheme): Palette => ({ id: 'shot', name: 'shot', bg: s.paper, fg: s.ink, accent: s.accent, accent2: s.second, muted: s.mid });

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const NOWHERE: Focus = { x: 0.5, y: 0.5 };

export class ShotStage {
  /** anything that went wrong building the shots (an unknown look id, a look that failed to start) */
  errors: string[] = [];
  /** which picture steers the clips live, when pictures share players (newer pictures get larger numbers) */
  who = 0;
  /** what the camera does by itself */
  readonly camera: FramerOptions = { follow: true, steady: true };
  /** the song is playing (live): a shot on screen keeps the framing it began with */
  private playing = false;
  /** the focus and push-in last drawn with */
  private aimed: { focus: Focus; zoom: number } | null = null;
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
  private developOf: StageOptions['develop'];
  /** this stage has used the renderer's developing */
  private develops = false;
  private ground: Ground | null = null;
  private photos: PhotoPass | null = null;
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
    this.developOf = o.develop;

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
      this.rigs.push({ shot, curve, motion, palette, scheme, clip, alt, look, frame, mask, style, treatment, pieces, inside: null, framing: new Framing(), altFraming: new Framing(), fit: null, deep: null, type, over: type.some((x) => isOverPicture(x.mesh)) });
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
    this.playing = playing;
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
    // where the next shot's camera goes is worked out before its cut, not on it
    const after = this.aimed && this.rigs.find((r) => r.shot.index > rig.shot.index && r.clip);
    if (after && !after.framing.key && after.shot.start - t < 1.5) this.framer(after, this.aimed!.focus, this.aimed!.zoom);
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
    this.playing = false;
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
    const stills = this.rigs.filter((r) => r.treatment === 'cutouts').flatMap((r) => [...(r.clip ? [r.clip] : []), ...r.pieces]).filter((c) => c.footage || c.reading);
    return [...inside, ...[...new Set(stills)].map((clip) => ({ clip, range: [Math.max(0, clip.duration * STILL_AT - 0.15), clip.duration * STILL_AT + 0.15] as [number, number] }))];
  }

  /** the seconds of each clip this run shows, for its framing */
  sightNeeds(): { clip: StageClip; range: [number, number] }[] {
    return this.rigs.flatMap((r) => (r.shot.kind === 'footage' && r.clip ? [{ clip: r.clip, range: this.clipRange(r) }, ...(r.alt ? [{ clip: r.alt, range: this.altRange(r) }] : [])] : []));
  }

  /** wait for what the framing of this run goes by */
  async lookThrough(): Promise<void> {
    if (!this.camera.follow && !this.camera.steady) return;
    await Promise.all(this.sightNeeds().map(({ clip, range }) => clip.sight?.need(range[0], range[1])));
  }

  /** the photos of this run, which are looked at in depth */
  photoNeeds(): StageClip[] {
    return [...new Set(this.rigs.filter((r) => r.clip && !r.clip.footage).map((r) => r.clip!))];
  }

  async readPhotos(): Promise<void> {
    await Promise.all(this.photoNeeds().map((c) => c.reading?.need([[0, 0]])));
  }

  private altRange(rig: Rig): [number, number] {
    const { start, end } = rig.shot;
    const all = Array.from({ length: 9 }, (_, i) => this.altTime(rig, start + ((end - start) * i) / 8));
    return [Math.min(...all), Math.max(...all)];
  }

  /** how a shot's picture is framed */
  private framer(rig: Rig, focus: Focus, zoom: number): Framer {
    const [from, to] = this.clipRange(rig);
    // Echo and Slices show several moments of the clip at once: nothing holds them all still
    const steady = this.camera.steady && !usesRing(rig.motion);
    return rig.framing.of(rig.clip?.sight, focus, { picture: rig.clip?.aspect ?? 1, frame: this.width / this.height, zoom, from, to, follow: this.camera.follow, steady }, this.playing && rig === this.active);
  }

  /** which frame of the shot's clip the picture is, and whether it lies between two (slow motion) */
  private shownAt(rig: Rig, t: number): { at: number; between: boolean } {
    const at = rig.curve.footage(t);
    const f = rig.clip?.footage;
    if (!f) return { at, between: false };
    if (this.slowNow(rig, t) && this.slow?.works(f)) return { at, between: true };
    return { at: f.mark()?.at ?? at, between: false };
  }

  /** where the camera points in the shot's clip at song time t, with its shake taken out */
  private aimAt(rig: Rig, t: number, focus: Focus, zoom: number): Aim {
    const framer = this.framer(rig, focus, zoom);
    const at = rig.curve.footage(t);
    return framer.steady ? framer.heldAt(at, this.shownAt(rig, t), rig.clip?.aspect ?? 1) : framer.aimAt(at);
  }

  /** the photo as a camera moving in it sees it (null: how far things in it are isn't known, or it is as good as flat) */
  private photoOf(rig: Rig, t: number, zoom: number, aim: { x: number; y: number }, still: THREE.Texture): THREE.Texture | null {
    const { shot } = rig;
    const clip = rig.clip!;
    const scene = clip.reading?.scene ?? null;
    const depth = scene ? photoDepth(scene) : null;
    if (rig.deep === null || !this.playing) rig.deep = !!depth;
    // (a subject treatment cuts its subject out of the photo as it is)
    if (!rig.deep || !scene || !depth || isSubjectTreatment(rig.treatment)) return null;
    const tau = Math.max(0, t - shot.start);
    const length = Math.max(1e-3, shot.end - shot.start);
    const at = { u: clamp01(tau / length), tau, length };
    const cam = shot.moment ? cameraOf(shot.moment, { u: at.u, tau, left: shot.end - t, beat: this.seq!.beat }) : { zoom: 1.04 + 0.09 * at.u, x: 0 };
    const win = windowOf(clip.aspect, this.width / this.height, zoom, aim);
    this.photos ??= new PhotoPass(this.renderer);
    return this.photos.look(still, scene, depth, photoMove(shot.moment, at, cam, shot.layout), aim, win, { w: this.width / win.w, h: this.height / win.h }, !this.isPlain(rig) || !!rig.fit?.shape);
  }

  /** the picture alone, with nothing done to it */
  private isPlain({ shot, clip, treatment, motion }: Rig): boolean {
    return shot.kind === 'footage' && !!clip && (!shot.style || shot.style === 'plain') && treatment === 'none' && !usesRing(motion);
  }

  /** how a picture of quite another shape than the frame is laid out in a plain shot */
  private fitOf(rig: Rig, focus: Focus, zoom: number): FitShape | null {
    const { shot, clip } = rig;
    // (somebody chose where to look or how far in: they see what they asked for)
    if (!clip || !this.isPlain(rig) || focus.by === 'hand' || zoom > 1.01) return null;
    const framer = this.framer(rig, focus, zoom);
    if (rig.fit?.key === rig.framing.key) return rig.fit.shape;
    const img = (clip.footage ? clip.footage.video : clip.texture.image) as { videoWidth?: number; width: number } | undefined;
    const frame = this.width / this.height;
    const [w] = coverOf(clip.aspect, frame);
    const plan = framer.kept && fitFor({ picture: clip.aspect, frame, zoom, kept: framer.kept, larger: this.width / Math.max(1, (img?.videoWidth || img?.width || this.width) * w), moment: shot.moment, length: shot.end - shot.start, layout: shot.layout });
    const old = rig.fit?.shape;
    if (old) {
      rig.frame.remove(old.object);
      rig.mask?.remove(old.mask);
      old.dispose();
    }
    const shape = plan ? new FitShape(plan, rig.scheme, frame) : null;
    if (shape) {
      rig.frame.add(shape.object);
      if (!rig.mask) {
        rig.mask = new THREE.Group();
        rig.mask.visible = rig === this.active;
        this.maskScene.add(rig.mask);
      }
      rig.mask.add(shape.mask);
    }
    rig.fit = { key: rig.framing.key, shape };
    return shape;
  }

  /** and in the second clip (Split) */
  private altAim(rig: Rig, t: number): Aim | undefined {
    if (!rig.alt) return undefined;
    const [from, to] = this.altRange(rig);
    return rig.altFraming.of(rig.alt.sight, NOWHERE, { picture: rig.alt.aspect, frame: 1, zoom: 1, from, to, follow: this.camera.follow, steady: false }, this.playing && rig === this.active).aimAt(this.altTime(rig, t));
  }

  /** where the subject is in the frame (0..1 from the bottom left), before the shot's own pushes or with them */
  private pointOf(rig: Rig, aim: Aim, zoom: number, pushes: FootageState | null): { x: number; y: number } {
    const shape = rig.clip?.aspect ?? 1;
    const base = windowOf(shape, this.width / this.height, zoom, aim);
    const win: Window = pushes ? pushedIn(base, shape, aim, pushes.grow * (1 + pushes.punch), pushes.drift, pushes.flip) : base;
    const p = onBox(win, aim.x, aim.y, rig.curve.flip);
    return { x: clamp01(p.x), y: clamp01(p.y) };
  }

  /** wait for the masks the picture at song time t is cut out with (Cutouts: its stills' too) */
  async readMasks(t: number): Promise<void> {
    const rig = this.rigs.length ? this.rigAt(t) : null;
    if (!rig?.clip || !isSubjectTreatment(rig.treatment)) return;
    const of = (c: StageClip, tag = '') => ({ id: `${c.id ?? c.reading?.scene?.id}${tag}`, scene: c.reading?.scene ?? null });
    const stills = rig.treatment === 'cutouts' ? [rig.clip, ...rig.pieces].filter((c) => c.footage) : [];
    await Promise.all([needMask(of(rig.clip), rig.curve.footage(t)), ...stills.map((c) => needMask(of(c, '#still'), c.duration * STILL_AT))]);
  }

  /** wait for the depth of every inside shot of this run */
  async readInside(): Promise<void> {
    await Promise.all(this.insideNeeds().map(({ clip, range }) => clip.reading?.need([range])));
  }

  /** the room for a drawing in the longest inside shot of this run (null: none, or its depth isn't read) */
  room(focus: Focus, zoom: number, ratio?: number): Room | null {
    const rig = this.rigs.filter((r) => r.shot.style === 'inside' && r.clip).sort((a, b) => b.shot.end - b.shot.start - (a.shot.end - a.shot.start))[0];
    if (!rig) return null;
    const made = this.insideShot(rig, focus, zoom);
    return made.spec.scene ? made.room(ratio) : null;
  }

  /** the shot's place, made again when its clip's depth has come in or the framing changed */
  private insideShot(rig: Rig, focus: Focus, zoom: number): InsideShot {
    const { shot, curve } = rig;
    const clip = rig.clip!;
    const scene = clip.reading?.scene ?? null;
    const [from, to] = this.clipRange(rig);
    const read = hasRange(scene, from, to);
    const drawn = this.insideOf?.drawn?.(shot) ?? null;
    const form = this.insideOf?.form?.(shot, clip) ?? null;
    const camera = this.insideOf?.camera?.(shot);
    const framer = this.framer(rig, focus, zoom);
    const key = `${read ? `${scene!.id}:${scene!.zScale.toFixed(3)}` : '-'}${hasEdges(scene, from, to) ? '+' : ''}|${rig.framing.key}|${drawn ? `${drawn.asset.id}:${drawnKey(drawn)}` : ''}|${form ? `${form.ids.join()}:${form.level.toFixed(2)}:${form.asked}` : ''}|${camera ?? ''}`;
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
      full: shot.full,
      layout: shot.layout,
      arrive: shot.arrive,
      leave: shot.leave,
      palette: inks ? inkInside(inks) : (this.insideOf?.palette ?? insidePalette(undefined, 0)),
      cuts: rig.scheme.cuts,
      words: set.words,
      sung: set.sung,
      hush: 'hush' in set && !!set.hush,
      clipAt: (t) => curve.footage(t),
      aimAt: (t) => framer.aimAt(curve.footage(t)),
      steady: framer.steady,
      zoom,
      flip: curve.flip,
      growAt: (t) => this.pictureMotion(rig, t, 0.5, zoom).grow,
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

  private ringFrame(rig: Rig, t: number, zoom: number, mid?: { x: number; y: number }): RingFrame {
    const seq = this.seq!;
    return { t, beat: seq.beat, kicks: seq.kicks, loud: this.analysis ? loudAt(this.analysis, t) : seq.energy, layout: rig.shot.layout, clipAspect: rig.clip?.aspect ?? 1, frameAspect: this.width / this.height, zoom, mid };
  }

  /**
   * The picture the shot shows this frame: the clip itself; where it runs slowly, the moment between its
   * frames (slowmo.ts); or with Echo or Slices, the clip composed from its ring (live, the frame on
   * screen goes into the ring first, when the ring hasn't got it)
   */
  private source(rig: Rig, t: number, zoom: number, mid?: { x: number; y: number }): THREE.Texture | null {
    const clip = rig.clip;
    if (!clip) return null;
    if (!clip.footage) {
      // (a photo is developed before the camera moves in it: what is developed is kept, what moves is not)
      const still = this.developed(rig, clip, clip.texture, rig.curve.footage(t), { still: true, slot: 'main', zoom });
      return (mid && this.photoOf(rig, t, zoom, mid, still)) || still;
    }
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
    return this.ring.compose(rig.motion!, this.ringFrame(rig, t, zoom, mid), clip.texture, key) ?? clip.texture;
  }

  /** a picture, developed (`still`: a photo or a clip's still, which is kept; `slot`: which of the shot's pictures) */
  private developed(rig: Rig, clip: StageClip, texture: THREE.Texture, second: number, o: { still: boolean; slot: string; zoom?: number }): THREE.Texture {
    const recipe = this.developOf?.(clip, second, rig.shot);
    if (!recipe) return texture;
    if (!this.develops) {
      this.develops = true;
      developUsers(this.renderer, 1);
    }
    return developOn(this.renderer).render(texture, recipe, { width: this.width, height: this.height, zoom: o.zoom ?? 1, still: o.still, slot: o.slot });
  }

  /** the second of its clip a picture on screen is from (live, the player's own word for it: at a cut inside the clip it may be a frame behind) */
  private secondOf(f: Footage | null, wanted: number): number {
    return f && this.settled === null && Math.abs(f.now - wanted) < 0.25 ? f.now : wanted;
  }

  /**
   * What the shot shows (source), developed. `at`: where the camera points in it; `moves`: the picture is
   * composed round that point (Echo and Slices, a photo in depth).
   */
  private picture(rig: Rig, t: number, zoom: number, at: Aim | undefined, moves: boolean): THREE.Texture | null {
    const texture = this.source(rig, t, zoom, moves ? at : undefined);
    const { clip } = rig;
    if (!clip?.footage || !texture) return texture;
    return this.developed(rig, clip, texture, this.secondOf(clip.footage, rig.curve.footage(t)), { still: false, slot: 'main', zoom: zoom * (at?.room ?? 1) });
  }

  /** a picture as a treatment that lays several out reads it: a clip by its full-size still */
  private asPicture(rig: Rig, c: StageClip) {
    const texture = c.still ?? c.texture;
    const still = texture !== c.texture || !c.footage;
    return { texture: this.developed(rig, c, texture, c.footage ? (still ? c.duration * STILL_AT : c.footage.now) : 0, { still, slot: `piece ${c.id}` }), aspect: c.aspect, anchors: c.anchors, name: c.name };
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
   * the clip or photo: what the frame is on, or where to begin looking for it (framer.ts); `zoom` pushes
   * the picture in (1 fits the frame).
   */
  draw(t: number, focus: Focus, target: THREE.WebGLRenderTarget | null = null, zoom = 1) {
    const r = this.renderer;
    if (!this.rigs.length || !this.seq) return;
    this.aimed = { focus, zoom };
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
      rig.deep = null;
      rig.framing.begin();
      rig.altFraming.begin();
      this.active = rig;
    }
    const tau = t - shot.start;
    const beat = this.seq.beat;
    if (shot.kind === 'footage' && shot.style === 'inside' && rig.clip) {
      this.drawInside(rig, t, focus, zoom, target);
      return;
    }
    const fit = this.fitOf(rig, focus, zoom);
    // the clip, or the clip composed with its motion
    const at = rig.clip ? this.framer(rig, focus, zoom).aimAt(rig.curve.footage(t)) : undefined;
    const source = shot.kind === 'footage' ? this.picture(rig, t, zoom, at, usesRing(rig.motion) || !rig.clip?.footage) : null;
    if (rig.clip && source) this.pass.setSource(source, rig.clip.aspect);
    if (rig.alt && this.developOf) this.pass.setAlt(this.developed(rig, rig.alt, rig.alt.texture, rig.alt.footage ? this.secondOf(rig.alt.footage, this.altTime(rig, t)) : 0, { still: !rig.alt.footage, slot: 'alt', zoom }), rig.alt.aspect);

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
    // where the camera points in the clip, and where that is in the frame
    const aim: Aim = rig.clip ? this.aimAt(rig, t, focus, zoom) : { ...focus };
    // (its whole picture needs the steadying's room on every side)
    if (fit) aim.room = this.framer(rig, focus, zoom).roomAll;
    const alt = this.altAim(rig, t);
    const state = shot.kind === 'footage' ? this.footageState(rig, t, this.pointOf(rig, aim, zoom, null).x, zoom) : null;
    const point = state ? this.pointOf(rig, aim, zoom, state) : focus;
    rig.style?.update({ t, focusU: point.x, focusV: point.y }, bed);
    fit?.update(bed, this.frameCam.position.z / CAM_Z);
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
    if (subject && state && this.treat && rig.clip) {
      const flash = state.flash;
      state.flash = 0;
      r.setRenderTarget(this.treat.bedTarget());
      r.clear(true, false, false);
      this.pass.render(r, this.width, this.height, aim, state, bed, mask, { zoom, alt, alpha: true, raw: false });
      this.pass.setSource(subject.texture, rig.clip.aspect);
      r.setRenderTarget(this.treat.maskTarget());
      r.setClearColor(this.black, 0);
      r.clear(true, false, false);
      this.pass.render(r, this.width, this.height, aim, state, bed, mask, { zoom, alt, alpha: true, raw: true });
      if (source) this.pass.setSource(source, rig.clip.aspect);
      const pictures: SubjectPicture[] = rig.treatment === 'cutouts' ? [rig.clip, ...rig.pieces].flatMap((c) => this.stillSubject(rig, c)) : [];
      this.treat.render(rig.treatment, this.treatFrame(rig, t, point, aim, flash), target, { still: !rig.clip.footage, pictures: [], subject: { look: null, pictures, key: `${shot.start}|${shot.layout}` } });
      r.setRenderTarget(target);
    } else if (state && rig.treatment !== 'none' && !isSubjectTreatment(rig.treatment) && this.treat) {
      // a treated shot: the bed goes to the treatment, which breaks it down into the target
      const flash = state.flash;
      state.flash = 0;
      r.setRenderTarget(this.treat.bedTarget());
      r.clear(true, false, false);
      this.pass.render(r, this.width, this.height, aim, state, bed, mask, { zoom, alt, alpha: true, raw: rig.treatment === 'cells' || rig.treatment === 'readout' });
      // Trace's large tile is the shot's own picture as it plays (with its motion); the rest are stills
      const own = rig.clip ? [{ texture: source ?? rig.clip.texture, aspect: rig.clip.aspect, anchors: rig.clip.anchors, name: rig.clip.name }] : [];
      const pictures = rig.treatment === 'trace' ? [...own, ...rig.pieces.map((c) => this.asPicture(rig, c))] : rig.pieces.map((c) => this.asPicture(rig, c));
      this.treat.render(rig.treatment, this.treatFrame(rig, t, point, aim, flash), target, { still: !rig.clip?.footage, pictures });
      r.setRenderTarget(target);
    } else if (state) {
      this.pass.render(r, this.width, this.height, aim, state, bed, mask, { zoom, alt, alpha: false, raw: false });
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

  private drawInside(rig: Rig, t: number, focus: Focus, zoom: number, target: THREE.WebGLRenderTarget | null) {
    const r = this.renderer;
    const autoClear = r.autoClear;
    r.autoClear = false;
    const inside = this.insideShot(rig, focus, zoom);
    const state = this.footageState(rig, t, 0.5, zoom);
    const shown = inside.spec.steady ? this.shownAt(rig, t) : undefined;
    inside.render(t, { shown, footage: this.picture(rig, t, zoom, inside.spec.aimAt(t), usesRing(rig.motion)) ?? rig.clip!.texture, grow: state.grow, flash: state.flash, speed: rig.curve.speed(t), target });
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
  private stillSubject(rig: Rig, c: StageClip): SubjectPicture[] {
    const scene = c.reading?.scene ?? null;
    const id = c.id ?? scene?.id;
    if (!id) return [];
    const m = maskFor({ id: `${id}#still`, scene }, c.footage ? c.duration * STILL_AT : 0, { one: true });
    if (!m || m.area < 0.004) return [];
    return [{ texture: this.asPicture(rig, c).texture, aspect: c.aspect, mask: m.texture, box: m.box }];
  }

  private treatFrame(rig: Rig, t: number, focus: { x: number; y: number }, aim: Aim, flash: number): TreatFrame {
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
      // (Collage lays a bar out round it: it may not wander while the bar lasts)
      focus: rig.treatment === 'collage' ? { x: 0.5, y: focus.y > 0.6 ? 0.62 : focus.y < 0.4 ? 0.38 : 0.5 } : focus,
      aim: { x: clamp01(aim.x + (aim.dx ?? 0)), y: clamp01(aim.y + (aim.dy ?? 0)) },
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
    if (this.develops) developUsers(this.renderer, -1);
    this.develops = false;
    this.insidePass?.dispose();
    this.insidePass = null;
    this.ground?.dispose();
    this.ground = null;
    this.photos?.dispose();
    this.photos = null;
  }

  /** compile the motion's materials (Echo, Slices, slow motion) ahead of the first cut, on a tiny ring */
  warmMotion(texture: THREE.Texture) {
    this.ring ??= new FrameRing(this.renderer);
    this.ring.warm(texture);
    slowMotionOf(this.renderer).warm(texture);
    developOn(this.renderer).warm(texture);
    (this.photos ??= new PhotoPass(this.renderer)).warm();
  }

  dispose() {
    for (const rig of this.rigs) {
      rig.style?.dispose();
      rig.fit?.shape?.dispose();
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
