import { createServer } from 'vite';
const root='/home/user/algebrix';
const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, logLevel: 'error', appType: 'custom' });
const load = p => server.ssrLoadModule(p);
const { parseEquation } = await load('/src/engine/parse.ts');
const { solveAll } = await load('/src/engine/solve.ts');
const { isolate } = await load('/src/engine/isolate.ts');
const { toText } = await load('/src/engine/print.ts');
console.error=()=>{};
for (const q of process.argv.slice(2)) {
  const [p,v='x']=q.split('::'); const e=parseEquation(p); const t0=performance.now();
  const r=isolate(e,v); 
  console.log('\n'+toText(e)); 
  if(!Array.isArray(r)) console.log('  ERR',r.error); else { r.forEach(s=>console.log('   ',s.label.slice(0,70).padEnd(40),' ',toText(s.eq))); if(r.stuck) console.log('  STUCK',r.stuck); }
  const a=solveAll(e,v); console.log('  =>',a.values?.join(', ')??a.error, a.text??'', Math.round(performance.now()-t0)+'ms');
}
await server.close();
