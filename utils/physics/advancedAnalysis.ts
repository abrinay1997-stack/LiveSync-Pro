/**
 * ADVANCED ANALYSIS MODULE
 *
 * D1: STI (Speech Transmission Index) Map
 * D2: Temporal Variation Analysis (Comb Filtering Detection)
 * D3: Auto-Optimization of Delays and Levels
 */

import { ArrayElement, BeamformingPoint, BeamformingGrid, HeatmapData } from '../../types';
import { calculateComplexPressureAtPoint } from './coupling';

// ============================================================================
// D1: STI (SPEECH TRANSMISSION INDEX) MAP
// ============================================================================

/**
 * Octave band center frequencies for STI calculation (IEC 60268-16)
 */
const STI_FREQUENCIES = [125, 250, 500, 1000, 2000, 4000, 8000];

/**
 * MTF (Modulation Transfer Function) octave band weightings
 */
const MTF_WEIGHTS = {
  male: [0.085, 0.127, 0.230, 0.233, 0.309, 0.224, 0.173],
  female: [0.000, 0.117, 0.223, 0.216, 0.328, 0.250, 0.194]
};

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
  // SNR en dB
  const snr = signalSPL - noiseSPL;

  // Efecto de la reverberación en MTF
  // MTF_rev ≈ 1 / (1 + 2πfm × RT60)
  // donde fm ≈ 2Hz (frecuencia de modulación típica)
  const mtfRev = 1 / (1 + 2 * Math.PI * 2 * rt60);

  // MTF total considerando SNR
  // MTF_total = MTF_rev × (1 - 10^(-SNR/10))
  const snrFactor = 1 - Math.pow(10, -snr / 10);
  const mtfTotal = mtfRev * Math.max(0, snrFactor);

  // Convertir MTF a STI usando aproximación
  // STI ≈ 0.5 × (1 + log10(MTF))  para MTF > 0.01
  let sti: number;
  if (mtfTotal < 0.01) {
    sti = 0;
  } else {
    sti = 0.5 * (1 + Math.log10(mtfTotal) / 2);
  }

  return Math.max(0, Math.min(1, sti));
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
  speedOfSound: number = 343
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
      const avgDistanceToLowZones = lowCoverageZones.reduce((sum, zone) => {
        const zPos = grid.zMin + (zone.iz / (grid.xResolution - 1)) * (grid.zMax - grid.zMin);
        const xPos = grid.xMin + (zone.ix / (grid.yResolution - 1)) * (grid.xMax - grid.xMin);
        const dist = Math.sqrt(
          Math.pow(element.position.x - xPos, 2) +
          Math.pow(element.position.z - zPos, 2)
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

      // Optimizar delay basado en distancia a PA principal
      const paElements = optimizedElements.filter(e => e.delay === 0);
      if (paElements.length > 0) {
        const paCenter = {
          x: paElements.reduce((s, e) => s + e.position.x, 0) / paElements.length,
          y: paElements.reduce((s, e) => s + e.position.y, 0) / paElements.length,
          z: paElements.reduce((s, e) => s + e.position.z, 0) / paElements.length
        };

        // Focus point: a 2/3 de la distancia de la torre
        const towerDist = element.position.z;
        const focusPointZ = towerDist * 0.66;

        // Calcular delay óptimo
        const paToFocus = Math.sqrt(
          Math.pow(paCenter.x, 2) +
          Math.pow(paCenter.y - 1.7, 2) +
          Math.pow(focusPointZ, 2)
        );
        const towerToFocus = Math.sqrt(
          Math.pow(element.position.x, 2) +
          Math.pow(element.position.y - 1.7, 2) +
          Math.pow(towerDist - focusPointZ, 2)
        );

        const optimalDelay = ((paToFocus - towerToFocus) / speedOfSound) * 1000;
        const delayDifference = optimalDelay - element.delay;

        if (Math.abs(delayDifference) > 0.5) {
          element.delay = optimalDelay;
          changes.push({
            elementIndex: idx,
            delayChange: delayDifference,
            gainChange: 0,
            reason: `Delay optimizado para focus point @ ${focusPointZ.toFixed(1)}m`
          });
        }
      }
    }
  });

  // Estimar mejora (simplificado - en implementación real se recalcularía el heatmap)
  const estimatedCoverageImprovement = changes.length > 0 ? 5 : 0;
  const estimatedVariationReduction = changes.filter(c => c.gainChange !== 0).length * 1.5;

  return {
    optimizedElements,
    improvement: {
      coverageBefore,
      coverageAfter: Math.min(100, coverageBefore + estimatedCoverageImprovement),
      variationBefore,
      variationAfter: Math.max(0, variationBefore - estimatedVariationReduction)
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
