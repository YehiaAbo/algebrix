import { createServer } from 'vite';
const root='/home/user/algebrix';
const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, logLevel: 'error', appType: 'custom' });
const load = p => server.ssrLoadModule(p);
const { parseEquation } = await load('/src/engine/parse.ts');
const { finishCalc } = await load('/src/engine/calcmoves.ts');
const { toText } = await load('/src/engine/print.ts');
const { evaluate } = await load('/src/engine/ast.ts');
console.error=()=>{};
for (const q of process.argv.slice(2)) {
  const e=parseEquation(q,true); const t0=performance.now();
  const r=finishCalc(e); 
  console.log('\n'+toText(e.lhs)); 
  r.steps.forEach(s=>console.log('   ',s.label.slice(0,70).padEnd(40),' ',toText(s.eq.rel==='expr'?s.eq.lhs:s.eq))); if(r.stuck) console.log('  STUCK',r.stuck);
  const last=r.steps.at(-1)?.eq??e; console.log('  =', evaluate(last.lhs,{n:5,x:0.5}), Math.round(performance.now()-t0)+'ms');
}
await server.close();
