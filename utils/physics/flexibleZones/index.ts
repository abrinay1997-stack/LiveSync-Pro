/**
 * FLEXIBLE ZONES SYSTEM - MAIN MODULE
 *
 * Sistema de análisis por zonas flexibles para cobertura de PA.
 *
 * Permite:
 * - Definir zonas personalizadas de audiencia
 * - Analizar SPL, cobertura, coherencia por zona
 * - Comparar rendimiento entre zonas
 * - Usar presets para diferentes tipos de venues
 *
 * Uso típico:
 * ```typescript
 * const result = analyzeFlexibleZones(zones, sources, options);
 * ```
 */

// Re-export all types
export * from './types';

// Re-export geometry utilities
export {
  isPointInShape,
  isPointInRectangle,
  isPointInPolygon,
  isPointInCircle,
  isPointInEllipse,
  calculateShapeArea,
  calculatePolygonArea,
  calculateShapeCentroid,
  calculatePolygonCentroid,
  calculateBoundingBox,
  generateZoneSamplingPoints,
  generateMultiZoneSamplingGrid,
  identifyZoneForPoint,
  identifyAllZonesForPoint,
  rotatePoint,
  getRectangleVertices,
  distance2D,
  rectangleToPolygon,
  circleToPolygon,
  ellipseToPolygon,
  doZonesOverlap,
  calculateShapePerimeter
} from './geometry';

// Re-export analysis functions
export {
  calculateSPLAtPoint,
  calculateZoneSPLStats,
  calculateZoneCoverage,
  calculateZoneTimeAnalysis,
  calculateZoneLFAnalysis,
  calculateZoneCoherenceAnalysis,
  detectZoneIssues,
  calculateZoneScore,
  determineZoneStatus,
  generateZoneRecommendations,
  analyzeZone
} from './zoneAnalysis';

// Re-export comparison and presets
export {
  compareZones,
  generateAllComparisons,
  generateZoneRanking,
  generateWeightedRanking,
  identifyExtremeZones,
  CLUB_PRESET,
  THEATER_PRESET,
  ARENA_PRESET,
  FESTIVAL_PRESET,
  ZONE_PRESETS,
  instantiatePreset,
  createCustomZone
} from './comparison';

// ============================================================================
// IMPORTS
// ============================================================================

import {
  ZoneDefinition,
  ZoneAnalysisResult,
  ZoneAnalysisSource,
  FlexibleZonesResult,
  FlexibleZonesOptions,
  ZoneStatus,
  ZonePriority
} from './types';

import { analyzeZone } from './zoneAnalysis';

import {
  generateAllComparisons,
  generateZoneRanking,
  generateWeightedRanking,
  identifyExtremeZones
} from './comparison';

import { calculateShapeArea } from './geometry';

// ============================================================================
// DEFAULT OPTIONS
// ============================================================================

const DEFAULT_OPTIONS: Required<FlexibleZonesOptions> = {
  resolution: 1,
  includeCoherence: true,
  includeTimingAnalysis: true,
  includeLFAnalysis: true,
  crossoverFrequency: 100,
  generateComparisons: true,
  speedOfSound: 343,
  referencePoint: { x: 0, y: 25, z: 1.2 }
};

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Realiza análisis completo de todas las zonas
 *
 * @param zones - Definiciones de zonas
 * @param sources - Fuentes de sonido
 * @param options - Opciones de análisis
 */
