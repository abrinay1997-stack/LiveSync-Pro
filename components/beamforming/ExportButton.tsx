import React, { useCallback } from 'react';
import { Download, FileImage, FileText, Lock } from 'lucide-react';
import { HeatmapData } from '../../types';
import { usePlan } from '../billing/PlanContext';
import { FREE_PDF_FOOTER } from '../../lib/plan';
import { stampFreePlanFooter } from '../../utils/pdfWatermark';

interface ExportButtonProps {
  heatmapData: HeatmapData;
  targetSPL: number;
  canvasRef: React.RefObject<HTMLCanvasElement>;
}

/**
 * B4: Componente de exportación a PNG/PDF
 *
 * Permite exportar el heatmap actual a:
 * - PNG: Imagen de alta resolución
 * - PDF: Documento con metadatos y leyenda
 */
export const ExportButton: React.FC<ExportButtonProps> = ({
  heatmapData,
  targetSPL,
  canvasRef
}) => {
  const [isExporting, setIsExporting] = React.useState(false);
  const [showMenu, setShowMenu] = React.useState(false);
  // Plan Gratis: PNG y PDF del mapa con el pie "Calculado con LiveSync Pro" (§5).
  const { features, requireUpgrade } = usePlan();
  const watermark = !features.export_clean_pdf;

  // Exportar a PNG
  const exportToPNG = useCallback(async () => {
    if (!canvasRef.current) return;

    setIsExporting(true);
    try {
      // Crear canvas temporal con mayor resolución
      const scale = 2; // 2x para alta resolución
      const tempCanvas = document.createElement('canvas');
      const originalCanvas = canvasRef.current;

      tempCanvas.width = originalCanvas.width * scale;
      tempCanvas.height = originalCanvas.height * scale;

      const ctx = tempCanvas.getContext('2d');
      if (!ctx) return;

      // Escalar y dibujar
      ctx.scale(scale, scale);
      ctx.drawImage(originalCanvas, 0, 0);

      // Añadir metadatos como texto
      ctx.scale(1 / scale, 1 / scale);
      if (watermark) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillRect(0, tempCanvas.height - 92, tempCanvas.width, 32);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(FREE_PDF_FOOTER, tempCanvas.width / 2, tempCanvas.height - 70);
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillRect(0, tempCanvas.height - 60, tempCanvas.width, 60);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`LiveSync Pro - SPL Coverage @ ${heatmapData.frequency}Hz`, 20, tempCanvas.height - 35);

      ctx.font = '18px monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(
        `Target: ${targetSPL}dB | Min: ${heatmapData.minSPL.toFixed(1)}dB | Max: ${heatmapData.maxSPL.toFixed(1)}dB | Coverage: ${heatmapData.coverage6dB.toFixed(0)}%`,
        20,
        tempCanvas.height - 12
      );

      // Descargar
      const link = document.createElement('a');
      link.download = `livesync-spl-${heatmapData.frequency}Hz-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = tempCanvas.toDataURL('image/png', 1.0);
      link.click();
    } catch (error) {
      console.error('Error exporting PNG:', error);
    } finally {
      setIsExporting(false);
      setShowMenu(false);
    }
  }, [canvasRef, heatmapData, targetSPL, watermark]);

  // Exportar a PDF (usando jsPDF si está disponible)
  const exportToPDF = useCallback(async () => {
    if (!canvasRef.current) return;

    setIsExporting(true);
    try {
      // Importar jsPDF dinámicamente
      const { jsPDF } = await import('jspdf');

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      // Título
      pdf.setFontSize(20);
      pdf.setTextColor(0, 0, 0);
      pdf.text('LiveSync Pro - Análisis de Cobertura SPL', pageWidth / 2, 15, { align: 'center' });

      // Información del análisis
      pdf.setFontSize(12);
      pdf.setTextColor(80, 80, 80);
      pdf.text(`Frecuencia: ${heatmapData.frequency >= 1000 ? `${heatmapData.frequency / 1000}kHz` : `${heatmapData.frequency}Hz`}`, 20, 25);
      pdf.text(`Target SPL: ${targetSPL} dB`, 80, 25);
      pdf.text(`Fecha: ${new Date().toLocaleDateString()}`, 140, 25);

      // Imagen del heatmap
      const imgData = canvasRef.current.toDataURL('image/png', 1.0);
      const imgWidth = pageWidth - 40;
      const imgHeight = (canvasRef.current.height / canvasRef.current.width) * imgWidth;
      pdf.addImage(imgData, 'PNG', 20, 35, imgWidth, Math.min(imgHeight, pageHeight - 80));

      // Estadísticas
      const statsY = 35 + Math.min(imgHeight, pageHeight - 80) + 10;
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.text('Estadísticas de Cobertura:', 20, statsY);

      pdf.setTextColor(80, 80, 80);
      pdf.text(`SPL Mínimo: ${heatmapData.minSPL.toFixed(1)} dB`, 20, statsY + 6);
      pdf.text(`SPL Máximo: ${heatmapData.maxSPL.toFixed(1)} dB`, 70, statsY + 6);
      pdf.text(`SPL Promedio: ${heatmapData.avgSPL.toFixed(1)} dB`, 120, statsY + 6);
      pdf.text(`Cobertura -6dB: ${heatmapData.coverage6dB.toFixed(1)}%`, 180, statsY + 6);

      // Leyenda de colores
      pdf.text('Leyenda: Negro (Sin cobertura) → Azul (Bajo) → Verde (Óptimo) → Amarillo → Rojo (Alto) → Blanco (Clipping)', 20, statsY + 14);

      if (watermark) stampFreePlanFooter(pdf);

      // Descargar
      pdf.save(`livesync-spl-report-${heatmapData.frequency}Hz-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (error) {
      console.error('Error exporting PDF:', error);
    } finally {
      setIsExporting(false);
      setShowMenu(false);
    }
  }, [canvasRef, heatmapData, targetSPL, watermark]);

  return (
    <div className="relative">
      <button
        onClick={() => setShowMenu(!showMenu)}
        disabled={isExporting}
        className={`flex items-center gap-2 px-3 py-1.5 rounded text-[10px] font-bold uppercase tracking-wider transition-all ${
          isExporting
            ? 'bg-slate-500/20 text-slate-500 cursor-wait'
            : 'bg-purple-500/20 text-purple-400 border border-purple-500/30 hover:bg-purple-500/30'
        }`}
        title="Exportar Heatmap"
      >
        <Download size={12} className={isExporting ? 'animate-bounce' : ''} />
        <span>{isExporting ? 'Exportando...' : 'Exportar'}</span>
      </button>

      {showMenu && !isExporting && (
        <div className="absolute top-full right-0 mt-1 bg-slate-900 border border-white/10 rounded-lg shadow-xl z-50 overflow-hidden">
          <button
            onClick={exportToPNG}
            className="flex items-center gap-2 px-4 py-2 w-full text-left text-sm text-slate-300 hover:bg-purple-500/20 hover:text-purple-400 transition-colors"
          >
            <FileImage size={14} />
            <span>Exportar como PNG</span>
          </button>
          <button
            onClick={exportToPDF}
            className="flex items-center gap-2 px-4 py-2 w-full text-left text-sm text-slate-300 hover:bg-purple-500/20 hover:text-purple-400 transition-colors border-t border-white/5"
          >
            <FileText size={14} />
            <span>Exportar como PDF</span>
          </button>
          {watermark && (
            <button
              onClick={() => {
                setShowMenu(false);
                requireUpgrade('export_pdf');
              }}
              className="flex items-center gap-2 px-4 py-2 w-full text-left text-[11px] text-slate-400 hover:bg-cyan-500/10 hover:text-cyan-300 transition-colors border-t border-white/5"
              title="En el plan Gratis el PNG y el PDF llevan el pie «Calculado con LiveSync Pro»"
            >
              <Lock size={12} />
              <span>Sin marca con Pro</span>
            </button>
          )}
        </div>
      )}

      {/* Overlay para cerrar menú */}
      {showMenu && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowMenu(false)}
        />
      )}
    </div>
  );
};
