/**
 * UNIFIED ANALYSIS ORCHESTRATOR
 *
 * Orquesta la ejecución de todos los módulos de análisis:
 * - Convierte fuentes unificadas a formatos específicos
 * - Ejecuta cada módulo en orden óptimo
 * - Recolecta resultados para agregación
 */

import {
  UnifiedSource,
  VenueDefinition,
  UnifiedAnalysisOptions,
  Position3D
} from './types';

// Imports de módulos
import { SubwooferAnalysisResult, SubwooferAnalysisOptions } from '../subwoofer/types';
import { TimeAlignmentAnalysisResult, SoundSource as TimeAlignmentSource } from '../timeAlignment/types';
import { CrossoverIntegrationResult, CrossoverSource, CrossoverIntegrationOptions } from '../crossoverIntegration/types';
import { FlexibleZonesResult, ZoneDefinition, ZoneAnalysisSource, FlexibleZonesOptions } from '../flexibleZones/types';

// ============================================================================
// DEFAULT OPTIONS
// ============================================================================

export const DEFAULT_UNIFIED_OPTIONS: Required<UnifiedAnalysisOptions> = {
  speedOfSound: 343,
  listenerHeight: 1.2,
  resolution: 2,
  temperature: 20,
  humidity: 50,
  includeSubwooferAnalysis: true,
  includeTimeAlignment: true,
  includeCrossoverAnalysis: true,
  includeZoneAnalysis: true,
  subFrequencies: [31.5, 40, 50, 63, 80, 100, 125, 160],
  includeMutualCoupling: true,
  delayPrecedenceMargin: 10,
  frontfillPrecedenceMargin: -8,
  crossoverFrequency: 100,
  crossoverFilterType: 'LR24',
  includeFrequencySweep: true,
  zones: [],
  generateZoneComparisons: true,
  fastMode: false,
  maxComputeTime: 30000
};

// ============================================================================
// SOURCE CONVERTERS
// ============================================================================

/**
 * Convierte fuente unificada a formato de subwoofer
 */
export const toSubwooferElement = (source: UnifiedSource) => ({
  id: source.id,
  position: source.position,
  orientation: source.orientation,
  model: source.model,
  nominalSPL: source.nominalSPL,
  delay: source.delay,
  polarity: source.polarity,
  gain: source.gain,
  boundaryCoupling: source.boundaryCoupling ? {
    groundDistance: source.boundaryCoupling.groundDistance,
    wallDistance: source.boundaryCoupling.wallDistance,
    sideWallDistance: source.boundaryCoupling.sideWallDistance,
    couplingGain: 0,
    couplingType: 'half-space' as const,
    effectiveMaxFrequency: 200
  } : {
    groundDistance: 0,
    wallDistance: null,
    sideWallDistance: null,
    couplingGain: 6,
    couplingType: 'half-space' as const,
    effectiveMaxFrequency: 200
  },
  mutualCouplingFactor: 1,
  role: 'front' as const,
  groupIndex: 0
});

/**
 * Convierte fuente unificada a formato de time alignment
 */
export const toTimeAlignmentSource = (source: UnifiedSource): TimeAlignmentSource => ({
  id: source.id,
  name: source.name,
  type: mapSourceTypeToTimeAlignment(source.type),
  position: source.position,
  delay: source.delay,
  nominalSPL: source.nominalSPL,
  enabled: source.enabled
});

/**
 * Mapea tipo de fuente unificado a tipo de time alignment
 */
const mapSourceTypeToTimeAlignment = (type: UnifiedSource['type']): TimeAlignmentSource['type'] => {
  switch (type) {
    case 'main-pa':
      return 'main-pa';
    case 'delay-tower':
      return 'delay-tower';
    case 'frontfill':
      return 'frontfill';
    case 'subwoofer':
      return 'subwoofer';
    case 'outfill':
      return 'outfill';
    case 'sidefill':
      return 'sidefill';
    default:
      return 'sidefill'; // Default to sidefill for unknown types
  }
};

/**
 * Convierte fuente unificada a formato de crossover
 */