export const analyzeFlexibleZones = (
  zones: ZoneDefinition[],
  sources: ZoneAnalysisSource[],
  options: FlexibleZonesOptions = {}
): FlexibleZonesResult => {
  const startTime = performance.now();

  // Merge con defaults
  const opts: Required<FlexibleZonesOptions> = {
    ...DEFAULT_OPTIONS,
    ...options
  };

  // Filtrar zonas habilitadas
  const enabledZones = zones.filter(z => z.enabled);

  if (enabledZones.length === 0) {
    return createEmptyResult(startTime);
  }

  // Analizar cada zona
  const results: ZoneAnalysisResult[] = enabledZones.map(zone =>
    analyzeZone(zone, sources, opts)
  );

  // Generar ranking
  const ranking = generateZoneRanking(results);
  const weightedRanking = generateWeightedRanking(results, enabledZones);

  // Generar comparaciones (si se solicita)
  const comparisons = opts.generateComparisons
    ? generateAllComparisons(results)
    : [];

  // Identificar mejor y peor zona
  const { best, worst } = identifyExtremeZones(results);

  // Calcular estadísticas globales
  const globalStats = calculateGlobalStats(results, enabledZones);

  // Generar warnings globales
  const warnings = generateGlobalWarnings(results, enabledZones);

  // Generar resumen
  const summary = generateSummary(results, enabledZones, best, worst, weightedRanking);

  const endTime = performance.now();

  return {
    enabled: true,
    zones: enabledZones,
    results,
    ranking,
    comparisons,
    globalStats,
    warnings,
    computeTimeMs: endTime - startTime,
    summary
  };
};

// ============================================================================
// GLOBAL STATISTICS
// ============================================================================

/**
 * Calcula estadísticas globales de todas las zonas
 */
const calculateGlobalStats = (
  results: ZoneAnalysisResult[],
  zones: ZoneDefinition[]
): FlexibleZonesResult['globalStats'] => {
  if (results.length === 0) {
    return {
      avgSPL: 0,
      avgCoverage: 0,
      avgScore: 0,
      zonesMetingTargets: 0,
      totalZones: 0,
      totalArea: 0
    };
  }

  // Promedios
  const totalSPL = results.reduce((sum, r) => sum + r.splStats.avg, 0);
  const totalCoverage = results.reduce((sum, r) => sum + r.coverage.coverage6dB, 0);
  const totalScore = results.reduce((sum, r) => sum + r.overallScore, 0);

  // Zonas que cumplen objetivos
  const zonesMetingTargets = results.filter(r => r.meetsSPLTargets && r.meetsRequirements).length;

  // Área total
  const totalArea = zones.reduce((sum, z) => sum + calculateShapeArea(z.shape), 0);

  return {
    avgSPL: totalSPL / results.length,
    avgCoverage: totalCoverage / results.length,
    avgScore: totalScore / results.length,
    zonesMetingTargets,
    totalZones: results.length,
    totalArea
  };
};

// ============================================================================
// GLOBAL WARNINGS
// ============================================================================

/**
 * Genera warnings globales basados en el análisis
 */
const generateGlobalWarnings = (
  results: ZoneAnalysisResult[],
  zones: ZoneDefinition[]
): FlexibleZonesResult['warnings'] => {
  const warnings: FlexibleZonesResult['warnings'] = [];

  // Zonas críticas con score bajo
  const criticalZonesWithLowScore = results.filter(r => {
    const zone = zones.find(z => z.id === r.zoneId);
    return zone?.priority === 'critical' && r.overallScore < 60;
  });

  if (criticalZonesWithLowScore.length > 0) {
    warnings.push({
      severity: 'critical',
      code: 'CRITICAL_ZONES_LOW_SCORE',
      message: `${criticalZonesWithLowScore.length} zona(s) de prioridad crítica tienen score bajo`,
      affectedZones: criticalZonesWithLowScore.map(r => r.zoneId)
    });
  }

  // Zonas que no cumplen objetivos de SPL
  const zonesNotMeetingSPL = results.filter(r => !r.meetsSPLTargets);
  if (zonesNotMeetingSPL.length > results.length * 0.3) {
    warnings.push({
      severity: 'warning',
      code: 'MANY_ZONES_NOT_MEETING_SPL',
      message: `${zonesNotMeetingSPL.length} de ${results.length} zonas no cumplen objetivos de SPL`,
      affectedZones: zonesNotMeetingSPL.map(r => r.zoneId)
    });
  }

  // Alta variación entre zonas
  if (results.length > 1) {
    const scores = results.map(r => r.overallScore);
    const maxScore = Math.max(...scores);
    const minScore = Math.min(...scores);

    if (maxScore - minScore > 30) {
      warnings.push({
        severity: 'warning',
        code: 'HIGH_ZONE_VARIANCE',
        message: `Alta variación entre zonas: ${(maxScore - minScore).toFixed(0)} puntos de diferencia`,
        affectedZones: results.filter(r => r.overallScore < minScore + 15).map(r => r.zoneId)
      });
    }
  }

  // Issues críticos repetidos
  const criticalIssues = results.flatMap(r => r.issues.filter(i => i.severity === 'critical'));
  const issueCodeCounts = new Map<string, number>();
  for (const issue of criticalIssues) {
    issueCodeCounts.set(issue.code, (issueCodeCounts.get(issue.code) || 0) + 1);
  }

  for (const [code, count] of issueCodeCounts) {
    if (count >= 2) {
      warnings.push({
        severity: 'critical',
        code: 'REPEATED_CRITICAL_ISSUE',
        message: `Problema "${code}" repetido en ${count} zonas`
      });
    }
  }

  return warnings;
};

