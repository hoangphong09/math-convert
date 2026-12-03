// Chạy local: npm start
import app from './app.js';
import { aiEnabled, MODEL } from './lib/claude.js';
import { useBlob } from './lib/storage.js';

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  console.log(`MathDoc Converter chạy tại http://localhost:${PORT}`);
  console.log(aiEnabled() ? `AI: bật (model ${MODEL})` : 'AI: TẮT – thêm ANTHROPIC_API_KEY vào file .env để bật');
  console.log(useBlob ? 'Lưu trữ: Vercel Blob' : 'Lưu trữ: thư mục data/jobs');
});
