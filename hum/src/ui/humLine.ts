/**
 * The start screen's one living thing: a drawn line across the stage that breathes like a waveform,
 * in the accent colour. A small dot travels along it and draws it as it goes, the way Hum reads a
 * song: the part already drawn is solid, the part ahead is faint (like the timeline's waveform). Each
 * pass is one "line" of a song with its own feeling (calm, tender, bright, restless), and the shape
 * eases from one to the next as a new pass starts.
 *
 * It listens to the page, not to React: a pointer over (or focus on) the button swells it a little,
 * and a file held over the page makes it lift and quicken, as if it can already hear the song.
 *
 * The same line carries on into the loading screen (Loading.tsx): there the dot is the progress, the
 * part behind it solid, the part ahead faint, and the line lifts with the song once it plays. Both
 * share one clock, so the shape the start screen was drawing is the shape loading picks up.
 *
 * Cost: one 2D canvas, three strands of about one point per 3 CSS pixels each per frame, only while
 * the start screen is on screen and the tab is visible (requestAnimationFrame pauses in a hidden tab).
 * Colours are read from the CSS tokens, so it follows the theme. Under prefers-reduced-motion it
 * draws one still frame and stops.
 */

interface Feeling {
  /** height of the swell, as a share of the band's half-height */
  amp: number;
  /** main waves across the width */
  freq: number;
  /** how fast the waves travel */
  speed: number;
  /** a finer shimmer on top (0 to 1) */
  ripple: number;
  /** how much the swell gathers in the middle: high is a held note, low is a wide phrase */
  gather: number;
}

const FEELINGS: Feeling[] = [
  { amp: 1.0, freq: 3.4, speed: 1.35, ripple: 0.55, gather: 0.9 }, // bright: it opens on a lively line
  { amp: 0.75, freq: 5.2, speed: 1.1, ripple: 0.85, gather: 1.4 }, // restless
  { amp: 0.7, freq: 1.6, speed: 0.55, ripple: 0.15, gather: 1.2 }, // calm
  { amp: 0.9, freq: 2.2, speed: 0.8, ripple: 0.3, gather: 1.8 }, // tender, a held note
];

/** one pass of the drawing dot, in seconds, and the rest before the next line */
const PASS = 7.5;
const REST = 1.1;
/** how long a new feeling takes to settle in */
const MORPH = 2.2;
/** the moment a still line (reduced motion) is drawn at */
const STILL_T = 0.62 * PASS;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** the clock every line shares, so loading picks up the shape the start screen was drawing */
let clock = 0;
/** only the newest line moves the clock (the start screen fading out while loading fades in) */
let owner = 0;

export interface HumLineOptions {
  /** where the dot is (0..1), for a line that shows progress; null while it doesn't know */
  progress?: () => number | null;
  /** how loud the song is right now (0..1): the line lifts with it */
  level?: () => number;
}

function mix(a: Feeling, b: Feeling, k: number): Feeling {
  return {
    amp: lerp(a.amp, b.amp, k),
    freq: lerp(a.freq, b.freq, k),
    speed: lerp(a.speed, b.speed, k),
    ripple: lerp(a.ripple, b.ripple, k),
    gather: lerp(a.gather, b.gather, k),
  };
}

/**
 * Start drawing on `canvas`. `button` is the main button (its hover and focus swell the line); the
 * file-held-over state is read from the `.dropzone-over` class on an ancestor. Returns a stop function.
 */
