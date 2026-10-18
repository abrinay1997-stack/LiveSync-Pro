import type { jsPDF } from 'jspdf';
import { FREE_PDF_FOOTER, SITE_URL } from '../lib/plan';
import { pdfSafe } from './pdfText';

/**
 * Pie del plan Gratis en cada página: "Calculado con LiveSync Pro (plan Gratis) · livesyncpro.com",
 * con enlace a la web (docs/ESTRATEGIA_CRECIMIENTO.md §5). El PDF se genera en el navegador, así que
 * es un empujón comercial, no una protección. Se llama justo antes de guardar, cuando ya existen
 * todas las páginas; se dibuja dentro del margen inferior (autoTable deja ~14 mm libres).
 */
export function stampFreePlanFooter(doc: jsPDF): void {
  const text = pdfSafe(FREE_PDF_FOOTER);
  // Unidades del documento por milímetro (1 en 'mm'; el informe y el mapa usan mm).
  const mm = 72 / 25.4 / doc.internal.scaleFactor;
  const pages = doc.getNumberOfPages();
  const current = doc.getCurrentPageInfo().pageNumber;
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    const textWidth = doc.getTextWidth(text);
    const x = (width - textWidth) / 2;
    const y = height - 6 * mm;
    doc.text(text, x, y);
    doc.link(x, y - 3 * mm, textWidth, 4 * mm, { url: SITE_URL });
  }
  doc.setPage(current);
}
