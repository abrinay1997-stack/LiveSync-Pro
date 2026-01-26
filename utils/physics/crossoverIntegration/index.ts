/**
 * CROSSOVER INTEGRATION SYSTEM - MAIN MODULE
 *
 * Sistema unificado para análisis de la interacción subs-PA
 * en la región de crossover.
 *
 * Características principales:
 * - Mapas de coherencia espacial
 * - Análisis de barrido de frecuencia
 * - Recomendaciones de alineación
 * - Configuración de procesador optimizada
 *
 * Uso típico:
 * ```typescript
 * const result = analyzeCrossoverIntegration(subSources, paSources, options);
 * ```
 */

// Re-export all types
export * from './types';

// Re-export calculators
export {
  calculateDistance3D,
  calculatePropagationTime,
  calculateArrivalTime,
  calculateSPLAtPoint,
  calculateCombinedSPL,
  calculatePhaseFromTimeDelta,
  calculateTotalPhase,
  calculateCoherenceIndex,
  calculateSummationGain,
  determineCoherenceStatus,
  analyzePointCoherence,
  generateCoherenceGrid,
  calculateCoherenceMap,
  findOptimalDelayForPoint,
  findOptimalDelayForMap
} from './coherenceCalculator';

export {
  CROSSOVER_ANALYSIS_FREQUENCIES,
  analyzeFrequencySweep,
  generateFrequencyResponse,
  generateMultiPointFrequencyResponse,
  findOptimalCrossoverFrequency,
  analyzePhaseResponse,
  generateCrossoverVisualizationData,
  generateCoherenceContours
} from './frequencySweep';

// ============================================================================
// IMPORTS
// ============================================================================

import {
  Position3D,
  CrossoverSource,
  CrossoverFilterType,
  CrossoverIntegrationResult,
  CrossoverIntegrationOptions,
  CrossoverIntegrationSummary,
  CrossoverAlignmentRecommendation,
  CrossoverFrequencyRecommendation,
  ProcessorSettings,
  CrossoverWarning,
  CoherenceMap
} from './types';

import {
  calculateCoherenceMap,
  findOptimalDelayForMap,
  analyzePointCoherence
} from './coherenceCalculator';

import {
  analyzeFrequencySweep,
  findOptimalCrossoverFrequency,
  CROSSOVER_ANALYSIS_FREQUENCIES
} from './frequencySweep';

// ============================================================================
// DEFAULT OPTIONS
// ============================================================================

const DEFAULT_OPTIONS: Required<CrossoverIntegrationOptions> = {
  crossoverFrequency: 100,
  filterType: 'LR24',
  filterSlope: 24,
  mapResolution: 2,
  listenerHeight: 1.2,
  speedOfSound: 343,
  includeFrequencySweep: true,
  sweepRange: { low: 50, high: 200 },
  referencePoint: { x: 0, y: 25, z: 1.2 },
  goodCoherenceThreshold: 0.7,
  analysisArea: {
    xMin: -30,
    xMax: 30,
    yMin: 5,
    yMax: 60
  }
};

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Realiza análisis completo de integración de crossover
 *
 * @param subSources - Fuentes de subwoofer
 * @param paSources - Fuentes de PA principal
 * @param options - Opciones de análisis
 */
