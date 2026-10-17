/**
 * ZONE ANALYSIS CALCULATOR
 *
 * Calcula métricas de cobertura, SPL y calidad para cada zona.
 * Integra datos de:
 * - SPL y cobertura
 * - Coherencia de crossover
 * - Time alignment
 * - Baja frecuencia
 */

import {
  Position2D,
  Position3D,
  ZoneDefinition,
  ZoneAnalysisResult,
  ZoneSPLStats,
  ZoneCoverageAnalysis,
  ZoneCoherenceAnalysis,
  ZoneTimeAnalysis,
  ZoneLFAnalysis,
  ZoneIssue,
  ZoneStatus,
  ZoneAnalysisSource,
  FlexibleZonesOptions
} from './types';

import { coherentSummationGainDb } from '../helpers';

import {
  generateZoneSamplingPoints,
  calculateShapeArea,
  calculateShapeCentroid
} from './geometry';

// ============================================================================
// CONSTANTS
// ============================================================================

const SPEED_OF_SOUND_DEFAULT = 343;

// ============================================================================
// SPL CALCULATION
// ============================================================================

/**
 * Calcula el SPL en un punto desde todas las fuentes
 */
export const calculateSPLAtPoint = (
  sources: ZoneAnalysisSource[],
  point: Position3D
): number => {
  const enabledSources = sources.filter(s => s.enabled);

  if (enabledSources.length === 0) {
    return -Infinity;
  }

  // Suma de potencias (incoherente) de todas las fuentes
  let totalPower = 0;

  for (const source of enabledSources) {
    // Distancia 3D
    const dx = point.x - source.position.x;
    const dy = point.y - source.position.y;
    const dz = point.z - source.position.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // SPL con inverse square law
    const distanceLoss = 20 * Math.log10(Math.max(1, distance));
    const spl = source.nominalSPL - distanceLoss + source.gain;

    // Convertir a potencia y sumar
    totalPower += Math.pow(10, spl / 10);
  }

  return 10 * Math.log10(totalPower);
};

/**
 * Calcula estadísticas de SPL para una zona
 */
export const calculateZoneSPLStats = (
  sources: ZoneAnalysisSource[],
  samplingPoints: Position2D[],
  listenerHeight: number
): ZoneSPLStats => {
  if (samplingPoints.length === 0) {
    return {
      min: -Infinity,
      max: -Infinity,
      avg: -Infinity,
      stdDev: 0,
      p10: -Infinity,
      p90: -Infinity,
      range: 0,
      sampleCount: 0
    };
  }

  // Calcular SPL en cada punto
  const splValues: number[] = samplingPoints.map(point =>
    calculateSPLAtPoint(sources, { ...point, z: listenerHeight })
  );

  // Ordenar para percentiles
  const sorted = [...splValues].sort((a, b) => a - b);

  const min = sorted[0];
  const max = sorted[sorted.length - 1];

  // Promedio (en escala lineal para precisión)
  const linearSum = splValues.reduce((sum, spl) => sum + Math.pow(10, spl / 10), 0);
  const avg = 10 * Math.log10(linearSum / splValues.length);

  // Desviación estándar
  const variance = splValues.reduce((sum, spl) => sum + Math.pow(spl - avg, 2), 0) / splValues.length;
  const stdDev = Math.sqrt(variance);

  // Percentiles
  const p10Index = Math.floor(sorted.length * 0.1);
  const p90Index = Math.floor(sorted.length * 0.9);
  const p10 = sorted[p10Index];
  const p90 = sorted[p90Index];

  return {
    min,
    max,
    avg,
    stdDev,
    p10,
    p90,
    range: max - min,
    sampleCount: splValues.length
  };
};

// ============================================================================
// COVERAGE ANALYSIS
// ============================================================================

/**
 * Calcula análisis de cobertura para una zona
 */
