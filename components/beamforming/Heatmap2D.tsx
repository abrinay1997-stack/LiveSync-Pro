import React, { useEffect, useRef } from 'react';
import { HeatmapData, BeamformingPoint } from '../../types';

interface Heatmap2DProps {
  heatmapData: HeatmapData;
  targetSPL: number;
  width: number;
  height: number;
  gratingLobes?: BeamformingPoint[];
  showGrid?: boolean;
}

/**
 * Calcula el color basado en el SPL relativo al target
 * Verde: SPL >= targetSPL
 * Amarillo: targetSPL-6dB <= SPL < targetSPL
 * Rojo: SPL < targetSPL-6dB
 */
const getSPLColor = (spl: number, targetSPL: number): string => {
  const deviation = spl - targetSPL;

  if (deviation >= 0) {
    // Verde: SPL >= targetSPL
    const intensity = Math.min(255, 120 + Math.abs(deviation) * 8);
    return `rgb(0, ${intensity}, 0)`;
  } else if (deviation >= -6) {
    // Amarillo: targetSPL-6dB <= SPL < targetSPL
    const ratio = (deviation + 6) / 6; // 0 a 1
    const r = 255;
    const g = Math.floor(200 + 55 * ratio);
    return `rgb(${r}, ${g}, 0)`;
  } else {
    // Rojo: SPL < targetSPL-6dB
    const intensity = Math.max(80, 255 + deviation * 5);
    return `rgb(${intensity}, 0, 0)`;
  }
};

export const Heatmap2D: React.FC<Heatmap2DProps> = ({
  heatmapData,
  targetSPL,
  width,
  height,
  gratingLobes = [],
  showGrid = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { splMatrix, grid } = heatmapData;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    const cellWidth = width / grid.xResolution;
    const cellHeight = height / grid.yResolution;

    // Render heatmap
    for (let ix = 0; ix < grid.xResolution; ix++) {
      for (let iy = 0; iy < grid.yResolution; iy++) {
        const spl = splMatrix[ix][iy];
        ctx.fillStyle = getSPLColor(spl, targetSPL);
        ctx.fillRect(ix * cellWidth, iy * cellHeight, cellWidth, cellHeight);
      }
    }

    // Overlay grid lines (optional)
    if (showGrid) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 0.5;

      // Vertical lines
      for (let i = 0; i <= grid.xResolution; i += 5) {
        const x = i * cellWidth;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // Horizontal lines
      for (let i = 0; i <= grid.yResolution; i += 5) {
        const y = i * cellHeight;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }

    // Draw axis labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';

    // X-axis labels (bottom)
    const xLabels = [-10, -5, 0, 5, 10];
    xLabels.forEach(label => {
      const x = ((label - grid.xMin) / (grid.xMax - grid.xMin)) * width;
      if (x >= 0 && x <= width) {
        ctx.fillText(`${label}m`, x, height - 5);
      }
    });

    // Y-axis labels (left)
    ctx.textAlign = 'right';
    const yLabels = [2, 4, 6, 8, 10, 12];
    yLabels.forEach(label => {
      const y = height - ((label - grid.yMin) / (grid.yMax - grid.yMin)) * height;
      if (y >= 0 && y <= height) {
        ctx.fillText(`${label}m`, 25, y + 3);
      }
    });

  }, [heatmapData, targetSPL, width, height, showGrid]);

  return (
    <div className="relative" style={{ width, height }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="rounded-lg border border-white/10"
      />
    </div>
  );
};
