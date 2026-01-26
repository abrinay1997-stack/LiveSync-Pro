/**
 * TIME ALIGNMENT SYSTEM - MAIN INTEGRATION
 *
 * Sistema completo de análisis de alineación temporal para PA.
 *
 * Este módulo integra:
 * - Cálculo de tiempos de llegada
 * - Análisis de precedencia (efecto Haas)
 * - Alineación de torres de delay
 * - Alineación de frontfills
 * - Mapas de contornos de tiempo
 *
 * Uso típico:
 * ```typescript
 * const result = calculateTimeAlignmentAnalysis(sources, venues, options);
 * ```
 */

// Re-export all types
export * from './types';

// Re-export utility functions
export {
  calculateDistance3D,
  calculateDistance2D,
  calculatePropagationTime,
  calculateSPLAtDistance,
  calculateArrivalTime,
  calculateArrivalTimeMap,
  calculateDelayTowerAlignment,
  calculateTowerReferencePoint,
  calculateIsochronePoints,
  findClosestSource,
  calculateSpeedOfSound,
  msToDistance,
  distanceToMs
} from './arrivalTimeCalculator';

export {
  determinePrecedenceStatus,
  describePerceptualEffect,
  analyzePrecedence,
  analyzeFrontfillAlignment,
  analyzeMultiSourcePrecedence,
  calculateOptimalDelays
} from './precedenceAnalysis';

export {
  generateTimeContourGrid,
  calculateTimeContourMap,
  generateIsochroneLines,
  identifyConflictZones,
  extractTimeSlice,
  extractLongitudinalSlice,
  generateContourVisualizationData
} from './timeContourMap';

// ============================================================================
// IMPORTS FOR MAIN ANALYSIS
// ============================================================================

import {
  Position3D,
  SoundSource,
  TimeAlignmentOptions,
  TimeAlignmentAnalysisResult,
  TimeAlignmentWarning,
  DelayTowerAlignment,
  FrontfillAlignment,
  TimeContourMap
} from './types';

import {
  calculateDelayTowerAlignment,
  calculateTowerReferencePoint,
  calculateSpeedOfSound
} from './arrivalTimeCalculator';

import {
  analyzeFrontfillAlignment,
  calculateOptimalDelays,
  analyzeMultiSourcePrecedence
} from './precedenceAnalysis';

import {
  calculateTimeContourMap,
  identifyConflictZones
} from './timeContourMap';

// ============================================================================
// DEFAULT OPTIONS
// ============================================================================

const DEFAULT_OPTIONS: Required<TimeAlignmentOptions> = {
  speedOfSound: 343,           // m/s @ 20°C
  delayPrecedenceMargin: 10,   // ms después del PA
  frontfillPrecedenceMargin: -8, // ms antes del PA
  listenerHeight: 1.2,         // metros
  referencePoint: { x: 0, y: 25, z: 1.2 }, // FOH típico
  contourResolution: 2,        // metros
  includeContourMap: true
};

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Calcula el análisis completo de time alignment para un sistema de PA
 *
 * @param sources - Array de fuentes de sonido (PA, delays, frontfills)
 * @param venueBounds - Límites del venue { xMin, xMax, yMin, yMax }
 * @param options - Opciones de cálculo
 * @returns Resultado completo del análisis
 */