export const calculateZoneCoverage = (
  sources: ZoneAnalysisSource[],
  samplingPoints: Position2D[],
  listenerHeight: number,
  targetSPL: number,
  minimumSPL: number,
  maximumSPL: number
): ZoneCoverageAnalysis => {
  if (samplingPoints.length === 0) {
    return {
      coverage3dB: 0,
      coverage6dB: 0,
      coverageMinimum: 0,
      overCoverage: 0,
      uniformityScore: 0
    };
  }

  let count3dB = 0;
  let count6dB = 0;
  let countMinimum = 0;
  let countOver = 0;
  let splSum = 0;
  let splSqSum = 0;

  for (const point of samplingPoints) {
    const spl = calculateSPLAtPoint(sources, { ...point, z: listenerHeight });

    splSum += spl;
    splSqSum += spl * spl;

    if (spl >= targetSPL - 3) count3dB++;
    if (spl >= targetSPL - 6) count6dB++;
    if (spl >= minimumSPL) countMinimum++;
    if (spl > maximumSPL) countOver++;
  }

  const n = samplingPoints.length;

  // Calcular uniformidad basada en desviación estándar
  const avgSPL = splSum / n;
  const variance = (splSqSum / n) - (avgSPL * avgSPL);
  const stdDev = Math.sqrt(Math.max(0, variance));

  // Uniformity score: 100 para stdDev=0, decrece con mayor variación
  // Un stdDev de 3dB da ~75, 6dB da ~50
  const uniformityScore = Math.max(0, 100 - stdDev * 8.33);

  return {
    coverage3dB: (count3dB / n) * 100,
    coverage6dB: (count6dB / n) * 100,
    coverageMinimum: (countMinimum / n) * 100,
    overCoverage: (countOver / n) * 100,
    uniformityScore
  };
};

// ============================================================================
// TIME ANALYSIS
// ============================================================================

/**
 * Calcula el tiempo de llegada de una fuente a un punto
 */
const calculateArrivalTime = (
  source: ZoneAnalysisSource,
  point: Position3D,
  speedOfSound: number
): number => {
  const dx = point.x - source.position.x;
  const dy = point.y - source.position.y;
  const dz = point.z - source.position.z;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

  return (distance / speedOfSound) * 1000 + source.delay; // ms
};

/**
 * Calcula análisis de timing para una zona
 */
export const calculateZoneTimeAnalysis = (
  sources: ZoneAnalysisSource[],
  samplingPoints: Position2D[],
  listenerHeight: number,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): ZoneTimeAnalysis => {
  if (samplingPoints.length === 0) {
    return {
      avgPAarrival: 0,
      dominantSource: '',
      paDominancePercent: 0,
      avgTemporalSpread: 0,
      hasPrecedenceConflicts: false
    };
  }

  const enabledSources = sources.filter(s => s.enabled);
  const paSources = enabledSources.filter(s => s.type === 'main-pa');

  let totalPAarrival = 0;
  let paCount = 0;

  const dominanceCount = new Map<string, number>();
  let totalSpread = 0;
  let conflictCount = 0;

  for (const point of samplingPoints) {
    const point3D = { ...point, z: listenerHeight };

    // Calcular tiempo de llegada de cada fuente
    const arrivals = enabledSources.map(source => ({
      sourceId: source.id,
      sourceName: source.name,
      sourceType: source.type,
      arrivalTime: calculateArrivalTime(source, point3D, speedOfSound)
    }));

    // PA arrival time (promedio de PAs)
    const paArrivals = arrivals.filter(a => a.sourceType === 'main-pa');
    if (paArrivals.length > 0) {
      totalPAarrival += paArrivals.reduce((sum, a) => sum + a.arrivalTime, 0) / paArrivals.length;
      paCount++;
    }

    // Fuente dominante (la que llega primero)
    arrivals.sort((a, b) => a.arrivalTime - b.arrivalTime);
    const dominant = arrivals[0];
    if (dominant) {
      dominanceCount.set(dominant.sourceId, (dominanceCount.get(dominant.sourceId) || 0) + 1);
    }

    // Temporal spread (diferencia entre primera y última llegada)
    if (arrivals.length > 1) {
      const spread = arrivals[arrivals.length - 1].arrivalTime - arrivals[0].arrivalTime;
      totalSpread += spread;

      // Conflicto si el spread es > 30ms
      if (spread > 30) {
        conflictCount++;
      }
    }
  }

  // Encontrar fuente dominante general
  let dominantSource = '';
  let maxDominance = 0;
  for (const [sourceId, count] of dominanceCount) {
    if (count > maxDominance) {
      maxDominance = count;
      dominantSource = sourceId;
    }
  }

  // % de dominancia del PA
  const paSourceIds = new Set(paSources.map(s => s.id));
  let paDominanceCount = 0;
  for (const [sourceId, count] of dominanceCount) {
    if (paSourceIds.has(sourceId)) {
      paDominanceCount += count;
    }
  }

  const n = samplingPoints.length;

  return {
    avgPAarrival: paCount > 0 ? totalPAarrival / paCount : 0,
    dominantSource,
    paDominancePercent: (paDominanceCount / n) * 100,
    avgTemporalSpread: totalSpread / n,
    hasPrecedenceConflicts: conflictCount > n * 0.1 // Más del 10% con conflictos
  };
};