export const analyzeCrossoverIntegration = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  options: CrossoverIntegrationOptions = {}
): CrossoverIntegrationResult => {
  const startTime = performance.now();

  // Merge con defaults
  const opts: Required<CrossoverIntegrationOptions> = {
    ...DEFAULT_OPTIONS,
    ...options
  };

  // Filtrar fuentes habilitadas
  const enabledSubs = subSources.filter(s => s.enabled);
  const enabledPA = paSources.filter(s => s.enabled);

  const warnings: CrossoverWarning[] = [];

  // Validaciones
  if (enabledSubs.length === 0) {
    warnings.push({
      severity: 'critical',
      code: 'NO_SUBS',
      message: 'No hay subwoofers habilitados para análisis',
      recommendation: 'Habilitar al menos un subwoofer'
    });
  }

  if (enabledPA.length === 0) {
    warnings.push({
      severity: 'critical',
      code: 'NO_PA',
      message: 'No hay fuentes de PA habilitadas para análisis',
      recommendation: 'Habilitar al menos una fuente de PA'
    });
  }

  // Si no hay fuentes, retornar resultado vacío
  if (enabledSubs.length === 0 || enabledPA.length === 0) {
    return createEmptyResult(opts, warnings, startTime);
  }

  // ========== MAPA DE COHERENCIA ==========
  const coherenceMap = calculateCoherenceMap(
    enabledSubs,
    enabledPA,
    opts.crossoverFrequency,
    opts.filterType,
    opts.analysisArea.xMin,
    opts.analysisArea.xMax,
    opts.analysisArea.yMin,
    opts.analysisArea.yMax,
    opts.mapResolution,
    opts.listenerHeight,
    opts.speedOfSound
  );

  // Warnings basados en coherencia
  if (coherenceMap.stats.avgCoherence < 0.3) {
    warnings.push({
      severity: 'critical',
      code: 'LOW_COHERENCE',
      message: `Coherencia promedio muy baja (${(coherenceMap.stats.avgCoherence * 100).toFixed(0)}%). Sistema en cancelación significativa.`,
      frequency: opts.crossoverFrequency,
      recommendation: 'Revisar polaridad de subwoofers y delay de alineación'
    });
  } else if (coherenceMap.stats.avgCoherence < 0.6) {
    warnings.push({
      severity: 'warning',
      code: 'MODERATE_COHERENCE',
      message: `Coherencia promedio moderada (${(coherenceMap.stats.avgCoherence * 100).toFixed(0)}%). Hay margen de mejora.`,
      frequency: opts.crossoverFrequency,
      recommendation: 'Considerar ajustar delay o polaridad para mejorar suma'
    });
  }

  // Warnings por zonas problemáticas
  for (const zone of coherenceMap.problemZones) {
    warnings.push({
      severity: zone.avgCoherence < 0 ? 'critical' : 'warning',
      code: 'PROBLEM_ZONE',
      message: zone.description,
      location: zone.center,
      frequency: opts.crossoverFrequency
    });
  }

  // ========== BARRIDO DE FRECUENCIA ==========
  let frequencySweep = null;
  let frequencyRecommendation: CrossoverFrequencyRecommendation | null = null;

  if (opts.includeFrequencySweep) {
    const sweepFrequencies: number[] = [];
    for (let f = opts.sweepRange.low; f <= opts.sweepRange.high; f += 10) {
      sweepFrequencies.push(f);
    }

    frequencySweep = analyzeFrequencySweep(
      enabledSubs,
      enabledPA,
      opts.filterType,
      opts.analysisArea.xMin,
      opts.analysisArea.xMax,
      opts.analysisArea.yMin,
      opts.analysisArea.yMax,
      opts.listenerHeight,
      opts.speedOfSound,
      sweepFrequencies,
      4 // Resolución gruesa para velocidad
    );

    // Generar recomendación de frecuencia si hay mejor opción
    if (frequencySweep.suggestedCrossover !== opts.crossoverFrequency) {
      const currentCoherence = coherenceMap.stats.avgCoherence;
      const suggestedCoherence = frequencySweep.byFrequency.find(
        f => f.frequency === frequencySweep!.suggestedCrossover
      )?.avgCoherence || currentCoherence;

      if (suggestedCoherence > currentCoherence + 0.1) {
        frequencyRecommendation = {
          currentFrequency: opts.crossoverFrequency,
          recommendedFrequency: frequencySweep.suggestedCrossover,
          reason: `Mejor coherencia promedio a ${frequencySweep.suggestedCrossover}Hz`,
          coherenceImprovement: suggestedCoherence - currentCoherence,
          considerations: [
            'Verificar capacidad de subwoofers para reproducir hasta la nueva frecuencia',
            'Ajustar filtros en el procesador',
            'Re-verificar respuesta en frecuencia sumada'
          ]
        };
      }
    }

    // Warning si hay rango problemático
    if (frequencySweep.problematicRange) {
      warnings.push({
        severity: 'warning',
        code: 'PROBLEMATIC_RANGE',
        message: `Rango problemático detectado: ${frequencySweep.problematicRange.low}-${frequencySweep.problematicRange.high}Hz`,
        recommendation: frequencySweep.problematicRange.reason
      });
    }
  }

  // ========== RECOMENDACIONES DE ALINEACIÓN ==========
  const alignmentRecommendations = generateAlignmentRecommendations(
    enabledSubs,
    enabledPA,
    opts.crossoverFrequency,
    opts.filterType,
    opts.analysisArea,
    opts.listenerHeight,
    opts.speedOfSound,
    coherenceMap.stats.avgCoherence
  );

  // ========== CONFIGURACIÓN DE PROCESADOR ==========
  const processorSettings = generateProcessorSettings(
    enabledSubs,
    enabledPA,
    opts.crossoverFrequency,
    opts.filterType,
    alignmentRecommendations
  );

  // ========== RESUMEN ==========
  const summary = generateSummary(
    coherenceMap,
    alignmentRecommendations,
    opts.crossoverFrequency
  );

  const endTime = performance.now();

  return {
    enabled: true,
    crossoverFrequency: opts.crossoverFrequency,
    subwooferSources: enabledSubs,
    paSources: enabledPA,
    coherenceMap,
    frequencySweep,
    alignmentRecommendations,
    frequencyRecommendation,
    processorSettings,
    warnings,
    computeTimeMs: endTime - startTime,
    summary
  };
};

