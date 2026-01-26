/**
 * UNIFIED PA ANALYSIS SYSTEM - MAIN MODULE
 *
 * Sistema unificado de análisis de PA profesional que integra:
 * - Subwoofer Analysis Engine
 * - Time Alignment System
 * - Crossover Integration
 * - Flexible Zones
 *
 * Proporciona una única función para análisis completo del sistema.
 *
 * Uso típico:
 * ```typescript
 * const result = await analyzePA(sources, venue, zones, options);
 * ```
 */

// Re-export all types
export * from './types';

// Re-export adapter
export {
  appStateToSources,
  appStateToVenue,
  appStateToOptions,
  AppStateAdapter
} from './appStateAdapter';

// Re-export result integrator
export { enrichAnalysisWithExistingData } from './resultIntegrator';

// Re-export helpers
export {
  DEFAULT_UNIFIED_OPTIONS,
  toSubwooferElement,
  toTimeAlignmentSource,
  toCrossoverSource,
  toZoneAnalysisSource,
  calculateAdjustedSpeedOfSound
} from './orchestrator';

export {
  aggregateMetrics,
  aggregateWarnings,
  generateSummary,
  calculateSPLScore,
  calculateCoverageScore,
  calculateCoherenceScore,
  calculateTimingScore,
  calculateSubwooferScore
} from './aggregator';

export {
  generateRecommendations,
  generateProcessorPreset,
  generateQuickFixes,
  calculateRecommendationImpact
} from './recommendations';

// ============================================================================
// IMPORTS
// ============================================================================

import {
  UnifiedSource,
  VenueDefinition,
  UnifiedAnalysisOptions,
  UnifiedAnalysisResult,
  ANALYSIS_PROFILES
} from './types';

import { ZoneDefinition } from '../flexibleZones/types';

import {
  DEFAULT_UNIFIED_OPTIONS,
  orchestrateAnalysis,
  calculateAdjustedSpeedOfSound
} from './orchestrator';

import {
  aggregateMetrics,
  aggregateWarnings,
  generateSummary
} from './aggregator';

import {
  generateRecommendations,
  generateProcessorPreset
} from './recommendations';

// ============================================================================
// ENGINE VERSION
// ============================================================================

export const ENGINE_VERSION = '1.0.0';

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Realiza análisis completo unificado del sistema de PA
 *
 * @param sources - Todas las fuentes de sonido
 * @param venue - Definición del venue
 * @param zones - Zonas de análisis (opcional)
 * @param options - Opciones de análisis
 * @returns Resultado completo del análisis
 *
 * @example
 * ```typescript
 * const result = await analyzePA(sources, venue, zones, {
 *   crossoverFrequency: 100,
 *   includeSubwooferAnalysis: true
 * });
 *
 * console.log(result.summary.oneLiner);
 * console.log(result.metrics.overallScore);
 * ```
 */
export const analyzePA = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  zones: ZoneDefinition[] = [],
  options: UnifiedAnalysisOptions = {}
): Promise<UnifiedAnalysisResult> => {
  const startTime = performance.now();

  // Merge con defaults
  const opts = {
    ...DEFAULT_UNIFIED_OPTIONS,
    ...options,
    zones: zones.length > 0 ? zones : (options.zones || [])
  };

  // Ajustar velocidad del sonido si se especifica temperatura
  if (options.temperature !== undefined) {
    opts.speedOfSound = calculateAdjustedSpeedOfSound(
      options.temperature,
      options.humidity || 50
    );
  }

  // Validar inputs
  const enabledSources = sources.filter(s => s.enabled);

  if (enabledSources.length === 0) {
    return createEmptyResult(sources, venue, zones, opts, startTime);
  }

  // Ejecutar análisis orquestado
  const orchestrationResult = await orchestrateAnalysis(
    sources,
    venue,
    opts.zones,
    opts
  );

  // Agregar métricas
  const metrics = aggregateMetrics(
    orchestrationResult.subwooferAnalysis,
    orchestrationResult.timeAlignmentAnalysis,
    orchestrationResult.crossoverAnalysis,
    orchestrationResult.zoneAnalysis
  );

  // Agregar warnings
  const warnings = aggregateWarnings(
    orchestrationResult.subwooferAnalysis,
    orchestrationResult.timeAlignmentAnalysis,
    orchestrationResult.crossoverAnalysis,
    orchestrationResult.zoneAnalysis
  );

  // Generar recomendaciones
  const recommendations = generateRecommendations(
    sources,
    warnings,
    metrics,
    orchestrationResult.subwooferAnalysis,
    orchestrationResult.timeAlignmentAnalysis,
    orchestrationResult.crossoverAnalysis,
    orchestrationResult.zoneAnalysis
  );

  // Generar preset de procesador
  const processorPreset = generateProcessorPreset(
    sources,
    recommendations,
    orchestrationResult.crossoverAnalysis,
    orchestrationResult.timeAlignmentAnalysis
  );

  // Generar resumen
  const summary = generateSummary(
    metrics,
    warnings,
    orchestrationResult.subwooferAnalysis,
    orchestrationResult.timeAlignmentAnalysis,
    orchestrationResult.crossoverAnalysis,
    orchestrationResult.zoneAnalysis
  );

  const endTime = performance.now();

  return {
    enabled: true,
    timestamp: new Date(),
    engineVersion: ENGINE_VERSION,
    sources,
    venue,
    zones: opts.zones,
    options: opts,
    subwooferAnalysis: orchestrationResult.subwooferAnalysis,
    timeAlignmentAnalysis: orchestrationResult.timeAlignmentAnalysis,
    crossoverAnalysis: orchestrationResult.crossoverAnalysis,
    zoneAnalysis: orchestrationResult.zoneAnalysis,
    metrics,
    warnings,
    recommendations,
    processorPreset,
    computeTimeMs: endTime - startTime,
    moduleTimings: {
      ...orchestrationResult.timings,
      aggregation: (endTime - startTime) - orchestrationResult.totalTimeMs
    },
    summary
  };
};

