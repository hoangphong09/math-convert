import fs from 'fs'; import { renderHtml } from '../server/lib/markdown.js'; import katex from 'katex'; import { mml2omml } from 'mathml2omml';
const md = fs.readFileSync(process.argv[2],'utf8');
const r = renderHtml(md); console.log('html len', r.html.length, 'errors', r.errors.length, r.errors.slice(0,8));
let mm = katex.renderToString('\lim_{x\to 1}\frac{\sqrt[3]{ax+1}-\sqrt{1-bx}}{x}=2,\ \left\{\begin{array}{l}a\\b\end{array}\right.', {output:'mathml'});
mm = mm.replace(/^.*?(<math[\s\S]*<\/math>).*$/s,'$1').replace(/<annotation[\s\S]*?<\/annotation>/g,'').replace(/<\/?semantics>/g,'');
console.log(mml2omml(mm).slice(0,600));
