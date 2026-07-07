/**
 * LOW FREQUENCY HEATMAP CALCULATOR
 *
 * Generador de heatmaps específico para análisis de subwoofers.
 * Diferencias clave vs el heatmap de HF:
 *
 * 1. Resolución adaptativa basada en longitud de onda
 *    - A 40Hz, λ ≈ 8.6m, necesitamos resolución de ~2m
 *    - A 200Hz, λ ≈ 1.7m, necesitamos resolución de ~0.4m
 *
 * 2. Incluye análisis de rechazo trasero para arrays direccionales
 *
 * 3. Calcula Power Alley (eje central) que es crítico para subs
 */

import {
  LFGrid,
  LFHeatmapData,
  SubwooferElement,
  SubArrayConfiguration,
  Position3D
} from './types';
import { calculateTotalSubwooferPressure } from './subwooferPhysics';

// ============================================================================
// CONSTANTS
// ============================================================================

const SPEED_OF_SOUND = 343;

/** Frecuencias estándar para análisis LF */
export const LF_ANALYSIS_FREQUENCIES = [31.5, 40, 50, 63, 80, 100, 125, 160, 200];

// ============================================================================
// GRID GENERATION
// ============================================================================

/**
 * Genera un grid adaptativo para análisis de baja frecuencia
 *
 * La resolución se adapta a la longitud de onda para capturar
 * correctamente los patrones espaciales.
 *
 * @param xMin - Límite X mínimo (metros)
 * @param xMax - Límite X máximo (metros)
 * @param yMin - Límite Y mínimo (metros)
 * @param yMax - Límite Y máximo (metros)
 * @param frequency - Frecuencia de análisis (Hz)
 * @param listenerHeight - Altura del oyente (metros)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @param pointsPerWavelength - Puntos por longitud de onda (default: 4)
 */
export const generateLFGrid = (
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  frequency: number,
  listenerHeight: number = 1.2,
  speedOfSound: number = SPEED_OF_SOUND,
  pointsPerWavelength: number = 4
): LFGrid => {
  const wavelength = speedOfSound / frequency;

  // Resolución basada en longitud de onda
  // Mínimo λ/4 para capturar patrones, pero no menos de 0.5m para eficiencia
  const resolution = Math.max(0.5, wavelength / pointsPerWavelength);

  // Calcular número de puntos
  const xRange = xMax - xMin;
  const yRange = yMax - yMin;

  const xPoints = Math.ceil(xRange / resolution) + 1;
  const yPoints = Math.ceil(yRange / resolution) + 1;

  // Limitar para evitar cálculos excesivos
  const maxPoints = 100;
  const actualXPoints = Math.min(xPoints, maxPoints);
  const actualYPoints = Math.min(yPoints, maxPoints);

  // Recalcular resolución si se limitó
  const actualResolution = Math.max(
    xRange / (actualXPoints - 1),
    yRange / (actualYPoints - 1)
  );

  return {
    xMin,
    xMax,
    yMin,
    yMax,
    resolution: actualResolution,
    xPoints: actualXPoints,
    yPoints: actualYPoints,
    listenerHeight
  };
};

/**
 * Genera grid automático basado en la configuración del venue
 */
export const generateAutoLFGrid = (
  venueDepth: number,
  venueWidth: number,
  stageDepth: number,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): LFGrid => {
  const xMin = -venueWidth / 2;
  const xMax = venueWidth / 2;
  // El grid DEBE extenderse detrás del escenario (y < 0) para poder medir
  // el rechazo trasero de arrays direccionales. Antes arrancaba en el borde
  // del escenario y la "zona trasera" quedaba fuera del grid: la métrica
  // de rejection comparaba contra la primera fila del público.
  const rearExtent = Math.max(8, venueDepth * 0.25, stageDepth);
  const yMin = -rearExtent;   // Detrás del escenario (los subs están en y≈0)
  const yMax = venueDepth;    // Hasta el fondo

  return generateLFGrid(xMin, xMax, yMin, yMax, frequency, 1.2, speedOfSound);
};

// ============================================================================
// HEATMAP CALCULATION
// ============================================================================

