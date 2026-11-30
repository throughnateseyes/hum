/**
 * The one tooltip layer for the whole app, mounted once at the root (App.tsx).
 *
 * Call sites only set attributes on the element:
 *   data-tip="…"        the line (ink-2)
 *   data-tip-title="…"  a short name above it (ink, weight 500)
 *   data-tip-key="…"    a keyboard shortcut, shown as a small key cap at the right
 *   data-tip-img="…"    a picture: the tip becomes a preview card (picture on top, 16:9)
 *   data-tip-place="above" | "below" | "right"   where it prefers to sit (default below)
 * A look that can play live (the Library, the timeline, the Part tab) uses peekHandlers() in
 * Peek.tsx instead, which shows the same card with the look playing in the picture.
 *
 * Behaviour is the macOS one: it shows after a short rest (REST_MS); once one is up, moving to a
 * neighbour swaps it at once (and for a moment after one hides, WARM_MS); it fades quickly; it is
 * placed by script so it never leaves the window (flips above or below, clamps to the edges, GAP
 * from the target); it goes on press, scroll, Escape, a hidden tab, or when the target goes away;
 * it shows on keyboard focus (:focus-visible) and never for touch.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { PeekLook } from '../render/stage';
import { live } from '../state/live';
import { useStudio } from '../state/store';
import './tip.css';

const REST_MS = 450;
const WARM_MS = 400;
const GAP = 8;
const EDGE = 8;
/** the live picture in a preview card: 16:9 at the card's inner width */
export const PEEK_W = 248;
export const PEEK_H = 140;

export type TipPlace = 'above' | 'below' | 'right';

export interface PeekSpec {
  key: string;
  title: string;
  hint: string;
  poster?: string;
  place?: 'right' | 'above';
  /** a keyboard shortcut for it, shown as a key cap */
  keycap?: string;
  getLook: () => PeekLook | null;
}

interface Content {
  title?: string;
  line?: string;
  keycap?: string;
  img?: string;
  look?: PeekLook | null;
  place: TipPlace;
}

interface Shown {
  id: number;
  anchor: HTMLElement;
  content: Content;
  /** the pointer when it came from the mouse: a big target places its tip by the pointer */
  at: { x: number; y: number } | null;
}

/* ── the store: what is showing, and whether it's on ── */

let state: { shown: Shown | null; on: boolean } = { shown: null, on: false };
const subs = new Set<() => void>();
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f));
const snap = () => state;

/* ── peeks: the live look previews register here by key (Peek.tsx) ── */

const peeks = new Map<string, PeekSpec>();
export function registerPeek(spec: PeekSpec) {
  peeks.set(spec.key, spec);
}

const SEL = '[data-tip],[data-tip-title],[data-tip-peek]';

function contentOf(el: HTMLElement): Content | null {
  const peekKey = el.getAttribute('data-tip-peek');
  if (peekKey != null) {
    const p = peeks.get(peekKey);
    if (!p) return null;
    // nothing to play (the stage shows it already, or a clip is loaded): the card with its picture
    const look = useStudio.getState().clip ? null : p.getLook();
    return { title: p.title, line: p.hint, keycap: p.keycap, img: p.poster, look, place: p.place ?? 'right' };
  }
  const line = el.getAttribute('data-tip') ?? undefined;
  const title = el.getAttribute('data-tip-title') ?? undefined;
  if (!line && !title) return null;
  const place = (el.getAttribute('data-tip-place') as TipPlace | null) ?? 'below';
  return { title, line, keycap: el.getAttribute('data-tip-key') ?? undefined, img: el.getAttribute('data-tip-img') ?? undefined, place };
}

/* ── the controller ── */

let seq = 0;
let pending: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let warmUntil = 0;
/** pressed (or Escaped) on: no tip for it again until the pointer leaves it */
let quiet: HTMLElement | null = null;
let lastPointer: { x: number; y: number } | null = null;

function show(el: HTMLElement, viaPointer: boolean) {
  const content = contentOf(el);
  if (!content) return hide();
  set({ shown: { id: ++seq, anchor: el, content, at: viaPointer ? lastPointer : null }, on: true });
}

function want(el: HTMLElement, viaPointer: boolean) {
  if (el === quiet) return;
  const cur = state.on ? state.shown?.anchor : null;
  if (cur === el || pending === el) return;
  clearTimeout(timer);
  // a tip is up, or one only just went: swap straight away
  if (state.on || performance.now() < warmUntil) {
    pending = null;
    show(el, viaPointer);
    return;
  }
  pending = el;
  timer = setTimeout(() => {
    pending = null;
    if (el.isConnected) show(el, viaPointer);
  }, REST_MS);
}

/** take the tip down (it fades); `cool` skips the moment where the next one swaps in at once */
export function hideTip(cool = false) {
  clearTimeout(timer);
  pending = null;
  if (state.on) {
    warmUntil = cool ? 0 : performance.now() + WARM_MS;
    set({ on: false });
  }
}
const hide = () => hideTip();

const findTip = (t: EventTarget | null) => (t instanceof Element ? (t.closest(SEL) as HTMLElement | null) : null);

