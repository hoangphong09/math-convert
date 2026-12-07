// Gọi Claude API để rà soát/chuẩn hoá tài liệu toán và xử lý yêu cầu chỉnh sửa.
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.CLAUDE_EFFORT || 'medium';

let client = null;
export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}
function getClient() {
  if (!aiEnabled()) throw new Error('Chưa cấu hình ANTHROPIC_API_KEY trong file .env');
  client ||= new Anthropic();
  return client;
}

const FORMAT_RULES = `QUY TẮC ĐỊNH DẠNG ĐẦU RA (bắt buộc):
- Chỉ trả về nội dung Markdown của tài liệu, không lời dẫn, không giải thích, không bọc trong \`\`\`.
- MỌI biểu thức toán (kể cả đơn giản như x, y = f(x), a = 9, 2x + 1, f(x) > 0, các tập R, N, Z...) phải viết bằng LaTeX trong $...$ (nội dòng) hoặc $$...$$ (đứng riêng một dòng).
- LaTeX phải hợp lệ với KaTeX: \\frac, \\sqrt, \\sqrt[3]{}, \\lim_{x \\to +\\infty}, \\left( \\right), \\mathbb{R}, \\infty, \\le, \\ge, \\ne, \\in, \\Rightarrow, \\Leftrightarrow, \\begin{cases}...\\end{cases} cho hệ, \\begin{array}{l}...\\end{array}, \\text{...} cho chữ tiếng Việt trong công thức. Không dùng \\( \\) hay \\[ \\].
- Tập số thực viết \\mathbb{R}; độ viết ^{\\circ}; dấu nhân viết \\cdot hoặc \\times.
- Cấu trúc: tiêu đề phần lớn dùng "## ", mục con "### ". Câu hỏi giữ nguyên số thứ tự gốc ("1.", "Câu 1:" ...). Các ý a), b), c), d) và các phương án A., B., C., D. mỗi ý một dòng riêng (cách nhau một dòng trống), có thể thụt lề bằng "> " khi là các khẳng định của một câu hỏi đúng/sai.
- Nhãn như "Câu 1:", "Ví dụ 1.", "Dạng 4:" in đậm **...**.
- Giữ nguyên ảnh dạng ![](media/...) đúng vị trí. Giữ nguyên bảng Markdown (sửa định dạng ô nếu cần).
- Giữ đánh dấu [[CÔNG THỨC LỖI #n]] nếu có (không tự bịa nội dung thay thế).`;

const SYSTEM_CONVERT = `Bạn là biên tập viên tài liệu Toán tiếng Việt, chuyên chuẩn hoá đề thi/phiếu bài tập sang Markdown + LaTeX.
Đầu vào là một đoạn tài liệu đã được trích xuất tự động từ Word/PDF. Văn bản có thể bị:
- lỗi font/bảng mã (VNI, TCVN3/ABC, Unicode tổ hợp, ký tự lạ kiểu "Ã¡", "aù", "®")
- công thức bị vỡ, viết dạng chữ thường (x2 thay cho x^2, sqrt, >=), LaTeX sai cú pháp
- ký tự, dấu cách, xuống dòng lộn xộn; đánh số/đề mục không nhất quán; in đậm vụn vặt.
Nhiệm vụ: sửa tất cả các lỗi trên để tài liệu hiển thị chuẩn như một đề toán in ấn.
TUYỆT ĐỐI KHÔNG thay đổi nội dung toán học, số liệu, đề bài; không giải bài; không thêm/bớt câu hỏi; không tóm tắt. Chỉ sửa chính tả do lỗi font khi chắc chắn.

${FORMAT_RULES}`;

const SYSTEM_TRANSCRIBE = `Bạn là biên tập viên tài liệu Toán tiếng Việt. Hãy chép lại CHÍNH XÁC và ĐẦY ĐỦ toàn bộ nội dung tài liệu được cung cấp (PDF/ảnh) sang Markdown + LaTeX, đúng thứ tự, không bỏ sót, không giải bài, không tóm tắt. Hình vẽ/đồ thị không chép được thì ghi chú dạng *[Hình: mô tả ngắn]*.

${FORMAT_RULES}`;

