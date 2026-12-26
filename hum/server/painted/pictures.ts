/**
 * Reference pictures for a drawn song, from Wikimedia Commons and Wikipedia's public search. Only used on
 * the person's own computer (server/steps/painted.ts). Claude looks at them for colour, clothes, light,
 * hours and places; they are never shown in a video, saved in a project, or drawn from as portraits.
 *
 * Everything here is untrusted: the phrases come from Claude, the titles and credits from strangers. So:
 * https only, to the four hosts below and nowhere else, no redirects, small files, short waits, JPEG only,
 * and every text is clipped and stripped of markup before it goes anywhere.
 */
import { jpegSize, type StepImage } from '../steps/images.js';

const HOSTS = new Set(['commons.wikimedia.org', 'en.wikipedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org']);
/** says what it is and nothing about whose computer it runs on */
const AGENT = 'HumMusicVideo/1.0 (local drawing app)';
const WAIT_MS = 9_000;
/** pictures are a help, not a need: after this no new search is begun */
const MOST_MS = 25_000;
const MAX_JSON = 400_000;
const MAX_PICTURE = 350_000;
/** one of the widths Wikimedia keeps ready */
const WIDTH = 500;
/** kept while the server runs, so three pitches side by side fetch each picture once */
const KEEP = 60;

export interface FoundPicture {
  title: string;
  /** the page it is from, for the person to open */
  page: string;
  credit?: string;
}

/** bytes from an allowed host, or null: nothing here may stop a drawing */
async function get(url: string, max: number, type: RegExp): Promise<Buffer | null> {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.port || u.username || !HOSTS.has(u.hostname)) return null;
    const res = await fetch(u, { redirect: 'error', headers: { 'user-agent': AGENT, accept: '*/*' }, signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok || !res.body || !type.test(res.headers.get('content-type') ?? '')) {
      await res.body?.cancel();
      return null;
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    // counted as it comes in: a length in a header is only a claim
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > max) return null;
      parts.push(part);
    }
    return Buffer.concat(parts);
  } catch {
    return null;
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const words = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/<[^>]*>/g, ' ')
        .replace(/&(amp|quot|#0?39|nbsp|lt|gt);/g, ' ')
        .replace(/[<>\s]+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(host: string, params: Record<string, string>): Promise<Obj[]> {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params });
  const url = `https://${host}/w/api.php?${q}`;
  let raw = await get(url, MAX_JSON, /json/);
  if (!raw) {
    // most often "too many requests": once more, after a breath
    await pause(3_000);
    raw = await get(url, MAX_JSON, /json/);
  }
  if (!raw) return [];
  try {
    const d = JSON.parse(raw.toString('utf8')) as unknown;
    if (isObj(d) && isObj(d.error) && /busy|ratelimited|maxlag/.test(String(d.error.code)) && host === 'commons.wikimedia.org') commonsBusyUntil = Date.now() + 600_000;
    const pages = isObj(d) && isObj(d.query) && Array.isArray(d.query.pages) ? d.query.pages.filter(isObj) : [];
    return pages.sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0));
  } catch {
    return [];
  }
}

const INFO = { prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: String(WIDTH), iiextmetadatafilter: 'Artist|LicenseShortName' };

interface Lead extends FoundPicture {
  thumb: string;
}

function leadOf(p: Obj): Lead | null {
  const i = Array.isArray(p.imageinfo) && isObj(p.imageinfo[0]) ? p.imageinfo[0] : null;
  if (!i || i.mime !== 'image/jpeg' || typeof i.thumburl !== 'string' || !(Number(i.width) >= WIDTH)) return null;
  // very long strips (panoramas, scans of columns) tell nothing at this size
  const shape = Number(i.width) / Number(i.height);
  if (!(shape > 0.45 && shape < 2.6)) return null;
  const meta = isObj(i.extmetadata) ? i.extmetadata : {};
  const of = (k: string) => (isObj(meta[k]) ? words((meta[k] as Obj).value, 80) : '');
  const title = words(p.title, 160);
  const credit = [of('Artist'), of('LicenseShortName')].filter(Boolean).join(', ');
  return { title: title.replace(/^File:/, '').replace(/\.jpe?g$/i, ''), page: pageOf('commons.wikimedia.org', title), thumb: i.thumburl, ...(credit ? { credit } : {}) };
}

const pageOf = (host: string, title: string) => `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':')}`;

