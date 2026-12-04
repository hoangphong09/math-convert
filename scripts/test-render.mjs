import fs from 'fs'; import { renderHtml } from '../server/lib/markdown.js'; import { latexToOmml } from '../server/lib/exportDocx.js';
const md = fs.readFileSync(process.argv[2],'utf8');
const r = renderHtml(md); console.log('html len', r.html.length, 'errors', r.errors.length, r.errors.slice(0,8));
console.log(latexToOmml(String.raw`\lim_{x\to 1}\frac{\sqrt[3]{ax+1}-\sqrt{1-bx}}{x}=2,\ \left\{\begin{array}{l}a\\b\end{array}\right.`).slice(0,600));
