// Bộ công thức kiểm thử cho bước xuất Word (LaTeX -> MathML -> OMML).
// 1) Công thức viết tay: chương trình Toán phổ thông + mọi lệnh mà mtef.js / omml.js / symbols.js / prompt AI có thể sinh ra.
// 2) Tổ hợp sinh tự động: mỗi "khuôn" (lim, phân số, căn, hệ, ma trận...) được lồng với nhiều "hạt" có chỉ số lồng nhau,
//    vì đúng kiểu lồng nhau này từng làm hỏng công thức \lim_{x\to x_{0}}.

const R = String.raw;

export const handwritten = [
  // ---- Đại số, hàm số ----
  R`x^2-5x+6=0`, R`\Delta=b^2-4ac`, R`x_{1,2}=\frac{-b\pm\sqrt{\Delta}}{2a}`, R`x_1+x_2=-\frac{b}{a}`, R`x_1x_2=\frac{c}{a}`,
  R`y=ax^3+bx^2+cx+d\ (a\ne 0)`, R`y=\frac{ax+b}{cx+d}`, R`f(x)=\left\{ \begin{array}{ll} x^2 & \text{khi } x\ge 0 \\ -x & \text{khi } x<0 \end{array} \right.`,
  R`\begin{cases} x+y=3 \\ 2x-y=0 \end{cases}`, R`\left\{ \begin{array}{l} x+2y=1 \\ 3x-y=2 \end{array} \right.`, R`\left[ \begin{array}{l} x=1 \\ x=2 \end{array} \right.`,
  R`\begin{cases} x\geqslant 1 & \text{nếu } m>0 \\ x\leqslant -1 & \text{ngược lại} \end{cases}`, R`\begin{dcases} \frac{1}{x} & x\ne 0 \\ 0 & x=0 \end{dcases}`,
  R`\begin{rcases} a \\ b \end{rcases}\Rightarrow c`, R`|x-1|+|x+2|\le 5`, R`\left| \frac{x-1}{x+1} \right|<1`, R`\sqrt{x+1}=x-1`, R`\sqrt[3]{x^2+1}`, R`\sqrt[n]{a^m}=a^{\frac{m}{n}}`,
  R`\frac{1}{\sqrt{x}+\sqrt{y}}`, R`\dfrac{a}{b}+\tfrac{c}{d}`, R`\genfrac{}{}{0pt}{}{a}{b}`, R`\genfrac{(}{)}{0pt}{}{n}{k}`, R`\binom{n}{k}`, R`\dbinom{n}{k}`,
  R`D=\mathbb{R}\setminus\{1\}`, R`D=\mathbb{R}\backslash \left\{ -\frac{d}{c} \right\}`, R`x\in(-\infty;1]\cup[2;+\infty)`, R`S=\left[ -1;\frac{3}{2} \right)`, R`\forall x\in\mathbb{R}`, R`\exists x\in\mathbb{Q}`, R`\nexists x`,
  R`A\cap B=\varnothing`, R`A\cup B`, R`A\subset B`, R`A\subseteq B`, R`A\supset B`, R`B\supseteq A`, R`x\notin A`, R`A\ni x`, R`C_E A`, R`\overline{A}`, R`\complement_{\mathbb{R}} A`, R`\emptyset`,
  R`\mathbb{N}\subset\mathbb{Z}\subset\mathbb{Q}\subset\mathbb{R}\subset\mathbb{C}`, R`\mathbb{N}^*`, R`\mathbb{R}^{+}`,
  R`a^m\cdot a^n=a^{m+n}`, R`\left(a^m\right)^n=a^{mn}`, R`\log_a b`, R`\log_{a}(bc)=\log_a b+\log_a c`, R`\log_{\frac{1}{2}} x>2`, R`\ln x`, R`\lg x`, R`\log x`, R`e^{x}`, R`e^{-x^2}`, R`2^{2x+1}-3\cdot 2^x+1=0`,
  R`\log_{2}^{2} x`, R`\log_{a^{\alpha}} b=\frac{1}{\alpha}\log_a b`, R`y=\log_{\sqrt{2}}(x-1)`,
  R`P(x)=a_nx^n+a_{n-1}x^{n-1}+\cdots+a_1x+a_0`, R`a\equiv b \pmod{m}`, R`a \bmod b`, R`\gcd(a,b)`, R`\deg P`, R`\overline{abc}=100a+10b+c`, R`\overline{a_1a_2\ldots a_n}`,
  R`x\approx 3{,}14`, R`1{,}5\cdot 10^{-3}`, R`30\%`, R`m\in\left( -\infty ;\frac{1}{4} \right]`, R`0<x<1`, R`x\lt y \gt z`, R`a\ne b`, R`a\neq b`, R`a\le b\ge c`, R`a\leq b\geq c`, R`a\ll b\gg c`,
  // ---- Lượng giác ----
  R`\sin^2x+\cos^2x=1`, R`\tan x=\frac{\sin x}{\cos x}`, R`\cot x`, R`\sin\left( x+\frac{\pi}{3} \right)=\frac{\sqrt{3}}{2}`, R`x=\frac{\pi}{6}+k2\pi,\ k\in\mathbb{Z}`, R`\cos 2x=2\cos^2x-1`,
  R`\arcsin x`, R`\arccos x`, R`\arctan x`, R`\operatorname{arccot} x`, R`\sinh x`, R`\cosh x`, R`30^\circ`, R`\widehat{ABC}=60^{\circ}`, R`\sin 30^{0}`, R`45^{\circ}C`, R`\tan\alpha\cdot\cot\alpha=1`,
  // ---- Dãy số, giới hạn ----
  R`u_n=u_1+(n-1)d`, R`u_n=u_1q^{n-1}`, R`S_n=\frac{n(u_1+u_n)}{2}`, R`S=\frac{u_1}{1-q}`, R`(u_n)`, R`u_{n+1}=2u_n+1`, R`\left( u_{n} \right)_{n\ge 1}`,
  R`\lim_{n\to+\infty}\frac{1}{n}=0`, R`\lim_{x\to x_{0}} f(x)=L`, R`\lim_{x\to x_0^+} f(x)`, R`\lim_{x\to x_{0}^{-}} f(x)`, R`\lim\limits_{x\to 1}\frac{x^2-1}{x-1}`, R`\lim_{x\to-\infty}\left( \sqrt{x^2+x}+x \right)`,
  R`\lim_{x\to 0}\frac{\sin x}{x}=1`, R`\lim_{x\to x_{0}}\frac{u(x)}{v(x)}\text{ khi }\lim_{x\to x_{0}}u(x)=\lim_{x\to x_{0}}v(x)=0.`, R`\lim_{\substack{x\to 0\\ x>0}} f(x)`, R`\displaystyle\lim_{x\to 1} f`,
  R`\lim_{h\to 0}\frac{f(x_0+h)-f(x_0)}{h}`, R`\limsup_{n\to\infty} a_n`, R`\liminf a_n`, R`\max_{[a;b]} f(x)=f(b)`, R`\min_{x\in[0;2]} y`, R`\underset{[1;3]}{\max}\, f(x)`, R`\underset{x\in D}{\mathop{\min}}\,y`,
  R`\sup_{x\in A} x`, R`\inf A`, R`\operatorname*{lim}_{x\to 0} f`, R`\varliminf_{n} a_n`,
  // ---- Đạo hàm, tích phân ----
  R`f'(x)`, R`f''(x)`, R`y'''`, R`f^{(n)}(x)`, R`y'=3x^2-6x`, R`\left( \frac{u}{v} \right)'=\frac{u'v-uv'}{v^2}`, R`(\sqrt{x})'=\frac{1}{2\sqrt{x}}`, R`\frac{dy}{dx}`, R`\frac{\partial f}{\partial x}`, R`\mathrm{d}x`, R`\dot{x}`, R`\ddot{x}`, R`\dddot{x}`,
  R`\int f(x)\,dx=F(x)+C`, R`\int_{a}^{b} f(x)\,dx=F(b)-F(a)`, R`\int\limits_0^1 x^2dx`, R`\int_{0}^{\frac{\pi}{2}}\sin x\,dx`, R`\left. F(x) \right|_{a}^{b}`, R`\left. \left( x^2+1 \right) \right|_0^1`, R`\Big|_{0}^{1}`,
  R`\iint_D f\,dA`, R`\iiint_V dV`, R`\oint_C \vec{F}\cdot d\vec{r}`, R`V=\pi\int_{a}^{b} f^2(x)\,dx`, R`\int_{x_{1}}^{x_{2}} f`, R`\sum_{k=1}^{n} k=\frac{n(n+1)}{2}`, R`\sum\limits_{i=1}^{n} a_i`, R`\prod_{i=1}^{n} i=n!`,
  R`\coprod_{i} A_i`, R`\bigcup_{i=1}^{n} A_i`, R`\bigcap_{i\in I} B_i`, R`\sum_{\substack{0\le i\le n \\ i \text{ chẵn}}} a_i`, R`\nabla f`, R`\partial`,
  // ---- Tổ hợp, xác suất ----
  R`C_n^k=\frac{n!}{k!(n-k)!}`, R`A_n^k`, R`P_n=n!`, R`\mathrm{C}_{10}^{3}`, R`(a+b)^n=\sum_{k=0}^{n} C_n^k a^{n-k}b^k`, R`P(A)=\frac{n(A)}{n(\Omega)}`, R`P(A|B)`, R`P(A\mid B)=\frac{P(A\cap B)}{P(B)}`,
  R`P(\overline{A})=1-P(A)`, R`E(X)=\sum x_ip_i`, R`V(X)`, R`\sigma=\sqrt{V(X)}`, R`\bar{x}=\frac{1}{n}\sum_{i=1}^{n}x_i`, R`\Pr(X=k)`, R`X\sim B(n;p)`,
  // ---- Số phức ----
  R`z=a+bi`, R`\bar{z}=a-bi`, R`|z|=\sqrt{a^2+b^2}`, R`i^2=-1`, R`z=r(\cos\varphi+i\sin\varphi)`, R`\overline{z_1+z_2}=\overline{z_1}+\overline{z_2}`, R`\operatorname{Re}(z)`, R`\Re z`, R`\Im z`,
  // ---- Vectơ, hình học ----
  R`\overrightarrow{AB}=\overrightarrow{AC}+\overrightarrow{CB}`, R`\vec{u}=(x;y;z)`, R`\left| \overrightarrow{AB} \right|`, R`\left\| \vec{u} \right\|`, R`\lVert \vec{v}\rVert`, R`\vec{a}\cdot\vec{b}=|\vec{a}||\vec{b}|\cos(\vec{a},\vec{b})`,
  R`\left[ \vec{u},\vec{v} \right]`, R`\vec{a}\perp\vec{b}`, R`d\parallel d'`, R`AB\perp(SAC)`, R`\Delta ABC\sim\Delta DEF`, R`\triangle ABC\cong\triangle A'B'C'`, R`\angle BAC=90^\circ`, R`\measuredangle xOy`,
  R`\overset{\frown}{AB}`, R`\stackrel{\frown}{CD}`, R`\widehat{SBA}`, R`\overleftarrow{AB}`, R`\overleftrightarrow{AB}`, R`\widetilde{x}`, R`\tilde{a}`, R`\hat{\imath}`, R`\widecheck{x}`, R`\utilde{x}`, R`\overgroup{AB}`, R`\undergroup{AB}`, R`\overleftharpoon{x}`, R`\overrightharpoon{x}`, R`\ddddot{x}`, R`\Overrightarrow{AB}`, R`\underleftarrow{x}`, R`\underrightarrow{x}`, R`\bar{x}+\bar{y}`, R`\vec{\jmath}`, R`\check{x}`, R`\breve{x}`, R`\acute{e}`, R`\grave{a}`, R`\mathring{A}`,
  R`S=\frac{1}{2}ab\sin C`, R`\frac{a}{\sin A}=2R`, R`a^2=b^2+c^2-2bc\cos A`, R`V=\frac{1}{3}S_{ABC}\cdot SH`, R`d\left( M,(P) \right)=\frac{|ax_0+by_0+cz_0+d|}{\sqrt{a^2+b^2+c^2}}`, R`(P):\ 2x-y+z-3=0`,
  R`\frac{x-x_0}{a}=\frac{y-y_0}{b}=\frac{z-z_0}{c}`, R`(x-a)^2+(y-b)^2=R^2`, R`\frac{x^2}{a^2}+\frac{y^2}{b^2}=1`, R`\cos\varphi=\frac{|\vec{n_1}\cdot\vec{n_2}|}{|\vec{n_1}|\cdot|\vec{n_2}|}`, R`\pi r^2`, R`\ell=2\pi r`, R`\hbar`,
  // ---- Ma trận, mảng, bảng ----
  R`\begin{matrix} a & b \\ c & d \end{matrix}`, R`\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}`, R`\begin{bmatrix} 1 & 0 \\ 0 & 1 \end{bmatrix}`, R`\begin{vmatrix} a & b \\ c & d \end{vmatrix}=ad-bc`, R`\begin{Vmatrix} x \end{Vmatrix}`, R`\begin{Bmatrix} a \end{Bmatrix}`,
  R`\left( \begin{smallmatrix} a & b \\ c & d \end{smallmatrix} \right)`, R`\begin{array}{c|c} x & y \\ \hline 1 & 2 \end{array}`, R`\begin{array}{|c|c|c|} \hline x & -\infty & +\infty \\ \hline y' & + & - \\ \hline \end{array}`, R`\begin{array}{rl} a&=b \\ &=c \end{array}`,
  R`\begin{aligned} a&=b+c \\ &=d \end{aligned}`, R`\begin{gathered} a=b \\ c=d \end{gathered}`, R`\begin{alignedat}{2} x&=1 &\quad y&=2 \end{alignedat}`, R`\begin{array}{l} \nearrow \\ \searrow \end{array}`, R`x\ \ \ \nearrow\ \ \ \searrow`,
  R`\det A`, R`A^{-1}`, R`A^T`, R`\ddots`, R`\vdots`, R`\cdots`, R`\ldots`, R`\dots`,
  // ---- Logic, mũi tên, ký hiệu ----
  R`p\Rightarrow q`, R`p\Leftarrow q`, R`p\Leftrightarrow q`, R`p\iff q`, R`p\implies q`, R`\neg p`, R`p\wedge q`, R`p\vee q`, R`\overline{p}`, R`x\to y`, R`x\mapsto f(x)`, R`\leftarrow`, R`\leftrightarrow`, R`\longrightarrow`, R`\Longrightarrow`, R`\Longleftrightarrow`, R`\uparrow\downarrow`, R`\nearrow\searrow`,
  R`\xrightarrow{t^\circ}`, R`\xrightarrow[\text{dưới}]{\text{trên}}`, R`\xleftarrow{n}`, R`\rightleftharpoons`, R`\therefore`, R`\because`, R`a\triangleq b`, R`a\stackrel{\text{def}}{=}b`, R`\overset{(1)}{=}`, R`\underset{n\to\infty}{\longrightarrow}`,
  R`\pm`, R`\mp`, R`\times`, R`\div`, R`\cdot`, R`\circ`, R`\bullet`, R`\oplus`, R`\otimes`, R`\propto`, R`\sim`, R`\simeq`, R`\cong`, R`\equiv`, R`\approx`, R`\infty`, R`\aleph`, R`\angle`, R`\triangle`, R`\Box`, R`\square`, R`\blacksquare`,
  R`\langle u,v\rangle`, R`\left\langle x \right\rangle`, R`\lfloor x\rfloor`, R`\lceil x\rceil`, R`\left\lfloor \frac{n}{2} \right\rfloor`, R`\left( \frac{1}{2} \right]`, R`\left. \frac{1}{2} \right)`, R`\left( x \middle| y \right)`, R`\bigl( x \bigr)`, R`\Big( x \Big)`, R`\bigg[ x \bigg]`, R`\Bigg\{ x \Bigg\}`,
  R`\lvert x\rvert`, R`\vert x\vert`, R`\Vert x\Vert`, R`\{1;2;3\}`, R`\lbrace x\rbrace`, R`\lbrack a\rbrack`,
  // ---- Hy Lạp ----
  R`\alpha\beta\gamma\delta\epsilon\varepsilon\zeta\eta\theta\vartheta\iota\kappa\lambda\mu\nu\xi\pi\varpi\rho\varrho\sigma\varsigma\tau\upsilon\phi\varphi\chi\psi\omega`, R`\Gamma\Delta\Theta\Lambda\Xi\Pi\Sigma\Upsilon\Phi\Psi\Omega`,
  // ---- Kiểu chữ, chữ trong công thức ----
  R`\text{với mọi } x`, R`\text{Vậy } S=\{1\}`, R`x=1\ \text{(thỏa mãn)}`, R`\textbf{Đáp án: } A`, R`\textit{nghiệm}`, R`\textrm{cm}`, R`\textsf{A}`, R`\texttt{x}`, R`\mbox{và}`, R`\mathrm{cm}^2`, R`\mathbf{v}`, R`\mathit{x}`, R`\mathcal{F}`, R`\mathscr{L}`, R`\mathfrak{g}`, R`\mathsf{T}`, R`\mathtt{t}`,
  R`\boldsymbol{\alpha}`, R`\bm{x}`, R`\operatorname{sgn}(x)`, R`\operatorname{mod}`, R`{\rm d}x`, R`{\bf x}`, R`{\it y}`, R`\color{red}{x}`, R`\textcolor{blue}{y}`, R`\boxed{x=2}`, R`\fbox{x}`, R`\cancel{x}`, R`\bcancel{y}`, R`\xcancel{z}`, R`\sout{abc}`,
  R`\underline{x}`, R`\underbrace{a+\cdots+a}_{n}`, R`\overbrace{1+1}^{2}`, R`\phantom{x}y`, R`\hphantom{x}`, R`\vphantom{\frac{1}{2}}x`, R`a\,b\;c\:d\!e\quad f\qquad g`, R`a~b`, R`a\hspace{1em}b`, R`a\kern{2pt}b`, R`\tag{1} x=1`, R`x=1 \notag`,
  R`\{x\}`, R`\#A`, R`\&`, R`\$`, R`\_`, R`a\%`, R`\backslash`, R`\smallsetminus`,
  // ---- Ký tự Unicode trực tiếp (AI đôi khi sinh ra) ----
  R`x ≤ 2`, R`x ≥ 0`, R`a ≠ b`, R`π r^2`, R`α+β`, R`x ∈ ℝ`, R`√2`, R`x² + y²`, R`1/2`, R`A ⇒ B`, R`a·b`, R`−1`, R`°`, R`\text{Tìm }m\text{ để }f(x)\ge 0\ \forall x`,
  // ---- Ký tự đặc biệt XML ----
  R`x<y`, R`x>y`, R`a<b<c`, R`x\lt 1`, R`p\land q`, R`\text{a<b & c>d}`, R`\text{"trích dẫn"}`, R`\text{'nháy'}`, R`a \,\&\, b`,
  // ---- Hiển thị / nhiều dòng ----
  R`\begin{split} a&=b \\ &=c \end{split}`, R`\begin{equation} E=mc^2 \end{equation}`, R`\begin{align} a&=1 \\ b&=2 \end{align}`, R`\begin{gather} x \\ y \end{gather}`, R`a \\ b`, R`a \newline b`,
  // ---- Dạng sinh ra từ MathType (mtef.js) / Word Equation (omml.js) ----
  R`{{x}_{0}}`, R`{{x}^{2}}`, R`x_{0}^{2}`, R`{}_{n}^{k}C`, R`{}^{14}_{6}\text{C}`, R`\left( x \right.`, R`\left. x \right)`, R`\left\{ \begin{array}{l} {{x}^{2}}+{{y}^{2}}=1 \\ x+y=1 \end{array} \right.`, R`\left| \begin{matrix} a & b \\ c & d \end{matrix} \right|`,
  R`\overset{\frown}{AB}`, R`\underset{x\to 0}{\mathop{\lim }}\,\frac{\sin x}{x}`, R`\underset{x\to {{x}_{0}}}{\mathop{\lim }}\,f(x)`, R`\int\limits_{0}^{1}{f(x)dx}`, R`\sum\limits_{k=1}^{n}{{{k}^{2}}}`, R`\mathop{\lim}\limits_{x \to {x_0}} f(x)`,
  R`\sqrt[{}]{x}`, R`\sqrt[3]{{{x}^{2}}}`, R`\frac{{}}{{}}`, R`{}`, R`x_{}`, R`x^{}`, R`\left( {} \right)`, R`\overline{{}}`, R`\boxed{{}}`, R`\left\| x \right\|`, R`\left\lceil x \right\rceil`, R`\left\langle a,b \right\rangle`,
  R`\left| x \middle| y \right|`, R`\left[ a;b \right]`, R`\left] a;b \right[`, R`\left( a;b \right)`, R`\left\{ x \right\}`, R`\left. \frac{dy}{dx} \right|_{x=1}`, R`\not\subset`, R`\not\in`, R`\not=`, R`\not\equiv`, R`\nparallel`, R`\nmid`,
  R`\overset{\to}{a}`, R`\overset{\scriptscriptstyle\rightharpoonup}{a}`, R`\overrightarrow{{{M}_{1}}{{M}_{2}}}`, R`\widehat{({{d}_{1}},{{d}_{2}})}`, R`{{\log }_{2}}x`, R`{{\sin }^{2}}x`, R`\sin {{x}^{2}}`, R`{{e}^{{{x}^{2}}+1}}`, R`{{2}^{{{2}^{x}}}}`,
];

