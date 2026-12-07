// Kiểm thử tính năng "Sắp xếp bố cục": node scripts/layout/test.mjs  (npm run test:layout)
// Quy tắc cốt lõi: chỉ đổi bố cục – mọi công thức giữ nguyên từng ký tự, chữ/số không mất không thêm.
import fs from 'fs';
import assert from 'assert/strict';
import { tidyLayout, contentGuard, mathSegments } from '../../server/lib/layout.js';
import { guardedTransform } from '../../server/lib/claude.js';
import { renderHtml } from '../../server/lib/markdown.js';
import { markdownToDocx } from '../../server/lib/exportDocx.js';
import { handwritten } from '../math/corpus.mjs';

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`✓ ${name}`); } catch (e) { failed++; console.log(`✗ ${name}\n    ${e.message.split('\n').join('\n    ')}`); }
}
const sample = fs.readFileSync(new URL('./sample.md', import.meta.url), 'utf8');

await test('Tài liệu mẫu: định dạng đúng như mong đợi', () => {
  const { markdown: md } = tidyLayout(sample);
  const has = (s) => assert.ok(md.includes(s), `thiếu: ${s}\n--- kết quả ---\n${md}`);
  has('**Dạng 4.** Dạng vô định $\\frac{0}{0}$'); // gộp in đậm vụn
  has('**Câu 1:** Tính giới hạn'); // "câu1 :" -> "**Câu 1:**"
  has('\n\nA. $0$\n\nB. $1$\n\nC. $2$\n\nD. $+\\infty$'); // tách phương án
  has('có đồ thị như hình vẽ bên dưới. Mệnh đề nào sau đây đúng?'); // nối đoạn bị ngắt, bỏ khoảng trắng trước "?"
  has('\n\na) $f(0)=1$\n\nb) $f\'(x)>0$'); // tách ý a) b)
  has('- Ý thứ nhất\n- Ý thứ hai'); // gạch đầu dòng
  has('## PHẦN II. TỰ LUẬN');
  has('## I. LÝ THUYẾT CẦN NHỚ');
  has('**Lời giải:** Ta có $x=2$ (thỏa mãn).');
  has('| A. 1   B. 2 | $x$ |'); // bảng giữ nguyên
  has('Giải phương trình $x^2=4$'); // câu văn thường không bị coi là nhãn
  assert.ok(!/\n{3,}/.test(md), 'còn dòng trống thừa');
});

await test('Câu đúng/sai viết bằng trích dẫn "> ": tách ý nhưng giữ dấu trích dẫn', () => {
  const { markdown: md } = tidyLayout('**Câu 5:** Cho $f(x)=x^2$.\n\n> a) $f(0)=0$ b) $f(1)=1$ c) $f(2)=4$ d) $f(-1)=1$');
  assert.ok(md.includes('> a) $f(0)=0$\n\n> b) $f(1)=1$\n\n> c) $f(2)=4$\n\n> d) $f(-1)=1$'), md);
  const html = renderHtml(md).html;
  assert.equal((html.match(/<blockquote>/g) || []).length, 4, 'mỗi ý phải là một khối trích dẫn riêng');
});

await test('Chạy lại lần hai không thay đổi gì (ổn định)', () => {
  const once = tidyLayout(sample).markdown;
  assert.equal(tidyLayout(once).markdown, once);
});

await test('Không nhầm câu văn thường thành nhãn', () => {
  for (const s of ['Giải phương trình sau.', 'Ví dụ như hàm số bậc hai.', 'Câu hỏi này khó.', 'Bài này có hai cách giải.', 'Phần còn lại để dành.', 'Điểm A. Điểm B nằm trên đường tròn.']) {
    const out = tidyLayout(s).markdown.trim();
    assert.equal(out, s, `"${s}" bị đổi thành "${out}"`);
  }
});

