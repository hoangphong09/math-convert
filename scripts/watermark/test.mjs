// Kiểm thử tính năng "Xoá watermark": node scripts/watermark/test.mjs  (npm run test:watermark)
// Quy tắc cốt lõi: xoá đúng watermark (đầu/chân trang lặp lại, link, quảng cáo, số trang, logo) – không xoá nội dung đề,
// không đụng tới công thức.
import fs from 'fs';
import assert from 'assert/strict';
import JSZip from 'jszip';
import { removeWatermarks } from '../../server/lib/watermark.js';
import { mathSegments } from '../../server/lib/layout.js';
import { docxToMarkdown } from '../../server/lib/docx.js';
import { handwritten } from '../math/corpus.mjs';

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`✓ ${name}`); } catch (e) { failed++; console.log(`✗ ${name}\n    ${e.message.split('\n').join('\n    ')}`); }
}
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

await test('Tài liệu mẫu: xoá đúng các loại watermark', () => {
  const { markdown: md, stats } = removeWatermarks(read('./sample.md'));
  const gone = (s) => assert.ok(!md.includes(s), `chưa xoá: ${s}\n--- kết quả ---\n${md}`);
  const kept = (s) => assert.ok(md.includes(s), `xoá nhầm: ${s}\n--- kết quả ---\n${md}`);
  gone('TRƯỜNG THPT NGUYỄN DU'); // đầu trang lặp lại
  gone('thuvienhoclieu'); gone('Tài liệu được chia sẻ'); // quảng cáo có link
  gone('toanmath.com'); gone('example.com'); gone('Xem thêm tại'); // link trong câu
  gone('nhóm Zalo'); gone('0912 345 678'); gone('fanpage'); // quảng cáo nhóm
  gone('Trang 1'); gone('- 2 -'); // số trang
  gone('media/logo.png'); // logo lặp lại ở mỗi trang
  kept('**Câu 2:** Một nhóm 5 học sinh xếp hàng. Hỏi có bao nhiêu cách?');
  kept('**Câu 3:** Cho hàm số $y=x^3$.');
  kept('![](media/hinh1.png)'); // hình vẽ của đề
  kept('## ĐỀ KIỂM TRA GIỮA KỲ I – MÔN TOÁN 11');
  assert.equal((md.match(/Lời giải/g) || []).length, 3, '"Lời giải" lặp lại hợp lệ phải giữ');
  assert.equal((md.match(/## PHẦN I/g) || []).length, 3, 'tiêu đề lặp lại phải giữ');
  assert.deepEqual(stats, { promo: 3, links: 2, repeated: 3, pageNumbers: 2, images: 3 });
});

await test('Đề sạch (nhiều dòng lặp lại hợp lệ): không xoá gì', () => {
  const src = read('./clean.md');
  const r = removeWatermarks(src);
  assert.deepEqual(r.removed, [], `xoá nhầm:\n${r.removed.map((x) => `${x.reason}: ${x.text}`).join('\n')}`);
  assert.equal(r.markdown.trim(), src.trim());
});

await test('Chạy lại lần hai không xoá thêm gì', () => {
  const once = removeWatermarks(read('./sample.md')).markdown;
  assert.deepEqual(removeWatermarks(once).removed, []);
});

await test('Mọi công thức (456 công thức) giữ nguyên, kể cả khi nằm cạnh watermark', () => {
  const doc = handwritten.flatMap((t, i) => [
    `**Câu ${i + 1}:** Tính $${t}$ (Nguồn: thuvienhoclieu.com).`,
    'Tài liệu được chia sẻ bởi nhóm Toán – www.toanmath.com',
    `$$${t}$$`,
    i % 7 === 0 ? 'TRƯỜNG THPT ABC – ĐỀ ÔN TẬP CHƯƠNG' : `A. $${t}$ B. $1$`,
  ]).join('\n\n');
  const r = removeWatermarks(doc);
  assert.deepEqual(mathSegments(r.markdown), mathSegments(doc));
  assert.ok(!/thuvienhoclieu|toanmath|TRƯỜNG THPT ABC/.test(r.markdown), 'còn watermark');
});

await test('File Word: ảnh mờ (Washout) / ảnh có tên "watermark" được đánh dấu và xoá; hình vẽ thường giữ nguyên', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const pic = (rid, name, extra = '') => `<w:r><w:drawing><wp:inline><wp:docPr id="1" name="${name}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${rid}">${extra}</a:blip></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const body = [
    `<w:p><w:r><w:t>Câu 1: Quan sát hình vẽ.</w:t></w:r></w:p>`,
    `<w:p>${pic('rId1', 'Picture 1')}</w:p>`, // hình vẽ thường
    `<w:p>${pic('rId2', 'Picture 2', '<a:lum bright="70000" contrast="-70000"/>')}</w:p>`, // ảnh làm mờ (Washout)
    `<w:p>${pic('rId3', 'WaterMark logo')}</w:p>`, // tên là watermark
  ].join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`);
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="image" Target="media/hinh.png"/><Relationship Id="rId2" Type="image" Target="media/mo.png"/><Relationship Id="rId3" Type="image" Target="media/logo.png"/></Relationships>');
  for (const n of ['hinh', 'mo', 'logo']) zip.file(`word/media/${n}.png`, png);
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const r = await docxToMarkdown(buf, async () => {});
  assert.deepEqual(r.watermarkMedia.sort(), ['media/logo.png', 'media/mo.png']);
  const w = removeWatermarks(r.markdown, { suspectImages: r.watermarkMedia });
  assert.ok(w.markdown.includes('media/hinh.png') && !w.markdown.includes('media/mo.png') && !w.markdown.includes('media/logo.png'), w.markdown);
});

console.log(failed ? `\n✗ ${failed} kiểm thử lỗi` : '\n✓ Tất cả kiểm thử xoá watermark đạt');
process.exit(failed ? 1 : 0);
