/**
 * The timeline: the song's sections as headers, one block per part under them (with one look per part,
 * every shot of the video is its own part: flatPlan.ts), the waveform under the blocks and one playhead
 * through all of it. It zooms: at fit the whole song shows and the blocks are thin (a picture, then a
 * plain colour); zoomed in each block shows its picture and its look's name.
 *
 * A block shows its look's picture (a footage or photo part: the clip or photo it plays), and a small mark when the person changed it (dot), liked it
 * (heart) or set it hand-drawn on its own (pencil). The section headers (Intro, Build, Drop…) span
 * the blocks that came from them.
 *
 *   click            pick a part (the Part tab comes forward; the song doesn't move)
 *   ⌘/Ctrl-click     add or take away a part      Shift-click   pick the run between
 *   drag across      pick every part the band touches (⌘/Ctrl or Shift: add them); Esc mid-drag puts
 *                    the pick back; at the edge of the view it scrolls. Not on touch, where a drag scrolls.
 *   ← / →            move the pick one part (⇧ to stretch it), while a part is picked
 *   click a header   pick every part of that section
 *   double-click     play the part                Esc / click an empty spot   pick nothing
 *   right-click      the part menu: skip, like, split, combine, play from here, swap, hand-drawn, pop-ups, reset
 *   C or ✂           the split tool: a guide follows the pointer, a click splits on the nearest beat
 *   ⌘/Ctrl+J         combine the picked parts (or the picked part with the next one)
 *   drag a look      from the Library onto a part (onto any picked part: all the picked parts)
 *   drag a picture   a clip or photo from the Library onto a part: it becomes that part's picture (a look
 *                    that can't show it gets a one-click offer to switch to Footage: footageMedia.ts)
 *   ⌘/Ctrl+wheel     zoom around the pointer (a trackpad pinch too); Shift+wheel or a sideways swipe pans
 *   + / − / 0        zoom in, out, fit the whole song
 *
 * While the song plays zoomed in, the view turns the page when the playhead reaches its edge.
 * On a phone a tap opens the part sheet (PartSheet.tsx) instead, and the timeline stays at fit.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { audioEngine } from '../audio/engine';
import type { Preset, TrackAnalysis } from '../core/types';
import { presetToLook } from '../presets/apply';
import { onFrame } from '../state/live';
import { combineParts, combineRun, likePart, playFrom, playPart, resetParts, setPartsHand, setPartsLook, setPartsPops, skipPart, splitPartAt, splitPoint } from '../state/partEdit';
import { assignLook, findLook, partEdits, partNames, planShots, sectionIndexAt, sectionNames, shotIndexAt, validPlan, type Shot } from '../state/plan';
import { originalOf, parentsOf } from '../state/planCache';
import { useStudio } from '../state/store';
import { withTweak } from '../state/tweaks';
import { noteHandPick } from '../state/taste';
import { ContextMenu, MOD, type MenuItem } from './ContextMenu';
import { canShow, giveMedia, MEDIA_MIME, mediaOf, pictureKind, showPicture, shownMedia, type MediaItem } from './footageMedia';
import { MediaNote } from './MediaPicker';

import { setKept } from '../director/control';
import { Lock, Plus } from './Icons';
import { LOOK_MIME, STATIC_THUMBS } from './Library';
import { usePlaceStill } from './painted/placeStill';
import { useLayout } from './layout';
import { togglePartSheet } from './PartSheet';
import { hidePeek, peekHandlers } from './Peek';
import { RangeOverlay, useRenderMode } from './RenderBar';
import { dropList, fmtTime, groupInk, lookBg } from './song';
import { cssVar, themeKey, withAlpha } from './themeColors';
import { maxZoom, takeZoomAnchor, useTimelineZoom, zoomFit, zoomStep, zoomTo } from './timelineZoom';
import './timeline.css';

/** the split tool (the blade) is on */
export const useTimelineTool = create<{ blade: boolean }>(() => ({ blade: false }));
export const toggleBlade = (on?: boolean) => useTimelineTool.setState((s) => ({ blade: on ?? !s.blade }));

/** what a cut lands on, in plain words (block tooltips) */
const CUT_ON: Record<Shot['on'], string> = {
  section: 'opens the part',
  interlude: 'opens the part for a few bars',
  phrase: 'cut on the phrase',
  hit: 'cut on a hit',
  drop: 'cut on a drop',
  vocal: 'cut as the voice comes in',
  lyric: 'cut on a new lyric line',
  resolve: 'cut as the chords come home',
};

const NO_SHOTS: Shot[] = [];

/** a time with tenths, for the split guide: 0:42.3 */
const fmtFine = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** the part last clicked without Shift: where a Shift-click run starts */
let anchor: number | null = null;
/** the moving end of the pick (the last part clicked, dragged to or stepped to): where ← → go from */
let lead: number | null = null;

/** pick parts on the timeline; the Part tab comes forward when there are any */
function pickParts(sel: number[]) {
  const s = useStudio.getState();
  s.set(sel.length ? { selectedParts: sel, inspectorTab: 'part' } : { selectedParts: [] });
}

/**
 * ← → move the pick one part; with Shift the pick stretches from the anchor to the new end (as in a
 * file list). Returns the part the pick moved to.
 */