// Hạt (A) và khuôn (T) để sinh tổ hợp lồng nhau.
export const atoms = [
  'x', 'x_{0}', 'x_{n_{k}}', 'x^{2}', 'a_{i}^{2}', R`x_{0}^{+}`, R`\frac{1}{x_{0}}`, R`\sqrt{x_{0}}`, R`\sqrt[3]{x}`, R`\overline{x_{0}}`, R`\left( x_{0} \right)`,
  R`\text{khi } x_{0}`, R`+\infty`, 'x<y', R`\{x_{0}\}`, R`\lim_{t\to x_{0}} t`, R`\sum_{i=1}^{n} a_{i}`, R`\vec{u_{1}}`, R`\mathbb{R}`, R`\begin{cases} a \\ b_{1} \end{cases}`,
];

export const templates = [
  R`\lim_{x\to A} f(x)`, R`\lim\limits_{A} f`, R`\lim_{A} B`, R`\max_{A} B`, R`\min_{A} f`, R`\sup_{A} f`, R`\inf_{A} f`, R`\limsup_{A} f`, R`\operatorname*{lim}_{A} f`, R`\underset{A}{\mathop{\lim}}\,B`,
  R`\sum_{A}^{B} x`, R`\prod_{A}^{B} x`, R`\int_{A}^{B} f\,dx`, R`\bigcup_{A} B`, R`\frac{A}{B}`, R`\dfrac{A}{B}`, R`\sqrt[A]{B}`, R`\sqrt{A}`, R`{A}^{B}`, R`{A}_{B}`, R`{A}_{B}^{A}`, R`{}_{A}^{B}C`,
  R`\overset{A}{B}`, R`\underset{A}{B}`, R`\overline{A}`, R`\underline{A}`, R`\widehat{A}`, R`\vec{A}`, R`\overrightarrow{A}`, R`\left( A \right)`, R`\left| A \right|`, R`\left\{ A \right.`, R`\left. A \right|_{B}^{A}`,
  R`\left\{ \begin{array}{l} A \\ B \end{array} \right.`, R`\begin{cases} A & \text{nếu } B \\ B & \text{ngược lại} \end{cases}`, R`\begin{pmatrix} A & B \\ B & A \end{pmatrix}`, R`\underbrace{A}_{B}`, R`\overbrace{A}^{B}`,
  R`\boxed{A}`, R`\cancel{A}`, R`\log_{A} B`, R`\binom{A}{B}`, R`\xrightarrow{A}`, R`\lim_{A} \lim_{B} f`, R`\text{Vậy } A = B`, R`A \le B`,
];

/** Sinh tổ hợp: mọi khuôn × mọi cặp hạt, rồi thêm một lớp lồng sâu (khuôn trong khuôn) lấy mẫu có hạt giống cố định. */
export function generated() {
  const out = [];
  const fill = (t, a, b) => t.replace(/[AB]/g, (c) => `{${c === 'A' ? a : b}}`);
  for (const t of templates) for (const a of atoms) for (const b of atoms) out.push(fill(t, a, b));
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 4000; k++) {
    const inner = fill(templates[rnd(templates.length)], atoms[rnd(atoms.length)], atoms[rnd(atoms.length)]);
    out.push(fill(templates[rnd(templates.length)], inner, atoms[rnd(atoms.length)]));
  }
  return out;
}
