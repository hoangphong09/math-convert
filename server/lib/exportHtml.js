// Xuất HTML độc lập (ảnh nhúng base64, công thức đã render sẵn bằng KaTeX) – mở được ở mọi trình duyệt, in ra PDF.
import path from 'path';
import { createRequire } from 'module';
import { renderHtml } from './markdown.js';

const require = createRequire(import.meta.url);
const KATEX_VERSION = require('katex/package.json').version;

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

export const DOC_CSS = `
body{font-family:"Times New Roman",Times,serif;font-size:13pt;line-height:1.55;color:#111;max-width:820px;margin:32px auto;padding:0 24px}
h1{text-align:center;font-size:20pt;margin:.6em 0}h2{font-size:16pt;margin:1.2em 0 .5em;color:#1f3864}h3{font-size:14pt;margin:1em 0 .4em}h4{font-size:13pt}
p{margin:.45em 0}blockquote{margin:.3em 0 .3em 1.2em;padding-left:.8em;border-left:3px solid #ccd}
table{border-collapse:collapse;margin:.6em 0}td,th{border:1px solid #444;padding:4px 10px;text-align:center}
figure{text-align:center;margin:.8em 0}img{max-width:100%}.math-block{margin:.5em 0;overflow-x:auto}
.math-error{color:#c00;background:#fee;font-family:monospace}
@media print{body{margin:0;max-width:none}}`;

/** mediaMap: Map<tên file, Buffer> */
export function buildStandaloneHtml(md, mediaMap, title) {
  const { html } = renderHtml(md, {
    resolveSrc: (src) => {
      const name = path.basename(src);
      const mime = MIME[path.extname(name).toLowerCase()];
      const data = mediaMap.get(name);
      if (!mime || !data) return src;
      return `data:${mime};base64,${data.toString('base64')}`;
    },
  });
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${title.replace(/</g, '&lt;')}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.css">
<style>${DOC_CSS}</style></head><body>
${html}
</body></html>`;
}
