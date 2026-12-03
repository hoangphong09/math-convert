import fs from 'fs'; import { docxToMarkdown } from '../server/lib/docx.js';
const r = await docxToMarkdown(fs.readFileSync(process.argv[2]), process.argv[3]);
fs.writeFileSync(process.argv[3]+'/out.md', r.markdown);
console.log(r.stats, r.warnings.slice(0,5)); console.log(r.markdown.slice(0, 3500));