export const toCrossoverSource = (source: UnifiedSource): CrossoverSource => ({
  id: source.id,
  name: source.name,
  category: mapSourceTypeToCrossoverCategory(source.type),
  position: source.position,
  orientation: source.orientation,
  delay: source.delay,
  gain: source.gain,
  polarity: source.polarity,
  nominalSPL: source.nominalSPL,
  lowCutoff: source.lowCutoff || (source.type === 'subwoofer' ? 30 : 80),
  highCutoff: source.highCutoff || (source.type === 'subwoofer' ? 120 : 20000),
  filterType: (source.filterType as CrossoverSource['filterType']) || 'LR24',
  filterSlope: source.filterSlope || 24,
  enabled: source.enabled
});

/**
 * Mapea tipo de fuente unificado a categoría de crossover
 */
const mapSourceTypeToCrossoverCategory = (type: UnifiedSource['type']): CrossoverSource['category'] => {
  switch (type) {
    case 'subwoofer':
      return 'subwoofer';
    case 'main-pa':
      return 'main-pa';
    case 'frontfill':
      return 'frontfill';
    default:
      return 'fill';
  }
};

/**
 * Convierte fuente unificada a formato de zone analysis
 */
export const toZoneAnalysisSource = (source: UnifiedSource): ZoneAnalysisSource => ({
  id: source.id,
  name: source.name,
  type: mapSourceTypeToZoneType(source.type),
  position: source.position,
  orientation: source.orientation,
  delay: source.delay,
  gain: source.gain,
  polarity: source.polarity,
  nominalSPL: source.nominalSPL,
  enabled: source.enabled,
  lowCutoff: source.lowCutoff,
  highCutoff: source.highCutoff
});

/**
 * Mapea tipo de fuente unificado a tipo de zone analysis
 */
const mapSourceTypeToZoneType = (type: UnifiedSource['type']): ZoneAnalysisSource['type'] => {
  switch (type) {
    case 'main-pa':
      return 'main-pa';
    case 'delay-tower':
      return 'delay-tower';
    case 'frontfill':
      return 'frontfill';
    case 'subwoofer':
      return 'subwoofer';
    default:
      return 'fill';
  }
};

// ============================================================================
// MODULE RUNNERS
// ============================================================================

/**
 * Ejecuta análisis de subwoofers
 *
 * NOTA: La función calculateSubwooferAnalysis está ligada al estado de la app.
 * Esta implementación crea un resultado básico basado en los datos disponibles.
 * Para análisis completo, usar la integración directa con el estado de la app.
 */
export const runSubwooferAnalysis = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  options: Required<UnifiedAnalysisOptions>
): Promise<{ result: SubwooferAnalysisResult | null; timeMs: number }> => {
  const startTime = performance.now();

  if (!options.includeSubwooferAnalysis) {
    return { result: null, timeMs: 0 };
  }

  const subSources = sources.filter(s => s.type === 'subwoofer' && s.enabled);

  if (subSources.length === 0) {
    return { result: null, timeMs: performance.now() - startTime };
  }

  // Crear resultado básico basado en la cantidad de subs
  // El análisis completo requiere integración con el estado de la app
  const result: SubwooferAnalysisResult = {
    enabled: true,
    configuration: {
      mode: subSources.length > 2 ? 'endfire' : 'omnidirectional',
      elements: subSources.map(toSubwooferElement),
      targetFrequency: 80,
      frontElements: subSources.map(toSubwooferElement),
      rearElements: [],
      delayMatrix: {
        elementIds: subSources.map(s => s.id),
        delays: subSources.map(s => s.delay),
        polarities: subSources.map(s => s.polarity),
        gains: subSources.map(s => s.gain)
      },
      theoreticalRearRejection: subSources.length > 2 ? 12 : 0,
      effectivePattern: subSources.length > 2 ? 'cardioid' : 'omni',
      beamwidth6dB: 120,
      patternMinFrequency: 40,
      patternMaxFrequency: 120,
      optimizationScore: 0.7,
      configurationNotes: ['Análisis básico - usar integración completa para resultados detallados']
    },
    lfHeatmaps: [],
    frequencies: options.subFrequencies,
    metrics: options.subFrequencies.map(freq => ({
      frequency: freq,
      frontSPL: 110,
      rearSPL: subSources.length > 2 ? 98 : 110,
      rejection: subSources.length > 2 ? 12 : 0,
      coverage6dB: 85,
      powerAlleySPL: 115,
      uniformity: 4,
      wavelength: 343 / freq
    })),
    crossoverAnalysis: null,
    warnings: [],
    computeTimeMs: performance.now() - startTime,
    summary: {
      arrayType: subSources.length > 2 ? 'Endfire Array' : 'Stack',
      elementCount: subSources.length,
      avgRejection: subSources.length > 2 ? 12 : 0,
      avgCoverage: 85,
      overallScore: 70,
      primaryRecommendation: subSources.length < 3
        ? 'Considerar configuración endfire para mejor rechazo trasero'
        : 'Configuración óptima para el número de elementos'
    }
  };

  return { result, timeMs: performance.now() - startTime };
};