export function startHumLine(canvas: HTMLCanvasElement, button: HTMLElement | null, opts: HumLineOptions = {}): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const me = ++owner;
  /** the dot's place on a progress line, eased so a jump in the estimate glides */
  let shown: number | null = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let w = 0;
  let h = 0;
  let dpr = 1;
  let accent = '';
  let frame = 0;
  let raf = 0;
  let energy = 1;
  let last = performance.now();

  const readColours = () => {
    accent = getComputedStyle(canvas).getPropertyValue('--accent').trim() || 'currentColor';
  };

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    readColours();
    if (still) draw(STILL_T);
  };

  /** the line's height at x (0..1) at time `time`, for strand `k` */
  const yAt = (x: number, time: number, f: Feeling, k: number, breath: number) => {
    const env = Math.pow(Math.sin(Math.PI * x), f.gather);
    const ph = k * 0.7;
    const s =
      Math.sin(2 * Math.PI * f.freq * x - f.speed * time * 2 + ph) * 0.62 +
      Math.sin(2 * Math.PI * f.freq * 0.45 * x + time * 0.7 + ph * 0.5) * 0.38 +
      Math.sin(2 * Math.PI * f.freq * 2.7 * x + f.speed * time * 3.1 + 1.3 + ph) * 0.22 * f.ripple;
    // tanh keeps a lifted line (a file held over) inside its band, rounding the peaks rather than clipping
    return Math.tanh(env * s * f.amp * breath * (1 - k * 0.28));
  };

  function draw(time: number) {
    const p = opts.progress?.() ?? null;
    if (p === null) shown = null;
    else shown = shown === null || still ? p : shown + (p - shown) * 0.08;
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx!.clearRect(0, 0, w, h);
    const cycle = PASS + REST;
    const n = Math.floor(time / cycle);
    const local = time - n * cycle;
    const f = mix(FEELINGS[(n + FEELINGS.length - 1) % FEELINGS.length], FEELINGS[n % FEELINGS.length], n === 0 ? 1 : ease(local / MORPH));
    // the dot crosses with a soft start and landing; during the rest it waits at the far end
    const head = (shown ?? ease(Math.min(1, local / PASS))) * 0.92 + 0.04;
    const breath = (0.86 + 0.14 * Math.sin((time * 2 * Math.PI) / 5.2)) * energy;
    const mid = h / 2;
    const half = h / 2 - 4;
    const step = 3 / w;
    ctx!.lineCap = 'round';
    ctx!.lineJoin = 'round';
    ctx!.strokeStyle = accent;
    ctx!.fillStyle = accent;

    // the two echoes, faint and whole
    for (let k = 2; k >= 1; k--) {
      ctx!.globalAlpha = k === 2 ? 0.12 : 0.2;
      ctx!.lineWidth = 1.25;
      ctx!.beginPath();
      for (let x = 0; x <= 1 + step / 2; x += step) {
        const X = x * w;
        const Y = mid + yAt(x, time, f, k, breath) * half;
        if (x === 0) ctx!.moveTo(X, Y);
        else ctx!.lineTo(X, Y);
      }
      ctx!.stroke();
    }

    // the main line: solid where it's been drawn, faint ahead of the dot
    const strand = (from: number, to: number) => {
      ctx!.beginPath();
      let first = true;
      for (let x = from; x <= to + step / 2; x += step) {
        const xx = Math.min(x, to);
        const X = xx * w;
        const Y = mid + yAt(xx, time, f, 0, breath) * half;
        if (first) ctx!.moveTo(X, Y);
        else ctx!.lineTo(X, Y);
        first = false;
      }
      ctx!.stroke();
    };
    ctx!.lineWidth = 1.75;
    ctx!.globalAlpha = 0.28;
    strand(head, 1);
    ctx!.globalAlpha = 0.95;
    strand(0, head);

    // the dot that draws it, with a soft halo
    const hx = head * w;
    const hy = mid + yAt(head, time, f, 0, breath) * half;
    ctx!.globalAlpha = 0.16;
    ctx!.beginPath();
    ctx!.arc(hx, hy, 9 * Math.min(1.4, energy), 0, Math.PI * 2);
    ctx!.fill();
    ctx!.globalAlpha = 1;
    ctx!.beginPath();
    ctx!.arc(hx, hy, 3.5, 0, Math.PI * 2);
    ctx!.fill();
  }

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    // (the first frame's stamp can be a hair before the clock read at start: never run backwards)
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    // what the page is doing: a file held over lifts it most, the button under the pointer a little
    const over = !!canvas.closest('.dropzone-over');
    const near = !!button && (button.matches(':hover') || button.matches(':focus-visible'));
    const want = over ? 1.75 : near ? 1.3 : 1 + Math.min(1, opts.level?.() ?? 0) * 0.6;
    energy += (want - energy) * Math.min(1, dt * 4);
    // the shared clock runs a touch faster while a file is held over, so the line never jumps
    if (owner === me) clock += dt * (over ? 1.6 : 1);
    // the theme can change while it's up: look at the tokens again now and then
    if (++frame % 45 === 0) readColours();
    draw(clock);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  if (!still) raf = requestAnimationFrame(loop);
  // still, a progress line still moves its dot, a few times a second and without the waves moving
  const tick = still && opts.progress ? window.setInterval(() => draw(STILL_T), 250) : 0;
  // a still line still follows a theme switch
  const mo = new MutationObserver(() => {
    readColours();
    if (still) draw(STILL_T);
  });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return () => {
    cancelAnimationFrame(raf);
    window.clearInterval(tick);
    ro.disconnect();
    mo.disconnect();
  };
}