export const calculateTimeAlignmentAnalysis = (
  sources: SoundSource[],
  venueBounds: { xMin: number; xMax: number; yMin: number; yMax: number },
  options: TimeAlignmentOptions = {}
): TimeAlignmentAnalysisResult => {
  const startTime = performance.now();

  // Merge options con defaults
  const opts: Required<TimeAlignmentOptions> = {
    ...DEFAULT_OPTIONS,
    ...options
  };

  // Filtrar fuentes habilitadas
  const enabledSources = sources.filter(s => s.enabled);

  if (enabledSources.length === 0) {
    return createEmptyResult(opts);
  }

  // Identificar tipos de fuentes
  const mainPA = enabledSources.find(s => s.type === 'main-pa');
  const delayTowers = enabledSources.filter(s => s.type === 'delay-tower');
  const frontfills = enabledSources.filter(s => s.type === 'frontfill');

  const warnings: TimeAlignmentWarning[] = [];

  // Si no hay PA principal, advertir
  if (!mainPA) {
    warnings.push({
      severity: 'critical',
      code: 'NO_MAIN_PA',
      message: 'No se encontró PA principal. El análisis de precedencia requiere una fuente principal.',
      recommendation: 'Agregar una fuente con type: "main-pa"'
    });
  }

  // ========== ANÁLISIS DE DELAY TOWERS ==========
  const delayTowerAlignments: DelayTowerAlignment[] = [];

  for (const tower of delayTowers) {
    if (!mainPA) continue;

    // Calcular punto de referencia para esta torre
    const referencePoint = calculateTowerReferencePoint(
      tower,
      mainPA,
      venueBounds.yMax
    );

    const alignment = calculateDelayTowerAlignment(
      tower,
      mainPA,
      referencePoint,
      opts.delayPrecedenceMargin,
      opts.speedOfSound
    );

    delayTowerAlignments.push(alignment);

    // Generar warnings según estado
    if (alignment.alignmentStatus === 'critical') {
      warnings.push({
        severity: 'critical',
        code: 'DELAY_CRITICAL',
        message: `Torre "${tower.name}": ${alignment.recommendation}`,
        sourceId: tower.id,
        recommendation: `Ajustar delay a ${alignment.optimalDelay.toFixed(2)}ms`
      });
    } else if (alignment.alignmentStatus === 'needs-adjustment') {
      warnings.push({
        severity: 'warning',
        code: 'DELAY_NEEDS_ADJUSTMENT',
        message: `Torre "${tower.name}": ${alignment.recommendation}`,
        sourceId: tower.id,
        recommendation: `Ajustar delay a ${alignment.optimalDelay.toFixed(2)}ms`
      });
    }

    // Warning específico si la torre llega antes del PA
    if (alignment.precedenceMargin < 0) {
      warnings.push({
        severity: 'critical',
        code: 'PRECEDENCE_INVERTED',
        message: `Torre "${tower.name}" llega ${Math.abs(alignment.precedenceMargin).toFixed(1)}ms ANTES del PA principal`,
        sourceId: tower.id,
        recommendation: `Aumentar delay para que la torre llegue después del PA`
      });
    }
  }

  // ========== ANÁLISIS DE FRONTFILLS ==========
  const frontfillAlignments: FrontfillAlignment[] = [];

  for (const frontfill of frontfills) {
    if (!mainPA) continue;

    const alignment = analyzeFrontfillAlignment(
      frontfill,
      mainPA,
      8, // Cobertura típica de 8m
      opts.frontfillPrecedenceMargin,
      opts.speedOfSound
    );

    frontfillAlignments.push(alignment);

    // Generar warnings
    if (alignment.status === 'needs-delay' || alignment.status === 'needs-both') {
      warnings.push({
        severity: 'warning',
        code: 'FRONTFILL_TIMING',
        message: `Frontfill "${frontfill.name}": ${alignment.recommendation}`,
        sourceId: frontfill.id,
        recommendation: `Ajustar delay a ${alignment.optimalDelay.toFixed(2)}ms`
      });
    }

    if (alignment.status === 'needs-gain' || alignment.status === 'needs-both') {
      warnings.push({
        severity: 'info',
        code: 'FRONTFILL_LEVEL',
        message: `Frontfill "${frontfill.name}": nivel ${alignment.optimalGain > 0 ? 'bajo' : 'alto'}`,
        sourceId: frontfill.id,
        recommendation: `Ajustar ganancia en ${alignment.optimalGain.toFixed(1)}dB`
      });
    }

    // Advertir si frontfill llega después del PA
    if (alignment.precedenceWithPA.timeDifference > 0) {
      warnings.push({
        severity: 'critical',
        code: 'FRONTFILL_AFTER_PA',
        message: `Frontfill "${frontfill.name}" llega ${alignment.precedenceWithPA.timeDifference.toFixed(1)}ms DESPUÉS del PA`,
        sourceId: frontfill.id,
        recommendation: 'Los frontfills deben llegar ANTES del PA para efecto Haas correcto'
      });
    }
  }

  // ========== MAPA DE CONTORNOS DE TIEMPO ==========
  let timeContourMap: TimeContourMap;

  if (opts.includeContourMap) {
    timeContourMap = calculateTimeContourMap(
      enabledSources,
      venueBounds.xMin,
      venueBounds.xMax,
      venueBounds.yMin,
      venueBounds.yMax,
      opts.listenerHeight,
      opts.contourResolution,
      opts.speedOfSound
    );

    // Analizar conflictos
    const conflicts = identifyConflictZones(timeContourMap, 30);

    if (conflicts.length > 0) {
      warnings.push({
        severity: 'warning',
        code: 'TEMPORAL_CONFLICTS',
        message: `Se detectaron ${conflicts.length} zonas con conflictos temporales (>30ms de spread)`,
        recommendation: 'Revisar alineación de fuentes en estas zonas'
      });
    }

    // Warning si el spread promedio es alto
    if (timeContourMap.stats.avgSpread > 20) {
      warnings.push({
        severity: 'warning',
        code: 'HIGH_AVG_SPREAD',
        message: `Spread temporal promedio alto: ${timeContourMap.stats.avgSpread.toFixed(1)}ms`,
        recommendation: 'Considerar ajustar posiciones o delays de fuentes'
      });
    }
  } else {
    // Crear mapa vacío si no se solicita
    timeContourMap = createEmptyContourMap(venueBounds, opts.contourResolution);
  }

  // ========== ANÁLISIS MULTI-FUENTE EN PUNTO DE REFERENCIA ==========
  if (mainPA) {
    const multiSourceAnalysis = analyzeMultiSourcePrecedence(
      enabledSources,
      opts.referencePoint,
      opts.speedOfSound
    );

    // Agregar conflictos detectados como warnings
    for (const conflict of multiSourceAnalysis.conflicts) {
      warnings.push({
        severity: 'warning',
        code: 'MULTI_SOURCE_CONFLICT',
        message: conflict
      });
    }
  }

  // ========== CALCULAR RESUMEN ==========
  const alignedTowers = delayTowerAlignments.filter(
    a => a.alignmentStatus === 'perfect' || a.alignmentStatus === 'good'
  ).length;

  const alignedFrontfills = frontfillAlignments.filter(
    a => a.status === 'optimal'
  ).length;

  const totalAligned = alignedTowers + alignedFrontfills;
  const totalSourcesToAlign = delayTowers.length + frontfills.length;

  // Calcular puntaje general
  let overallScore = 100;

  // Penalizar por cada torre no alineada
  for (const tower of delayTowerAlignments) {
    switch (tower.alignmentStatus) {
      case 'critical':
        overallScore -= 20;
        break;
      case 'needs-adjustment':
        overallScore -= 10;
        break;
      case 'acceptable':
        overallScore -= 3;
        break;
      case 'good':
        overallScore -= 1;
        break;
    }
  }

  // Penalizar por cada frontfill no alineado
  for (const ff of frontfillAlignments) {
    switch (ff.status) {
      case 'needs-both':
        overallScore -= 15;
        break;
      case 'needs-delay':
        overallScore -= 10;
        break;
      case 'needs-gain':
        overallScore -= 5;
        break;
    }
  }

  // Penalizar por spread alto
  if (opts.includeContourMap) {
    if (timeContourMap.stats.avgSpread > 30) {
      overallScore -= 15;
    } else if (timeContourMap.stats.avgSpread > 20) {
      overallScore -= 8;
    }
  }

  overallScore = Math.max(0, Math.min(100, overallScore));

  // Encontrar el máximo error de delay
  const maxDelayError = delayTowerAlignments.length > 0
    ? Math.max(...delayTowerAlignments.map(a => Math.abs(a.delayError)))
    : 0;

  // Generar recomendación principal
  let primaryRecommendation = '';

  if (overallScore >= 90) {
    primaryRecommendation = 'Sistema bien alineado. No se requieren ajustes significativos.';
  } else if (overallScore >= 70) {
    primaryRecommendation = 'Sistema aceptable. Se recomiendan ajustes menores para optimizar.';
  } else if (overallScore >= 50) {
    primaryRecommendation = 'ATENCIÓN: Sistema requiere ajustes. Revisar delays de torres y frontfills.';
  } else {
    primaryRecommendation = 'CRÍTICO: Sistema severamente desalineado. Requiere calibración urgente.';
  }

  const endTime = performance.now();

  return {
    enabled: true,
    sources: enabledSources,
    delayTowerAlignments,
    frontfillAlignments,
    timeContourMap,
    referencePoint: opts.referencePoint,
    warnings,
    computeTimeMs: endTime - startTime,
    summary: {
      totalSources: enabledSources.length,
      alignedSources: totalAligned,
      misalignedSources: totalSourcesToAlign - totalAligned,
      maxDelayError,
      overallScore,
      primaryRecommendation
    }
  };
};