// ============================================================================
// ALIGNMENT RECOMMENDATIONS
// ============================================================================

/**
 * Genera recomendaciones de alineación para cada fuente
 */
const generateAlignmentRecommendations = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  analysisArea: { xMin: number; xMax: number; yMin: number; yMax: number },
  listenerHeight: number,
  speedOfSound: number,
  currentCoherence: number
): CrossoverAlignmentRecommendation[] => {
  const recommendations: CrossoverAlignmentRecommendation[] = [];

  // Encontrar delay óptimo para los subs
  const optimal = findOptimalDelayForMap(
    subSources,
    paSources,
    crossoverFrequency,
    filterType,
    analysisArea.xMin,
    analysisArea.xMax,
    analysisArea.yMin,
    analysisArea.yMax,
    4,
    listenerHeight,
    speedOfSound
  );

  // Calcular ajuste necesario
  const avgCurrentDelay = subSources.reduce((sum, s) => sum + s.delay, 0) / subSources.length;
  const delayAdjustment = optimal.optimalDelay;

  // Si hay mejora significativa, recomendar ajuste
  if (optimal.avgCoherence > currentCoherence + 0.05 || Math.abs(delayAdjustment) > 1) {
    // Verificar si es por polaridad o delay
    const currentPolarity = subSources.some(s => s.polarity === 'inverted') ? 'inverted' : 'normal';
    const needsPolarityChange = optimal.optimalPolarity !== currentPolarity;

    for (const sub of subSources) {
      const recommendation: CrossoverAlignmentRecommendation = {
        sourceId: sub.id,
        sourceName: sub.name,
        currentDelay: sub.delay,
        recommendedDelay: sub.delay + delayAdjustment,
        delayAdjustment,
        currentPolarity: sub.polarity,
        recommendedPolarity: optimal.optimalPolarity,
        gainAdjustment: 0,
        coherenceBefore: currentCoherence,
        coherenceAfter: optimal.avgCoherence,
        estimatedImprovement: 20 * Math.log10((1 + optimal.avgCoherence) / Math.max(0.01, 1 + currentCoherence)),
        priority: needsPolarityChange ? 1 : 2,
        reason: needsPolarityChange
          ? `Invertir polaridad y ajustar delay en ${delayAdjustment.toFixed(2)}ms`
          : `Ajustar delay en ${delayAdjustment.toFixed(2)}ms para mejorar coherencia`
      };

      recommendations.push(recommendation);
    }
  }

  // Ordenar por prioridad
  recommendations.sort((a, b) => a.priority - b.priority);

  return recommendations;
};

