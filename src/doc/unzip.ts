// A .zip read in the browser (an Overleaf project downloaded as a zip): its files by name. Stored and
// deflated entries (all Overleaf writes); deflate through the browser's own DecompressionStream.
// tests/unzip.test.ts

export interface ZipFile { name: string; data: Uint8Array }

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** every file in the zip (folders left out), read from its central directory */
export async function unzip(buf: ArrayBuffer): Promise<ZipFile[]> {
  const b = new Uint8Array(buf), v = new DataView(buf);
  // the end of central directory record: the last PK\5\6 (a comment may follow it)
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Not a zip file');
  const count = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out: ZipFile[] = [];
  const dec = new TextDecoder();
  for (let k = 0; k < count && v.getUint32(p, true) === 0x02014b50; k++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    const at = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = b.subarray(at, at + size);
    if (method === 0) out.push({ name, data: raw.slice() });
    else if (method === 8) out.push({ name, data: await inflate(raw) });
  }
  return out;
}

/** the main .tex of a project: the one with \documentclass and \begin{document} (main.tex first), its
 *  \input{…} and \include{…} files put in where they are named */
export function mainTex(files: ZipFile[]): { tex: string; dir: string } | null {
  const dec = new TextDecoder();
  const texs = files.filter(f => /\.tex$/i.test(f.name)).map(f => ({ name: f.name, text: dec.decode(f.data) }));
  const mains = texs.filter(t => /\\documentclass/.test(t.text) && /\\begin\{document\}/.test(t.text));
  const main = mains.find(t => /(^|\/)main\.tex$/i.test(t.name)) ?? mains[0];
  if (!main) return null;
  const dir = main.name.includes('/') ? main.name.slice(0, main.name.lastIndexOf('/') + 1) : '';
  const byName = new Map(texs.map(t => [t.name, t.text]));
  const put = (s: string, depth: number): string => depth > 8 ? s : s.replace(/(^|[^\\%])\\(?:input|include|subfile)\s*\{([^}]+)\}/g, (all, pre: string, n: string) => {
    const want = n.trim().replace(/^\.\//, ''), got = byName.get(dir + want) ?? byName.get(dir + want + '.tex') ?? byName.get(want) ?? byName.get(want + '.tex');
    return got === undefined ? all : pre + put(got.replace(/\\documentclass[\s\S]*?\\begin\{document\}|\\end\{document\}[\s\S]*$/g, ''), depth + 1);
  });
  return { tex: put(main.text, 0), dir };
}

/** a picture the file names (\includegraphics{octants}): found beside the main file, in a folder the
 *  preamble's \graphicspath names, or anywhere in the zip, with or without its extension */
export function findPicture(files: ZipFile[], name: string, dir: string, paths: string[] = []): ZipFile | null {
  const n = name.trim().replace(/^\.\//, ''), exts = ['', '.png', '.jpg', '.jpeg', '.gif', '.PNG', '.JPG', '.JPEG', '.svg', '.webp'];
  for (const base of [dir, ...paths.map(p => dir + p.replace(/^\.\//, '')), ''])
    for (const x of exts) { const f = files.find(f => f.name === base + n + x); if (f) return f; }
  const tail = n.split('/').pop()!;
  for (const x of exts) { const f = files.find(f => f.name.split('/').pop() === tail + x); if (f) return f; }
  return null;
}