// ============================================================================
// QUICK ANALYSIS FUNCTIONS
// ============================================================================

/**
 * Análisis rápido solo de delay towers (sin mapa de contornos)
 */
export const analyzeDelayTowersOnly = (
  mainPA: SoundSource,
  delayTowers: SoundSource[],
  venueDepth: number,
  options: TimeAlignmentOptions = {}
): DelayTowerAlignment[] => {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  return delayTowers.map(tower => {
    const refPoint = calculateTowerReferencePoint(tower, mainPA, venueDepth);
    return calculateDelayTowerAlignment(
      tower,
      mainPA,
      refPoint,
      opts.delayPrecedenceMargin,
      opts.speedOfSound
    );
  });
};

/**
 * Análisis rápido solo de frontfills (sin mapa de contornos)
 */
export const analyzeFrontfillsOnly = (
  mainPA: SoundSource,
  frontfills: SoundSource[],
  options: TimeAlignmentOptions = {}
): FrontfillAlignment[] => {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  return frontfills.map(frontfill =>
    analyzeFrontfillAlignment(
      frontfill,
      mainPA,
      8,
      opts.frontfillPrecedenceMargin,
      opts.speedOfSound
    )
  );
};

/**
 * Calcula los delays óptimos para todas las fuentes
 */
export const getOptimalDelaySettings = (
  sources: SoundSource[],
  options: TimeAlignmentOptions = {}
): Map<string, { currentDelay: number; optimalDelay: number; adjustment: number }> => {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const results = calculateOptimalDelays(
    sources,
    opts.speedOfSound,
    opts.delayPrecedenceMargin,
    opts.frontfillPrecedenceMargin
  );

  const map = new Map<string, { currentDelay: number; optimalDelay: number; adjustment: number }>();

  for (const result of results) {
    map.set(result.sourceId, {
      currentDelay: result.currentDelay,
      optimalDelay: result.optimalDelay,
      adjustment: result.adjustment
    });
  }

  return map;
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Crea un resultado vacío para cuando no hay fuentes
 */
const createEmptyResult = (opts: Required<TimeAlignmentOptions>): TimeAlignmentAnalysisResult => ({
  enabled: false,
  sources: [],
  delayTowerAlignments: [],
  frontfillAlignments: [],
  timeContourMap: createEmptyContourMap({ xMin: -30, xMax: 30, yMin: 0, yMax: 60 }, opts.contourResolution),
  referencePoint: opts.referencePoint,
  warnings: [{
    severity: 'info',
    code: 'NO_SOURCES',
    message: 'No hay fuentes habilitadas para analizar'
  }],
  computeTimeMs: 0,
  summary: {
    totalSources: 0,
    alignedSources: 0,
    misalignedSources: 0,
    maxDelayError: 0,
    overallScore: 0,
    primaryRecommendation: 'Agregar fuentes de sonido para comenzar el análisis.'
  }
});

/**
 * Crea un mapa de contornos vacío
 */
const createEmptyContourMap = (
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number },
  resolution: number
): TimeContourMap => ({
  grid: {
    xMin: bounds.xMin,
    xMax: bounds.xMax,
    yMin: bounds.yMin,
    yMax: bounds.yMax,
    resolution,
    xPoints: Math.ceil((bounds.xMax - bounds.xMin) / resolution) + 1,
    yPoints: Math.ceil((bounds.yMax - bounds.yMin) / resolution) + 1
  },
  data: [],
  paIsochroneLines: [],
  delayIsochroneLines: [],
  precedenceZones: [],
  stats: {
    maxSpread: 0,
    avgSpread: 0,
    conflictZones: 0
  }
});

