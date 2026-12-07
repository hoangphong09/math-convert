# MathDoc – Chuẩn hoá tài liệu Toán

Website tải lên tài liệu Toán (Word/PDF/ảnh), sửa lỗi font, giải mã công thức, chuẩn hoá định dạng toán học (LaTeX), cho xem trước, sửa thêm và tải xuống.

## Chạy

```powershell
npm install
copy .env.example .env    # điền ANTHROPIC_API_KEY để bật AI
npm start                 # http://localhost:3000
```

## Deploy lên Vercel

1. Import repo GitHub này trên vercel.com → **Add New… → Project** (Framework Preset: *Other*, không cần build command).
2. Tab **Storage** của project → **Create → Blob** → kết nối với project (Vercel tự thêm biến `BLOB_READ_WRITE_TOKEN`).
3. **Settings → Environment Variables**: thêm `ANTHROPIC_API_KEY` (tuỳ chọn `CLAUDE_MODEL`, `CLAUDE_EFFORT`, `MAX_UPLOAD_MB`, `GA_MEASUREMENT_ID` để bật Google Analytics).
4. Redeploy.

Ghi chú khi chạy trên Vercel:
- Mỗi bước xử lý bằng AI chạy trong một request, tối đa 300 giây (`vercel.json`). Tài liệu được chia phần và xử lý song song; tài liệu rất dài có thể vượt giới hạn – khi đó dùng model nhanh hơn (`CLAUDE_MODEL=claude-sonnet-5-5`) hoặc tách file.
- File > 4MB được trình duyệt tải thẳng lên Vercel Blob (Vercel giới hạn body request 4.5MB).
- Dữ liệu tài liệu lưu dạng private trong Blob; chỉ ai có link `?job=...` mới mở được.

## Quy trình xử lý

1. **Trích xuất (không cần AI)** – `server/lib/docx.js`
   - Công thức MathType (OLE `Equation.DSMT4`) → giải mã nhị phân MTEF v5 → LaTeX (`mtef.js`)
   - Công thức Word Equation (OMML) → LaTeX (`omml.js`)
   - Font cũ VNI / TCVN3 (cả trong công thức) → Unicode (`legacyFonts.js`); ký tự font Symbol → ký hiệu toán
   - Tiêu đề, danh sách đánh số, bảng, hình ảnh

**Không có AI vẫn dùng được cả 3 tính năng:** file Word được giải mã như trên; PDF có lớp chữ (xuất từ Word/LaTeX) được đọc trực tiếp bằng pdf.js (`server/lib/pdf.js` – bỏ chữ in chéo trang, nhận chữ đậm, chỉ số x²/uₙ, đánh dấu đầu/chân trang lặp lại qua các trang); ảnh chụp được nhận dạng chữ tiếng Việt bằng OCR chạy trên máy chủ (`server/lib/ocr.js`, tesseract.js – chất lượng phụ thuộc độ nét ảnh). Khi có `ANTHROPIC_API_KEY`, PDF/ảnh được AI nhận dạng lại từ file gốc (chính xác hơn nhiều, nhất là công thức nhiều tầng và hình vẽ). Chỉ PDF scan quá mờ hoặc chỉ có hình mới bắt buộc cần AI.

Sau khi tải lên, người dùng chọn một hoặc nhiều tính năng; các bước chạy lần lượt (xoá watermark → rà soát công thức → sắp xếp format), mỗi bước lưu thành một phiên bản. PDF/ảnh được AI nhận dạng nội dung trước.

