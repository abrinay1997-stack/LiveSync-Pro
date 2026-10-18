import React, { useEffect, useRef } from 'react';
import { HeatmapData } from '../../types';

interface PhaseCoherenceMapProps {
  heatmapData: HeatmapData;
  width: number;
  height: number;
}

/**
 * B2: Mapa de Coherencia de Fase
 *
 * Visualiza la coherencia de fase en cada punto del venue.
 * - Verde: Alta coherencia (suma constructiva)
 * - Amarillo: Coherencia media
 * - Rojo: Baja coherencia (cancelación/comb filtering)
 *
 * La coherencia se calcula a partir de la variación de fase entre
 * los contribuidores en cada punto.
 */
export const PhaseCoherenceMap: React.FC<PhaseCoherenceMapProps> = ({
  heatmapData,
  width,
  height
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { points, grid } = heatmapData;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Crear ImageData para renderizado pixel-perfect
    const imageData = ctx.createImageData(width, height);
    const data = imageData.data;

    // Calcular coherencia para cada punto
    // La coherencia se basa en qué tan "alineadas" están las fases de los contribuidores
    const coherenceMatrix: number[][] = [];

    for (let iz = 0; iz < grid.xResolution; iz++) {
      const row: number[] = [];
      for (let ix = 0; ix < grid.yResolution; ix++) {
        const pointIndex = iz * grid.yResolution + ix;
        const point = points[pointIndex];

        // Precalculada en el motor al enviar el resultado (physicsTasks.ts: compactForTransfer).
        if (point && typeof point.phaseCoherence === 'number') {
          row.push(point.phaseCoherence);
          continue;
        }

        if (!point || !point.contributors || point.contributors.length === 0) {
          row.push(0.5); // Sin datos = coherencia media
          continue;
        }

        // Calcular coherencia como la magnitud del vector suma normalizado
        // Coherencia = |Σe^(jφ)| / N
        // 1.0 = todas las fases alineadas (coherencia perfecta)
        // 0.0 = fases distribuidas uniformemente (cancelación total)

        let realSum = 0;
        let imagSum = 0;
        const phases = point.contributors.map(c => c.phase * Math.PI / 180);

        phases.forEach(phase => {
          realSum += Math.cos(phase);
          imagSum += Math.sin(phase);
        });

        const vectorMagnitude = Math.sqrt(realSum * realSum + imagSum * imagSum);
        const coherence = vectorMagnitude / point.contributors.length;

        row.push(coherence);
      }
      coherenceMatrix.push(row);
    }

    // Renderizar con interpolación bilineal
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        // Mapear pixel a coordenadas del grid
        const fx = (px / width) * (grid.xResolution - 1);
        const fy = (py / height) * (grid.yResolution - 1);

        const ix0 = Math.floor(fx);
        const ix1 = Math.min(ix0 + 1, grid.xResolution - 1);
        const iy0 = Math.floor(fy);
        const iy1 = Math.min(iy0 + 1, grid.yResolution - 1);

        const tx = fx - ix0;
        const ty = fy - iy0;

        // Interpolación bilineal de coherencia
        const c00 = coherenceMatrix[ix0]?.[iy0] ?? 0.5;
        const c10 = coherenceMatrix[ix1]?.[iy0] ?? 0.5;
        const c01 = coherenceMatrix[ix0]?.[iy1] ?? 0.5;
        const c11 = coherenceMatrix[ix1]?.[iy1] ?? 0.5;

        const cTop = c00 * (1 - tx) + c10 * tx;
        const cBot = c01 * (1 - tx) + c11 * tx;
        const coherence = cTop * (1 - ty) + cBot * ty;

        // Mapear coherencia a color
        // 1.0 (verde) -> 0.5 (amarillo) -> 0.0 (rojo)
        let r: number, g: number, b: number;

        if (coherence > 0.7) {
          // Alta coherencia: Verde
          const t = (coherence - 0.7) / 0.3;
          r = Math.round(34 * (1 - t));
          g = Math.round(197 + (58 * t));
          b = Math.round(94 * (1 - t));
        } else if (coherence > 0.4) {
          // Media coherencia: Amarillo
          const t = (coherence - 0.4) / 0.3;
          r = Math.round(234 + (21 * (1 - t)));
          g = Math.round(179 + (18 * t));
          b = Math.round(8 + (86 * t));
        } else {
          // Baja coherencia: Rojo
          const t = coherence / 0.4;
          r = Math.round(239 - (5 * t));
          g = Math.round(68 + (111 * t));
          b = Math.round(68 - (60 * t));
        }

        const idx = (py * width + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 200; // Semi-transparente
      }
    }

    ctx.putImageData(imageData, 0, 0);

    // Leyenda
    const legendWidth = 120;
    const legendHeight = 20;
    const legendX = width - legendWidth - 10;
    const legendY = 10;

    // Fondo de leyenda
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(legendX - 5, legendY - 5, legendWidth + 10, legendHeight + 35);

    // Gradiente de leyenda
    const gradient = ctx.createLinearGradient(legendX, 0, legendX + legendWidth, 0);
    gradient.addColorStop(0, 'rgb(239, 68, 68)');
    gradient.addColorStop(0.5, 'rgb(234, 179, 8)');
    gradient.addColorStop(1, 'rgb(34, 197, 94)');

    ctx.fillStyle = gradient;
    ctx.fillRect(legendX, legendY, legendWidth, legendHeight);

    // Labels
    ctx.fillStyle = '#ffffff';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('Baja', legendX, legendY + legendHeight + 12);
    ctx.textAlign = 'center';
    ctx.fillText('Media', legendX + legendWidth / 2, legendY + legendHeight + 12);
    ctx.textAlign = 'right';
    ctx.fillText('Alta', legendX + legendWidth, legendY + legendHeight + 12);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('Coherencia de Fase', legendX + legendWidth / 2, legendY + legendHeight + 24);

  }, [heatmapData, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="rounded-lg border border-white/10"
    />
  );
};