/**
 * Calcula un heatmap de baja frecuencia completo
 *
 * @param elements - Elementos de subwoofer (con configuración aplicada)
 * @param grid - Configuración del grid
 * @param frequency - Frecuencia de análisis (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateLFHeatmap = (
  elements: SubwooferElement[],
  grid: LFGrid,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): LFHeatmapData => {
  // Inicializar matrices de datos
  const splData: number[][] = [];
  const phaseData: number[][] = [];

  // Tracking para estadísticas
  let minSPL = Infinity;
  let maxSPL = -Infinity;
  let totalSPL = 0;       // suma de dB (para la media aritmética usada en stdDev)
  let powerSum = 0;       // suma de potencia (para el promedio ENERGÉTICO, C4)
  let splSquaredSum = 0;
  let pointCount = 0;

  // Zonas para análisis front/rear (los subs están en y ≈ 0):
  // - Trasera: detrás del escenario (y ≤ −2 m), donde importa el rechazo
  // - Frontal: zona de audiencia cercana (2 m hasta el 35% del fondo)
  // Requiere que el grid se extienda a y < 0 (generateAutoLFGrid lo hace).
  const rearZoneYMin = grid.yMin;
  const rearZoneYMax = -2;
  const frontZoneYMin = 2;
  const frontZoneYMax = Math.max(5, grid.yMax * 0.35);

  let frontSPLSum = 0;
  let frontCount = 0;
  let rearSPLSum = 0;
  let rearCount = 0;

  // Power Alley tracking (eje central)
  const powerAlleyPositions: number[] = [];
  const powerAlleySPL: number[] = [];
  const centerX = (grid.xMin + grid.xMax) / 2;
  const centerTolerance = grid.resolution * 1.5; // ~1.5 celdas de tolerancia

  // Calcular SPL para cada punto del grid
  for (let yi = 0; yi < grid.yPoints; yi++) {
    const row: number[] = [];
    const phaseRow: number[] = [];

    const y = grid.yMin + yi * grid.resolution;

    for (let xi = 0; xi < grid.xPoints; xi++) {
      const x = grid.xMin + xi * grid.resolution;

      const observerPoint: Position3D = {
        x,
        y,
        z: grid.listenerHeight
      };

      // Calcular presión total
      const result = calculateTotalSubwooferPressure(
        elements,
        observerPoint,
        frequency,
        speedOfSound
      );

      row.push(result.spl);
      phaseRow.push(result.phase);

      // Actualizar estadísticas
      if (result.spl > -Infinity && result.spl < Infinity) {
        minSPL = Math.min(minSPL, result.spl);
        maxSPL = Math.max(maxSPL, result.spl);
        totalSPL += result.spl;
        powerSum += Math.pow(10, result.spl / 10);
        splSquaredSum += result.spl * result.spl;
        pointCount++;

        // Zona frontal
        if (y >= frontZoneYMin && y <= frontZoneYMax) {
          frontSPLSum += result.spl;
          frontCount++;
        }

        // Zona trasera (detrás del escenario)
        if (y >= rearZoneYMin && y <= rearZoneYMax) {
          rearSPLSum += result.spl;
          rearCount++;
        }

        // Power Alley
        if (Math.abs(x - centerX) <= centerTolerance) {
          powerAlleyPositions.push(y);
          powerAlleySPL.push(result.spl);
        }
      }
    }

    splData.push(row);
    phaseData.push(phaseRow);
  }

  // Calcular estadísticas finales
  // avgSPL: promedio ENERGÉTICO (C4). stdDev: dispersión de los dB alrededor
  // de su media aritmética (métrica de uniformidad, dominio dB).
  const avgSPL = pointCount > 0 ? 10 * Math.log10(powerSum / pointCount) : 0;
  const dbMean = pointCount > 0 ? totalSPL / pointCount : 0;
  const variance = pointCount > 0
    ? (splSquaredSum / pointCount) - (dbMean * dbMean)
    : 0;
  const stdDev = Math.sqrt(Math.max(0, variance));

  // Cobertura -6dB
  const threshold6dB = maxSPL - 6;
  let coveredPoints = 0;
  for (const row of splData) {
    for (const spl of row) {
      if (spl >= threshold6dB) coveredPoints++;
    }
  }
  const coverage6dB = pointCount > 0 ? (coveredPoints / pointCount) * 100 : 0;

  // Promedios zonales
  const frontAvgSPL = frontCount > 0 ? frontSPLSum / frontCount : avgSPL;
  const rearAvgSPL = rearCount > 0 ? rearSPLSum / rearCount : avgSPL;
  const rejection = frontAvgSPL - rearAvgSPL;

  // Power Alley stats
  const powerAlleyPeakSPL = powerAlleySPL.length > 0
    ? Math.max(...powerAlleySPL)
    : avgSPL;
  const powerAlleyPeakIndex = powerAlleySPL.indexOf(powerAlleyPeakSPL);
  const powerAlleyPeakDistance = powerAlleyPeakIndex >= 0
    ? powerAlleyPositions[powerAlleyPeakIndex]
    : (grid.yMin + grid.yMax) / 2;

  return {
    frequency,
    grid,
    splData,
    phaseData,
    stats: {
      minSPL: Math.round(minSPL * 10) / 10,
      maxSPL: Math.round(maxSPL * 10) / 10,
      avgSPL: Math.round(avgSPL * 10) / 10,
      stdDev: Math.round(stdDev * 10) / 10,
      coverage6dB: Math.round(coverage6dB),
      frontAvgSPL: Math.round(frontAvgSPL * 10) / 10,
      rearAvgSPL: Math.round(rearAvgSPL * 10) / 10,
      rejection: Math.round(rejection * 10) / 10
    },
    powerAlley: {
      positions: powerAlleyPositions,
      splValues: powerAlleySPL,
      peakSPL: Math.round(powerAlleyPeakSPL * 10) / 10,
      peakDistance: Math.round(powerAlleyPeakDistance * 10) / 10
    }
  };
};

/**
 * Calcula mapa de rechazo trasero (rear rejection map)
 *
 * Útil para visualizar la efectividad del array direccional
 * en reducir el sonido hacia el escenario.
 */