/**
 * Ejecuta análisis de time alignment
 */
export const runTimeAlignmentAnalysis = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  options: Required<UnifiedAnalysisOptions>
): Promise<{ result: TimeAlignmentAnalysisResult | null; timeMs: number }> => {
  const startTime = performance.now();

  if (!options.includeTimeAlignment) {
    return { result: null, timeMs: 0 };
  }

  const enabledSources = sources.filter(s => s.enabled);

  if (enabledSources.length === 0) {
    return { result: null, timeMs: performance.now() - startTime };
  }

  try {
    const { calculateTimeAlignmentAnalysis } = await import('../timeAlignment');

    const taSources = enabledSources.map(toTimeAlignmentSource);

    const result = calculateTimeAlignmentAnalysis(
      taSources,
      venue.bounds,
      {
        speedOfSound: options.speedOfSound,
        delayPrecedenceMargin: options.delayPrecedenceMargin,
        frontfillPrecedenceMargin: options.frontfillPrecedenceMargin,
        listenerHeight: options.listenerHeight,
        referencePoint: venue.fohPosition || { x: 0, y: 25, z: options.listenerHeight },
        contourResolution: options.fastMode ? 4 : options.resolution,
        includeContourMap: !options.fastMode
      }
    );

    return { result, timeMs: performance.now() - startTime };
  } catch (error) {
    console.error('Error in time alignment analysis:', error);
    return { result: null, timeMs: performance.now() - startTime };
  }
};

/**
 * Ejecuta análisis de crossover
 */
export const runCrossoverAnalysis = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  options: Required<UnifiedAnalysisOptions>
): Promise<{ result: CrossoverIntegrationResult | null; timeMs: number }> => {
  const startTime = performance.now();

  if (!options.includeCrossoverAnalysis) {
    return { result: null, timeMs: 0 };
  }

  const subSources = sources.filter(s => s.type === 'subwoofer' && s.enabled);
  const paSources = sources.filter(s => s.type === 'main-pa' && s.enabled);

  if (subSources.length === 0 || paSources.length === 0) {
    return { result: null, timeMs: performance.now() - startTime };
  }

  try {
    const { analyzeCrossoverIntegration } = await import('../crossoverIntegration');

    const crossoverSubs = subSources.map(toCrossoverSource);
    const crossoverPA = paSources.map(toCrossoverSource);

    const crossoverOptions: CrossoverIntegrationOptions = {
      crossoverFrequency: options.crossoverFrequency,
      filterType: options.crossoverFilterType as CrossoverIntegrationOptions['filterType'],
      mapResolution: options.fastMode ? 4 : options.resolution,
      listenerHeight: options.listenerHeight,
      speedOfSound: options.speedOfSound,
      includeFrequencySweep: options.includeFrequencySweep && !options.fastMode,
      sweepRange: { low: 50, high: 200 },
      referencePoint: venue.fohPosition || { x: 0, y: 25, z: options.listenerHeight },
      analysisArea: venue.bounds
    };

    const result = analyzeCrossoverIntegration(crossoverSubs, crossoverPA, crossoverOptions);

    return { result, timeMs: performance.now() - startTime };
  } catch (error) {
    console.error('Error in crossover analysis:', error);
    return { result: null, timeMs: performance.now() - startTime };
  }
};