// ============================================================================
// PROFILE-BASED ANALYSIS
// ============================================================================

/**
 * Análisis con perfil predefinido
 *
 * @example
 * ```typescript
 * // Análisis rápido
 * const result = await analyzePAWithProfile(sources, venue, zones, 'quick');
 *
 * // Análisis detallado
 * const result = await analyzePAWithProfile(sources, venue, zones, 'detailed');
 * ```
 */
export const analyzePAWithProfile = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  zones: ZoneDefinition[] = [],
  profileName: keyof typeof ANALYSIS_PROFILES
): Promise<UnifiedAnalysisResult> => {
  const profile = ANALYSIS_PROFILES[profileName];

  if (!profile) {
    throw new Error(`Profile '${profileName}' not found. Available: ${Object.keys(ANALYSIS_PROFILES).join(', ')}`);
  }

  return analyzePA(sources, venue, zones, profile.options);
};

// ============================================================================
// QUICK ANALYSIS FUNCTIONS
// ============================================================================

/**
 * Análisis rápido solo de SPL y cobertura
 */
export const quickSPLCheck = async (
  sources: UnifiedSource[],
  venue: VenueDefinition
): Promise<{
  avgSPL: number;
  coverage: number;
  uniformity: number;
}> => {
  const result = await analyzePA(sources, venue, [], {
    fastMode: true,
    includeSubwooferAnalysis: false,
    includeTimeAlignment: false,
    includeCrossoverAnalysis: false,
    includeZoneAnalysis: false,
    resolution: 4
  });

  return {
    avgSPL: result.metrics.avgSPL,
    coverage: result.metrics.coverage6dB,
    uniformity: result.metrics.splUniformity
  };
};

/**
 * Verificación rápida de coherencia subs/PA
 */
export const quickCoherenceCheck = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  crossoverFrequency: number = 100
): Promise<{
  avgCoherence: number;
  needsPolarityInversion: boolean;
  suggestedDelay: number;
}> => {
  const result = await analyzePA(sources, venue, [], {
    fastMode: true,
    includeSubwooferAnalysis: false,
    includeTimeAlignment: false,
    includeCrossoverAnalysis: true,
    includeZoneAnalysis: false,
    crossoverFrequency,
    resolution: 4
  });

  const needsPolarityInversion = result.crossoverAnalysis?.summary.needsPolarityAdjustment || false;
  const suggestedDelay = result.crossoverAnalysis?.alignmentRecommendations[0]?.recommendedDelay || 0;

  return {
    avgCoherence: result.metrics.avgCoherence,
    needsPolarityInversion,
    suggestedDelay
  };
};

/**
 * Verificación rápida de timing
 */