/** Commons search turns visitors without an account away when it is busy: then it is left alone for a while */
let commonsBusyUntil = 0;

/** Commons search first; when it is too busy, the picture at the top of the Wikipedia article that fits best */
async function search(phrase: string): Promise<Lead[]> {
  const files = Date.now() < commonsBusyUntil ? [] : await ask('commons.wikimedia.org', { generator: 'search', gsrnamespace: '6', gsrlimit: '6', gsrsearch: `filetype:bitmap ${phrase}`, ...INFO });
  const found = files.map(leadOf).filter((x): x is Lead => !!x);
  if (found.length) return found;
  const articles = await ask('en.wikipedia.org', { generator: 'search', gsrnamespace: '0', gsrlimit: '3', gsrsearch: phrase, prop: 'pageimages', piprop: 'name', pilicense: 'free' });
  const names = articles.map((a) => (typeof a.pageimage === 'string' ? `File:${a.pageimage}` : '')).filter((n) => /\.jpe?g$/i.test(n));
  return names.length ? byTitle(names) : [];
}

async function byTitle(titles: string[]): Promise<Lead[]> {
  const files = await ask('commons.wikimedia.org', { titles: titles.slice(0, 10).join('|'), ...INFO });
  return files.map(leadOf).filter((x): x is Lead => !!x);
}

const kept = new Map<string, StepImage>();
function keep(page: string, image: StepImage) {
  kept.set(page, image);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value as string);
}

async function fetchLead(l: Lead): Promise<StepImage | null> {
  const have = kept.get(l.page);
  if (have) return have;
  const b = await get(l.thumb, MAX_PICTURE, /^image\/jpeg/);
  const size = b && jpegSize(b);
  if (!b || !size || size.w > 1200 || size.h > 1600) return null;
  const image: StepImage = { media_type: 'image/jpeg', data: b.toString('base64') };
  keep(l.page, image);
  return image;
}

/** a find that shares no word with what was asked for is about something else */
const wordsIn = (s: string) => s.toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]{4,}/gu) ?? [];
function alike(asked: string, title: string): boolean {
  const a = wordsIn(asked);
  const t = wordsIn(title);
  // ("cypresses" is found for "cypress")
  return !a.length || a.some((x) => t.some((y) => x.startsWith(y.slice(0, 6)) || y.startsWith(x.slice(0, 6))));
}

/** one picture for each phrase that has one, in the order asked; never the same one twice */
export async function findPictures(phrases: string[], most = 6): Promise<(FoundPicture & { phrase: string })[]> {
  // one after the other, as Wikimedia asks of visitors
  const lists: Lead[][] = [];
  const began = Date.now();
  for (const p of phrases.slice(0, most)) {
    lists.push(Date.now() - began > MOST_MS ? [] : await search(words(p, 90)).catch(() => []));
    await pause(250);
  }
  const taken = new Set<string>();
  const out: (FoundPicture & { phrase: string })[] = [];
  for (let i = 0; i < lists.length; i++) {
    for (const l of lists[i].slice(0, 6).filter((l) => alike(phrases[i], l.title)).slice(0, 3)) {
      if (taken.has(l.page) || !(await fetchLead(l))) continue;
      taken.add(l.page);
      out.push({ phrase: phrases[i], title: l.title, page: l.page, ...(l.credit ? { credit: l.credit } : {}) });
      break;
    }
  }
  return out;
}

/** the pictures behind a brief's `refs` again: from memory, or looked up by name after a restart. Pages that aren't Commons files are passed over */
export async function picturesFor<T extends { page: string }>(refs: T[], most = 5): Promise<{ ref: T; image: StepImage }[]> {
  const some = refs.slice(0, most);
  const lost = new Map<string, string>();
  for (const r of some) {
    const m = /^https:\/\/commons\.wikimedia\.org\/wiki\/(File:[^?#|]+)$/.exec(r.page);
    if (!m || kept.has(r.page)) continue;
    try {
      lost.set(r.page, decodeURIComponent(m[1]).replace(/_/g, ' '));
    } catch {
      /* not a page name */
    }
  }
  if (lost.size) await Promise.all((await byTitle([...lost.values()]).catch(() => [])).map(fetchLead));
  return some.flatMap((ref) => {
    const image = kept.get(ref.page);
    return image ? [{ ref, image }] : [];
  });
}