function stepPick(dir: 1 | -1, stretch: boolean, n: number): number {
  const cur = useStudio.getState().selectedParts;
  if (lead === null || !cur.includes(lead)) lead = dir > 0 ? Math.max(...cur) : Math.min(...cur);
  if (anchor === null || anchor >= n || !cur.includes(anchor)) anchor = lead;
  const next = Math.max(0, Math.min(n - 1, lead + dir));
  lead = next;
  if (stretch) {
    const [lo, hi] = anchor < next ? [anchor, next] : [next, anchor];
    pickParts(Array.from({ length: hi - lo + 1 }, (_, k) => lo + k));
  } else {
    anchor = next;
    pickParts([next]);
  }
  return next;
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

interface MenuAt {
  x: number;
  y: number;
  /** the song time under the pointer */
  t: number;
  part: number;
}

/** the view's horizontal padding (timeline.css .tln-view), so the rings on the edge blocks show */
const PAD_X = 2;

export function Timeline({ side }: { side?: React.ReactNode }) {
  const track = useStudio((s) => s.track);
  const analysis = useStudio((s) => s.analysis);
  const analyzing = useStudio((s) => s.analyzing);
  const plan = useStudio((s) => s.plan);
  const renderOn = useRenderMode((s) => s.on);
  const blade = useTimelineTool((s) => s.blade);
  const phone = useLayout((s) => s.phone);
  const zoomRaw = useTimelineZoom((s) => s.zoom);
  const zoom = phone ? 1 : zoomRaw;
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(600);
  const [scroll, setScroll] = useState(0);
  const scrollRef = useRef(0);
  const userScrolled = useRef(0);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const secs = analysis?.sections ?? [];
  const d = analysis?.duration ?? 0;
  const hasPlan = validPlan(plan, analysis);
  const canEdit = hasPlan && !phone && !renderOn;
  const laneW = Math.max(1, Math.round(viewW * zoom));

  useLayoutEffect(() => {
    const el = view.current!;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth - 2 * PAD_X));
    ro.observe(el);
    setViewW(el.clientWidth - 2 * PAD_X);
    return () => ro.disconnect();
  }, []);

  // a new song starts at fit
  const songId = analysis ? originalOf(analysis) : null;
  useEffect(() => {
    useTimelineZoom.setState({ zoom: 1 });
  }, [songId]);

  // after a zoom, scroll so the anchor stays put (else keep the playhead, or the middle, in place)
  const lastZoom = useRef(zoom);
  useLayoutEffect(() => {
    const el = view.current;
    if (!el || !d || lastZoom.current === zoom) return;
    const prevW = viewW * lastZoom.current;
    lastZoom.current = zoom;
    let a = takeZoomAnchor();
    if (!a) {
      const t = audioEngine.currentTime;
      const x = (t / d) * prevW - scrollRef.current;
      a = x >= 0 && x <= viewW ? { t, at: x / viewW } : { t: ((scrollRef.current + viewW / 2) / prevW) * d, at: 0.5 };
    }
    const left = Math.max(0, Math.min(laneW - viewW, (a.t / d) * laneW - a.at * viewW));
    el.scrollLeft = left;
    scrollRef.current = left;
    setScroll(left);
  }, [zoom, laneW, viewW, d]);

  // ⌘/Ctrl+wheel (and a pinch) zooms around the pointer; Shift+wheel pans. A native listener, so the
  // page's own zoom can be stopped (React's wheel handlers are passive).
  useEffect(() => {
    const el = view.current;
    if (!el || phone) return;
    const wheel = (e: WheelEvent) => {
      const dd = useStudio.getState().analysis?.duration ?? 0;
      if (!dd) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        const px = Math.max(0, Math.min(r.width, e.clientX - r.left - PAD_X));
        const w = el.clientWidth - 2 * PAD_X;
        const z = useTimelineZoom.getState().zoom;
        const t = ((el.scrollLeft + px) / (w * z)) * dd;
        const step = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY));
        zoomTo(z * Math.exp(-step * 0.012), { t, at: px / w });
      } else if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [phone]);

  const onScroll = () => {
    const el = view.current;
    if (!el) return;
    scrollRef.current = el.scrollLeft;
    setScroll(el.scrollLeft);
  };

  // the waveform's size comes from a ResizeObserver, so the frame loop never reads layout
  const waveSize = useRef({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(() => (waveSize.current = { w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    waveSize.current = { w: el.clientWidth, h: el.clientHeight };
    return () => ro.disconnect();
  }, []);

  // the visible stretch of the song, for the waveform (read by the frame loop)
  const visible = useRef({ t0: 0, t1: 1 });
  useLayoutEffect(() => {
    visible.current = { t0: laneW ? (scroll / laneW) * d : 0, t1: laneW ? ((scroll + viewW) / laneW) * d : d };
  }, [scroll, laneW, viewW, d]);

  useEffect(() => {
    let lastLeft = '';
    let lastShow = '';
    return onFrame(() => {
      const f = audioEngine.frame;
      const dur = analysis?.duration || f.duration;
      const t = audioEngine.kind === 'mic' ? 0 : audioEngine.currentTime;
      drawWave(canvas.current, waveSize.current, analysis, t, dur, visible.current);
      const el = head.current;
      if (el) {
        const show = dur > 0 && audioEngine.kind !== 'mic' ? '' : 'none';
        const left = `${dur > 0 ? Math.round((t / dur) * 100000) / 1000 : 0}%`;
        if (show !== lastShow) el.style.display = lastShow = show;
        if (left !== lastLeft) el.style.left = lastLeft = left;
      }
      // zoomed in and playing: turn the page when the playhead reaches the edge of the view (not while
      // the person is scrolling around by hand)
      const v = view.current;
      const z = useTimelineZoom.getState().zoom;
      if (v && z > 1.01 && audioEngine.playing && dur > 0 && performance.now() - userScrolled.current > 2500) {
        const w = v.clientWidth - 2 * PAD_X;
        const x = (t / dur) * w * z;
        const sl = scrollRef.current;
        if (x < sl || x > sl + w - 16) {
          const left = Math.max(0, Math.min(w * z - w, x - w * 0.08));
          v.scrollLeft = left;
          scrollRef.current = left;
        }
      }
    });
  }, [analysis]);

  // the tool and the picked parts go when they no longer make sense
  useEffect(() => {
    if (!canEdit) toggleBlade(false);
  }, [canEdit]);

  // Esc leaves the split tool, then picks nothing; C is the split tool; ⌘/Ctrl+J combines; + − 0 zoom
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing(e.target) || useStudio.getState().perform) return;
      const s = useStudio.getState();
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (e.key === 'Escape') {
        if (useTimelineTool.getState().blade) toggleBlade(false);
        else if (s.selectedParts.length) pickParts([]);
        else return;
        e.preventDefault();
      } else if ((e.key === 'c' || e.key === 'C') && plain) {
        if (!canEdit) return;
        e.preventDefault();
        toggleBlade();
      } else if ((e.key === 'j' || e.key === 'J') && (e.metaKey || e.ctrlKey) && !e.altKey) {
        if (!canEdit || !s.selectedParts.length) return;
        e.preventDefault();
        combineParts(s.selectedParts);
      } else if ((e.key === '+' || e.key === '=') && plain && !phone && s.analysis) {
        e.preventDefault();
        zoomStep(1);
      } else if ((e.key === '-' || e.key === '_') && plain && !phone && s.analysis) {
        e.preventDefault();
        zoomStep(-1);
      } else if (e.key === '0' && plain && !phone && s.analysis) {
        e.preventDefault();
        zoomFit();
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && plain && !phone && s.analysis && s.selectedParts.length) {
        // with a part picked the arrows move the pick (App.tsx leaves them alone then; with nothing
        // picked they still step through the looks there)
        e.preventDefault();
        const next = stepPick(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey, s.analysis.sections.length);
        // zoomed in: scroll so the part the pick moved to is in view
        const v = view.current;
        const el = v?.querySelector<HTMLElement>(`[data-part="${next}"]`);
        if (v && el) {
          const r = el.getBoundingClientRect();
          const vr = v.getBoundingClientRect();
          if (r.right > vr.right) v.scrollLeft += r.right - vr.right + 8;
          else if (r.left < vr.left) v.scrollLeft -= vr.left - r.left + 8;
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [canEdit, phone]);

  const timeAt = (clientX: number) => {
    const r = lane.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * d;
  };

  const seek = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const dur = audioEngine.frame.duration;
    if (dur) audioEngine.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur);
  };

  const openMenu = (e: React.MouseEvent) => {
    if (!analysis || !secs.length || phone || renderOn) return;
    e.preventDefault();
    const t = timeAt(e.clientX);
    const part = sectionIndexAt(secs, t);
    // right-click a part that isn't picked: it becomes the pick (as in a file list)
    if (!useStudio.getState().selectedParts.includes(part)) {
      anchor = part;
      useStudio.getState().set({ selectedParts: [part] });
    }
    setMenu({ x: e.clientX, y: e.clientY, t, part });
  };
  const closeMenu = useCallback(() => setMenu(null), []);

  // the split guide: where a split would land (on the beat), while the tool is on or the menu is open
  const guideT = menu ? menu.t : blade ? hover : null;
  const guide = guideT !== null && analysis ? splitPoint(guideT) : null;
  // things drawn over the view (they'd be clipped inside it): placed by their x in the view
  const xInView = (t: number) => (d ? (t / d) * laneW - scroll + PAD_X : 0);

  const drops = analysis ? dropList(analysis) : [];

  return (
    <div className={`tl tln ${blade ? 'blade' : ''} ${zoom > 1.01 ? 'zoomed' : ''}`}>
      <div className="tln-tools">
        <button
          className={`tln-tool ${blade ? 'on' : ''}`}
          aria-pressed={blade}
          aria-label="Split tool"
          disabled={!canEdit}
          data-tip-title={blade ? 'Split tool is on' : 'Split tool'}
          data-tip={blade ? 'Click a part to cut it in two on the beat. Esc or click here to stop.' : hasPlan ? 'Click a part to cut it in two on the beat' : 'Make a video first, then you can split its parts'}
          data-tip-key={hasPlan || blade ? 'C' : undefined}
          data-tip-place="right"
          onClick={() => toggleBlade()}
        >
          <Scissors />
        </button>
      </div>
      <div className="tln-stage">
        <div
          className="tln-view"
          ref={view}
          onScroll={onScroll}
          onWheel={() => (userScrolled.current = performance.now())}
          onPointerDown={() => (userScrolled.current = 0)}
        >
          <div
            className="tl-lane"
            ref={lane}
            style={{ width: laneW }}
            onContextMenu={openMenu}
            onPointerMove={(e) => blade && setHover(timeAt(e.clientX))}
            onPointerLeave={() => setHover(null)}
          >
            {analysis && secs.length > 0 ? (
              <>
                <SectionHeads a={analysis} laneW={laneW} />
                <PartsRow
                  a={analysis}
                  laneW={laneW}
                  blade={blade}
                  quiet={!!menu}
                  onSplit={(x) => splitPartAt(timeAt(x))}
                  onMenu={openMenu}
                  onPan={() => (userScrolled.current = performance.now())}
                />
              </>
            ) : (
              <div className="tln-parts tl-placeholder">
                {!track
                  ? 'Drop a song anywhere, or pick a demo. Its parts show up here.'
                  : track.source === 'mic'
                    ? 'Live input: parts and looks need a song file'
                    : analyzing
                      ? 'Listening to the song…'
                      : 'No parts found in this song'}
              </div>
            )}
            <div className="tl-wave" onPointerDown={seek} onPointerMove={(e) => e.buttons & 1 && seek(e)} data-tip="Click or drag to move through the song">
              <canvas ref={canvas} style={{ width: viewW }} />
              {analysis &&
                drops.map((dr, i) => (
                  <button
                    key={i}
                    className={`tl-drop ${dr.strength >= 0.7 ? 'big' : ''}`}
                    style={{ left: `${(dr.t / analysis.duration) * 100}%`, ['--s' as string]: String(0.35 + 0.65 * dr.strength) }}
                    data-tip-title={`Drop at ${fmtTime(dr.t)}`}
                    data-tip={`Strength ${Math.round(dr.strength * 100)}%${dr.why ? ` · ${dr.why}` : ''}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      audioEngine.seek(Math.max(0, dr.t - 0.01));
                    }}
                  />
                ))}
            </div>
            <div className="tl-head" ref={head} />
            {guide && analysis && <div className={`tln-guide ${guide.ok ? '' : 'no'}`} style={{ left: `${(guide.t / analysis.duration) * 100}%` }} aria-hidden />}
            {renderOn && analysis && secs.length > 0 && <RangeOverlay a={analysis} />}
          </div>
        </div>
        {/* over the view, so they aren't clipped by its scrolling */}
        {guide && analysis && (
          <span className={`tln-guide-t ${guide.ok ? '' : 'no'}`} style={{ left: xInView(guide.t) }} aria-hidden>
            {guide.ok ? fmtFine(guide.t) : (guide.why ?? '')}
          </span>
        )}
        {analysis && secs.length > 0 && !phone && <ZoomControl zoom={zoom} max={maxZoom(d)} />}
      </div>
      {side && <div className="tl-side">{side}</div>}
      {menu && analysis && <PartMenu at={menu} a={analysis} onClose={closeMenu} />}
      <MediaNote />
    </div>
  );
}

/** − 4× + Fit, at the end of the timeline's header row */
function ZoomControl({ zoom, max }: { zoom: number; max: number }) {
  const label = zoom < 1.05 ? '1×' : `${zoom < 10 ? zoom.toFixed(1).replace(/\.0$/, '') : Math.round(zoom)}×`;
  return (
    <div className="tln-zoom" role="group" aria-label="Zoom the timeline">
      <button className="tln-zb" data-tip="Zoom out" data-tip-key="−" aria-label="Zoom out" disabled={zoom <= 1.001} onClick={() => zoomStep(-1)}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M2 5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      <span className="tln-zr" aria-live="polite" data-tip={`${MOD}+scroll or pinch to zoom around the pointer`}>
        {label}
      </span>
      <button className="tln-zb" data-tip="Zoom in" data-tip-key="+" aria-label="Zoom in" disabled={zoom >= max - 0.001} onClick={() => zoomStep(1)}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M2 5h6M5 2v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      <button className="tln-zb fit" data-tip="Show the whole song" data-tip-key="0" aria-label="Fit the whole song" disabled={zoom <= 1.001} onClick={zoomFit}>
        Fit
      </button>
    </div>
  );
}

/* ───────── the section headers ───────── */

/**
 * Intro, Build, Drop…: one header over the parts each section of the song gave (click: pick them all).
 * Zoomed in, a section's name stays pinned at the left edge of the timeline while any of it is in view.
 */
function SectionHeads({ a, laneW }: { a: TrackAnalysis; laneW: number }) {
  const orig = originalOf(a);
  const names = sectionNames(orig.sections);
  const parents = parentsOf(a);
  const els = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(
    () =>
      onFrame(() => {
        const j = sectionIndexAt(orig.sections, audioEngine.currentTime);
        els.current.forEach((el, k) => el?.classList.toggle('now', k === j));
      }),
    [orig],
  );
  return (
    <div className="tln-heads">
      {orig.sections.map((sec, j) => {
        const px = ((sec.end - sec.start) / a.duration) * laneW;
        const mine = parents.map((p, k) => (p === j ? k : -1)).filter((k) => k >= 0);
        return (
          <button
            key={`${j}:${sec.start}`}
            ref={(el) => {
              els.current[j] = el;
            }}
            className={`tln-hd ${px < 30 ? 'tiny' : ''}`}
            style={{ left: `${(sec.start / a.duration) * 100}%`, width: `${((sec.end - sec.start) / a.duration) * 100}%` }}
            data-tip-title={`${names[j]} · ${fmtTime(sec.start)}–${fmtTime(sec.end)}`}
            data-tip={mine.length > 1 ? `${mine.length} shots. Click to pick them all.` : undefined}
            onClick={() => mine.length && pickParts(mine)}
            onDoubleClick={() => playFrom(sec.start)}
          >
            {/* sticky: zoomed in, the name stays at the left edge until its section scrolls away */}
            <span className="tln-hd-l">
              <i style={{ background: groupInk(sec.group) }} />
              {px >= 30 && <b>{names[j]}</b>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────── the parts ───────── */

/** what a look being dragged from the library would do if dropped here */
function useDraggedLook() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const start = (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (dt?.types.includes(LOOK_MIME)) setId(dt.getData(LOOK_MIME) || null);
    };
    const end = () => setId(null);
    window.addEventListener('dragstart', start);
    window.addEventListener('dragend', end);
    window.addEventListener('drop', end);
    return () => {
      window.removeEventListener('dragstart', start);
      window.removeEventListener('dragend', end);
      window.removeEventListener('drop', end);
    };
  }, []);
  return id;
}

/** the clip or photo being dragged from the Library (its id), while it is */
function useDraggedMedia() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const start = (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (dt?.types.includes(MEDIA_MIME)) setId(dt.getData(MEDIA_MIME) || null);
    };
    const end = () => setId(null);
    window.addEventListener('dragstart', start);
    window.addEventListener('dragend', end);
    window.addEventListener('drop', end);
    return () => {
      window.removeEventListener('dragstart', start);
      window.removeEventListener('dragend', end);
      window.removeEventListener('drop', end);
    };
  }, []);
  return id;
}

/** a block this wide (px) shows its picture and name; narrower, the picture; narrower still, a colour */
const FULL_PX = 72;
const PIC_PX = 14;

function PartsRow({
  a,
  laneW,
  blade,
  quiet,
  onSplit,
  onMenu,
  onPan,
}: {
  a: TrackAnalysis;
  laneW: number;
  blade: boolean;
  quiet: boolean;
  onSplit: (clientX: number) => void;
  onMenu: (e: React.MouseEvent) => void;
  /** the band scrolled the view (so a playing song doesn't turn the page under the drag) */
  onPan: () => void;
}) {
  const plan = useStudio((s) => s.plan);
  const pace = useStudio((s) => s.pace);
  const lyrics = useStudio((s) => s.lyrics);
  const selected = useStudio((s) => s.selectedParts);
  const partPops = useStudio((s) => s.partPops);
  useStudio((s) => s.placed);
  const partHand = useStudio((s) => s.partHand);
  const partWords = useStudio((s) => s.partWords);
  const partShot = useStudio((s) => s.partShot);
  const clips = useStudio((s) => s.clips);
  const photos = useStudio((s) => s.photos);
  const media = mediaOf({ clips, photos });
  // looks fine-tuned for this video show as they play (state/tweaks.ts): their colours on the blocks
  const tweaks = useStudio((s) => s.tweaks);
  const tuned = (p: Preset | undefined) => (p ? withTweak(p, tweaks[p.id]) : undefined);
  // a place drawn for this song has its own picture
  const placeStill = usePlaceStill();
  const phone = useLayout((s) => s.phone);
  const renderOn = useRenderMode((s) => s.on);
  useStudio((s) => s.customPresets.length);
  const dragId = useDraggedLook();
  const [over, setOver] = useState<{ i: number; alt: boolean; x: number; y: number } | null>(null);
  const dragMediaId = useDraggedMedia();
  const dragMedia = dragMediaId ? media.find((m) => m.id === dragMediaId) : undefined;
  const [mover, setMover] = useState<{ i: number; x: number; y: number } | null>(null);
  const partEls = useRef<(HTMLDivElement | null)[]>([]);
  // the drag-to-pick band, in px across the row, while there is one
  const [band, setBand] = useState<{ x0: number; x1: number } | null>(null);
  // the click a drag ends with is not a click (it would pick one part, or nothing between parts)
  const swallowClick = useRef(false);
  const shotEls = useRef<(HTMLSpanElement | null)[]>([]);
  const secs = a.sections;
  const names = partNames(a);
  const hasPlan = validPlan(plan, a);
  const flat = hasPlan && !!plan.flat;
  const looks = secs.map((_, i) => (hasPlan ? (plan.looks[i] ?? null) : null));
  const shots = hasPlan ? planShots(plan, a, pace, lyrics) : NO_SHOTS;
  const dragLook = dragId ? findLook(dragId) : undefined;
  const dragging = !!dragId || !!dragMediaId;
  const edits = partEdits(plan, a, partPops, partHand, partWords, partShot);
  const n = secs.length;

  // the part and the shot playing now (classes change only when they do)
  useEffect(() => {
    let lastI = -1;
    let lastK = -1;
    return onFrame(() => {
      const t = audioEngine.currentTime;
      const i = sectionIndexAt(secs, t);
      const k = shots.length ? shotIndexAt(shots, t) : -1;
      if (i !== lastI) {
        partEls.current[lastI]?.classList.remove('now');
        partEls.current[i]?.classList.add('now');
        lastI = i;
      }
      if (k !== lastK) {
        shotEls.current[lastK]?.classList.remove('now');
        shotEls.current[k]?.classList.add('now');
        lastK = k;
      }
    });
  }, [secs, shots]);

  useEffect(() => {
    if (!dragging) {
      setOver(null);
      setMover(null);
    }
  }, [dragging]);
  // a picture dropped on a picked part goes to every picked part, else to that part
  const mediaParts = (i: number) => (selected.length > 1 && selected.includes(i) ? [...selected].sort((x, y) => x - y) : [i]);

  // a drop onto a picked part goes into every picked part; one look per part: into that part only;
  // otherwise as assignLook does it: the target, the parts that sound alike and share its look, and
  // every empty part
  const multi = !!over && selected.length > 1 && selected.includes(over.i);
  const affected = (j: number) => {
    if (!over) return false;
    const i = over.i;
    if (multi) return selected.includes(j);
    if (j === i) return true;
    if (flat) return false;
    if (!looks[j]) return true;
    return !over.alt && secs[j].group === secs[i].group && looks[j] === looks[i];
  };
  const others = over ? secs.map((_, j) => j).filter((j) => j !== over.i && affected(j)) : [];
  const fills = multi ? 0 : others.filter((j) => !looks[j]).length;
  const alike = others.length - fills;

  const click = (e: React.MouseEvent, i: number) => {
    if (blade) {
      onSplit(e.clientX);
      return;
    }
    if (phone) {
      togglePartSheet(i);
      return;
    }
    const cur = useStudio.getState().selectedParts;
    let sel: number[];
    if (e.metaKey || e.ctrlKey) {
      sel = cur.includes(i) ? cur.filter((j) => j !== i) : [...cur, i];
      anchor = i;
    } else if (e.shiftKey && anchor !== null && anchor < n) {
      const [lo, hi] = anchor < i ? [anchor, i] : [i, anchor];
      sel = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);
    } else {
      sel = [i];
      anchor = i;
    }
    lead = i;
    pickParts(sel);
  };

  /**
   * Press and drag sideways: a band from the press to the pointer picks every part it touches, live.
   * A press that doesn't move a few px stays a plain click (the click handler above). Mouse and pen
   * only: on touch a drag scrolls the timeline, as it always did.
   */
  const pressBand = (e: React.PointerEvent<HTMLDivElement>) => {
    swallowClick.current = false;
    if (e.button !== 0 || e.pointerType === 'touch' || blade || phone || renderOn || dragging) return;
    const row = e.currentTarget;
    const view = row.closest<HTMLElement>('.tln-view');
    const id = e.pointerId;
    const startX = e.clientX;
    const s0 = useStudio.getState();
    const before = { sel: s0.selectedParts, tab: s0.inspectorTab };
    const add = e.metaKey || e.ctrlKey || e.shiftKey;
    const xIn = (cx: number) => Math.max(0, Math.min(row.clientWidth, cx - row.getBoundingClientRect().left));
    const partAt = (x: number) => sectionIndexAt(secs, (x / Math.max(1, row.clientWidth)) * a.duration);
    const x0 = xIn(startX);
    let lastX = startX;
    let on = false;
    let raf = 0;
    let last = '';

    const update = () => {
      const x1 = xIn(lastX);
      setBand({ x0, x1 });
      const w = Math.max(1, row.clientWidth);
      const lo = (Math.min(x0, x1) / w) * a.duration;
      const hi = (Math.max(x0, x1) / w) * a.duration;
      const hits = secs.map((sec, j) => (sec.end > lo && sec.start < hi ? j : -1)).filter((j) => j >= 0);
      const sel = add ? [...before.sel, ...hits.filter((j) => !before.sel.includes(j))] : hits;
      const key = sel.join(',');
      if (key !== last) {
        last = key;
        pickParts(sel);
      }
    };
    // held near the left or right edge of the view: scroll, faster the further out the pointer is
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!view) return;
      const r = view.getBoundingClientRect();
      const EDGE = 28;
      const out = lastX < r.left + EDGE ? lastX - (r.left + EDGE) : lastX > r.right - EDGE ? lastX - (r.right - EDGE) : 0;
      if (!out) return;
      const was = view.scrollLeft;
      view.scrollLeft += Math.sign(out) * Math.min(32, 3 + Math.abs(out) * 0.5);
      if (view.scrollLeft !== was) {
        onPan();
        update();
      }
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      lastX = ev.clientX;
      if (!on) {
        if (Math.abs(lastX - startX) < 5) return;
        on = true;
        try {
          row.setPointerCapture(id);
        } catch {
          // the pointer is already gone: the window listeners still see it out
        }
        hidePeek();
        window.getSelection()?.removeAllRanges();
        raf = requestAnimationFrame(tick);
      }
      update();
    };
    const finish = (keep: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('contextmenu', cancel);
      cancelAnimationFrame(raf);
      if (!on) return;
      swallowClick.current = true;
      setBand(null);
      if (keep) {
        anchor = partAt(x0);
        lead = partAt(xIn(lastX));
        const sel = useStudio.getState().selectedParts;
        if (sel.length) pickParts(sel);
      } else {
        useStudio.getState().set({ selectedParts: before.sel, inspectorTab: before.tab });
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === id) finish(true);
    };
    const cancel = () => finish(false);
    // Esc mid-drag puts the pick back (ahead of the timeline's own Esc, which would pick nothing)
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !on) return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', esc, true);
    // a Ctrl-click on a Mac opens the menu: that press is not a drag
    window.addEventListener('contextmenu', cancel);
  };

  return (
    <div
      className={`tln-parts ${dragging ? 'dragging' : ''} ${band ? 'banding' : ''}`}
      onPointerDown={pressBand}
      onClickCapture={(e) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
      onClick={(e) => {
        // a click between parts picks nothing
        if (e.target === e.currentTarget && !blade) pickParts([]);
      }}
    >
      {secs.map((sec, i) => {
        const look = tuned(findLook(looks[i]));
        const len = sec.end - sec.start;
        const px = (len / a.duration) * laneW;
        const size = px < PIC_PX ? 'tiny' : px < FULL_PX ? 'small' : '';
        const why = hasPlan ? (plan.why[i] ?? '') : '';
        const preview = over && dragLook && affected(i) ? dragLook : undefined;
        // a picture being dragged: the parts it would go to, and whether their looks can show it
        const mTarget = !!mover && !!dragMedia && mediaParts(mover.i).includes(i);
        const mOk = mTarget && canShow(pictureKind(look?.sceneId), dragMedia!);
        const mine = shots.map((sh, k) => ({ sh, k })).filter((x) => x.sh.section === i);
        const isSel = selected.includes(i);
        const hand = partHand?.length === n ? partHand[i] : null;
        const liked = hasPlan && !!plan.liked?.[i];
        const kept = hasPlan && !!plan.kept?.[i];
        const shown = preview ?? look;
        const head = `${names[i]} · ${fmtTime(sec.start)}–${fmtTime(sec.end)}`;
        const tip = `${look ? look.name : 'No look yet'}${kept ? ' · kept' : ''}${liked ? ' · liked' : ''}${edits[i] ? ' · changed by you' : ''}${why ? ` · ${why}` : ''}`;
        // a plain colour when it's too thin for a picture
        // a footage or photo part shows the clip or photo it plays
        const pic = !preview && hasPlan ? shownMedia(useStudio.getState(), i, media) : null;
        const face = pic?.thumb ?? placeStill(shown?.id);
        const fill = shown ? (size === 'tiny' && !pic ? { background: shown.palette.accent } : face ? { backgroundImage: `url("${face}")` } : lookBg(shown)) : undefined;
        return (
          <div
            key={`${i}:${sec.start}`}
            ref={(el) => {
              partEls.current[i] = el;
            }}
            role="button"
            tabIndex={0}
            aria-pressed={isSel}
            className={`tln-part ${shown ? 'has-look' : 'no-look'} ${size} ${isSel ? 'sel' : ''} ${preview ? 'preview' : ''} ${over?.i === i ? 'over' : ''} ${mTarget ? (mOk ? 'm-over' : 'm-no') : ''} ${pic ? 'has-media' : ''} ${edits[i] ? 'edited' : ''} ${liked ? 'liked' : ''}`}
            style={{ left: `${(sec.start / a.duration) * 100}%`, width: `${(len / a.duration) * 100}%` }}
            data-part={i}
            aria-label={`${names[i]}, ${fmtTime(sec.start)} to ${fmtTime(sec.end)}, ${look ? look.name : 'no look yet'}${kept ? ', kept' : ''}${liked ? ', liked' : ''}${mine.length > 1 ? `, ${mine.length} shots` : ''}`}
            data-tip-title={dragging || mine.length > 1 ? undefined : head}
            data-tip={dragging || mine.length > 1 ? undefined : tip}
            data-tip-img={dragging || mine.length > 1 || !look ? undefined : (face ?? STATIC_THUMBS[look.id])}
            data-tip-place="above"
            onClick={(e) => click(e, i)}
            onDoubleClick={() => !blade && !phone && playPart(i)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                click(e as unknown as React.MouseEvent, i);
              } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
                e.preventDefault();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                onMenu({ clientX: r.left + r.width / 2, clientY: r.top + 8, preventDefault: () => {} } as React.MouseEvent);
              }
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(MEDIA_MIME)) {
                if (!hasPlan) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (mover?.i !== i) {
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  setMover({ i, x: r.left + r.width / 2, y: r.top });
                }
                return;
              }
              if (!e.dataTransfer.types.includes(LOOK_MIME)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (over?.i !== i || over.alt !== e.altKey) {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setOver({ i, alt: e.altKey, x: r.left + r.width / 2, y: r.top });
              }
            }}
            onDragLeave={(e) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) {
                setOver((o) => (o?.i === i ? null : o));
                setMover((o) => (o?.i === i ? null : o));
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              setMover(null);
              const mid = e.dataTransfer.getData(MEDIA_MIME);
              if (mid) {
                giveMedia(mid, { parts: mediaParts(i) }, e.metaKey || e.ctrlKey);
                return;
              }
              const id = e.dataTransfer.getData(LOOK_MIME);
              if (!id) return;
              const sel = useStudio.getState().selectedParts;
              if (sel.length > 1 && sel.includes(i)) {
                setPartsLook(sel, id);
                return;
              }
              if (flat) {
                setPartsLook([i], id);
                return;
              }
              const placed = findLook(id);
              if (placed) noteHandPick(placed, 'place', sec.label);
              assignLook(i, id, !e.altKey);
            }}
          >
            <span className="tln-shots" style={fill}>
              {preview ? (
                size === '' && <span className="tln-sname">{preview.name}</span>
              ) : mine.length > 1 ? (
                // a plan that isn't one look per part: its shots inside the part
                mine.map(({ sh, k }, m) => {
                  const end = mine[m + 1]?.sh.t ?? sec.end;
                  const p = tuned(findLook(sh.lookId));
                  const w = ((end - sh.t) / a.duration) * laneW;
                  const mode = w >= FULL_PX ? 'full' : w >= PIC_PX ? 'pic' : 'tick';
                  const shead = `${names[i]} · ${fmtTime(sh.t)}–${fmtTime(end)}`;
                  const stip = `${p?.name ?? 'A look'} · ${CUT_ON[sh.on]}`;
                  return (
                    <span
                      key={k}
                      ref={(el) => {
                        shotEls.current[k] = el;
                      }}
                      className={`tln-shot ${mode} ${sh.on === 'interlude' ? 'inter' : ''}`}
                      style={{ left: `${((sh.t - sec.start) / len) * 100}%`, width: `${((end - sh.t) / len) * 100}%` }}
                      data-tip-title={shead}
                      data-tip={stip}
                      {...(p && !dragging && !blade && !quiet && !band && !phone ? shotPeek(p, shead, stip) : {})}
                    >
                      {mode !== 'tick' && p && <span className="tln-pic" style={placeStill(p.id) ? { backgroundImage: `url("${placeStill(p.id)}")` } : lookBg(p)} />}
                      {mode === 'full' && p && <span className="tln-sname">{p.name}</span>}
                    </span>
                  );
                })
              ) : look ? (
                <span
                  className="tln-one"
                  ref={(el) => {
                    if (mine[0]) shotEls.current[mine[0].k] = el;
                  }}
                  {...(!dragging && !blade && !quiet && !band && !phone && size !== 'tiny' ? shotPeek(look, head, tip) : {})}
                >
                  {size === '' && <span className="tln-sname">{look.name}</span>}
                </span>
              ) : (
                <span className="tln-empty">
                  <Plus width={11} height={11} />
                  {size === '' ? (dragId ? 'Drop a look' : 'No look yet') : ''}
                </span>
              )}
            </span>
            {size !== 'tiny' && (kept || liked || edits[i] || hand !== null) && (
              <span className="tln-marks">
                {kept && <Lock className="tln-kept" width={10} height={10} strokeWidth={2.4} aria-label="kept" />}
                {liked && <HeartMark />}
                {hand !== null && size === '' && <HandMark on={hand} />}
                {edits[i] && <span className="tln-edit" aria-label="changed by you" />}
              </span>
            )}
          </div>
        );
      })}
      {band && <div className="tln-band" style={{ left: Math.min(band.x0, band.x1), width: Math.abs(band.x1 - band.x0) }} aria-hidden />}
      {mover && dragMedia && <MediaDropTip x={mover.x} y={mover.y} item={dragMedia} parts={mediaParts(mover.i)} names={names} looks={looks} />}
      {over && dragLook && <DropTip x={over.x} y={over.y} at={over.i} look={dragLook} names={names} multi={multi ? selected.length : 0} alike={alike} fills={fills} alt={over.alt} />}
    </div>
  );
}

/** what a dragged look will do, over the part it's on (fixed to the window, so the scrolling view doesn't clip it) */
function DropTip({ x, y, at, look, names, multi, alike, fills, alt }: { x: number; y: number; at: number; look: Preset; names: string[]; multi: number; alike: number; fills: number; alt: boolean }) {
  return (
    <div className="tl-droptip tln-droptip" style={{ left: x, top: y - 8 }}>
      <b>{look.name}</b> → {multi ? `${multi} picked parts` : names[at]}
      {alike > 0 && !multi && <span>+ {alike === 1 ? 'the part like it' : `${alike} parts like it`}</span>}
      {fills > 0 && <span>+ fills {fills === 1 ? 'the empty part' : `${fills} empty parts`}</span>}
      {!alt && alike > 0 && !multi && <em>hold ⌥ for just this part</em>}
    </div>
  );
}

/** what a dragged clip or photo will do, over the part it's on */
function MediaDropTip({ x, y, item, parts, names, looks }: { x: number; y: number; item: MediaItem; parts: number[]; names: string[]; looks: (string | null)[] }) {
  const ok = parts.filter((j) => canShow(pictureKind(findLook(looks[j])?.sceneId), item));
  const who = parts.length > 1 ? `${parts.length} picked parts` : names[parts[0]];
  return (
    <div className="tl-droptip tln-droptip" style={{ left: x, top: y - 8 }}>
      <b>{item.name}</b> → {who}
      {ok.length === parts.length ? <span>as the picture</span> : ok.length ? <span>{parts.length - ok.length} can’t show it: you can switch them to Footage</span> : <span>this look can’t show it: drop to switch to Footage</span>}
      <em>hold ⌘ to add it to the pictures there</em>
    </div>
  );
}

/** hover a block: a live preview of its look over the timeline, with this video's fine-tuning on it */
function shotPeek(p: Preset, head: string, tip: string) {
  return peekHandlers({
    key: `shot:${head}:${p.id}`,
    title: head,
    hint: `${tip}. Click to pick the part, drag across parts to pick several, double-click to play it, right-click for more.`,
    poster: STATIC_THUMBS[p.id],
    place: 'above',
    getLook: () => (useStudio.getState().presetId === p.id ? null : presetToLook(withTweak(p, useStudio.getState().tweaks[p.id]))),
  });
}

/** a part drawn by hand (or kept clean of it) on its own: a small pencil, struck out for off */
function HandMark({ on }: { on: boolean }) {
  return (
    <svg className="tln-hand" width="11" height="11" viewBox="0 0 12 12" aria-label={on ? 'Hand-drawn on' : 'Hand-drawn off'} data-tip={on ? 'Hand-drawn in this part' : 'No hand-drawn in this part'}>
      <path d="M2 10l.6-2.4L8.2 2l1.8 1.8-5.6 5.6L2 10z" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      {!on && <path d="M1.5 1.5l9 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />}
    </svg>
  );
}

/** a part the person liked (K) */
function HeartMark() {
  return (
    <svg className="tln-heart" width="10" height="10" viewBox="0 0 24 24" aria-label="Liked" data-tip-title="Liked" data-tip="A skip or a remake leaves it alone">
      <path d="M12 20s-7-4.4-9.2-8.7C1.3 8.2 3 4.8 6.4 4.4c2-.2 3.6.9 4.6 2.5 1-1.6 2.6-2.7 4.6-2.5 3.4.4 5.1 3.8 3.6 6.9C19 15.6 12 20 12 20z" fill="currentColor" />
    </svg>
  );
}

function Scissors() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
      <circle cx="4" cy="4.5" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="4" cy="11.5" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.8 5.7L14 12.5M5.8 10.3L14 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/* ───────── the right-click menu ───────── */

function PartMenu({ at, a, onClose }: { at: MenuAt; a: TrackAnalysis; onClose: () => void }) {
  const s = useStudio.getState();
  const plan = s.plan;
  const hasPlan = validPlan(plan, a);
  const names = partNames(a);
  const n = a.sections.length;
  const sel = s.selectedParts.includes(at.part) ? [...s.selectedParts].sort((x, y) => x - y) : [at.part];
  const many = sel.length > 1;
  const who = many ? `these ${sel.length} parts` : names[at.part];
  const noPlan = 'Make a video first';
  const split = splitPoint(at.t);
  const run = combineRun(sel);
  const edits = partEdits(plan, a);
  const hand = sel.map((j) => (s.partHand?.length === n ? (s.partHand[j] ?? null) : null));
  const pops = sel.map((j) => (s.partPops?.length === n ? (s.partPops[j] ?? null) : null));
  const all = <T,>(vals: T[], v: T) => vals.every((x) => x === v);
  const partLook = hasPlan ? findLook(plan.looks[at.part]) : undefined;
  const flat = hasPlan && !!plan.flat;
  const liked = hasPlan && !!plan.liked?.[at.part];
  // every part here plays a look that shows the person's clips or photos
  const pictured = hasPlan && sel.every((j) => !!pictureKind(findLook(plan.looks[j])?.sceneId));

  const items: MenuItem[] = [{ kind: 'label', label: `${many ? `${sel.length} parts` : names[at.part]}${partLook && !many ? ` · ${partLook.name}` : ''} · ${fmtFine(at.t)}` }];
  if (flat && !many) {
    items.push(
      {
        label: 'Skip this look',
        hint: partLook ? `Put the best other look in place of ${partLook.name}, here only` : 'No look here yet',
        shortcut: 'X',
        disabled: !partLook,
        onSelect: () => skipPart(at.part),
      },
      {
        label: liked ? 'Take the like back' : 'Like this look',
        hint: liked ? 'A skip or a remake may change it again' : 'Keep it: a skip next to it or a remake leaves it alone',
        shortcut: 'K',
        disabled: !partLook,
        onSelect: () => likePart(at.part, !liked),
      },
      { kind: 'sep' },
    );
  }
  items.push({
    label: 'Split here',
    hint: split.ok ? `Cut ${names[split.i]} in two at ${fmtFine(split.t)}, on the beat` : (split.why ?? ''),
    shortcut: 'C',
    disabled: !split.ok,
    onSelect: () => splitPartAt(at.t),
  });
  if (many) {
    items.push({
      label: `Combine ${sel.length} parts`,
      hint: run ? `Make them one part with ${names[run[0]]}’s look` : 'Only parts side by side can be combined',
      shortcut: `${MOD}J`,
      disabled: !hasPlan || !run,
      onSelect: () => combineParts(sel),
    });
  } else {
    const i = at.part;
    items.push(
      {
        label: 'Combine with the next part',
        hint: !hasPlan ? noPlan : i + 1 < n ? `Join ${names[i + 1]} onto ${names[i]}` : 'This is the last part',
        shortcut: `${MOD}J`,
        disabled: !hasPlan || i + 1 >= n,
        onSelect: () => combineParts([i, i + 1]),
      },
      {
        label: 'Combine with the previous part',
        hint: !hasPlan ? noPlan : i > 0 ? `Join ${names[i]} onto ${names[i - 1]}` : 'This is the first part',
        disabled: !hasPlan || i === 0,
        onSelect: () => combineParts([i - 1, i]),
      },
    );
  }
  items.push(
    { kind: 'sep' },
    { label: 'Play from here', hint: `Play the song from ${fmtFine(at.t)} (double-click a part plays it from its start)`, onSelect: () => playFrom(at.t) },
    {
      label: 'Swap look…',
      hint: hasPlan ? `Pick another look for ${who} in the Part tab` : noPlan,
      disabled: !hasPlan,
      onSelect: () => pickParts(sel),
    },
    ...(pictured
      ? [
          {
            label: 'Change picture…',
            hint: `Pick which clip or photo plays in ${who}, in the Part tab`,
            onSelect: () => showPicture(sel),
          } satisfies MenuItem,
        ]
      : []),
    {
      label: 'Hand-drawn',
      hint: !hasPlan ? noPlan : all(hand, null) ? 'As the video' : all(hand, true) ? 'On here' : all(hand, false) ? 'Off here' : 'Mixed',
      disabled: !hasPlan,
      submenu: [
        { label: 'As the video', hint: 'Hand-drawn when the whole video is', checked: all(hand, null), onSelect: () => setPartsHand(sel, null) },
        { label: 'On', hint: `Draw ${who} by hand`, checked: all(hand, true), onSelect: () => setPartsHand(sel, true) },
        { label: 'Off', hint: `Keep ${who} clean`, checked: all(hand, false), onSelect: () => setPartsHand(sel, false) },
      ],
    },
    {
      label: 'Pop-ups',
      hint: !hasPlan ? noPlan : all(pops, null) ? 'Auto' : all(pops, 0) ? 'Off here' : all(pops, 1) ? 'A few here' : pops.every((v) => v !== null && v >= 2) ? 'Lots here' : 'Mixed',
      disabled: !hasPlan,
      submenu: [
        { label: 'Auto', hint: 'As many as the plan gives', checked: all(pops, null), onSelect: () => setPartsPops(sel, null) },
        { label: 'Off', hint: 'No pop-up windows', checked: all(pops, 0), onSelect: () => setPartsPops(sel, 0) },
        { label: 'Few', hint: 'A window now and then', checked: all(pops, 1), onSelect: () => setPartsPops(sel, 1) },
        { label: 'Lots', hint: 'Windows on the beats and the drop', checked: pops.every((v) => v !== null && v >= 2), onSelect: () => setPartsPops(sel, 3) },
      ],
    },
    { kind: 'sep' },
    {
      label: many ? 'Keep these parts' : 'Keep this part',
      hint: plan?.flat ? 'Remake and the director leave it exactly as it is' : noPlan,
      checked: hasPlan && sel.every((j) => !!plan.kept?.[j]),
      disabled: !hasPlan || !plan.flat,
      onSelect: () => void setKept(sel, !sel.every((j) => !!plan?.kept?.[j])),
    },
    {
      label: many ? 'Reset these parts' : 'Reset this part',
      hint: sel.some((j) => edits[j]) ? 'Put back what the plan picked' : 'Nothing changed here yet',
      disabled: !hasPlan || !sel.some((j) => edits[j]),
      onSelect: () => resetParts(sel),
    },
  );
  return <ContextMenu x={at.x} y={at.y} items={items} label={`${who} menu`} onClose={onClose} />;
}

/* ───────── the waveform ───────── */

/** the visible stretch of the waveform drawn once per size and view in both colours (played, still to come), see drawWave */
let waveCache: { theme: string; a: TrackAnalysis; w: number; h: number; dpr: number; t0: number; t1: number; played: HTMLCanvasElement; ahead: HTMLCanvasElement; px: number } | null = null;

function waveLayer(a: TrackAnalysis, w: number, h: number, dpr: number, color: string, t0: number, t1: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ov = a.overview;
  const mid = h / 2;
  const span = Math.max(1e-6, t1 - t0);
  const toI = (x: number) => Math.floor(((t0 + (x / w) * span) / a.duration) * ov.length);
  g.fillStyle = color;
  for (let x = 0; x < w; x += 2) {
    const i0 = Math.max(0, toI(x));
    const i1 = Math.max(i0 + 1, toI(x + 2));
    let v = 0;
    for (let i = i0; i < i1 && i < ov.length; i++) v = Math.max(v, ov[i]);
    const hh = Math.max(0.5, v * (h * 0.44));
    g.fillRect(x, mid - hh, 1.4, hh * 2);
  }
  // the song's own section lines (not every shot: those show on the blocks above)
  g.fillStyle = withAlpha(cssVar('--wave'), 0.12);
  for (const s of originalOf(a).sections.slice(1)) {
    if (s.start < t0 || s.start > t1) continue;
    g.fillRect(Math.round(((s.start - t0) / span) * w), 0, 1, h);
  }
  return c;
}

/**
 * The timeline waveform: a canvas the width of the view that stays put while the song scrolls under
 * it (position: sticky), drawing only the stretch in view. That stretch is drawn once per size and
 * scroll position in both colours (the played part dark, the rest light), and each frame only copies
 * them in when the playhead has moved a pixel, so a playing song costs almost nothing here at any
 * zoom. Before analysis it draws the live waveform.
 */
function drawWave(c: HTMLCanvasElement | null, size: { w: number; h: number }, a: TrackAnalysis | null, t: number, d: number, vis: { t0: number; t1: number }) {
  if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const { w, h } = size;
  if (!w || !h) return;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    waveCache = null;
  }
  const g = c.getContext('2d')!;
  if (a) {
    let wc = waveCache;
    const t0 = Math.round(vis.t0 * 1000) / 1000;
    const t1 = Math.round(vis.t1 * 1000) / 1000;
    if (!wc || wc.theme !== themeKey() || wc.a !== a || wc.w !== w || wc.h !== h || wc.dpr !== dpr || wc.t0 !== t0 || wc.t1 !== t1) {
      wc = waveCache = { theme: themeKey(), a, w, h, dpr, t0, t1, played: waveLayer(a, w, h, dpr, cssVar('--wave'), t0, t1), ahead: waveLayer(a, w, h, dpr, cssVar('--wave-ahead'), t0, t1), px: -1 };
    }
    // the playhead in device pixels, on the 2-px bar grid the bars are drawn on
    const f = d > 0 ? (t - t0) / Math.max(1e-6, t1 - t0) : 0;
    const px = Math.round((Math.max(0, Math.min(1, f)) * w) / 2) * 2 * dpr;
    if (px === wc.px) return;
    wc.px = px;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(wc.ahead, 0, 0);
    if (px > 0) g.drawImage(wc.played, 0, 0, px, c.height, 0, 0, px, c.height);
    return;
  }
  waveCache = null;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  if (audioEngine.kind !== 'none') {
    // live waveform while analysing / mic
    const wf = audioEngine.frame.waveform;
    g.beginPath();
    for (let x = 0; x < w; x++) {
      const v = wf[Math.floor((x / w) * wf.length)] ?? 0;
      const y = h / 2 + v * h * 0.4;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = cssVar('--wave');
    g.lineWidth = 1;
    g.stroke();
  }
}
