import fs from 'fs'; import { markdownToDocx, latexToOmml } from '../server/lib/exportDocx.js'; import { renderHtml } from '../server/lib/markdown.js';
const dir=process.argv[2]; const md=fs.readFileSync(dir+'/out.md','utf8');
console.log('html errors', renderHtml(md).errors.length);
console.log(latexToOmml(String.raw`\lim_{x\to 1}\frac{\sqrt[3]{ax+1}}{x}`).slice(0,300));
const r=await markdownToDocx(md, dir+'/media'); fs.writeFileSync(dir+'/export.docx', r.buffer); console.log('docx bytes', r.buffer.length, 'fail', r.failures.length, r.failures.slice(0,3));