// ============================================================================
// PROCESSOR SETTINGS
// ============================================================================

/**
 * Genera configuración de procesador recomendada
 */
const generateProcessorSettings = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  recommendations: CrossoverAlignmentRecommendation[]
): ProcessorSettings => {
  // Obtener recomendación de delay promedio
  const subRecommendation = recommendations.find(r =>
    subSources.some(s => s.id === r.sourceId)
  );

  const recommendedSubDelay = subRecommendation?.recommendedDelay ??
    (subSources.reduce((sum, s) => sum + s.delay, 0) / subSources.length);

  const recommendedSubPolarity = subRecommendation?.recommendedPolarity ?? 'normal';

  // Calcular delay del PA (generalmente 0 ya que subs se alinean a él)
  const paDelay = paSources.reduce((sum, s) => sum + s.delay, 0) / paSources.length;

  const notes: string[] = [];
  const verificationSteps: string[] = [];

  // Agregar notas según el tipo de filtro
  if (filterType === 'LR24') {
    notes.push('Linkwitz-Riley 24dB/oct: subs y tops suman en fase en la frecuencia de crossover');
  } else if (filterType === 'BW24') {
    notes.push('Butterworth 24dB/oct: considerar invertir polaridad de subs si hay cancelación');
  }

  // Notas de verificación
  verificationSteps.push('Medir respuesta en frecuencia en punto de referencia (FOH)');
  verificationSteps.push('Verificar fase en analizador entre subs y tops a frecuencia de crossover');
  verificationSteps.push('Escuchar transición de crossover con material conocido');
  verificationSteps.push('Verificar cobertura en múltiples posiciones de la audiencia');

  if (recommendedSubPolarity === 'inverted') {
    verificationSteps.unshift('IMPORTANTE: Invertir polaridad de subwoofers en el procesador');
  }

  return {
    subwoofers: {
      delay: recommendedSubDelay,
      polarity: recommendedSubPolarity,
      hpfFrequency: 30,
      lpfFrequency: crossoverFrequency,
      filterType,
      gain: 0
    },
    mainPA: {
      delay: paDelay,
      polarity: 'normal',
      hpfFrequency: crossoverFrequency,
      lpfFrequency: null,
      filterType,
      gain: 0
    },
    notes,
    verificationSteps
  };
};

// ============================================================================
// SUMMARY GENERATION
// ============================================================================

/**
 * Genera resumen del análisis
 */