function install() {
  const over = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    lastPointer = { x: e.clientX, y: e.clientY };
    const el = findTip(e.target);
    if (quiet && (!el || el !== quiet) && !quiet.contains(e.target as Node)) quiet = null;
    if (el) want(el, true);
    else if (state.on || pending) hide();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') lastPointer = { x: e.clientX, y: e.clientY };
  };
  const leaveWindow = (e: PointerEvent) => {
    if (!e.relatedTarget) hide();
  };
  const down = (e: PointerEvent) => {
    quiet = findTip(e.target);
    hideTip(true);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && (state.on || pending)) {
      quiet = state.shown?.anchor ?? pending;
      hideTip(true);
    }
  };
  const focus = (e: FocusEvent) => {
    const t = e.target as HTMLElement;
    if (!(t instanceof Element) || !t.matches(':focus-visible')) return;
    const el = findTip(t);
    if (el) want(el, false);
  };
  const blur = (e: FocusEvent) => {
    const a = state.shown?.anchor;
    if ((state.on && a && a.contains(e.target as Node) && !state.shown?.at) || pending === e.target) hide();
  };
  const scroll = () => hideTip(true);
  const away = () => hideTip(true);
  document.addEventListener('pointerover', over, true);
  document.addEventListener('pointermove', move, { capture: true, passive: true });
  document.addEventListener('pointerout', leaveWindow, true);
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('keydown', key, true);
  document.addEventListener('focusin', focus, true);
  document.addEventListener('focusout', blur, true);
  window.addEventListener('scroll', scroll, true);
  window.addEventListener('wheel', scroll, { capture: true, passive: true });
  window.addEventListener('blur', away);
  document.addEventListener('visibilitychange', away);
  document.addEventListener('dragstart', away, true);
  return () => {
    document.removeEventListener('pointerover', over, true);
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerout', leaveWindow, true);
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('focusin', focus, true);
    document.removeEventListener('focusout', blur, true);
    window.removeEventListener('scroll', scroll, true);
    window.removeEventListener('wheel', scroll, true);
    window.removeEventListener('blur', away);
    document.removeEventListener('visibilitychange', away);
    document.removeEventListener('dragstart', away, true);
  };
}

/* ── placement ── */

function place(box: HTMLElement, s: Shown) {
  const r = s.anchor.getBoundingClientRect();
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.max(EDGE, Math.min(vw - w - EDGE, x));
  const clampY = (y: number) => Math.max(EDGE, Math.min(vh - h - EDGE, y));
  // a target much wider than the tip (the waveform, a long row) centres the tip on the pointer
  const at = s.at;
  const cx = at && r.width > w * 1.6 ? Math.max(r.left, Math.min(r.right, at.x)) : r.left + r.width / 2;
  // a tall target (a tile, the stage) hangs the tip just under the pointer rather than its far edge
  const tall = at && r.height > 140;
  const top = tall ? at.y - 10 : r.top;
  const bottom = tall ? at.y + 18 : r.bottom;
  let left: number;
  let y: number;
  if (s.content.place === 'right') {
    left = r.right + GAP;
    if (left + w > vw - EDGE) left = r.left - w - GAP;
    if (left < EDGE) left = clampX(cx - w / 2);
    y = clampY(r.top + r.height / 2 - h / 2);
  } else {
    left = clampX(cx - w / 2);
    const below = bottom + GAP;
    const above = top - GAP - h;
    if (s.content.place === 'above') y = above >= EDGE ? above : below + h <= vh - EDGE ? below : clampY(above);
    else y = below + h <= vh - EDGE ? below : above >= EDGE ? above : clampY(below);
  }
  box.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(y)}px, 0)`;
}

/* ── the layer ── */

export function TipLayer() {
  const { shown, on } = useSyncExternalStore(subscribe, snap, snap);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(install, []);

  // the live look plays in the card's picture while it's up
  const look = on ? shown?.content.look : null;
  useEffect(() => {
    const stage = live.stage;
    if (!look || !stage) return;
    stage.setPeek(look, canvas.current, PEEK_W, PEEK_H);
    return () => stage.setPeek(null, null);
  }, [look, shown?.id]);

  // the screen reader hears the tip as the target's description while it's up
  useEffect(() => {
    const a = shown?.anchor;
    if (!on || !a || a.hasAttribute('aria-describedby')) return;
    a.setAttribute('aria-describedby', 'hum-tip');
    return () => a.removeAttribute('aria-describedby');
  }, [on, shown]);

  useLayoutEffect(() => {
    if (!shown || !on || !box.current) return;
    const b = box.current;
    place(b, shown);
    // follow the target while it's up: it may move, change its words, or go away
    let raf = 0;
    let last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const a = shown.anchor;
      const r = a.getBoundingClientRect();
      if (!a.isConnected || (r.width === 0 && r.height === 0) || !a.matches(SEL)) return hideTip(true);
      const words = `${a.getAttribute('data-tip')}|${a.getAttribute('data-tip-title')}|${a.getAttribute('data-tip-key')}|${a.getAttribute('data-tip-img')}`;
      if (last && words !== last && !a.hasAttribute('data-tip-peek')) {
        const c = contentOf(a);
        if (!c) return hideTip(true);
        set({ shown: { ...shown, content: c } });
        return;
      }
      last = words;
      place(b, shown);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, on]);

  const c = shown?.content;
  const card = !!c && (!!c.look || !!c.img);
  return createPortal(
    <div ref={box} id="hum-tip" role="tooltip" className={`tip ${on ? 'on' : ''} ${card ? 'tip-card' : ''}`} aria-hidden={!on}>
      {c && (
        <div className="tip-in" key={shown!.id}>
          {card && (
            <div className="tip-pic" style={c.img ? { backgroundImage: `url("${c.img}")` } : undefined}>
              {c.look && <canvas ref={canvas} width={PEEK_W * 2} height={PEEK_H * 2} />}
            </div>
          )}
          <div className="tip-text">
            {c.title && (
              <div className="tip-head">
                <b>{c.title}</b>
                {c.keycap && <kbd>{c.keycap}</kbd>}
              </div>
            )}
            {c.line && (
              <div className="tip-line">
                <span>{c.line}</span>
                {c.keycap && !c.title && <kbd>{c.keycap}</kbd>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