// ============================================================================
// LF ANALYSIS
// ============================================================================

/** Umbral de desviación espacial (dB) a partir del cual una frecuencia se marca como problemática. */
export const LF_PROBLEM_STDDEV_DB = 6;

/**
 * Nivel por frecuencia de la suma COMPLEJA de los subs en un punto (dB):
 *   p(f) = Σ_i 10^(L_i/20) / r_i · e^{−j·2πf·(r_i/c + τ_i)} · (−1 si polaridad invertida)
 * con L_i = SPL nominal + ganancia (dB a 1 m), r_i ≥ 1 m (igual que calculateSPLAtPoint),
 * τ_i = delay de la fuente. Fuentes omnidireccionales en campo libre (monopolos; Kinsler,
 * Fundamentals of Acoustics, cap. 7), sin suelo ni recinto.
 */
export const subComplexLevelAtPoint = (
  subSources: ZoneAnalysisSource[],
  point: Position3D,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): number => {
  let re = 0;
  let im = 0;
  for (const s of subSources) {
    const dx = point.x - s.position.x;
    const dy = point.y - s.position.y;
    const dz = point.z - s.position.z;
    const r = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
    const amp = Math.pow(10, (s.nominalSPL + s.gain) / 20) / r;
    const phase = -2 * Math.PI * frequency * (r / speedOfSound + s.delay / 1000) + (s.polarity === 'inverted' ? Math.PI : 0);
    re += amp * Math.cos(phase);
    im += amp * Math.sin(phase);
  }
  const mag = Math.hypot(re, im);
  return mag > 0 ? 20 * Math.log10(mag) : -Infinity;
};

/**
 * Calcula análisis de baja frecuencia para una zona.
 *
 * Frecuencias problemáticas (auditoría física 2026-10, MED): antes se elegían con
 * `Math.random() > 0.5` cuando la desviación de la suma ENERGÉTICA superaba 6 dB.
 * El resultado no era determinista ni tenía base física. Ahora, para cada frecuencia,
 * se calcula la suma compleja de los subs (subComplexLevelAtPoint) en todos los
 * puntos de muestreo. Se marca la frecuencia si la desviación espacial supera
 * LF_PROBLEM_STDDEV_DB, el mismo umbral de 6 dB de antes, ahora por frecuencia.
 * Para la desviación, los puntos en cancelación total (−∞) se recortan a 40 dB
 * por debajo del máximo. Límites: campo libre, sin suelo, paredes ni modos del
 * recinto, y monopolos sin directividad del sub.
 */
