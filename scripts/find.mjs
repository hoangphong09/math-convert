import fs from 'fs'; import CFB from 'cfb'; import { oleToLatex } from '../server/lib/mtef.js';
const D=process.argv[2];
for (const fn of fs.readdirSync(D)){ const i=fn; const t=oleToLatex(fs.readFileSync(D+fn)); if(t.includes('\left -')||t.includes('\left x')){ console.log(i,t);
 const c=CFB.read(fs.readFileSync(D+fn),{type:'buffer'});const b=Buffer.from(CFB.find(c,'Equation Native').content);
 const h=b.subarray(28).toString('hex'); const k=h.indexOf('0304'); console.log(h.slice(h.length-200)); break;}}