// ============================================================================
// UTILITY: SPEED OF SOUND CALCULATOR
// ============================================================================

/**
 * Calcula la velocidad del sonido basada en condiciones ambientales
 *
 * @param temperatureCelsius - Temperatura en °C
 * @param humidityPercent - Humedad relativa (0-100) - efecto menor pero incluido
 * @returns Velocidad del sonido en m/s
 */
export const calculateAdjustedSpeedOfSound = (
  temperatureCelsius: number,
  humidityPercent: number = 50
): number => {
  // Fórmula base: c = 331.3 + 0.606 * T
  const baseSpeed = 331.3 + 0.606 * temperatureCelsius;

  // Corrección por humedad (efecto pequeño pero medible)
  // A mayor humedad, ligeramente más rápido (el vapor de agua es más ligero que N2/O2)
  const humidityCorrection = humidityPercent * 0.0012;

  return baseSpeed + humidityCorrection;
};

/**
 * Calcula el delay necesario para una distancia dada
 */
export const calculateDelayForDistance = (
  distanceMeters: number,
  speedOfSound: number = 343
): number => {
  return (distanceMeters / speedOfSound) * 1000; // ms
};

/**
 * Calcula la distancia para un delay dado
 */
export const calculateDistanceForDelay = (
  delayMs: number,
  speedOfSound: number = 343
): number => {
  return (delayMs / 1000) * speedOfSound; // metros
};

