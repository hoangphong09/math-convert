import fs from 'fs'; import { oleToLatex } from '../server/lib/mtef.js';
const D=process.argv[2];
let ok=0, bad=0;
for (let i=1;i<=237;i++){ try{ const t=oleToLatex(fs.readFileSync(D+`oleObject${i}.bin`)); ok++; if(i<=50||i%10==0) console.log(i, t);}catch(e){bad++;console.log(i,'ERR',e.message)} }
console.log('ok',ok,'bad',bad);
