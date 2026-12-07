# Tạo PDF mẫu để kiểm thử (đầu/chân trang, số trang, watermark chữ xoay chéo, chỉ số trên/dưới): python3 make-sample.py
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4
pdfmetrics.registerFont(TTFont('Serif','/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'))
pdfmetrics.registerFont(TTFont('SerifB','/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'))
W,H=A4
c=canvas.Canvas('de-watermark.pdf',pagesize=A4)
pages=[
 [('B','ĐỀ KIỂM TRA GIỚI HẠN – TOÁN 11'),('',''),('B','PHẦN I. TRẮC NGHIỆM'),
  ('Q','Câu 1:','Tính giới hạn lim (x² − 1)/(x − 1) khi x tiến tới 1.'),
  ('','A. 0        B. 1        C. 2        D. +∞'),
  ('Q','Câu 2:','Cho dãy số uₙ = 1/n. Giới hạn của dãy số đó bằng bao nhiêu khi n tăng'),
  ('','dần ra vô cùng?'),
  ('','A. 0        B. 1        C. −1        D. 2'),
  ('Q','Câu 3:','Hàm số y = x³ − 3x liên tục trên khoảng nào?')],
 [('Q','Câu 4:','Tính lim (2n + 1)/(n + 3).'),
  ('','A. 1        B. 2        C. 3        D. 1/3'),
  ('B','PHẦN II. TỰ LUẬN'),
  ('Q','Bài 1.','Chứng minh rằng phương trình x⁵ − 3x + 1 = 0 có ít nhất một nghiệm.'),
  ('','Tài liệu được chia sẻ bởi thuvienhoclieu.com')],
]
for pi,lines in enumerate(pages):
  # watermark xoay chéo, màu nhạt
  c.saveState(); c.setFillColorRGB(0.85,0.85,0.85); c.setFont('SerifB',60)
  c.translate(W/2,H/2); c.rotate(45); c.drawCentredString(0,0,'THUVIENHOCLIEU.COM'); c.restoreState()
  c.setFont('Serif',9); c.drawString(50,H-30,'TRƯỜNG THPT CHUYÊN ABC – TỔ TOÁN'); c.drawRightString(W-50,H-30,'Năm học 2025 – 2026')
  c.drawCentredString(W/2,25,f'Trang {pi+1}/{len(pages)}')
  y=H-80
  for l in lines:
    if l[0]=='B': c.setFont('SerifB',13); c.drawString(60,y,l[1])
    elif l[0]=='Q':
      c.setFont('SerifB',12); c.drawString(60,y,l[1]); w=pdfmetrics.stringWidth(l[1],'SerifB',12)
      c.setFont('Serif',12); c.drawString(64+w,y,l[2])
    else: c.setFont('Serif',12); c.drawString(60,y,l[1])
    y-=24
  c.showPage()
c.save()