// ============================================================================
// CONSTANTS EXPORT
// ============================================================================

export const TIME_ALIGNMENT_CONSTANTS = {
  /** Velocidad del sonido estándar a 20°C */
  STANDARD_SPEED_OF_SOUND: 343,

  /** Margen de precedencia óptimo para delays (ms) */
  OPTIMAL_DELAY_MARGIN: 10,

  /** Margen de precedencia óptimo para frontfills (ms, negativo = antes) */
  OPTIMAL_FRONTFILL_MARGIN: -8,

  /** Umbral de eco perceptible (ms) */
  ECHO_THRESHOLD: 30,

  /** Umbral de fuentes distintas (ms) */
  DISTINCT_THRESHOLD: 50,

  /** Altura del oyente estándar (m) */
  STANDARD_LISTENER_HEIGHT: 1.2,

  /** Rangos de efecto Haas */
  HAAS_RANGES: {
    FUSION: { min: 0, max: 5 },        // Fusión completa
    ACCEPTABLE: { min: 5, max: 15 },   // Buena fusión
    MARGINAL: { min: 15, max: 30 },    // Fusión marginal
    ECHO: { min: 30, max: 50 },        // Echo perceptible
    DISTINCT: { min: 50, max: Infinity } // Fuentes separadas
  }
} as const;
