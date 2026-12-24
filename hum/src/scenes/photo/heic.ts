/**
 * Opens a HEIC photo, which is how an iPhone keeps them, where the browser itself can't: the picture inside
 * is a set of tiles in the same coding as its videos, so the video decoder does the work.
 *
 *   isHeic     by its first bytes, whatever it is called
 *   openHeic   the photo, the right way up; null when it is made in a way this doesn't know, or can't be decoded here
 */
export async function isHeic(file: Blob): Promise<boolean> {
  const b = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const s = String.fromCharCode(...b);
  return s.slice(4, 8) === 'ftyp' && /heic|heix|heim|heis|hevc/.test(s.slice(8));
}

interface Box {
  type: string;
  at: number;
  end: number;
}

const fourcc = (d: DataView, at: number) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));

function boxes(d: DataView, from: number, to: number): Box[] {
  const out: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let len = d.getUint32(at);
    let head = 8;
    if (len === 1) {
      len = Number(d.getBigUint64(at + 8));
      head = 16;
    } else if (len === 0) len = to - at;
    if (len < head || at + len > to) break;
    out.push({ type: fourcc(d, at + 4), at: at + head, end: at + len });
    at += len;
  }
  return out;
}

/** a number of 0, 4 or 8 bytes, as the list of places has them (and of 2) */
const wide = (d: DataView, at: number, n: number) => (n === 8 ? Number(d.getBigUint64(at)) : n === 4 ? d.getUint32(at) : n === 2 ? d.getUint16(at) : 0);

interface Item {
  type: string;
  props: Box[];
  parts: { from: number; size: number }[];
  /** its bytes are in the header itself, not in the body of the file */
  inside: boolean;
}

/** what is in the file, by number, and which of it is the photo */
function itemsOf(d: DataView): { items: Map<number, Item>; main: number; tiles: number[]; idat: number } | null {
  const meta = boxes(d, 0, d.byteLength).find((b) => b.type === 'meta');
  if (!meta) return null;
  const all = boxes(d, meta.at + 4, meta.end);
  const box = (t: string) => all.find((b) => b.type === t);
  const [pitm, iinf, iprp, iloc, iref] = ['pitm', 'iinf', 'iprp', 'iloc', 'iref'].map(box);
  if (!pitm || !iinf || !iprp || !iloc) return null;
  const items = new Map<number, Item>();
  const main = d.getUint8(pitm.at) ? d.getUint32(pitm.at + 4) : d.getUint16(pitm.at + 4);
  for (const b of boxes(d, iinf.at + (d.getUint8(iinf.at) ? 8 : 6), iinf.end)) {
    const v = d.getUint8(b.at);
    if (b.type !== 'infe' || v < 2) continue;
    const long = v === 3;
    items.set(long ? d.getUint32(b.at + 4) : d.getUint16(b.at + 4), { type: fourcc(d, b.at + (long ? 10 : 8)), props: [], parts: [], inside: false });
  }
  const inner = boxes(d, iprp.at, iprp.end);
  const props = inner.filter((b) => b.type === 'ipco').flatMap((b) => boxes(d, b.at, b.end));
  for (const b of inner.filter((x) => x.type === 'ipma')) {
    const v = d.getUint8(b.at);
    const big = (d.getUint8(b.at + 3) & 1) === 1;
    let p = b.at + 8;
    for (let n = d.getUint32(b.at + 4); n > 0; n--) {
      const id = v ? d.getUint32(p) : d.getUint16(p);
      p += v ? 4 : 2;
      for (let k = d.getUint8(p++); k > 0; k--) {
        const x = big ? d.getUint16(p) & 0x7fff : d.getUint8(p) & 0x7f;
        p += big ? 2 : 1;
        if (props[x - 1]) items.get(id)?.props.push(props[x - 1]);
      }
    }
  }
  const v = d.getUint8(iloc.at);
  const [offs, lens, bases, idx] = [d.getUint8(iloc.at + 4) >> 4, d.getUint8(iloc.at + 4) & 15, d.getUint8(iloc.at + 5) >> 4, v ? d.getUint8(iloc.at + 5) & 15 : 0];
  let p = iloc.at + 6;
  const many = v === 2 ? d.getUint32(p) : d.getUint16(p);
  p += v === 2 ? 4 : 2;
  for (let n = 0; n < many; n++) {
    const id = v === 2 ? d.getUint32(p) : d.getUint16(p);
    p += v === 2 ? 4 : 2;
    const how = v ? d.getUint16(p) & 15 : 0;
    p += (v ? 2 : 0) + 2;
    const base = wide(d, p, bases);
    p += bases;
    const parts: Item['parts'] = [];
    for (let k = d.getUint16(p), q = (p += 2); k > 0; k--, q = p) {
      parts.push({ from: base + wide(d, q + idx, offs), size: wide(d, q + idx + offs, lens) });
      p = q + idx + offs + lens;
    }
    const it = items.get(id);
    if (it && how < 2) Object.assign(it, { parts, inside: how === 1 });
  }
  const tiles: number[] = [];
  if (iref) {
    const long = d.getUint8(iref.at) > 0;
    const at = (q: number) => (long ? d.getUint32(q) : d.getUint16(q));
    const w = long ? 4 : 2;
    for (const b of boxes(d, iref.at + 4, iref.end)) if (b.type === 'dimg' && at(b.at) === main) for (let k = 0; k < d.getUint16(b.at + w); k++) tiles.push(at(b.at + w + 2 + k * w));
  }
  return { items, main, tiles, idat: box('idat')?.at ?? 0 };
}