export const quickTimingCheck = async (
  sources: UnifiedSource[],
  venue: VenueDefinition
): Promise<{
  alignedSources: number;
  totalSources: number;
  maxDelayError: number;
  recommendations: string[];
}> => {
  const result = await analyzePA(sources, venue, [], {
    fastMode: true,
    includeSubwooferAnalysis: false,
    includeTimeAlignment: true,
    includeCrossoverAnalysis: false,
    includeZoneAnalysis: false
  });

  const delayTowers = result.timeAlignmentAnalysis?.delayTowerAlignments || [];
  const frontfills = result.timeAlignmentAnalysis?.frontfillAlignments || [];

  const alignedDelays = delayTowers.filter(
    a => a.alignmentStatus === 'perfect' || a.alignmentStatus === 'good'
  ).length;
  const alignedFrontfills = frontfills.filter(a => a.status === 'optimal').length;

  return {
    alignedSources: alignedDelays + alignedFrontfills,
    totalSources: delayTowers.length + frontfills.length,
    maxDelayError: result.timeAlignmentAnalysis?.summary.maxDelayError || 0,
    recommendations: result.recommendations
      .filter(r => r.improvesCategories.includes('timing'))
      .map(r => r.title)
  };
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Crea resultado vacío para cuando no hay fuentes
 */
const createEmptyResult = (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  zones: ZoneDefinition[],
  options: UnifiedAnalysisOptions,
  startTime: number
): UnifiedAnalysisResult => {
  const endTime = performance.now();

  return {
    enabled: false,
    timestamp: new Date(),
    engineVersion: ENGINE_VERSION,
    sources,
    venue,
    zones,
    options,
    subwooferAnalysis: null,
    timeAlignmentAnalysis: null,
    crossoverAnalysis: null,
    zoneAnalysis: null,
    metrics: {
      avgSPL: 0,
      minSPL: 0,
      maxSPL: 0,
      splUniformity: 0,
      coverage6dB: 0,
      coverageTarget: 0,
      avgCoherence: 0,
      goodCoherencePercent: 0,
      avgTemporalSpread: 0,
      correctTimingPercent: 0,
      avgSubRearRejection: 0,
      subUniformity: 0,
      overallScore: 0
    },
    warnings: [{
      id: 'no-sources',
      severity: 'info',
      category: 'system',
      code: 'NO_SOURCES',
      message: 'No hay fuentes habilitadas para analizar',
      source: 'unified'
    }],
    recommendations: [],
    processorPreset: {
      name: 'Empty',
      description: 'No hay fuentes para configurar',
      sourceSettings: [],
      notes: [],
      verificationSteps: []
    },
    computeTimeMs: endTime - startTime,
    moduleTimings: {
      subwoofer: 0,
      timeAlignment: 0,
      crossover: 0,
      zones: 0,
      aggregation: 0
    },
    summary: {
      status: 'critical',
      overallScore: 0,
      categoryScores: {
        spl: 0,
        coverage: 0,
        coherence: 0,
        timing: 0,
        subwoofer: 0
      },
      warningCounts: { critical: 0, warning: 0, info: 1 },
      topIssues: ['No hay fuentes de sonido habilitadas'],
      topRecommendations: ['Agregar y habilitar fuentes de sonido'],
      oneLiner: 'Sin fuentes de sonido para analizar.',
      paragraph: 'No se encontraron fuentes de sonido habilitadas. Agregue fuentes y habilítelas para iniciar el análisis.'
    }
  };
};

// ============================================================================
// UTILITY EXPORTS
// ============================================================================

/**
 * Crea una fuente unificada con valores por defecto
 */
export const createSource = (
  id: string,
  name: string,
  type: UnifiedSource['type'],
  position: UnifiedSource['position'],
  options: Partial<UnifiedSource> = {}
): UnifiedSource => ({
  id,
  name,
  type,
  position,
  orientation: 0,
  tilt: 0,
  delay: 0,
  gain: 0,
  polarity: 'normal',
  nominalSPL: type === 'subwoofer' ? 135 : 140,
  model: 'Generic',
  enabled: true,
  ...options
});

/**
 * Crea definición de venue con valores por defecto
 */
export const createVenue = (
  name: string,
  bounds: VenueDefinition['bounds'],
  options: Partial<VenueDefinition> = {}
): VenueDefinition => ({
  name,
  type: 'custom',
  bounds,
  ceilingHeight: null,
  ...options
});

// ============================================================================
// CONSTANTS EXPORT
// ============================================================================

export { ANALYSIS_PROFILES };

export const UNIFIED_CONSTANTS = {
  /** Velocidad del sonido estándar (m/s) */
  STANDARD_SPEED_OF_SOUND: 343,

  /** Altura del oyente estándar (m) */
  STANDARD_LISTENER_HEIGHT: 1.2,

  /** Frecuencia de crossover por defecto (Hz) */
  DEFAULT_CROSSOVER_FREQUENCY: 100,

  /** Umbrales de score por estado */
  SCORE_THRESHOLDS: {
    excellent: 85,
    good: 70,
    acceptable: 55,
    needsOptimization: 40
  },

  /** Tipos de fuente soportados */
  SOURCE_TYPES: [
    'main-pa',
    'delay-tower',
    'frontfill',
    'sidefill',
    'outfill',
    'subwoofer',
    'infill',
    'monitor'
  ] as const,

  /** SPL nominal por tipo de fuente */
  DEFAULT_SPL_BY_TYPE: {
    'main-pa': 140,
    'delay-tower': 138,
    'frontfill': 125,
    'sidefill': 130,
    'outfill': 135,
    'subwoofer': 135,
    'infill': 128,
    'monitor': 130
  } as const
} as const;