// ============================================================================
// SUMMARY GENERATION
// ============================================================================

/**
 * Genera resumen ejecutivo del análisis
 */
const generateSummary = (
  results: ZoneAnalysisResult[],
  zones: ZoneDefinition[],
  best: ZoneAnalysisResult,
  worst: ZoneAnalysisResult,
  weightedRanking: { score: number }[]
): FlexibleZonesResult['summary'] => {
  // Score ponderado (promedio de weighted ranking)
  const weightedScore = weightedRanking.length > 0
    ? weightedRanking.reduce((sum, r) => sum + r.score, 0) / weightedRanking.length
    : 0;

  // Determinar estado general
  let overallStatus: ZoneStatus;
  if (weightedScore >= 85) overallStatus = 'excellent';
  else if (weightedScore >= 70) overallStatus = 'good';
  else if (weightedScore >= 55) overallStatus = 'acceptable';
  else if (weightedScore >= 40) overallStatus = 'needs-attention';
  else overallStatus = 'critical';

  // Generar recomendación principal
  let primaryRecommendation = '';

  if (overallStatus === 'excellent') {
    primaryRecommendation = 'Sistema bien optimizado. Todas las zonas tienen buen rendimiento.';
  } else if (overallStatus === 'good') {
    primaryRecommendation = `Buen rendimiento general. Considerar mejoras en "${worst.zoneName}".`;
  } else if (overallStatus === 'acceptable') {
    primaryRecommendation = `Rendimiento aceptable. Priorizar mejoras en zonas de alta prioridad.`;
  } else {
    // Encontrar el issue más común
    const allIssues = results.flatMap(r => r.issues);
    const issueCounts = new Map<string, number>();
    for (const issue of allIssues) {
      issueCounts.set(issue.code, (issueCounts.get(issue.code) || 0) + 1);
    }

    let mostCommonIssue = '';
    let maxCount = 0;
    for (const [code, count] of issueCounts) {
      if (count > maxCount) {
        maxCount = count;
        mostCommonIssue = code;
      }
    }

    switch (mostCommonIssue) {
      case 'LOW_COVERAGE':
        primaryRecommendation = 'Cobertura insuficiente. Revisar ángulos de arrays y agregar fills.';
        break;
      case 'LOW_COHERENCE':
        primaryRecommendation = 'Problemas de coherencia subs/PA. Verificar delay y polaridad.';
        break;
      case 'SPL_BELOW_MINIMUM':
        primaryRecommendation = 'SPL insuficiente. Aumentar nivel o agregar fuentes.';
        break;
      default:
        primaryRecommendation = 'Sistema requiere optimización. Revisar issues por zona.';
    }
  }

  return {
    overallStatus,
    weightedScore,
    bestZone: {
      id: best.zoneId,
      name: best.zoneName,
      score: best.overallScore
    },
    worstZone: {
      id: worst.zoneId,
      name: worst.zoneName,
      score: worst.overallScore
    },
    primaryRecommendation
  };
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Crea resultado vacío cuando no hay zonas
 */
const createEmptyResult = (startTime: number): FlexibleZonesResult => {
  const endTime = performance.now();

  return {
    enabled: false,
    zones: [],
    results: [],
    ranking: [],
    comparisons: [],
    globalStats: {
      avgSPL: 0,
      avgCoverage: 0,
      avgScore: 0,
      zonesMetingTargets: 0,
      totalZones: 0,
      totalArea: 0
    },
    warnings: [{
      severity: 'info',
      code: 'NO_ZONES',
      message: 'No hay zonas habilitadas para analizar'
    }],
    computeTimeMs: endTime - startTime,
    summary: {
      overallStatus: 'critical',
      weightedScore: 0,
      bestZone: { id: '', name: 'N/A', score: 0 },
      worstZone: { id: '', name: 'N/A', score: 0 },
      primaryRecommendation: 'Agregar zonas para iniciar análisis.'
    }
  };
};

// ============================================================================
// QUICK ANALYSIS FUNCTIONS
// ============================================================================

/**
 * Análisis rápido de una sola zona
 */
export const quickZoneAnalysis = (
  zone: ZoneDefinition,
  sources: ZoneAnalysisSource[],
  options: FlexibleZonesOptions = {}
): ZoneAnalysisResult => {
  return analyzeZone(zone, sources, {
    ...DEFAULT_OPTIONS,
    ...options
  });
};

/**
 * Obtiene el área total de todas las zonas
 */
export const calculateTotalZonesArea = (zones: ZoneDefinition[]): number => {
  return zones
    .filter(z => z.enabled)
    .reduce((sum, z) => sum + calculateShapeArea(z.shape), 0);
};

/**
 * Filtra zonas por prioridad
 */
export const filterZonesByPriority = (
  zones: ZoneDefinition[],
  minPriority: ZonePriority
): ZoneDefinition[] => {
  const priorityOrder: Record<ZonePriority, number> = {
    'critical': 5,
    'high': 4,
    'medium': 3,
    'low': 2,
    'reference-only': 1
  };

  const minOrder = priorityOrder[minPriority];

  return zones.filter(z => priorityOrder[z.priority] >= minOrder);
};

// ============================================================================
// CONSTANTS EXPORT
// ============================================================================

export const ZONE_CONSTANTS = {
  /** Categorías de zona disponibles */
  ZONE_CATEGORIES: [
    'vip', 'front', 'middle', 'rear', 'side-left', 'side-right',
    'balcony', 'stage', 'mix-position', 'delay-zone', 'frontfill-zone',
    'sub-zone', 'custom'
  ] as const,

  /** Prioridades disponibles */
  ZONE_PRIORITIES: ['critical', 'high', 'medium', 'low', 'reference-only'] as const,

  /** Colores sugeridos por categoría */
  CATEGORY_COLORS: {
    'vip': '#FFD700',
    'front': '#FF6B6B',
    'middle': '#4ECDC4',
    'rear': '#45B7D1',
    'side-left': '#96CEB4',
    'side-right': '#96CEB4',
    'balcony': '#DDA0DD',
    'stage': '#808080',
    'mix-position': '#FFE66D',
    'delay-zone': '#F39C12',
    'frontfill-zone': '#E74C3C',
    'sub-zone': '#9B59B6',
    'custom': '#888888'
  } as const,

  /** Objetivos de SPL por defecto según categoría */
  DEFAULT_SPL_TARGETS: {
    'vip': { minimum: 98, target: 106, maximum: 112 },
    'front': { minimum: 100, target: 108, maximum: 115 },
    'middle': { minimum: 95, target: 103, maximum: 110 },
    'rear': { minimum: 90, target: 98, maximum: 105 },
    'balcony': { minimum: 88, target: 96, maximum: 103 },
    'mix-position': { minimum: 92, target: 100, maximum: 106 },
    'delay-zone': { minimum: 90, target: 100, maximum: 108 }
  } as const
} as const;
