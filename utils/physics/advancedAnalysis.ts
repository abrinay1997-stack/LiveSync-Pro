/**
 * ADVANCED ANALYSIS MODULE
 *
 * D1: STI (Speech Transmission Index) Map
 * D2: Temporal Variation Analysis (Comb Filtering Detection)
 * D3: Auto-Optimization of Delays and Levels
 */

import { ArrayElement, BeamformingPoint, BeamformingGrid, HeatmapData } from '../../types';
import { calculateComplexPressureAtPoint, calculateHeatmap } from './coupling';
import { calculateTowerDelayMs } from './delays';
import { calculateSTI } from './acoustics';

// ============================================================================
// D1: STI (SPEECH TRANSMISSION INDEX) MAP
// ============================================================================

// Las bandas de octava y los pesos MTF ahora viven en acoustics.ts (calculateSTI),
// que implementa el método IEC 60268-16 completo. Antes se declaraban aquí y
// nunca se usaban.

/**
 * STI quality categories
 */
export type STIQuality = 'Excellent' | 'Good' | 'Fair' | 'Poor' | 'Bad';

export const getSTIQuality = (sti: number): STIQuality => {
  if (sti >= 0.75) return 'Excellent';
  if (sti >= 0.60) return 'Good';
  if (sti >= 0.45) return 'Fair';
  if (sti >= 0.30) return 'Poor';
  return 'Bad';
};

/**
 * Calcula el STI estimado en un punto basado en la relación señal-ruido
 * y la reverberación estimada.
 *
 * Simplificación: Usa SNR como indicador principal
 *
 * @param signalSPL - SPL de la señal directa
 * @param noiseSPL - SPL del ruido de fondo (típico 35-45dB)
 * @param rt60 - Tiempo de reverberación (segundos)
 * @returns STI estimado (0-1)
 */
export const calculateEstimatedSTI = (
  signalSPL: number,
  noiseSPL: number = 40,
  rt60: number = 1.0
): number => {
  // Delega en el STI real (IEC 60268-16, método MTF completo de acoustics.ts).
  // La versión anterior usaba una MTF de una sola frecuencia de modulación y
  // una conversión log10 ad-hoc que no correspondía al estándar, y además
  // declaraba pesos de banda (MTF_WEIGHTS) que nunca usaba.
  const snr = signalSPL - noiseSPL;
  return calculateSTI(rt60, snr);
};

/**
 * Genera un mapa de STI para el venue
 */
export const calculateSTIMap = (
  heatmapData: HeatmapData,
  noiseSPL: number = 40,
  rt60: number = 1.0
): { stiMatrix: number[][]; minSTI: number; maxSTI: number; avgSTI: number } => {
  const { splMatrix, grid } = heatmapData;
  const stiMatrix: number[][] = [];

  let minSTI = Infinity;
  let maxSTI = -Infinity;
  let sumSTI = 0;
  let count = 0;

  for (let iz = 0; iz < grid.xResolution; iz++) {
    const row: number[] = [];
    for (let ix = 0; ix < grid.yResolution; ix++) {
      const signalSPL = splMatrix[iz][ix];
      const sti = calculateEstimatedSTI(signalSPL, noiseSPL, rt60);

      row.push(sti);
      minSTI = Math.min(minSTI, sti);
      maxSTI = Math.max(maxSTI, sti);
      sumSTI += sti;
      count++;
    }
    stiMatrix.push(row);
  }

  return {
    stiMatrix,
    minSTI,
    maxSTI,
    avgSTI: sumSTI / count
  };
};

// ============================================================================
// D2: TEMPORAL VARIATION ANALYSIS (COMB FILTERING)
// ============================================================================

export interface CombFilteringResult {
  severity: 'none' | 'minor' | 'moderate' | 'severe';
  peakCancellationDB: number;
  affectedFrequencies: number[];
  recommendation: string;
}