export const calculateRearRejectionMap = (
  heatmapWithArray: LFHeatmapData,
  heatmapOmni: LFHeatmapData
): number[][] => {
  const rejectionMap: number[][] = [];

  for (let yi = 0; yi < heatmapWithArray.grid.yPoints; yi++) {
    const row: number[] = [];
    for (let xi = 0; xi < heatmapWithArray.grid.xPoints; xi++) {
      const splWithArray = heatmapWithArray.splData[yi][xi];
      const splOmni = heatmapOmni.splData[yi][xi];
      const rejection = splOmni - splWithArray;
      row.push(rejection);
    }
    rejectionMap.push(row);
  }

  return rejectionMap;
};

// ============================================================================
// MULTI-FREQUENCY ANALYSIS
// ============================================================================

/**
 * Calcula heatmaps para todas las frecuencias de análisis LF
 *
 * @param elements - Elementos de subwoofer configurados
 * @param config - Configuración del array (para aplicar delays/polaridades)
 * @param baseGrid - Grid base (se adaptará por frecuencia)
 * @param frequencies - Frecuencias a analizar
 * @param speedOfSound - Velocidad del sonido
 */
export const calculateAllLFHeatmaps = (
  elements: SubwooferElement[],
  config: SubArrayConfiguration,
  baseGrid: LFGrid,
  frequencies: number[] = LF_ANALYSIS_FREQUENCIES,
  speedOfSound: number = SPEED_OF_SOUND
): LFHeatmapData[] => {
  // Aplicar configuración del array a los elementos
  const configuredElements = applyArrayConfiguration(elements, config);

  return frequencies.map(freq => {
    // Generar grid adaptado a esta frecuencia
    const grid = generateLFGrid(
      baseGrid.xMin,
      baseGrid.xMax,
      baseGrid.yMin,
      baseGrid.yMax,
      freq,
      baseGrid.listenerHeight,
      speedOfSound
    );

    return calculateLFHeatmap(configuredElements, grid, freq, speedOfSound);
  });
};

