// An Overleaf project's .zip read back: stored and deflated entries, the main file with its \input files,
// pictures found by the names the file gives them
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { unzip, mainTex, findPicture } from '../src/doc/unzip';

describe('an Overleaf zip', () => {
  it('is read: the main file with its \\input files, and its pictures by name', async () => {
    const d = mkdtempSync(join(tmpdir(), 'ovz-'));
    mkdirSync(join(d, 'proj/figs'), { recursive: true });
    writeFileSync(join(d, 'proj/main.tex'), '\\documentclass{amsart}\n\\graphicspath{{figs/}}\n\\begin{document}\n\\input{intro}\n\\includegraphics{octants}\n\\end{document}\n');
    writeFileSync(join(d, 'proj/intro.tex'), 'Hello $x^2$ '.repeat(200));
    writeFileSync(join(d, 'proj/figs/octants.png'), Buffer.from([137, 80, 78, 71, 1, 2, 3]));
    writeFileSync(join(d, 'proj/notes.tex'), 'not the main one');
    execFileSync('python3', ['-c', `import zipfile,os
z=zipfile.ZipFile(${JSON.stringify(join(d, 'p.zip'))},'w')
for root,_,fs in os.walk(${JSON.stringify(join(d, 'proj'))}):
  for f in fs:
    p=os.path.join(root,f); z.write(p, os.path.relpath(p, ${JSON.stringify(d)}), zipfile.ZIP_STORED if f.endswith('.png') else zipfile.ZIP_DEFLATED)
z.close()`]);
    const buf = readFileSync(join(d, 'p.zip'));
    const files = await unzip(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    expect(files.map(f => f.name).sort()).toEqual(['proj/figs/octants.png', 'proj/intro.tex', 'proj/main.tex', 'proj/notes.tex']);
    const m = mainTex(files)!;
    expect(m.dir).toBe('proj/');
    expect(m.tex).toContain('Hello $x^2$ Hello');
    expect(m.tex).not.toContain('\\input');
    const pic = findPicture(files, 'octants', m.dir, ['figs/']);
    expect(pic?.name).toBe('proj/figs/octants.png');
    expect([...pic!.data]).toEqual([137, 80, 78, 71, 1, 2, 3]);
  });
});
