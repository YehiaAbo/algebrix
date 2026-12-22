import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename, relative } from 'node:path';

const root = join(__dirname, '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? (f === 'vendor' || f === 'packs' ? [] : files(p)) : f.endsWith('.ts') && !f.endsWith('.d.ts') ? [p] : [];
});

describe('the map of the code', () => {
  const map = readFileSync(join(root, 'docs/ARCHITECTURE.md'), 'utf8');
  it('names every source file (docs/ARCHITECTURE.md)', () => {
    expect(files(join(root, 'src')).filter(p => !map.includes(basename(p))).map(p => relative(root, p))).toEqual([]);
  });
  it('names no file that is gone', () => {
    const have = new Set(files(join(root, 'src')).map(p => basename(p)));
    const named = [...map.matchAll(/`(?:[\w/]+\/)?([\w-]+\.ts)\b/g)].map(m => m[1]);
    expect(named.filter(f => !have.has(f) && !f.endsWith('.test.ts') && !['index.ts', 'types.ts'].includes(f))).toEqual([]);
  });
});

describe('App, in parts', () => {
  it('no two parts give it a method of the same name: the later one would quietly win', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8'), at = new Map<string, string[]>();
    for (const [, file] of app.matchAll(/import \* as \w+Part from '\.\/(\w+)'/g))
      for (const [, name] of readFileSync(`src/ui/${file}.ts`, 'utf8').matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)) at.set(name, [...(at.get(name) ?? []), file]);
    expect(at.size).toBeGreaterThan(50);
    expect([...at].filter(([, files]) => files.length > 1)).toEqual([]);
  });
});