/**
 * Analiza el riesgo de comb filtering en un punto basado en
 * las diferencias de tiempo de llegada entre elementos.
 *
 * Comb filtering ocurre cuando hay múltiples fuentes con delays
 * que causan interferencia destructiva a ciertas frecuencias.
 *
 * @param contributors - Contribuciones de cada elemento
 * @param frequency - Frecuencia de análisis
 * @param speedOfSound - Velocidad del sonido
 * @returns Análisis de comb filtering
 */
export const analyzeCombFiltering = (
  contributors: Array<{ elementIndex: number; phase: number; distance: number; pressure: number }>,
  frequency: number,
  speedOfSound: number = 343
): CombFilteringResult => {
  if (contributors.length < 2) {
    return {
      severity: 'none',
      peakCancellationDB: 0,
      affectedFrequencies: [],
      recommendation: 'Single source - no comb filtering risk'
    };
  }

  // Encontrar el rango de diferencias de distancia
  const distances = contributors.map(c => c.distance);
  const minDist = Math.min(...distances);
  const maxDist = Math.max(...distances);
  const pathDifference = maxDist - minDist;

  if (pathDifference < 0.1) {
    return {
      severity: 'none',
      peakCancellationDB: 0,
      affectedFrequencies: [],
      recommendation: 'Sources are time-aligned'
    };
  }

  // Calcular frecuencias de cancelación
  // Cancelación cuando pathDiff = (n + 0.5) × λ
  const affectedFrequencies: number[] = [];
  const wavelength = speedOfSound / frequency;

  for (let n = 0; n < 10; n++) {
    const cancelFreq = (speedOfSound * (n + 0.5)) / pathDifference;
    if (cancelFreq >= 100 && cancelFreq <= 16000) {
      affectedFrequencies.push(Math.round(cancelFreq));
    }
  }

  // Estimar cancelación máxima basada en diferencia de presiones
  const pressures = contributors.map(c => c.pressure);
  const maxPressure = Math.max(...pressures);
  const minPressure = Math.min(...pressures);
  const pressureRatio = minPressure / maxPressure;

  // Cancelación máxima teórica cuando las fuentes tienen igual nivel
  // y están 180° desfasadas
  let peakCancellationDB = 0;
  if (pressureRatio > 0.5) {
    // Fuentes de nivel similar: riesgo alto de cancelación
    peakCancellationDB = 20 * Math.log10(1 - pressureRatio);
  }

  // Determinar severidad
  let severity: CombFilteringResult['severity'] = 'none';
  let recommendation = '';

  if (peakCancellationDB < -12 && affectedFrequencies.length > 3) {
    severity = 'severe';
    recommendation = 'CRÍTICO: Alto riesgo de comb filtering. Ajustar delays o usar procesamiento de coherencia.';
  } else if (peakCancellationDB < -6 && affectedFrequencies.length > 2) {
    severity = 'moderate';
    recommendation = 'Riesgo moderado de comb filtering. Considerar ajustar delays de torres.';
  } else if (peakCancellationDB < -3 && affectedFrequencies.length > 0) {
    severity = 'minor';
    recommendation = 'Comb filtering menor. Generalmente aceptable para refuerzo de PA.';
  } else {
    recommendation = 'Bajo riesgo de comb filtering.';
  }

  return {
    severity,
    peakCancellationDB,
    affectedFrequencies,
    recommendation
  };
};

// ============================================================================
// D3: AUTO-OPTIMIZATION OF DELAYS AND LEVELS
// ============================================================================

export interface OptimizationResult {
  optimizedElements: ArrayElement[];
  improvement: {
    coverageBefore: number;
    coverageAfter: number;
    variationBefore: number;
    variationAfter: number;
  };
  changes: Array<{
    elementIndex: number;
    delayChange: number;
    gainChange: number;
    reason: string;
  }>;
}