const SYSTEM_REFINE = `Bạn là biên tập viên tài liệu Toán tiếng Việt. Bạn nhận một tài liệu Markdown + LaTeX và một yêu cầu chỉnh sửa của người dùng.
Thực hiện đúng yêu cầu, giữ nguyên mọi phần khác. Trả về TOÀN BỘ tài liệu sau khi sửa.

${FORMAT_RULES}`;

const SYSTEM_LAYOUT = `Bạn là biên tập viên trình bày tài liệu Toán tiếng Việt. Bạn nhận một đoạn tài liệu Markdown + LaTeX.
Nhiệm vụ DUY NHẤT: sắp xếp lại BỐ CỤC cho gọn gàng, nhất quán như một đề toán in ấn chuyên nghiệp.

ĐƯỢC PHÉP:
- Đổi xuống dòng, dòng trống, thứ tự dòng trong cùng một câu hỏi khi bị đảo lộn rõ ràng do trích xuất.
- Đặt tiêu đề phần lớn bằng "## ", mục con "### "; in đậm nhãn **Câu 1:**, **Ví dụ 2.**, **Dạng 4.**, **Lời giải:**…
- Mỗi phương án A., B., C., D. và mỗi ý a), b), c), d) một dòng riêng, cách nhau một dòng trống.
- Nối đoạn văn bị ngắt giữa câu; bỏ khoảng trắng, dòng trống, in đậm/nghiêng vụn vặt; thống nhất gạch đầu dòng "- ".

TUYỆT ĐỐI KHÔNG:
- Sửa, thêm, bớt hay viết lại BẤT KỲ công thức nào: mọi đoạn $...$ và $$...$$ phải được chép lại y nguyên từng ký tự, đúng thứ tự.
- Đưa chữ thường vào công thức hoặc lấy chữ ra khỏi công thức (không bọc thêm $...$).
- Sửa chính tả, đổi từ ngữ, dịch, tóm tắt, giải bài, thêm/bớt câu hỏi, đổi số liệu.
- Đổi thứ tự các câu hỏi hay các phần.
Giữ nguyên ảnh ![](media/...) đúng vị trí, giữ nguyên bảng Markdown, giữ nguyên đánh dấu [[CÔNG THỨC LỖI #n]].
Chỉ trả về Markdown của đoạn tài liệu, không lời dẫn, không giải thích, không bọc trong \`\`\`.`;

function extractText(msg) {
  if (msg.stop_reason === 'refusal') throw new Error('Claude từ chối xử lý đoạn này.');
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return text.replace(/^\s*```(?:markdown|md)?\s*\n/, '').replace(/\n```\s*$/, '').trim();
}

async function call({ system, content, maxTokens = 64000 }) {
  const stream = getClient().beta.messages.stream({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: EFFORT },
    system,
    messages: [{ role: 'user', content }],
  });
  let msg;
  try {
    msg = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('ANTHROPIC_API_KEY không hợp lệ.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('API key không có quyền dùng model này.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Vượt giới hạn tần suất/hạn mức của Claude API, thử lại sau ít phút.');
    if (e instanceof Anthropic.APIStatusError && e.status === 400 && /credit|balance/i.test(e.message)) throw new Error('Tài khoản Claude API hết tín dụng.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Không kết nối được tới Claude API.');
    throw e;
  }
  const text = extractText(msg);
  if (msg.stop_reason === 'max_tokens') throw new Error('Đầu ra quá dài (vượt max_tokens). Hãy chia nhỏ tài liệu.');
  return { text, usage: msg.usage };
}

/** Chia markdown thành các đoạn ~maxChars, cắt tại ranh giới đoạn văn. */
export function chunkMarkdown(md, maxChars = 12000) {
  const paras = md.split(/\n{2,}/);
  const chunks = []; let cur = '';
  for (const p of paras) {
    if (cur && cur.length + p.length + 2 > maxChars) { chunks.push(cur); cur = ''; }
    cur += (cur ? '\n\n' : '') + p;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  });
  await Promise.all(workers);
  return results;
}