const generateSummary = (
  coherenceMap: CoherenceMap,
  recommendations: CrossoverAlignmentRecommendation[],
  crossoverFrequency: number
): CrossoverIntegrationSummary => {
  const avgCoherence = coherenceMap.stats.avgCoherence;
  const goodAreaPercent = coherenceMap.stats.goodCoveragePercent;

  // Calcular score
  let overallScore = 0;

  // Base score por coherencia promedio (0-50 puntos)
  overallScore += Math.max(0, avgCoherence + 1) * 25; // -1 to +1 → 0 to 50

  // Bonus por cobertura buena (0-30 puntos)
  overallScore += (goodAreaPercent / 100) * 30;

  // Bonus por baja cancelación (0-20 puntos)
  const cancellationPenalty = coherenceMap.stats.cancellationPercent;
  overallScore += (1 - cancellationPenalty / 100) * 20;

  overallScore = Math.min(100, Math.max(0, Math.round(overallScore)));

  // Determinar estado
  let status: CrossoverIntegrationSummary['status'];
  if (overallScore >= 85) status = 'excellent';
  else if (overallScore >= 70) status = 'good';
  else if (overallScore >= 55) status = 'acceptable';
  else if (overallScore >= 40) status = 'needs-work';
  else status = 'critical';

  // Determinar si necesita ajustes
  const needsDelayAdjustment = recommendations.some(r => Math.abs(r.delayAdjustment) > 0.5);
  const needsPolarityAdjustment = recommendations.some(r => r.currentPolarity !== r.recommendedPolarity);

  // Calcular ganancia neta
  const netSummationGain = coherenceMap.stats.avgSummationGain;

  // Generar recomendación principal
  let primaryRecommendation = '';
  let expectedBenefit = '';

  if (status === 'excellent') {
    primaryRecommendation = 'Sistema bien alineado. Subs y PA suman coherentemente en el crossover.';
    expectedBenefit = 'Mantener configuración actual.';
  } else if (status === 'good') {
    primaryRecommendation = 'Buena alineación con margen de mejora menor.';
    if (needsDelayAdjustment) {
      const rec = recommendations[0];
      primaryRecommendation += ` Considerar ajustar delay de subs en ${rec.delayAdjustment.toFixed(1)}ms.`;
      expectedBenefit = `Mejora estimada de ${rec.estimatedImprovement.toFixed(1)}dB en crossover.`;
    }
  } else if (needsPolarityAdjustment) {
    primaryRecommendation = 'INVERTIR POLARIDAD de subwoofers para corregir cancelación.';
    const rec = recommendations.find(r => r.currentPolarity !== r.recommendedPolarity);
    expectedBenefit = rec
      ? `Mejora de coherencia de ${(rec.coherenceBefore * 100).toFixed(0)}% a ${(rec.coherenceAfter * 100).toFixed(0)}%`
      : 'Reducción significativa de cancelación.';
  } else if (needsDelayAdjustment) {
    const rec = recommendations[0];
    primaryRecommendation = `Ajustar delay de subwoofers en ${rec.delayAdjustment.toFixed(1)}ms.`;
    expectedBenefit = `Mejora de ${rec.estimatedImprovement.toFixed(1)}dB en región de crossover.`;
  } else {
    primaryRecommendation = 'Revisar posicionamiento físico de subwoofers y PA.';
    expectedBenefit = 'La alineación temporal no puede resolver problemas de posicionamiento.';
  }

  return {
    overallScore,
    status,
    avgCoherence,
    goodAreaPercent,
    netSummationGain,
    needsDelayAdjustment,
    needsPolarityAdjustment,
    primaryRecommendation,
    expectedBenefit
  };
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Crea resultado vacío cuando no hay fuentes
 */
const createEmptyResult = (
  opts: Required<CrossoverIntegrationOptions>,
  warnings: CrossoverWarning[],
  startTime: number
): CrossoverIntegrationResult => {
  const endTime = performance.now();

  const emptyGrid = {
    xMin: opts.analysisArea.xMin,
    xMax: opts.analysisArea.xMax,
    yMin: opts.analysisArea.yMin,
    yMax: opts.analysisArea.yMax,
    resolution: opts.mapResolution,
    xPoints: Math.ceil((opts.analysisArea.xMax - opts.analysisArea.xMin) / opts.mapResolution) + 1,
    yPoints: Math.ceil((opts.analysisArea.yMax - opts.analysisArea.yMin) / opts.mapResolution) + 1
  };

  return {
    enabled: false,
    crossoverFrequency: opts.crossoverFrequency,
    subwooferSources: [],
    paSources: [],
    coherenceMap: {
      grid: emptyGrid,
      crossoverFrequency: opts.crossoverFrequency,
      data: [],
      visualizationData: {
        coherenceValues: [],
        summationGain: [],
        phaseValues: [],
        summedSPL: []
      },
      stats: {
        avgCoherence: 0,
        minCoherence: 0,
        maxCoherence: 0,
        goodCoveragePercent: 0,
        cancellationPercent: 0,
        avgSummationGain: 0,
        worstCancellation: 0,
        avgSummedSPL: 0,
        summedSPLUniformity: 0
      },
      problemZones: []
    },
    frequencySweep: null,
    alignmentRecommendations: [],
    frequencyRecommendation: null,
    processorSettings: {
      subwoofers: {
        delay: 0,
        polarity: 'normal',
        hpfFrequency: 30,
        lpfFrequency: opts.crossoverFrequency,
        filterType: opts.filterType,
        gain: 0
      },
      mainPA: {
        delay: 0,
        polarity: 'normal',
        hpfFrequency: opts.crossoverFrequency,
        lpfFrequency: null,
        filterType: opts.filterType,
        gain: 0
      },
      notes: [],
      verificationSteps: []
    },
    warnings,
    computeTimeMs: endTime - startTime,
    summary: {
      overallScore: 0,
      status: 'critical',
      avgCoherence: 0,
      goodAreaPercent: 0,
      netSummationGain: 0,
      needsDelayAdjustment: false,
      needsPolarityAdjustment: false,
      primaryRecommendation: 'Agregar fuentes para iniciar análisis.',
      expectedBenefit: ''
    }
  };
};

// ============================================================================
// QUICK ANALYSIS FUNCTIONS
// ============================================================================

/**
 * Análisis rápido de coherencia en un punto específico
 */
export const quickCoherenceCheck = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  position: Position3D,
  crossoverFrequency: number = 100,
  filterType: CrossoverFilterType = 'LR24',
  speedOfSound: number = 343
) => {
  return analyzePointCoherence(
    subSources.filter(s => s.enabled),
    paSources.filter(s => s.enabled),
    { x: position.x, y: position.y },
    position.z,
    crossoverFrequency,
    filterType,
    speedOfSound
  );
};

