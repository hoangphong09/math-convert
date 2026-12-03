import fs from 'fs'; import { oleToLatex } from '../server/lib/mtef.js';
const D=process.argv[2];
for (const fn of fs.readdirSync(D)){ const t=oleToLatex(fs.readFileSync(D+fn)); if(t.includes('x+2')) console.log(fn, JSON.stringify(t)); }
