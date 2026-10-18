import { describe, it, expect } from 'vitest';
import { jsPDF } from 'jspdf';
import { stampFreePlanFooter } from '../../utils/pdfWatermark';

// Pie del plan Gratis (docs/ESTRATEGIA_CRECIMIENTO.md §5): en cada página y con enlace a la web.
describe('stampFreePlanFooter', () => {
  it('escribe el pie en todas las páginas y enlaza a livesyncpro.com', () => {
    const doc = new jsPDF();
    doc.text('Página 1', 10, 10);
    doc.addPage();
    doc.addPage();
    stampFreePlanFooter(doc);
    const raw = doc.output();
    const stamps = raw.match(/\(Calculado con LiveSync Pro \\\(plan Gratis\\\) · livesyncpro\.com\) Tj/g) ?? [];
    expect(stamps).toHaveLength(3);
    expect(raw).toContain('livesyncpro.com) Tj');
    expect((raw.match(/\/URI \(https:\/\/livesyncpro\.com\)/g) ?? []).length).toBe(3);
  });

  it('deja el documento en la página en la que estaba', () => {
    const doc = new jsPDF();
    doc.addPage();
    doc.setPage(1);
    stampFreePlanFooter(doc);
    expect(doc.getCurrentPageInfo().pageNumber).toBe(1);
  });

  it('funciona en A4 apaisado (exportación del mapa)', () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    stampFreePlanFooter(doc);
    expect(doc.output()).toContain('Calculado con LiveSync Pro');
  });
});