/**
 * Optimiza automáticamente los delays y niveles de los elementos
 * para maximizar la cobertura y minimizar la variación de SPL.
 *
 * Algoritmo:
 * 1. Identificar zonas de baja cobertura
 * 2. Ajustar delays para mejorar suma constructiva
 * 3. Ajustar niveles para uniformar cobertura
 *
 * @param elements - Elementos del array
 * @param heatmapData - Datos del heatmap actual
 * @param targetSPL - SPL objetivo
 * @param speedOfSound - Velocidad del sonido
 * @returns Elementos optimizados y métricas de mejora
 */
export const autoOptimize = (
  elements: ArrayElement[],
  heatmapData: HeatmapData,
  targetSPL: number,
  speedOfSound: number = 343,
  precedenceMs: number = 10,
  /**
   * Condiciones para recalcular el heatmap tras optimizar (deben ser las del heatmap
   * de entrada). Por defecto 20 °C, 50 % HR y nivel del mar, las condiciones del
   * proyecto de referencia.
   */
  environment: { temperature: number; humidity: number; altitude: number } = { temperature: 20, humidity: 50, altitude: 0 }
): OptimizationResult => {
  const { splMatrix, grid, coverage6dB, minSPL, maxSPL } = heatmapData;

  const optimizedElements = elements.map(e => ({ ...e }));
  const changes: OptimizationResult['changes'] = [];

  // Métricas antes de optimización
  const coverageBefore = coverage6dB;
  const variationBefore = maxSPL - minSPL;

  // Identificar zonas de baja cobertura
  const lowCoverageZones: Array<{ iz: number; ix: number; spl: number }> = [];

  for (let iz = 0; iz < grid.xResolution; iz++) {
    for (let ix = 0; ix < grid.yResolution; ix++) {
      const spl = splMatrix[iz][ix];
      if (spl < targetSPL - 6) {
        lowCoverageZones.push({ iz, ix, spl });
      }
    }
  }

  // Para cada torre (elementos con delay > 0), optimizar
  optimizedElements.forEach((element, idx) => {
    if (element.delay > 0) {
      // Este es una torre de delay

      // Calcular distancia promedio a zonas de baja cobertura
      // (element.position: {x: ancho, y: profundidad, z: altura})
      const avgDistanceToLowZones = lowCoverageZones.reduce((sum, zone) => {
        const depthPos = grid.zMin + (zone.iz / (grid.xResolution - 1)) * (grid.zMax - grid.zMin);
        const xPos = grid.xMin + (zone.ix / (grid.yResolution - 1)) * (grid.xMax - grid.xMin);
        const dist = Math.sqrt(
          Math.pow(element.position.x - xPos, 2) +
          Math.pow(element.position.y - depthPos, 2)
        );
        return sum + dist;
      }, 0) / Math.max(1, lowCoverageZones.length);

      // Si la torre está cerca de zonas de baja cobertura, aumentar nivel
      if (avgDistanceToLowZones < 20 && lowCoverageZones.length > 0) {
        const gainIncrease = Math.min(3, (20 - avgDistanceToLowZones) / 5);
        element.gain += gainIncrease;

        changes.push({
          elementIndex: idx,
          delayChange: 0,
          gainChange: gainIncrease,
          reason: `Torre cerca de ${lowCoverageZones.length} zonas de baja cobertura`
        });
      }

      // Optimizar delay con la fuente única de verdad (delays.ts): alineación
      // en la zona de cobertura real de la torre, no en un "focus point"
      // delante de ella (el método anterior dejaba la torre ~2/3·d/c adelantada).
      const paElements = optimizedElements.filter(e => e.delay === 0);
      if (paElements.length > 0) {
        // Convención: y = profundidad, z = altura
        const paCenter = {
          z: paElements.reduce((s, e) => s + e.position.z, 0) / paElements.length
        };

        const towerDist = element.position.y;
        const { delayMs: optimalDelay, referenceDepth } = calculateTowerDelayMs({
          paHeight: paCenter.z,
          towerDistance: towerDist,
          towerHeight: element.position.z,
          venueDepth: grid.zMax,
          precedenceMs: precedenceMs,
          speedOfSound
        });

        const delayDifference = optimalDelay - element.delay;

        if (Math.abs(delayDifference) > 0.5) {
          element.delay = optimalDelay;
          changes.push({
            elementIndex: idx,
            delayChange: delayDifference,
            gainChange: 0,
            reason: `Delay alineado en zona de cobertura @ ${referenceDepth.toFixed(1)}m (+${precedenceMs}ms precedencia)`
          });
        }
      }
    }
  });

  // Mejora REAL (auditoría física 2026-10, MED): antes "+5 % de cobertura" fijo si
  // había cambios y "−1.5 dB de variación" por cada cambio de ganancia, ambos
  // inventados. Ahora se recalcula el heatmap con los elementos optimizados, con
  // el mismo motor (calculateHeatmap: suma compleja, aire ISO 9613-1), la misma
  // frecuencia, el mismo grid y el mismo objetivo.
  const after = changes.length > 0
    ? calculateHeatmap(
        optimizedElements,
        grid,
        heatmapData.frequency,
        targetSPL,
        environment.temperature,
        environment.humidity,
        environment.altitude,
        speedOfSound
      )
    : heatmapData;

  return {
    optimizedElements,
    improvement: {
      coverageBefore,
      coverageAfter: after.coverage6dB,
      variationBefore,
      variationAfter: after.maxSPL - after.minSPL
    },
    changes
  };
};

