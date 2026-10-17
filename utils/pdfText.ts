/**
 * Las fuentes estándar de jsPDF (Helvetica, WinAnsi) no tienen ⚠, ✓, emojis ni flechas: salían como
 * "&", "'" o basura. Se sustituyen por texto y se elimina cualquier otro carácter fuera de WinAnsi.
 */
const GLYPHS: Record<string, string> = { '⚠': '[!]', '✓': '', '✔': '', '✗': 'X', '❌': 'X', '⚡': '', '🔴': '[!!]', '🟠': '[!]', '🟡': '[i]', '🟢': '', 'ℹ': '(i)', '▮': '|', '→': '->', '←': '<-', '≈': '~', '≤': '<=', '≥': '>=', '−': '-', 'Δ': 'Delta ', 'φ': 'phi', 'λ': 'lambda', '√': 'sqrt' };
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export function pdfSafe(text: string): string {
  let out = '';
  for (const ch of text.replace(/\uFE0F/g, '')) {
    const code = ch.codePointAt(0)!;
    if (code < 0x100 || WIN_ANSI_EXTRA.has(ch)) out += ch;
    else if (ch in GLYPHS) out += GLYPHS[ch];
  }
  return out.replace(/ {2,}/g, ' ').replace(/^ /, '');
}
