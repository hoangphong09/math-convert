import fs from 'fs'; import { oleToLatex } from '../server/lib/mtef.js'; import katex from 'katex';
const D=process.argv[2]; let pua=0, kerr=0;
for (const fn of fs.readdirSync(D)){ const t=oleToLatex(fs.readFileSync(D+fn));
 if(/[\uE000-\uF8FF]/.test(t)){pua++; console.log('PUA',fn,JSON.stringify(t).replace(/[\uE000-\uF8FF]/g,c=>'<'+c.charCodeAt(0).toString(16)+'>'));}
 try{katex.renderToString(t,{throwOnError:true,strict:'ignore'})}catch(e){kerr++;console.log('KATEX',fn,t,e.message.slice(0,80))} }
console.log({pua,kerr});