2. **Rà soát công thức, sửa lỗi font (AI – Claude)** – `server/lib/claude.js`: rà soát toàn bộ văn bản theo từng phần, sửa chữ lỗi font còn sót, đưa mọi biểu thức về LaTeX. PDF và ảnh được Claude đọc trực tiếp (bỏ qua chữ/logo mờ in đè và số trang). Không có API key: chuyển biểu thức viết dạng chữ sang công thức theo quy tắc (`server/lib/textMath.js`: `x² − 1` → `$x^{2} - 1$`, `(2n + 1)/(n + 3)` → phân số, `√(x + 1)`, `≤`… – công thức tạo ra phải hiển thị được bằng KaTeX, không đụng nhãn A./a) và chữ tiếng Việt).
3. **Sắp xếp lại format đề bài** – `server/lib/layout.js`: trình bày lại cho gọn, không sửa công thức. Chuẩn hoá nhãn **Câu 1:** / **Dạng 4.** / **Lời giải:**, tách phương án A–D và ý a)–d) mỗi ý một dòng, tiêu đề PHẦN/I. II., gộp in đậm vụn, nối đoạn bị ngắt giữa câu, dọn khoảng trắng và dòng trống. Mặc định theo quy tắc (không cần AI); tuỳ chọn *Kỹ hơn bằng AI*. Mọi công thức được khoá lại trước khi xử lý; sau cùng kiểm tra công thức giống hệt và chữ/số giữ nguyên – phần AI làm thay đổi nội dung tự bị loại.
4. **Xoá watermark** – `server/lib/watermark.js` (theo quy tắc, không cần AI): xoá dòng đầu/chân trang lặp lại (≥ 3 lần), dòng quảng cáo (link web, nhóm Facebook/Zalo, "tài liệu được chia sẻ bởi…", số điện thoại liên hệ, "file word"…), link chèn giữa câu, số trang, logo (ảnh lặp lại ≥ 3 lần) và ảnh mờ/ảnh chìm trong file Word. Đầu/chân trang của file Word vốn không được trích xuất. Dòng có công thức và dòng nội dung câu hỏi (Câu, Bài, A., a), Lời giải, Chọn…) không bị xoá; tiêu đề phần và "Đề số n" không bị coi là đầu trang. Danh sách mục đã xoá hiện cho người dùng xem, khôi phục được qua lịch sử phiên bản.
5. **Xem trước** (KaTeX), **sửa thủ công** (ô Markdown), **lịch sử phiên bản**.
6. **Tải xuống**: Word `.docx` (công thức Equation gốc, sửa được trong Word), HTML (in ra PDF), Markdown.

## Kiểm tra công thức xuất Word

```bash
npm run test:math
npm run test:layout
npm run test:watermark
npm run test:pdf
```

Rà soát bước LaTeX → MathML (KaTeX) → OMML (`server/lib/mml2omml.js`) trên ~23.000 công thức (`scripts/math/corpus.mjs`): công thức nào xem trước trên web được thì file Word cũng phải xuất được, đúng lược đồ OMML (`server/lib/ommlSchema.js`), không mất ký tự / kiểu chữ, chữ tiếng Việt trong `\text{…}` đúng Unicode. Chạy tự động trên GitHub Actions. `node scripts/math/corpus-docx.mjs out.docx` xuất bộ công thức ra Word để soát bằng mắt.

## API

| Method | Đường dẫn | Mô tả |
|---|---|---|
| POST | `/api/jobs` (multipart `file`) | Tải lên + trích xuất |
| GET | `/api/jobs/:id` | Trạng thái, markdown, html |
| POST | `/api/jobs/:id/convert` | Rà soát công thức, sửa lỗi font trên bản hiện tại (AI nếu có key); PDF/ảnh: nhận dạng |
| POST | `/api/jobs/:id/watermark` | Xoá watermark (trả về danh sách mục đã xoá) |
| POST | `/api/jobs/:id/layout` `{useAI}` | Chỉ sắp xếp bố cục (giữ nguyên công thức, nội dung) |
| PUT | `/api/jobs/:id/markdown` `{markdown}` | Lưu sửa thủ công |
| POST | `/api/jobs/:id/restore/:index` | Khôi phục phiên bản |
| GET | `/api/jobs/:id/download?format=docx\|html\|md` | Tải xuống |

## Giới hạn hiện tại
- File `.doc` (Word 97-2003) cần lưu lại thành `.docx`.
- Ảnh WMF/EMF không hiển thị trên trình duyệt (vẫn giữ trong file Word xuất ra).
- PDF/ảnh bắt buộc có API key; hình vẽ trong PDF chỉ được ghi chú mô tả.
- Dữ liệu lưu ở `data/jobs/` (chưa có đăng nhập / phân quyền người dùng).