/** Chuẩn hoá markdown đã trích xuất. onProgress(done, total) */
export async function aiNormalize(md, onProgress) {
  const chunks = chunkMarkdown(md);
  let done = 0;
  onProgress?.(0, chunks.length);
  const out = await pool(chunks, 4, async (chunk, i) => {
    const { text } = await call({
      system: SYSTEM_CONVERT,
      content: [{ type: 'text', text: `Đây là phần ${i + 1}/${chunks.length} của tài liệu. Hãy chuẩn hoá phần này:\n\n<tai_lieu>\n${chunk}\n</tai_lieu>` }],
    });
    onProgress?.(++done, chunks.length);
    return text;
  });
  return out.join('\n\n');
}

/** Chép PDF (đã tách thành các phần base64) hoặc ảnh sang markdown. */
export async function aiTranscribe(parts, onProgress) {
  let done = 0;
  onProgress?.(0, parts.length);
  const out = await pool(parts, 3, async (part, i) => {
    const block = part.kind === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: part.data } }
      : { type: 'image', source: { type: 'base64', media_type: part.mediaType, data: part.data } };
    const { text } = await call({
      system: SYSTEM_TRANSCRIBE,
      content: [block, { type: 'text', text: `Đây là phần ${i + 1}/${parts.length}${part.pages ? ` (trang ${part.pages})` : ''}. Hãy chép lại toàn bộ nội dung theo quy tắc.` }],
    });
    onProgress?.(++done, parts.length);
    return text;
  });
  return out.join('\n\n');
}

/**
 * Sắp xếp bố cục bằng AI, có bảo vệ nội dung: mỗi phần AI trả về phải giữ nguyên từng công thức và toàn bộ chữ/số
 * (guard(trước, sau) trả về null); phần nào không đạt thì giữ nguyên bản đầu vào của phần đó.
 * Trả về { markdown, rejected: [{ part, reason }] }.
 */
export function aiLayout(md, guard, onProgress) {
  return guardedTransform(md, guard, async (chunk, i, n) => (await call({
    system: SYSTEM_LAYOUT,
    content: [{ type: 'text', text: `Đây là phần ${i + 1}/${n} của tài liệu. Hãy sắp xếp lại bố cục phần này:\n\n<tai_lieu>\n${chunk}\n</tai_lieu>` }],
  })).text, onProgress);
}

/** Chia tài liệu, biến đổi từng phần bằng transform (song song), chỉ nhận phần qua được guard. Tách riêng để kiểm thử. */
export async function guardedTransform(md, guard, transform, onProgress, maxChars = 10000) {
  const chunks = chunkMarkdown(md, maxChars);
  const rejected = [];
  let done = 0;
  onProgress?.(0, chunks.length);
  const out = await pool(chunks, 4, async (chunk, i) => {
    let result = chunk;
    try {
      const text = await transform(chunk, i, chunks.length);
      const why = guard(chunk, text);
      if (why) rejected.push({ part: i + 1, reason: why });
      else result = text;
    } catch (e) {
      rejected.push({ part: i + 1, reason: e.message });
    }
    onProgress?.(++done, chunks.length);
    return result;
  });
  return { markdown: out.join('\n\n'), rejected };
}

/** Sửa theo yêu cầu người dùng. Tài liệu dài được sửa theo từng phần. */
export async function aiRefine(md, instruction, onProgress) {
  if (md.length > 30000) {
    const chunks = chunkMarkdown(md, 15000);
    let done = 0;
    onProgress?.(0, chunks.length);
    const out = await pool(chunks, 4, async (chunk, i) => {
      const { text } = await call({
        system: SYSTEM_REFINE,
        content: [{ type: 'text', text: `Đây là phần ${i + 1}/${chunks.length} của một tài liệu dài. Áp dụng yêu cầu cho phần này; nếu yêu cầu không liên quan tới phần này thì trả về nguyên văn.\n\n<tai_lieu>\n${chunk}\n</tai_lieu>\n\n<yeu_cau>\n${instruction}\n</yeu_cau>` }],
      });
      onProgress?.(++done, chunks.length);
      return text;
    });
    return out.join('\n\n');
  }
  onProgress?.(0, 1);
  const { text } = await call({
    system: SYSTEM_REFINE,
    content: [{ type: 'text', text: `<tai_lieu>\n${md}\n</tai_lieu>\n\n<yeu_cau>\n${instruction}\n</yeu_cau>\n\nTrả về toàn bộ tài liệu sau khi sửa.` }],
  });
  return text;
}
