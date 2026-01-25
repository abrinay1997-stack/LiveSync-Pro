import React, { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import { HeatmapData, BeamformingPoint } from '../../types';

interface Heatmap2DProps {
  heatmapData: HeatmapData;
  targetSPL: number;
  width: number;
  height: number;
  gratingLobes?: BeamformingPoint[];
  showGrid?: boolean;
  colorMode?: 'smooth' | 'isobars'; // NEW: modo de renderizado
}

// ========================================================================
// SISTEMA DE COLORES PROFESIONAL (Estilo EASE Focus / Meyer MAPP)
// ========================================================================

interface ColorStop {
  val: number; // 0.0 a 1.0
  color: { r: number; g: number; b: number; a: number };
}

/**
 * Tabla de color stops basada en psicoacústica
 * Diseñada para rango dinámico de 30dB (ej: 85dB a 115dB)
 *
 * Blanco = Clipping/Peligro (>115dB)
 * Rojo = Peak (112dB)
 * Naranja = Hot Zone (109dB)
 * Amarillo = Target High (106dB)
 * Verde Lima = Sweet Spot (103dB)
 * Verde Medio = Cobertura Estándar (100dB)
 * Cian = Caída Suave (97dB)
 * Azul = Zona Fría (94dB)
 * Azul Marino = Pérdida Inteligibilidad (91dB)
 * Negro = Sin Cobertura (<88dB)
 */
const COLOR_STOPS: ColorStop[] = [
  { val: 0.00, color: { r: 0, g: 0, b: 0, a: 0.3 } },       // Negro (Fondo)
  { val: 0.10, color: { r: 0, g: 0, b: 128, a: 1 } },       // Azul Marino
  { val: 0.20, color: { r: 0, g: 0, b: 255, a: 1 } },       // Azul
  { val: 0.35, color: { r: 0, g: 255, b: 255, a: 1 } },     // Cian
  { val: 0.50, color: { r: 0, g: 170, b: 0, a: 1 } },       // Verde Medio
  { val: 0.60, color: { r: 0, g: 255, b: 0, a: 1 } },       // Verde Lima
  { val: 0.75, color: { r: 255, g: 255, b: 0, a: 1 } },     // Amarillo
  { val: 0.85, color: { r: 255, g: 127, b: 0, a: 1 } },     // Naranja
  { val: 0.95, color: { r: 255, g: 0, b: 0, a: 1 } },       // Rojo
  { val: 1.00, color: { r: 255, g: 255, b: 255, a: 1 } }    // Blanco
];

/**
 * Obtiene el color interpolado para un valor de SPL
 * Usa interpolación lineal (lerp) entre color stops
 *
 * @param currentSPL - SPL calculado en el punto
 * @param minSPL - SPL mínimo del rango dinámico
 * @param maxSPL - SPL máximo del rango dinámico
 * @param mode - 'smooth' para degradado suave, 'isobars' para bandas de 3dB
 */
const getHeatmapColor = (
  currentSPL: number,
  minSPL: number,
  maxSPL: number,
  mode: 'smooth' | 'isobars' = 'smooth'
): string => {
  // 1. Normalizar el valor entre 0 y 1
  let t = (currentSPL - minSPL) / (maxSPL - minSPL);

  // Clamping para seguridad
  t = Math.max(0, Math.min(1, t));

  // 2. Modo Isobars: Redondear a bandas de 3dB
  if (mode === 'isobars') {
    const rangeDB = maxSPL - minSPL;
    const splRelative = t * rangeDB; // dB relativo al mínimo
    const bandWidth = 3; // Bandas de 3dB
    const roundedSPL = Math.round(splRelative / bandWidth) * bandWidth;
    t = roundedSPL / rangeDB;
    t = Math.max(0, Math.min(1, t));
  }

  // 3. Encontrar entre qué dos color stops estamos
  let lowStop = COLOR_STOPS[0];
  let highStop = COLOR_STOPS[COLOR_STOPS.length - 1];

  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    if (t >= COLOR_STOPS[i].val && t <= COLOR_STOPS[i + 1].val) {
      lowStop = COLOR_STOPS[i];
      highStop = COLOR_STOPS[i + 1];
      break;
    }
  }

  // 4. Calcular la mezcla local entre esos dos colores
  const rangeT = (t - lowStop.val) / (highStop.val - lowStop.val);

  // 5. Interpolación RGB (Lerp)
  const r = Math.round(lowStop.color.r + (highStop.color.r - lowStop.color.r) * rangeT);
  const g = Math.round(lowStop.color.g + (highStop.color.g - lowStop.color.g) * rangeT);
  const b = Math.round(lowStop.color.b + (highStop.color.b - lowStop.color.b) * rangeT);
  const a = lowStop.color.a + (highStop.color.a - lowStop.color.a) * rangeT;

  return `rgba(${r},${g},${b},${a})`;
};