export const calculateZoneLFAnalysis = (
  sources: ZoneAnalysisSource[],
  samplingPoints: Position2D[],
  listenerHeight: number,
  frequencies: number[] = [40, 63, 80, 100],
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): ZoneLFAnalysis => {
  if (samplingPoints.length === 0) {
    return {
      avgSubSPL: -Infinity,
      subUniformity: 0,
      avgRearRejection: 0,
      problematicFrequencies: []
    };
  }

  const subSources = sources.filter(s => s.type === 'subwoofer' && s.enabled);

  if (subSources.length === 0) {
    return {
      avgSubSPL: -Infinity,
      subUniformity: 0,
      avgRearRejection: 0,
      problematicFrequencies: []
    };
  }

  // Calcular SPL de subs en cada punto
  const splValues: number[] = samplingPoints.map(point =>
    calculateSPLAtPoint(subSources, { ...point, z: listenerHeight })
  );

  // Estadísticas
  const avg = splValues.reduce((sum, spl) => sum + spl, 0) / splValues.length;
  const variance = splValues.reduce((sum, spl) => sum + Math.pow(spl - avg, 2), 0) / splValues.length;
  const stdDev = Math.sqrt(variance);

  // Uniformidad (100 - stdDev * factor)
  const uniformity = Math.max(0, 100 - stdDev * 10);

  // Frecuencias problemáticas: desviación espacial de la suma COMPLEJA por frecuencia
  const problematicFrequencies: number[] = frequencies.filter(f => {
    const levels = samplingPoints.map(p => subComplexLevelAtPoint(subSources, { ...p, z: listenerHeight }, f, speedOfSound));
    const maxL = Math.max(...levels.filter(l => isFinite(l)));
    if (!isFinite(maxL)) return true; // cancelación total en toda la zona
    const clipped = levels.map(l => Math.max(isFinite(l) ? l : -Infinity, maxL - 40));
    const mean = clipped.reduce((a, b) => a + b, 0) / clipped.length;
    const sd = Math.sqrt(clipped.reduce((a, b) => a + (b - mean) ** 2, 0) / clipped.length);
    return sd > LF_PROBLEM_STDDEV_DB;
  });

  return {
    avgSubSPL: avg,
    subUniformity: uniformity,
    avgRearRejection: 0, // Requeriría análisis más complejo
    problematicFrequencies
  };
};

// ============================================================================
// COHERENCE ANALYSIS
// ============================================================================

/**
 * Calcula análisis de coherencia para una zona
 * (simplificado - para análisis completo usar módulo crossoverIntegration)
 */
export const calculateZoneCoherenceAnalysis = (
  sources: ZoneAnalysisSource[],
  samplingPoints: Position2D[],
  listenerHeight: number,
  crossoverFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): ZoneCoherenceAnalysis => {
  if (samplingPoints.length === 0) {
    return {
      avgCoherence: 0,
      minCoherence: 0,
      goodCoherencePercent: 0,
      cancellationPercent: 0,
      avgSummationGain: 0
    };
  }

  const subSources = sources.filter(s => s.type === 'subwoofer' && s.enabled);
  const paSources = sources.filter(s => s.type === 'main-pa' && s.enabled);

  if (subSources.length === 0 || paSources.length === 0) {
    return {
      avgCoherence: 1, // Sin conflicto si solo hay un tipo
      minCoherence: 1,
      goodCoherencePercent: 100,
      cancellationPercent: 0,
      avgSummationGain: 0
    };
  }

  let totalCoherence = 0;
  let minCoherence = 1;
  let goodCount = 0;
  let cancellationCount = 0;
  let totalSummationGain = 0;

  for (const point of samplingPoints) {
    const point3D = { ...point, z: listenerHeight };

    // Tiempo de llegada promedio de subs y PA
    const subArrivals = subSources.map(s => calculateArrivalTime(s, point3D, speedOfSound));
    const paArrivals = paSources.map(s => calculateArrivalTime(s, point3D, speedOfSound));

    const avgSubArrival = subArrivals.reduce((a, b) => a + b, 0) / subArrivals.length;
    const avgPAArrival = paArrivals.reduce((a, b) => a + b, 0) / paArrivals.length;

    // Delta de tiempo
    const timeDelta = avgSubArrival - avgPAArrival;

    // Fase en crossover
    const periodMs = 1000 / crossoverFrequency;
    let phase = (timeDelta / periodMs) * 360;
    phase = phase % 360;
    if (phase > 180) phase -= 360;
    if (phase < -180) phase += 360;

    // Coherencia = cos(fase)
    const coherence = Math.cos((phase * Math.PI) / 180);

    totalCoherence += coherence;
    minCoherence = Math.min(minCoherence, coherence);

    if (coherence > 0.7) goodCount++;
    if (coherence < 0.3) cancellationCount++;

    // Ganancia de suma de dos fuentes iguales: 10·log10(2 + 2cos φ)
    // (antes 20·log10(1 + cos φ); auditoría física 2026-10, HIGH)
    const summationGain = coherentSummationGainDb(coherence);
    totalSummationGain += summationGain;
  }

  const n = samplingPoints.length;

  return {
    avgCoherence: totalCoherence / n,
    minCoherence,
    goodCoherencePercent: (goodCount / n) * 100,
    cancellationPercent: (cancellationCount / n) * 100,
    avgSummationGain: totalSummationGain / n
  };
};

