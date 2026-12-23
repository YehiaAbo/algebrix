// One derivation by the real keys, every press timed: what the line reads after it, {the aimed piece}, the mode, and
// » what the bar said. Stops at a press the page doesn't answer. For the friction list (playtest/FRICTION.md).
//   node playtest/byhand.mjs [-m] 'int x cos(x) dx' 'c b s'        after `npm run build`
//   node playtest/byhand.mjs --menus lines.txt [ms]                 how long C and Tab take to open on every line of a file
// Keys apart by spaces: a letter or sign as it is, L R U D arrows (sL … with Shift), E Enter, X Esc, S Space, T Tab,
// B Backspace, "typed text" in quotes. -m prints the menu that is open. SPEED=normal plays the animations.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const NAMES = { L: 'ArrowLeft', R: 'ArrowRight', U: 'ArrowUp', D: 'ArrowDown', E: 'Enter', X: 'Escape', S: 'Space', T: 'Tab', B: 'Backspace' }, FROZEN = 9000;
const keyOf = t => (/^s[LRUD]$/.test(t) ? `Shift+${NAMES[t[1]]}` : NAMES[t] ?? t);
const args = process.argv.slice(2), browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1250, height: 850 } });
await page.goto(process.env.APP ?? new URL('../dist/index.html', import.meta.url).href);
await page.evaluate(speed => { localStorage.setItem('algebrix.toured', '1'); localStorage.setItem('algebrix.prefs', JSON.stringify({ speed, muted: true, theme: 'dark' })); }, process.env.SPEED ?? 'flash');
await page.reload(); await page.waitForFunction(() => !!window.algebrix);
const load = async line => { await page.evaluate(l => window.algebrix.loadFresh(l), line); await page.waitForTimeout(150); };
await (args[0] === '--menus' ? menus(args[1], Number(args[2] ?? 200)) : play(args.filter(a => a !== '-m'), args.includes('-m')));
await browser.close();

async function play([line, keys = ''], shown) {
  let presses = 0, was = '';
  await load(line);
  for (const tok of keys.match(/"[^"]*"|\S+/g) ?? []) {
    const typed = tok.startsWith('"') ? tok.slice(1, -1) : null, from = Date.now();
    presses += typed?.length ?? 1;
    const press = async () => { if (typed) await page.keyboard.type(typed); else await page.keyboard.press(keyOf(tok)); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r)))); return true; };
    if (!await Promise.race([press(), new Promise(r => setTimeout(r, FROZEN))])) { console.log(`${tok}  FROZEN for more than ${FROZEN / 1000} s`); process.exit(1); }
    const ms = Date.now() - from;
    await page.waitForTimeout(tok === 'E' ? 420 : 200);
    const now = await page.evaluate(() => {
      const a = window.algebrix; let aim = a.sel === 'eq' ? 'the whole line' : '';
      const look = n => { if (!n || typeof n !== 'object') return; if (n.k && n.id === a.sel) aim = window.toText(n); Object.values(n).forEach(v => (Array.isArray(v) ? v.forEach(look) : look(v))); };
      if (a.slots.length) look(a.eq);
      const f = document.getElementById('forms');
      return { lines: a.slots.map((_, i) => window.toText(a.eqOf(i))).join('  ;  '), aim, mode: a.mode, said: a.message?.text ?? '', menu: f.hidden ? '' : [...f.querySelectorAll('.pal-tab,.chip')].map(c => (c.classList.contains('pal-tab') ? `[${c.textContent}]` : `${c.dataset.k || '·'} ${(c.querySelector('.pal-name,.cname') ?? c).textContent}`)).join(' | ') };
    });
    console.log(`${String(presses).padStart(3)} ${tok.padEnd(5)} ${ms > 120 ? `[${ms} ms] ` : ''}${now.lines === was ? '"' : now.lines}   {${now.aim}} ${now.mode}${now.said ? `  » ${now.said}` : ''}${shown && now.menu ? `\n        ${now.menu}` : ''}`);
    was = now.lines;
  }
  console.log(`= ${presses} presses`);
}

async function menus(file, most) {
  // (a file of lines, or a set of the bank: id | kind | problem | …)
  const lines = [...new Set(readFileSync(file, 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#')).map(l => (l.split(' | ')[2] ?? l).trim()))], took = [];
  for (const line of lines) {
    await load(line);
    const [c, tab] = await page.evaluate(() => [true, false].map(calc => { const from = performance.now(); window.algebrix.openHub(true, calc); const ms = Math.round(performance.now() - from); window.algebrix.closeHub?.(); return ms; }));
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    took.push(c);
    if (Math.max(c, tab) > most) console.log(`C ${c} ms, Tab ${tab} ms   ${line}`);
  }
  took.sort((a, b) => a - b);
  console.log(`${lines.length} lines; C opens in ${took[took.length >> 1]} ms for half of them, ${took[Math.floor(took.length * 0.9)]} ms for 9 in 10, ${took.at(-1)} ms at most`);
}