/**
 * Aplica la configuración del array (delays, polaridades, ganancias)
 * a los elementos de subwoofer
 */
const applyArrayConfiguration = (
  elements: SubwooferElement[],
  config: SubArrayConfiguration
): SubwooferElement[] => {
  return elements.map(element => {
    const configIndex = config.delayMatrix.elementIds.indexOf(element.id);

    if (configIndex === -1) {
      return element;
    }

    return {
      ...element,
      delay: element.delay + (config.delayMatrix.delays[configIndex] || 0),
      polarity: config.delayMatrix.polarities[configIndex] || element.polarity,
      gain: element.gain + (config.delayMatrix.gains[configIndex] || 0)
    };
  });
};

// ============================================================================
// ANALYSIS UTILITIES
// ============================================================================

/**
 * Encuentra el punto de máximo SPL en el heatmap
 */
export const findPeakSPLLocation = (
  heatmap: LFHeatmapData
): { x: number; y: number; spl: number } => {
  let maxSPL = -Infinity;
  let maxX = 0;
  let maxY = 0;

  for (let yi = 0; yi < heatmap.grid.yPoints; yi++) {
    for (let xi = 0; xi < heatmap.grid.xPoints; xi++) {
      const spl = heatmap.splData[yi][xi];
      if (spl > maxSPL) {
        maxSPL = spl;
        maxX = heatmap.grid.xMin + xi * heatmap.grid.resolution;
        maxY = heatmap.grid.yMin + yi * heatmap.grid.resolution;
      }
    }
  }

  return { x: maxX, y: maxY, spl: maxSPL };
};

/**
 * Calcula el SPL en un punto específico del heatmap (interpolado)
 */
export const getSPLAtPoint = (
  heatmap: LFHeatmapData,
  x: number,
  y: number
): number => {
  // Convertir coordenadas a índices
  const xi = (x - heatmap.grid.xMin) / heatmap.grid.resolution;
  const yi = (y - heatmap.grid.yMin) / heatmap.grid.resolution;

  // Interpolación bilineal
  const x0 = Math.floor(xi);
  const x1 = Math.min(x0 + 1, heatmap.grid.xPoints - 1);
  const y0 = Math.floor(yi);
  const y1 = Math.min(y0 + 1, heatmap.grid.yPoints - 1);

  if (x0 < 0 || y0 < 0 || x0 >= heatmap.grid.xPoints || y0 >= heatmap.grid.yPoints) {
    return heatmap.stats.avgSPL;
  }

  const xFrac = xi - x0;
  const yFrac = yi - y0;

  const spl00 = heatmap.splData[y0]?.[x0] ?? heatmap.stats.avgSPL;
  const spl01 = heatmap.splData[y0]?.[x1] ?? heatmap.stats.avgSPL;
  const spl10 = heatmap.splData[y1]?.[x0] ?? heatmap.stats.avgSPL;
  const spl11 = heatmap.splData[y1]?.[x1] ?? heatmap.stats.avgSPL;

  const spl0 = spl00 * (1 - xFrac) + spl01 * xFrac;
  const spl1 = spl10 * (1 - xFrac) + spl11 * xFrac;

  return spl0 * (1 - yFrac) + spl1 * yFrac;
};

/**
 * Genera un corte transversal (slice) del heatmap
 */
export const generateHeatmapSlice = (
  heatmap: LFHeatmapData,
  sliceY: number
): { x: number; spl: number; phase: number }[] => {
  const yi = Math.round((sliceY - heatmap.grid.yMin) / heatmap.grid.resolution);

  if (yi < 0 || yi >= heatmap.grid.yPoints) {
    return [];
  }

  const slice: { x: number; spl: number; phase: number }[] = [];

  for (let xi = 0; xi < heatmap.grid.xPoints; xi++) {
    const x = heatmap.grid.xMin + xi * heatmap.grid.resolution;
    const spl = heatmap.splData[yi][xi];
    const phase = heatmap.phaseData[yi][xi];
    slice.push({ x, spl, phase });
  }

  return slice;
};