// ============================================================================
// ISSUE DETECTION
// ============================================================================

/**
 * Detecta problemas en una zona basado en los análisis
 */
export const detectZoneIssues = (
  zone: ZoneDefinition,
  splStats: ZoneSPLStats,
  coverage: ZoneCoverageAnalysis,
  coherence: ZoneCoherenceAnalysis | null,
  timing: ZoneTimeAnalysis | null,
  lf: ZoneLFAnalysis | null
): ZoneIssue[] => {
  const issues: ZoneIssue[] = [];

  // === SPL Issues ===
  if (zone.splTargets) {
    if (splStats.avg < zone.splTargets.minimum) {
      issues.push({
        severity: 'critical',
        code: 'SPL_BELOW_MINIMUM',
        description: `SPL promedio (${splStats.avg.toFixed(1)}dB) está por debajo del mínimo (${zone.splTargets.minimum}dB)`,
        affectedMetric: 'spl',
        currentValue: splStats.avg,
        targetValue: zone.splTargets.minimum
      });
    } else if (splStats.min < zone.splTargets.minimum) {
      issues.push({
        severity: 'warning',
        code: 'SPL_MIN_BELOW_TARGET',
        description: `SPL mínimo (${splStats.min.toFixed(1)}dB) está por debajo del mínimo requerido`,
        affectedMetric: 'spl',
        currentValue: splStats.min,
        targetValue: zone.splTargets.minimum
      });
    }

    if (splStats.max > zone.splTargets.maximum) {
      issues.push({
        severity: 'warning',
        code: 'SPL_ABOVE_MAXIMUM',
        description: `SPL máximo (${splStats.max.toFixed(1)}dB) excede el límite (${zone.splTargets.maximum}dB)`,
        affectedMetric: 'spl',
        currentValue: splStats.max,
        targetValue: zone.splTargets.maximum
      });
    }
  }

  // === Coverage Issues ===
  if (coverage.coverage6dB < 80) {
    issues.push({
      severity: coverage.coverage6dB < 60 ? 'critical' : 'warning',
      code: 'LOW_COVERAGE',
      description: `Solo ${coverage.coverage6dB.toFixed(0)}% de la zona tiene cobertura -6dB`,
      affectedMetric: 'coverage',
      currentValue: coverage.coverage6dB,
      targetValue: 80
    });
  }

  if (coverage.uniformityScore < 60) {
    issues.push({
      severity: coverage.uniformityScore < 40 ? 'critical' : 'warning',
      code: 'POOR_UNIFORMITY',
      description: `Uniformidad baja: ${coverage.uniformityScore.toFixed(0)}% (alta variación de SPL)`,
      affectedMetric: 'coverage',
      currentValue: coverage.uniformityScore,
      targetValue: 70
    });
  }

  if (coverage.overCoverage > 10) {
    issues.push({
      severity: 'info',
      code: 'OVER_COVERAGE',
      description: `${coverage.overCoverage.toFixed(0)}% de la zona excede el SPL máximo`,
      affectedMetric: 'coverage',
      currentValue: coverage.overCoverage
    });
  }

  // === Coherence Issues ===
  if (coherence) {
    if (coherence.avgCoherence < 0.5) {
      issues.push({
        severity: coherence.avgCoherence < 0.3 ? 'critical' : 'warning',
        code: 'LOW_COHERENCE',
        description: `Coherencia baja en crossover: ${(coherence.avgCoherence * 100).toFixed(0)}%`,
        affectedMetric: 'coherence',
        currentValue: coherence.avgCoherence,
        targetValue: 0.7
      });
    }

    if (coherence.cancellationPercent > 20) {
      issues.push({
        severity: 'critical',
        code: 'CANCELLATION_ZONES',
        description: `${coherence.cancellationPercent.toFixed(0)}% de la zona tiene cancelación subs/PA`,
        affectedMetric: 'coherence',
        currentValue: coherence.cancellationPercent,
        targetValue: 5
      });
    }
  }

  // === Timing Issues ===
  if (timing) {
    if (timing.hasPrecedenceConflicts) {
      issues.push({
        severity: 'warning',
        code: 'PRECEDENCE_CONFLICTS',
        description: 'Se detectaron conflictos de precedencia en la zona',
        affectedMetric: 'timing'
      });
    }

    if (timing.avgTemporalSpread > 30) {
      issues.push({
        severity: 'warning',
        code: 'HIGH_TEMPORAL_SPREAD',
        description: `Spread temporal alto: ${timing.avgTemporalSpread.toFixed(1)}ms`,
        affectedMetric: 'timing',
        currentValue: timing.avgTemporalSpread,
        targetValue: 20
      });
    }
  }

  // === LF Issues ===
  if (lf) {
    if (lf.subUniformity < 50) {
      issues.push({
        severity: 'warning',
        code: 'POOR_LF_UNIFORMITY',
        description: `Uniformidad de baja frecuencia pobre: ${lf.subUniformity.toFixed(0)}%`,
        affectedMetric: 'lf',
        currentValue: lf.subUniformity,
        targetValue: 70
      });
    }

    if (lf.problematicFrequencies.length > 0) {
      issues.push({
        severity: 'info',
        code: 'PROBLEMATIC_FREQUENCIES',
        description: `Frecuencias problemáticas: ${lf.problematicFrequencies.join(', ')}Hz`,
        affectedMetric: 'lf'
      });
    }
  }

  return issues;
};