export const Heatmap2D = forwardRef<HTMLCanvasElement, Heatmap2DProps>(({
  heatmapData,
  targetSPL,
  width,
  height,
  gratingLobes = [],
  showGrid = false,
  colorMode = 'smooth' // Default: degradado suave
}, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Exponer el canvas ref al padre para exportar (B4)
  useImperativeHandle(ref, () => canvasRef.current as HTMLCanvasElement);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { splMatrix, grid, minSPL, maxSPL } = heatmapData;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // ========================================================================
    // CALCULAR RANGO DINÁMICO (30dB recomendado para Live Sound)
    // ========================================================================
    // Centrado en targetSPL ± 15dB para mejor visualización
    const dynamicRange = 30; // dB
    const minSPLRange = targetSPL - 15;
    const maxSPLRange = targetSPL + 15;

    // Usar el rango dinámico calculado o los valores reales si son más extremos
    const effectiveMinSPL = Math.min(minSPLRange, minSPL);
    const effectiveMaxSPL = Math.max(maxSPLRange, maxSPL);

    // ========================================================================
    // RENDERIZADO CON INTERPOLACIÓN BILINEAL (Suavizado profesional)
    // ========================================================================
    // Usar ImageData para renderizado pixel-perfect con interpolación
    const imageData = ctx.createImageData(width, height);
    const data = imageData.data;

    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        // Mapear pixel a coordenadas del grid (float)
        const fx = (px / width) * (grid.xResolution - 1);
        const fy = (py / height) * (grid.yResolution - 1);

        // Índices de los 4 puntos vecinos
        const ix0 = Math.floor(fx);
        const ix1 = Math.min(ix0 + 1, grid.xResolution - 1);
        const iy0 = Math.floor(fy);
        const iy1 = Math.min(iy0 + 1, grid.yResolution - 1);

        // Factores de interpolación
        const tx = fx - ix0;
        const ty = fy - iy0;

        // Obtener SPL de los 4 puntos vecinos
        const spl00 = splMatrix[ix0][iy0];
        const spl10 = splMatrix[ix1][iy0];
        const spl01 = splMatrix[ix0][iy1];
        const spl11 = splMatrix[ix1][iy1];

        // Interpolación bilineal
        const splTop = spl00 * (1 - tx) + spl10 * tx;
        const splBot = spl01 * (1 - tx) + spl11 * tx;
        const splInterpolated = splTop * (1 - ty) + splBot * ty;

        // Obtener color interpolado
        const color = getHeatmapColor(splInterpolated, effectiveMinSPL, effectiveMaxSPL, colorMode);

        // Parsear rgba
        const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (match) {
          const r = parseInt(match[1]);
          const g = parseInt(match[2]);
          const b = parseInt(match[3]);
          const a = match[4] ? parseFloat(match[4]) : 1;

          const idx = (py * width + px) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = Math.round(a * 255);
        }
      }
    }

    // Dibujar ImageData al canvas
    ctx.putImageData(imageData, 0, 0);

    // Overlay grid lines (optional)
    if (showGrid) {
      const cellWidth = width / grid.xResolution;
      const cellHeight = height / grid.yResolution;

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

    // Draw axis labels (HORIZONTAL PLANE VIEW)
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';

    // X-axis labels (bottom) = DISTANCIA (Z)
    // Generate labels dynamically based on grid.zMin and grid.zMax
    const zRange = grid.zMax - grid.zMin;
    const zStep = Math.ceil(zRange / 5 / 10) * 10; // Round to nearest 10m
    const zLabels = [];
    for (let z = Math.ceil(grid.zMin / 10) * 10; z <= grid.zMax; z += zStep) {
      zLabels.push(z);
    }
    zLabels.forEach(label => {
      const x = ((label - grid.zMin) / (grid.zMax - grid.zMin)) * width;
      if (x >= 0 && x <= width) {
        ctx.fillText(`${label}m`, x, height - 5);
      }
    });

    // Y-axis labels (left) = ANCHO (X)
    // Generate labels dynamically based on grid.xMin and grid.xMax
    ctx.textAlign = 'right';
    const xRange = grid.xMax - grid.xMin;
    const xStep = Math.ceil(xRange / 4 / 5) * 5; // Round to nearest 5m
    const xLabels = [];
    for (let x = Math.ceil(grid.xMin / 5) * 5; x <= grid.xMax; x += xStep) {
      xLabels.push(x);
    }
    xLabels.forEach(label => {
      const y = height - ((label - grid.xMin) / (grid.xMax - grid.xMin)) * height;
      if (y >= 0 && y <= height) {
        ctx.fillText(`${label}m`, 25, y + 3);
      }
    });

  }, [heatmapData, targetSPL, width, height, showGrid, colorMode]);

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
});

// Display name for debugging
Heatmap2D.displayName = 'Heatmap2D';