/** what the decoder needs to be told, out of the coding's own header */
function configOf(d: DataView, it: Item): VideoDecoderConfig | null {
  const c = it.props.find((b) => b.type === 'hvcC');
  if (!c) return null;
  const p = d.getUint8(c.at + 1);
  let compat = 0;
  for (let i = 0, x = d.getUint32(c.at + 2); i < 32; i++, x >>>= 1) compat = ((compat << 1) | (x & 1)) >>> 0;
  const more: string[] = [];
  for (let i = 0; i < 6; i++) more.push(d.getUint8(c.at + 6 + i).toString(16).toUpperCase());
  while (more.length && more[more.length - 1] === '0') more.pop();
  const codec = ['hvc1', `${['', 'A', 'B', 'C'][p >> 6]}${p & 31}`, compat.toString(16).toUpperCase(), `${p & 32 ? 'H' : 'L'}${d.getUint8(c.at + 12)}`, ...more].join('.');
  const config: VideoDecoderConfig = { codec, description: new Uint8Array(d.buffer.slice(d.byteOffset + c.at, d.byteOffset + c.end)) };
  // an iPhone's photos are in its screen's wider colours; the file says so in a profile the decoder doesn't read
  const icc = it.props.find((b) => b.type === 'colr' && fourcc(d, b.at) !== 'nclx');
  if (icc) {
    let s = '';
    for (let q = icc.at; q < Math.min(icc.end, icc.at + 1200); q++) if (d.getUint8(q)) s += String.fromCharCode(d.getUint8(q));
    if (s.includes('Display P3')) config.colorSpace = { primaries: 'smpte432', transfer: 'iec61966-2-1', matrix: 'smpte170m', fullRange: true } as unknown as VideoColorSpaceInit;
  }
  return config;
}

/** the largest side a photo is put together at (it is made smaller afterwards) */
const LARGEST = 4200;

export async function openHeic(file: Blob): Promise<OffscreenCanvas | null> {
  if (typeof VideoDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  const d = new DataView(await file.arrayBuffer());
  const found = itemsOf(d);
  const main = found?.items.get(found.main);
  if (!found || !main) return null;
  const bytes = (it: Item) => {
    const add = it.inside ? found.idat : 0;
    const out = new Uint8Array(it.parts.reduce((s, p) => s + p.size, 0));
    let at = 0;
    for (const p of it.parts) {
      out.set(new Uint8Array(d.buffer, add + p.from, p.size), at);
      at += p.size;
    }
    return out;
  };
  const sizeOf = (it: Item): [number, number] | null => {
    const b = it.props.find((x) => x.type === 'ispe');
    return b ? [d.getUint32(b.at + 4), d.getUint32(b.at + 8)] : null;
  };
  let tiles = [main];
  let cols = 1;
  let [w, h] = sizeOf(main) ?? [0, 0];
  if (main.type === 'grid') {
    const g = bytes(main);
    const v = new DataView(g.buffer);
    cols = g[3] + 1;
    [w, h] = g[1] & 1 ? [v.getUint32(4), v.getUint32(8)] : [v.getUint16(4), v.getUint16(6)];
    tiles = found.tiles.flatMap((id) => found.items.get(id) ?? []);
    if (tiles.length !== cols * (g[2] + 1)) return null;
  }
  if (!w || !h || !tiles.every((t) => t.type === 'hvc1')) return null;
  const config = configOf(d, tiles[0]);
  const each = sizeOf(tiles[0]);
  if (!config || !each || !(await VideoDecoder.isConfigSupported(config).catch(() => null))?.supported) return null;
  // (halved, so that the tiles still meet on whole pixels)
  let k = 1;
  while (Math.max(w, h) * k > LARGEST) k /= 2;
  // the turns and mirrorings, in the order the file gives them
  const turns = main.props.filter((b) => b.type === 'irot' || b.type === 'imir');
  const quarter = turns.filter((b) => b.type === 'irot').reduce((s, b) => s + (d.getUint8(b.at) & 3), 0);
  const [W, H] = [Math.round(w * k), Math.round(h * k)];
  const out = new OffscreenCanvas(quarter % 2 ? H : W, quarter % 2 ? W : H);
  const g = out.getContext('2d')!;
  g.translate(out.width / 2, out.height / 2);
  for (const b of [...turns].reverse()) {
    const v = d.getUint8(b.at);
    if (b.type === 'irot') g.rotate((-(v & 3) * Math.PI) / 2);
    else if (v & 1) g.scale(-1, 1);
    else g.scale(1, -1);
  }
  g.translate(-W / 2, -H / 2);
  let failed: unknown = null;
  let drawn = 0;
  const dec = new VideoDecoder({
    output: (f) => {
      const i = Math.round(f.timestamp / 1e5);
      g.drawImage(f, (i % cols) * each[0] * k, Math.floor(i / cols) * each[1] * k, each[0] * k, each[1] * k);
      drawn++;
      f.close();
    },
    error: (e) => (failed = e),
  });
  try {
    dec.configure(config);
    for (const [i, t] of tiles.entries()) {
      if (failed) return null;
      dec.decode(new EncodedVideoChunk({ type: 'key', timestamp: i * 1e5, data: bytes(t) }));
      while (dec.decodeQueueSize > 8 && !failed) await new Promise((r) => setTimeout(r, 4));
    }
    await dec.flush();
  } catch {
    return null;
  } finally {
    if (dec.state !== 'closed') dec.close();
  }
  return !failed && drawn === tiles.length ? out : null;
}