// ============================================================================
// SCORE CALCULATION
// ============================================================================

/**
 * Calcula el score general de una zona (0-100)
 */
export const calculateZoneScore = (
  coverage: ZoneCoverageAnalysis,
  coherence: ZoneCoherenceAnalysis | null,
  timing: ZoneTimeAnalysis | null,
  issues: ZoneIssue[]
): number => {
  let score = 0;
  let weights = 0;

  // Coverage contribuye hasta 40 puntos
  const coverageScore = (coverage.coverage6dB / 100) * 20 + (coverage.uniformityScore / 100) * 20;
  score += coverageScore;
  weights += 40;

  // Coherence contribuye hasta 25 puntos (si está disponible)
  if (coherence) {
    const coherenceScore = ((coherence.avgCoherence + 1) / 2) * 25; // -1 to 1 → 0 to 25
    score += coherenceScore;
    weights += 25;
  }

  // Timing contribuye hasta 15 puntos (si está disponible)
  if (timing) {
    let timingScore = 15;
    if (timing.hasPrecedenceConflicts) timingScore -= 5;
    if (timing.avgTemporalSpread > 30) timingScore -= 5;
    if (timing.avgTemporalSpread > 50) timingScore -= 5;
    score += Math.max(0, timingScore);
    weights += 15;
  }

  // Penalizaciones por issues
  for (const issue of issues) {
    if (issue.severity === 'critical') {
      score -= 10;
    } else if (issue.severity === 'warning') {
      score -= 5;
    }
  }

  // Normalizar al rango 0-100
  const normalizedScore = (score / weights) * 100;

  return Math.max(0, Math.min(100, normalizedScore));
};

/**
 * Determina el estado de una zona basado en el score
 */
export const determineZoneStatus = (score: number): ZoneStatus => {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 55) return 'acceptable';
  if (score >= 40) return 'needs-attention';
  return 'critical';
};

// ============================================================================
// RECOMMENDATIONS
// ============================================================================

/**
 * Genera recomendaciones para una zona basado en los issues
 */
