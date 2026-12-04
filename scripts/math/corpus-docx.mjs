// Xuất toàn bộ công thức viết tay ra một file Word để mở bằng Word và soát bằng mắt:
//   node scripts/math/corpus-docx.mjs out.docx
import fs from 'fs';
import katex from 'katex';
import { markdownToDocx } from '../../server/lib/exportDocx.js';
import { handwritten } from './corpus.mjs';

const out = process.argv[2] || 'corpus.docx';
const ok = handwritten.filter((t) => { try { katex.renderToString(t, { strict: 'ignore' }); return true; } catch { return false; } });
const md = ok.map((t, i) => `${i + 1}. $${t}$`).join('\n\n');
const r = await markdownToDocx(md, new Map(), { title: 'Bộ công thức kiểm thử' });
fs.writeFileSync(out, r.buffer);
console.log(`${ok.length} công thức -> ${out}; lỗi: ${r.failures.length}`, r.failures.slice(0, 5));