await test('Mọi công thức của bộ kiểm thử (456 công thức) giữ nguyên trong mọi kiểu bố cục lộn xộn', async () => {
  const noisy = [
    (t, i) => `câu${i} :   Tính $${t}$ .   A. $${t}$ B. $1$ C. $2$ D. $3$`,
    (t) => `**Ví** **dụ** **1.**  Cho $${t}$ với

điều kiện $x>0$ và   $$${t}$$`,
    (t) => `•  Ý một $${t}$\n•  Ý hai\n\n\n\n a) $${t}$  b) đúng c) sai d) $${t}$`,
    (t) => `| $${t}$ | x |\n|---|---|\n| A. 1   B. 2 | $${t}$ |`,
  ];
  const doc = handwritten.flatMap((t, i) => noisy.map((f) => f(t, i))).join('\n\n');
  const { markdown } = tidyLayout(doc); // tidyLayout tự ném lỗi nếu guard phát hiện thay đổi nội dung
  assert.deepEqual(mathSegments(markdown), mathSegments(doc));
  // Không làm thay đổi kết quả hiển thị công thức (cùng số công thức, cùng số lỗi KaTeX)
  const a = renderHtml(doc); const b = renderHtml(markdown);
  assert.equal(b.errors.length, a.errors.length, 'số công thức lỗi hiển thị thay đổi');
  assert.equal((b.html.match(/class="katex"/g) || []).length, (a.html.match(/class="katex"/g) || []).length, 'số công thức hiển thị thay đổi');
  const r = await markdownToDocx(markdown, new Map(), { title: 't' });
  assert.ok(r.buffer.length > 0);
});

await test('Bộ kiểm tra nội dung (contentGuard) bắt được mọi kiểu thay đổi', () => {
  const src = 'Câu 1: Tính $x^2+1$ khi $x=2$.';
  assert.equal(contentGuard(src, '**Câu 1:** Tính $x^2+1$ khi $x=2$.'), null, 'đổi bố cục phải được chấp nhận');
  assert.ok(contentGuard(src, 'Câu 1: Tính $x^2 + 1$ khi $x=2$.'), 'sửa khoảng trắng trong công thức phải bị bắt');
  assert.ok(contentGuard(src, 'Câu 1: Tính $x^2+1$ khi $x = 2$.'), 'sửa công thức phải bị bắt');
  assert.ok(contentGuard(src, 'Câu 1: Tính $x^2+1$ khi $x=2$ và $y$.'), 'thêm công thức phải bị bắt');
  assert.ok(contentGuard(src, 'Câu 1: Tính $x^2+1$ khi x=2.'), 'bỏ $ khỏi công thức phải bị bắt');
  assert.ok(contentGuard(src, 'Câu 1: Tính giá trị $x^2+1$ khi $x=2$.'), 'thêm chữ phải bị bắt');
  assert.ok(contentGuard(src, 'Câu 1: $x^2+1$ khi $x=2$.'), 'bớt chữ phải bị bắt');
  assert.ok(contentGuard(src, 'Câu 2: Tính $x^2+1$ khi $x=2$.'), 'đổi số phải bị bắt');
  assert.ok(contentGuard('Tính $a$ rồi $b$.', 'Tính $b$ rồi $a$.'), 'đảo thứ tự công thức phải bị bắt');
});

await test('Chế độ AI: phần AI làm thay đổi công thức/nội dung bị loại, giữ bản gốc của phần đó', async () => {
  const parts = Array.from({ length: 6 }, (_, i) => `Câu ${i + 1}: Tính $\\frac{${i}}{2}$. A. $1$ B. $2$ C. $3$ D. $4$`);
  const md = parts.join('\n\n');
  // Giả lập AI: phần 2 sửa công thức, phần 4 thêm chữ, phần 5 lỗi mạng, còn lại chỉ sắp xếp bố cục
  const fakeAI = async (chunk, i) => {
    if (i === 1) return chunk.replace('\\frac{1}{2}', '\\dfrac{1}{2}');
    if (i === 3) return `${chunk} (đáp án C)`;
    if (i === 4) throw new Error('mất kết nối');
    return tidyLayout(chunk).markdown;
  };
  const r = await guardedTransform(md, contentGuard, fakeAI, null, 60); // mỗi câu một phần
  assert.deepEqual(r.rejected.map((x) => x.part), [2, 4, 5]);
  assert.deepEqual(mathSegments(r.markdown), mathSegments(md));
  assert.equal(contentGuard(md, r.markdown), null);
  assert.ok(r.markdown.includes('**Câu 1:**') && r.markdown.includes('Câu 2: Tính $\\frac{1}{2}$'), 'phần hợp lệ được nhận, phần sai giữ nguyên');
});

console.log(failed ? `\n✗ ${failed} kiểm thử lỗi` : '\n✓ Tất cả kiểm thử sắp xếp bố cục đạt');
process.exit(failed ? 1 : 0);