export const generateZoneRecommendations = (issues: ZoneIssue[]): string[] => {
  const recommendations: string[] = [];

  for (const issue of issues) {
    switch (issue.code) {
      case 'SPL_BELOW_MINIMUM':
        recommendations.push('Aumentar nivel de PA o agregar fills adicionales');
        break;
      case 'SPL_ABOVE_MAXIMUM':
        recommendations.push('Reducir nivel de PA o ajustar cobertura de arrays');
        break;
      case 'LOW_COVERAGE':
        recommendations.push('Ajustar ángulos de arrays o agregar sistemas de fill');
        break;
      case 'POOR_UNIFORMITY':
        recommendations.push('Revisar ángulos de down-tilt y espaciado de arrays');
        break;
      case 'LOW_COHERENCE':
        recommendations.push('Verificar polaridad y delay de subwoofers');
        break;
      case 'CANCELLATION_ZONES':
        recommendations.push('Invertir polaridad de subs o ajustar delay de alineación');
        break;
      case 'PRECEDENCE_CONFLICTS':
        recommendations.push('Ajustar delays de torres de delay');
        break;
      case 'HIGH_TEMPORAL_SPREAD':
        recommendations.push('Revisar configuración de delay towers');
        break;
      case 'POOR_LF_UNIFORMITY':
        recommendations.push('Considerar configuración de subs diferente (endfire, arc)');
        break;
    }
  }

  // Eliminar duplicados
  return [...new Set(recommendations)];
};

// ============================================================================
// MAIN ZONE ANALYSIS FUNCTION
// ============================================================================

/**
 * Realiza análisis completo de una zona
 */
export const analyzeZone = (
  zone: ZoneDefinition,
  sources: ZoneAnalysisSource[],
  options: FlexibleZonesOptions = {}
): ZoneAnalysisResult => {
  const resolution = options.resolution || 1;
  const speedOfSound = options.speedOfSound || SPEED_OF_SOUND_DEFAULT;
  const crossoverFrequency = options.crossoverFrequency || 100;

  // Generar puntos de muestreo
  const samplingPoints = generateZoneSamplingPoints(zone, resolution);

  // Calcular área y centroide
  const areaSquareMeters = calculateShapeArea(zone.shape);
  const centroid = calculateShapeCentroid(zone.shape);

  // Definir targets por defecto si no están especificados
  const splTargets = zone.splTargets || {
    minimum: 95,
    target: 105,
    maximum: 115
  };

  // Análisis de SPL
  const splStats = calculateZoneSPLStats(sources, samplingPoints, zone.listenerHeight);

  // Análisis de cobertura
  const coverage = calculateZoneCoverage(
    sources,
    samplingPoints,
    zone.listenerHeight,
    splTargets.target,
    splTargets.minimum,
    splTargets.maximum
  );

  // Análisis de coherencia (opcional)
  const coherence = options.includeCoherence
    ? calculateZoneCoherenceAnalysis(sources, samplingPoints, zone.listenerHeight, crossoverFrequency, speedOfSound)
    : null;

  // Análisis de timing (opcional)
  const timing = options.includeTimingAnalysis
    ? calculateZoneTimeAnalysis(sources, samplingPoints, zone.listenerHeight, speedOfSound)
    : null;

  // Análisis de LF (opcional)
  const lowFrequency = options.includeLFAnalysis
    ? calculateZoneLFAnalysis(sources, samplingPoints, zone.listenerHeight, undefined, speedOfSound)
    : null;

  // Detectar issues
  const issues = detectZoneIssues(zone, splStats, coverage, coherence, timing, lowFrequency);

  // Calcular score y estado
  const overallScore = calculateZoneScore(coverage, coherence, timing, issues);
  const status = determineZoneStatus(overallScore);

  // Verificar si cumple objetivos
  const meetsSPLTargets = splStats.avg >= splTargets.minimum && splStats.max <= splTargets.maximum;
  const meetsRequirements = !zone.requirements || (
    (!zone.requirements.minCoherence || (coherence && coherence.avgCoherence >= zone.requirements.minCoherence)) &&
    (!zone.requirements.maxVariance || splStats.stdDev <= zone.requirements.maxVariance)
  );

  // Generar recomendaciones
  const recommendations = generateZoneRecommendations(issues);

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    category: zone.category,
    priority: zone.priority,
    splStats,
    coverage,
    coherence,
    timing,
    lowFrequency,
    overallScore,
    status,
    meetsSPLTargets,
    meetsRequirements,
    issues,
    recommendations,
    areaSquareMeters,
    centroid
  };
};