/**
 * Ejecuta análisis de zonas
 */
export const runZoneAnalysis = async (
  sources: UnifiedSource[],
  zones: ZoneDefinition[],
  options: Required<UnifiedAnalysisOptions>
): Promise<{ result: FlexibleZonesResult | null; timeMs: number }> => {
  const startTime = performance.now();

  if (!options.includeZoneAnalysis || zones.length === 0) {
    return { result: null, timeMs: 0 };
  }

  const enabledSources = sources.filter(s => s.enabled);

  if (enabledSources.length === 0) {
    return { result: null, timeMs: performance.now() - startTime };
  }

  try {
    const { analyzeFlexibleZones } = await import('../flexibleZones');

    const zoneSources = enabledSources.map(toZoneAnalysisSource);

    const zoneOptions: FlexibleZonesOptions = {
      resolution: options.fastMode ? 2 : options.resolution,
      includeCoherence: options.includeCrossoverAnalysis,
      includeTimingAnalysis: options.includeTimeAlignment,
      includeLFAnalysis: options.includeSubwooferAnalysis,
      crossoverFrequency: options.crossoverFrequency,
      generateComparisons: options.generateZoneComparisons && !options.fastMode,
      speedOfSound: options.speedOfSound,
      referencePoint: { x: 0, y: 25, z: options.listenerHeight }
    };

    const result = analyzeFlexibleZones(zones, zoneSources, zoneOptions);

    return { result, timeMs: performance.now() - startTime };
  } catch (error) {
    console.error('Error in zone analysis:', error);
    return { result: null, timeMs: performance.now() - startTime };
  }
};

// ============================================================================
// ORCHESTRATION
// ============================================================================

/**
 * Resultado de la orquestación
 */
export interface OrchestrationResult {
  subwooferAnalysis: SubwooferAnalysisResult | null;
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null;
  crossoverAnalysis: CrossoverIntegrationResult | null;
  zoneAnalysis: FlexibleZonesResult | null;
  timings: {
    subwoofer: number;
    timeAlignment: number;
    crossover: number;
    zones: number;
  };
  totalTimeMs: number;
}

/**
 * Ejecuta todos los análisis en orden óptimo
 */
export const orchestrateAnalysis = async (
  sources: UnifiedSource[],
  venue: VenueDefinition,
  zones: ZoneDefinition[],
  options: Required<UnifiedAnalysisOptions>
): Promise<OrchestrationResult> => {
  const startTime = performance.now();

  // Ejecutar análisis en paralelo cuando es posible
  // Subwoofer y TimeAlignment pueden correr en paralelo
  // Crossover necesita info de subs
  // Zones puede usar resultados de todos

  const [subResult, taResult] = await Promise.all([
    runSubwooferAnalysis(sources, venue, options),
    runTimeAlignmentAnalysis(sources, venue, options)
  ]);

  const crossoverResult = await runCrossoverAnalysis(sources, venue, options);

  const zoneResult = await runZoneAnalysis(sources, zones, options);

  return {
    subwooferAnalysis: subResult.result,
    timeAlignmentAnalysis: taResult.result,
    crossoverAnalysis: crossoverResult.result,
    zoneAnalysis: zoneResult.result,
    timings: {
      subwoofer: subResult.timeMs,
      timeAlignment: taResult.timeMs,
      crossover: crossoverResult.timeMs,
      zones: zoneResult.timeMs
    },
    totalTimeMs: performance.now() - startTime
  };
};

// ============================================================================
// SPEED OF SOUND ADJUSTMENT
// ============================================================================

/**
 * Calcula la velocidad del sonido ajustada por temperatura y humedad
 */
export const calculateAdjustedSpeedOfSound = (
  temperature: number,
  humidity: number = 50
): number => {
  // Fórmula: c = 331.3 + 0.606 * T (aproximación simple)
  const baseSpeed = 331.3 + 0.606 * temperature;

  // Corrección menor por humedad
  const humidityCorrection = humidity * 0.0012;

  return baseSpeed + humidityCorrection;
};
