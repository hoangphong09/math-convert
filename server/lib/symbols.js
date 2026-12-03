// Bảng ánh xạ ký tự Unicode -> lệnh LaTeX, dùng chung cho MathType và OMML.
export const UNI2TEX = {
  // Greek
  'α':'\\alpha ','β':'\\beta ','γ':'\\gamma ','δ':'\\delta ','ε':'\\varepsilon ','ϵ':'\\epsilon ','ζ':'\\zeta ',
  'η':'\\eta ','θ':'\\theta ','ϑ':'\\vartheta ','ι':'\\iota ','κ':'\\kappa ','λ':'\\lambda ','μ':'\\mu ',
  'ν':'\\nu ','ξ':'\\xi ','π':'\\pi ','ϖ':'\\varpi ','ρ':'\\rho ','ϱ':'\\varrho ','σ':'\\sigma ','ς':'\\varsigma ',
  'τ':'\\tau ','υ':'\\upsilon ','φ':'\\varphi ','ϕ':'\\phi ','χ':'\\chi ','ψ':'\\psi ','ω':'\\omega ',
  'Γ':'\\Gamma ','Δ':'\\Delta ','Θ':'\\Theta ','Λ':'\\Lambda ','Ξ':'\\Xi ','Π':'\\Pi ','Σ':'\\Sigma ',
  'Υ':'\\Upsilon ','Φ':'\\Phi ','Ψ':'\\Psi ','Ω':'\\Omega ',
  // relations
  '≤':'\\le ','≥':'\\ge ','≠':'\\ne ','≈':'\\approx ','≡':'\\equiv ','∼':'\\sim ','≃':'\\simeq ','≅':'\\cong ',
  '∝':'\\propto ','≪':'\\ll ','≫':'\\gg ','⩽':'\\leqslant ','⩾':'\\geqslant ',
  // sets & logic
  '∈':'\\in ','∉':'\\notin ','∋':'\\ni ','⊂':'\\subset ','⊃':'\\supset ','⊆':'\\subseteq ','⊇':'\\supseteq ',
  '⊄':'\\not\\subset ','∪':'\\cup ','∩':'\\cap ','∅':'\\varnothing ','Ø':'\\varnothing ','∀':'\\forall ','∃':'\\exists ',
  '∄':'\\nexists ','¬':'\\neg ','∧':'\\wedge ','∨':'\\vee ','\\':'\\setminus ',
  'ℝ':'\\mathbb{R}','ℕ':'\\mathbb{N}','ℤ':'\\mathbb{Z}','ℚ':'\\mathbb{Q}','ℂ':'\\mathbb{C}',
  // arrows
  '→':'\\to ','←':'\\leftarrow ','↔':'\\leftrightarrow ','⇒':'\\Rightarrow ','⇐':'\\Leftarrow ',
  '⇔':'\\Leftrightarrow ','↑':'\\uparrow ','↓':'\\downarrow ','↦':'\\mapsto ','⟶':'\\longrightarrow ',
  '⟹':'\\Longrightarrow ','⟺':'\\Longleftrightarrow ','↗':'\\nearrow ','↘':'\\searrow ',
  // operators
  '±':'\\pm ','∓':'\\mp ','×':'\\times ','÷':'\\div ','·':'\\cdot ','⋅':'\\cdot ','∘':'\\circ ','∗':'*',
  '−':'-','–':'-','∞':'\\infty ','∂':'\\partial ','∇':'\\nabla ','√':'\\sqrt{}','∑':'\\sum ','∏':'\\prod ',
  '∫':'\\int ','∬':'\\iint ','∮':'\\oint ','°':'^{\\circ}','′':"'",'″':"''",'…':'\\ldots ','⋯':'\\cdots ',
  '⋮':'\\vdots ','⋱':'\\ddots ','∠':'\\angle ','⊥':'\\perp ','∥':'\\parallel ','△':'\\triangle ','∆':'\\Delta ',
  '⊕':'\\oplus ','⊗':'\\otimes ','ℓ':'\\ell ','ℏ':'\\hbar ','⌊':'\\lfloor ','⌋':'\\rfloor ','⌈':'\\lceil ',
  '⌉':'\\rceil ','⟨':'\\langle ','⟩':'\\rangle ','〈':'\\langle ','〉':'\\rangle ','‖':'\\|','∣':'|',
  '{':'\\{','}':'\\}','%':'\\%','#':'\\#','&':'\\&','$':'\\$','_':'\\_',
  '\u00A0':' ','\u2009':'\\,','\u200A':'\\,','\u2002':'\\;','\u2003':'\\quad ',
};

export function charToTex(ch) {
  if (ch in UNI2TEX) return UNI2TEX[ch];
  return ch;
}

// Dấu mở/đóng cho \left \right
export function fenceToTex(ch) {
  const m = {
    '(':'(',')':')','[':'[',']':']','{':'\\{','}':'\\}','|':'|','‖':'\\|','⟨':'\\langle ','⟩':'\\rangle ',
    '〈':'\\langle ','〉':'\\rangle ','⌊':'\\lfloor ','⌋':'\\rfloor ','⌈':'\\lceil ','⌉':'\\rceil ','':'.',
  };
  return m[ch] ?? (ch || '.');
}

export const FUNC_NAMES = new Set([
  'sin','cos','tan','cot','sec','csc','arcsin','arccos','arctan','sinh','cosh','tanh','coth',
  'log','ln','lg','exp','lim','max','min','sup','inf','det','deg','dim','gcd','ker','arg','mod',
]);

export function funcToTex(name) {
  const n = name.trim();
  if (FUNC_NAMES.has(n)) return `\\${n} `;
  if (n === 'tg') return '\\tan ';
  if (n === 'cotg') return '\\cot ';
  if (/^[A-Za-z]+$/.test(n) && n.length > 1) return `\\operatorname{${n}}`;
  return n;
}
