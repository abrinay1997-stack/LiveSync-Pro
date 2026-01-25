import React, { useEffect, useRef } from 'react';
import { HeatmapData } from '../../types';

interface VerticalSliceViewProps {
  heatmapData: HeatmapData;
  targetSPL: number;
  slicePosition: number; // Posición X donde tomar el corte (0-1 normalizado)
  width: number;
  height: number;
}

/**
 * B1: Vista de Corte Vertical
 *
 * Muestra un gráfico de línea del SPL a lo largo de una sección vertical
 * (distancia vs SPL) a una posición X específica del venue.
 */
export const VerticalSliceView: React.FC<VerticalSliceViewProps> = ({
  heatmapData,
  targetSPL,
  slicePosition,
  width,
  height
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { splMatrix, grid } = heatmapData;

    // Clear canvas
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(0, 0, width, height);

    // Márgenes para ejes
    const marginLeft = 50;
    const marginRight = 20;
    const marginTop = 20;
    const marginBottom = 40;
    const chartWidth = width - marginLeft - marginRight;
    const chartHeight = height - marginTop - marginBottom;

    // Calcular índice Y para el corte (posición X en el venue)
    const yIndex = Math.floor(slicePosition * (grid.yResolution - 1));
    const actualXPosition = grid.xMin + slicePosition * (grid.xMax - grid.xMin);

    // Obtener datos del corte
    const sliceData: { distance: number; spl: number }[] = [];
    for (let i = 0; i < grid.xResolution; i++) {
      const distance = grid.zMin + (i / (grid.xResolution - 1)) * (grid.zMax - grid.zMin);
      const spl = splMatrix[i][yIndex];
      sliceData.push({ distance, spl });
    }

    // Rango de SPL (30dB dinámico centrado en target)
    const minSPLRange = targetSPL - 15;
    const maxSPLRange = targetSPL + 15;

    // Dibujar área de fondo (zona de cobertura)
    ctx.fillStyle = 'rgba(34, 197, 94, 0.1)';
    const coverageTop = marginTop + ((maxSPLRange - (targetSPL + 6)) / 30) * chartHeight;
    const coverageBottom = marginTop + ((maxSPLRange - (targetSPL - 6)) / 30) * chartHeight;
    ctx.fillRect(marginLeft, coverageTop, chartWidth, coverageBottom - coverageTop);

    // Línea de target SPL
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.8)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    const targetY = marginTop + ((maxSPLRange - targetSPL) / 30) * chartHeight;
    ctx.beginPath();
    ctx.moveTo(marginLeft, targetY);
    ctx.lineTo(marginLeft + chartWidth, targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Líneas de -6dB
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.5)';
    const minus6dBY = marginTop + ((maxSPLRange - (targetSPL - 6)) / 30) * chartHeight;
    ctx.beginPath();
    ctx.moveTo(marginLeft, minus6dBY);
    ctx.lineTo(marginLeft + chartWidth, minus6dBY);
    ctx.stroke();

    // Dibujar línea de SPL
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.beginPath();

    sliceData.forEach((point, i) => {
      const x = marginLeft + (i / (sliceData.length - 1)) * chartWidth;
      const normalizedSPL = Math.max(0, Math.min(1, (point.spl - minSPLRange) / 30));
      const y = marginTop + (1 - normalizedSPL) * chartHeight;

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();

    // Rellenar área bajo la curva
    ctx.lineTo(marginLeft + chartWidth, marginTop + chartHeight);
    ctx.lineTo(marginLeft, marginTop + chartHeight);
    ctx.closePath();
    ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
    ctx.fill();

    // Ejes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 1;

    // Eje Y (SPL)
    ctx.beginPath();
    ctx.moveTo(marginLeft, marginTop);
    ctx.lineTo(marginLeft, marginTop + chartHeight);
    ctx.stroke();

    // Eje X (Distancia)
    ctx.beginPath();
    ctx.moveTo(marginLeft, marginTop + chartHeight);
    ctx.lineTo(marginLeft + chartWidth, marginTop + chartHeight);
    ctx.stroke();

    // Labels eje Y (SPL)
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';

    for (let spl = minSPLRange; spl <= maxSPLRange; spl += 6) {
      const y = marginTop + ((maxSPLRange - spl) / 30) * chartHeight;
      ctx.fillText(`${spl}`, marginLeft - 5, y + 3);

      // Grid line
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.beginPath();
      ctx.moveTo(marginLeft, y);
      ctx.lineTo(marginLeft + chartWidth, y);
      ctx.stroke();
    }

    // Labels eje X (Distancia)
    ctx.textAlign = 'center';
    const distanceStep = Math.ceil((grid.zMax - grid.zMin) / 5 / 10) * 10;
    for (let d = Math.ceil(grid.zMin / 10) * 10; d <= grid.zMax; d += distanceStep) {
      const x = marginLeft + ((d - grid.zMin) / (grid.zMax - grid.zMin)) * chartWidth;
      ctx.fillText(`${d}m`, x, marginTop + chartHeight + 15);
    }

    // Título
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Corte Vertical @ X=${actualXPosition.toFixed(1)}m`, marginLeft, marginTop - 5);

    // Leyenda
    ctx.font = '9px monospace';
    ctx.fillStyle = '#22c55e';
    ctx.fillText(`Target: ${targetSPL}dB`, width - 100, marginTop + 12);
    ctx.fillStyle = '#eab308';
    ctx.fillText(`-6dB: ${targetSPL - 6}dB`, width - 100, marginTop + 24);

  }, [heatmapData, targetSPL, slicePosition, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="rounded-lg border border-white/10"
    />
  );
};