/**
 * Verifica si el sistema necesita inversión de polaridad
 */
export const checkPolarityNeeded = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  referencePoint: Position3D,
  crossoverFrequency: number = 100,
  filterType: CrossoverFilterType = 'LR24'
): { needsInversion: boolean; currentPhase: number; improvementDb: number } => {
  const enabledSubs = subSources.filter(s => s.enabled);
  const enabledPA = paSources.filter(s => s.enabled);

  // Análisis con polaridad actual
  const currentAnalysis = analyzePointCoherence(
    enabledSubs,
    enabledPA,
    { x: referencePoint.x, y: referencePoint.y },
    referencePoint.z,
    crossoverFrequency,
    filterType
  );

  // Análisis con polaridad invertida
  const invertedSubs = enabledSubs.map(s => ({ ...s, polarity: s.polarity === 'normal' ? 'inverted' as const : 'normal' as const }));
  const invertedAnalysis = analyzePointCoherence(
    invertedSubs,
    enabledPA,
    { x: referencePoint.x, y: referencePoint.y },
    referencePoint.z,
    crossoverFrequency,
    filterType
  );

  const needsInversion = invertedAnalysis.coherenceIndex > currentAnalysis.coherenceIndex + 0.2;
  const improvementDb = invertedAnalysis.summationGain - currentAnalysis.summationGain;

  return {
    needsInversion,
    currentPhase: currentAnalysis.phaseAtCrossover,
    improvementDb: needsInversion ? improvementDb : 0
  };
};

// ============================================================================
// CONSTANTS EXPORT
// ============================================================================

export const CROSSOVER_CONSTANTS = {
  /** Frecuencia de crossover estándar (Hz) */
  STANDARD_CROSSOVER: 100,

  /** Tipo de filtro recomendado */
  RECOMMENDED_FILTER: 'LR24' as CrossoverFilterType,

  /** Umbral de coherencia para "buena" suma */
  GOOD_COHERENCE_THRESHOLD: 0.7,

  /** Umbral de coherencia para cancelación crítica */
  CRITICAL_COHERENCE_THRESHOLD: 0.3,

  /** Rangos de frecuencia de crossover típicos */
  CROSSOVER_RANGES: {
    CLUB: { low: 80, high: 100 },
    CONCERT: { low: 90, high: 120 },
    FESTIVAL: { low: 100, high: 140 },
    THEATER: { low: 80, high: 100 }
  },

  /** Descripción de estados de coherencia */
  COHERENCE_DESCRIPTIONS: {
    optimal: 'Suma perfecta - subs y PA en fase',
    good: 'Buena suma - pérdida mínima',
    acceptable: 'Suma aceptable - algo de pérdida',
    marginal: 'Suma marginal - cancelación parcial',
    problematic: 'Suma problemática - cancelación significativa',
    critical: 'Cancelación crítica - requiere corrección inmediata'
  }
} as const;
