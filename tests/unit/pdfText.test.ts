import { describe, expect, it } from 'vitest';
import { pdfSafe } from '../../utils/pdfText';

describe('pdfSafe (texto compatible con las fuentes estándar de jsPDF / WinAnsi)', () => {
  it('sustituye símbolos que Helvetica no tiene', () => {
    expect(pdfSafe('⚠ Bajo cobertura')).toBe('[!] Bajo cobertura');
    expect(pdfSafe('✓ Excelente')).toBe('Excelente');
    expect(pdfSafe('🔴 PELIGRO')).toBe('[!!] PELIGRO');
    expect(pdfSafe('▮▮▮')).toBe('|||');
    expect(pdfSafe('Antes: 1 → Después: 2')).toBe('Antes: 1 -> Después: 2');
    expect(pdfSafe('⚠️ con selector de variación')).toBe('[!] con selector de variación');
  });
  it('conserva español, grados y signos de WinAnsi', () => {
    expect(pdfSafe('Ñandú 20°C ±0.5 dB — “ok” €')).toBe('Ñandú 20°C ±0.5 dB — “ok” €');
  });
  it('elimina lo que no puede representarse', () => {
    expect(pdfSafe('Proyecto 东京')).toBe('Proyecto ');
  });
});
