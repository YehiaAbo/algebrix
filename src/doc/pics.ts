// Pictures kept apart from the page's text: the page is saved (and each undo step remembered) with a
// short key in place of each picture's data, and the pictures themselves live in IndexedDB, saved once.
// A book with eighty figures stays a few MB of text, so it saves, and undo doesn't hold eighty copies.
import { Doc, readDoc } from './model';

const PICS = new Map<string, string>(), KEY = new Map<string, string>();
const stored = new Set<string>();

/** a picture's key: FNV-1a of its data (computed once for each picture) */
function keyFor(src: string): string {
  let k = KEY.get(src);
  if (k) return k;
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  k = `${(h >>> 0).toString(36)}${src.length.toString(36)}`;
  KEY.set(src, k); PICS.set(k, src);
  return k;
}

/** the page as text, each picture a pic:key */
export function pack(doc: Doc): string {
  // (the pictures swapped for their keys around a plain stringify: a replacer function is called for
  // every key of a long book and made each save several times slower)
  const back: [{ src: string }, string][] = [];
  for (const b of doc.blocks) if (b.k === 'img' && b.src.startsWith('data:')) { back.push([b, b.src]); b.src = `pic:${keyFor(b.src)}`; }
  try { return JSON.stringify(doc); } finally { for (const [b, s] of back) b.src = s; }
}
/** the page back from text, its pictures put back from those known (the rest stay pic:key until fill) */
export function unpack(json: string | null): Doc {
  const d = readDoc(json);
  for (const b of d.blocks) if (b.k === 'img' && b.src.startsWith('pic:')) b.src = PICS.get(b.src.slice(4)) ?? b.src;
  return d;
}

let db: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  return db ??= new Promise(ok => {
    try {
      const r = indexedDB.open('algebrix', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pics');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
}
/** the page's pictures not yet in IndexedDB put there */
export async function keep(doc: Doc) {
  const todo = doc.blocks.flatMap(b => (b.k === 'img' && b.src.startsWith('data:') ? [keyFor(b.src)] : [])).filter(k => !stored.has(k));
  if (!todo.length) return;
  const d = await open();
  if (!d) return;
  const t = d.transaction('pics', 'readwrite');
  for (const k of todo) { t.objectStore('pics').put(PICS.get(k), k); stored.add(k); }
}
/** the pictures of a page read back from IndexedDB; true when any came back */
export async function fill(doc: Doc): Promise<boolean> {
  const want = doc.blocks.filter(b => b.k === 'img' && b.src.startsWith('pic:'));
  if (!want.length) return false;
  const d = await open();
  if (!d) return false;
  const got = await Promise.all(want.map(b => new Promise<string | undefined>(ok => {
    const r = d.transaction('pics').objectStore('pics').get((b as { src: string }).src.slice(4));
    r.onsuccess = () => ok(r.result as string | undefined); r.onerror = () => ok(undefined);
  })));
  let any = false;
  want.forEach((b, i) => { const s = got[i]; if (s && b.k === 'img') { const k = b.src.slice(4); b.src = s; PICS.set(k, s); KEY.set(s, k); stored.add(k); any = true; } });
  return any;
}