/**
 * Genera recomendaciones de optimización sin aplicar cambios
 */
export const generateOptimizationRecommendations = (
  elements: ArrayElement[],
  heatmapData: HeatmapData,
  targetSPL: number
): string[] => {
  const recommendations: string[] = [];
  const { coverage6dB, minSPL, maxSPL, avgSPL } = heatmapData;

  // Analizar cobertura
  if (coverage6dB < 70) {
    recommendations.push(
      `⚠️ Cobertura baja (${coverage6dB.toFixed(0)}%). Considerar añadir torres de delay o aumentar nivel de PA.`
    );
  }

  // Analizar variación
  const variation = maxSPL - minSPL;
  if (variation > 20) {
    recommendations.push(
      `⚠️ Alta variación de SPL (${variation.toFixed(1)}dB). Ajustar niveles de torres para uniformar cobertura.`
    );
  }

  // Analizar torres
  const towers = elements.filter(e => e.delay > 0);
  if (towers.length > 0) {
    // Verificar delays
    towers.forEach((tower, idx) => {
      if (tower.delay < 5) {
        recommendations.push(
          `ℹ️ Torre ${idx + 1}: Delay muy bajo (${tower.delay.toFixed(1)}ms). Verificar alineación temporal.`
        );
      }
      if (tower.delay > 100) {
        recommendations.push(
          `⚠️ Torre ${idx + 1}: Delay muy alto (${tower.delay.toFixed(1)}ms). Posible problema de sincronización.`
        );
      }
    });
  }

  // Analizar SPL promedio vs target
  const splDiff = avgSPL - targetSPL;
  if (splDiff < -6) {
    recommendations.push(
      `⚠️ SPL promedio (${avgSPL.toFixed(1)}dB) está ${Math.abs(splDiff).toFixed(1)}dB por debajo del target. Considerar más potencia.`
    );
  } else if (splDiff > 6) {
    recommendations.push(
      `ℹ️ SPL promedio (${avgSPL.toFixed(1)}dB) está ${splDiff.toFixed(1)}dB por encima del target. Sistema sobredimensionado.`
    );
  }

  if (recommendations.length === 0) {
    recommendations.push('✅ El sistema está bien optimizado. No se requieren ajustes.');
  }

  return recommendations;
};
