import fs from 'fs'; import JSZip from 'jszip'; import { DOMParser } from '@xmldom/xmldom';
const z = await JSZip.loadAsync(fs.readFileSync(process.argv[2]));
for (const n of Object.keys(z.files).filter(n=>n.endsWith('.xml')||n.endsWith('.rels'))) {
  const s = await z.file(n).async('string'); const errs=[];
  new DOMParser({onError:(l,m)=>errs.push(l+': '+m)}).parseFromString(s,'text/xml');
  console.log(n, s.length, errs.slice(0,3));
}
const doc = await z.file('word/document.xml').async('string');
const tags = new Set([...doc.matchAll(/<(m:[A-Za-z]+)/g)].map(m=>m[1])); console.log([...tags].join(' '));
console.log(doc.match(/<m:oMath>.{0,400}/)[0]);
