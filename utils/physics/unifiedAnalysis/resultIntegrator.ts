/**
 * RESULT INTEGRATOR
 *
 * Integra los datos del CalculationResult existente
 * con el UnifiedAnalysisResult para evitar duplicación
 * y asegurar consistencia.
 */

import type { CalculationResult, AppState } from '../../../types';
import type { UnifiedAnalysisResult, UnifiedMetrics, UnifiedWarning, UnifiedRecommendation } from './types';

/**
 * Enriquece el resultado del análisis unificado con datos del CalculationResult existente
 */
export function enrichAnalysisWithExistingData(
  unifiedResult: UnifiedAnalysisResult,
  calcResult: CalculationResult,
  state: AppState
): UnifiedAnalysisResult {
  // Obtener datos de beamforming si existen
  const beamforming = calcResult.acousticAnalysis.beamformingAnalysis;

  // Enriquecer métricas con datos reales del beamforming
  const enrichedMetrics = enrichMetrics(unifiedResult.metrics, beamforming, calcResult, state);

  // Enriquecer warnings con información de la tabla de alineación
  const enrichedWarnings = enrichWarnings(unifiedResult.warnings, calcResult, state);

  // Enriquecer recomendaciones con datos de torres existentes
  const enrichedRecommendations = enrichRecommendations(
    unifiedResult.recommendations,
    calcResult,
    state
  );

  // Actualizar scores basados en métricas enriquecidas
  const enrichedSummary = {
    ...unifiedResult.summary,
    categoryScores: {
      ...unifiedResult.summary.categoryScores,
      spl: calculateSPLScore(enrichedMetrics),
      coverage: calculateCoverageScore(enrichedMetrics)
    },
    overallScore: calculateOverallScore(enrichedMetrics)
  };
  enrichedSummary.status = getStatusFromScore(enrichedSummary.overallScore);

  // Generar preset de procesador usando datos de torres existentes
  const enrichedPreset = generateEnrichedPreset(calcResult, state);

  return {
    ...unifiedResult,
    metrics: enrichedMetrics,
    warnings: enrichedWarnings,
    recommendations: enrichedRecommendations,
    processorPreset: enrichedPreset,
    summary: enrichedSummary
  };
}

/**
 * Enriquece métricas con datos reales del beamforming
 */
function enrichMetrics(
  metrics: UnifiedMetrics,
  beamforming: CalculationResult['acousticAnalysis']['beamformingAnalysis'],
  calcResult: CalculationResult,
  state: AppState
): UnifiedMetrics {
  let avgSPL = metrics.avgSPL;
  let minSPL = metrics.minSPL;
  let maxSPL = metrics.maxSPL;
  let splUniformity = metrics.splUniformity;
  let coverage6dB = metrics.coverage6dB;

  // Usar datos del beamforming si existen y tienen datos válidos
  const hasValidBeamforming = beamforming &&
    beamforming.enabled &&
    beamforming.heatmaps &&
    beamforming.heatmaps.length > 0 &&
    beamforming.heatmaps[0].avgSPL > 0;

  if (hasValidBeamforming) {
    // Usar el heatmap de 1kHz como referencia principal (índice 0)
    const primaryHeatmap = beamforming.heatmaps[0];

    avgSPL = primaryHeatmap.avgSPL;
    minSPL = primaryHeatmap.minSPL;
    maxSPL = primaryHeatmap.maxSPL;
    coverage6dB = primaryHeatmap.coverage6dB;

    // Calcular uniformidad basada en variación
    const variation = maxSPL - minSPL;
    splUniformity = Math.max(0, 100 - variation * 3); // -3% por cada dB de variación
  } else {
    // Si no hay beamforming válido, usar datos de la acústica básica
    const acoustic = calcResult.acousticAnalysis;
    const theoreticalSPL = acoustic.maxTheoreticalSPL || state.targetSPL || 95;

    maxSPL = theoreticalSPL;
    avgSPL = theoreticalSPL - 6; // Estimación: promedio 6dB por debajo del máximo
    minSPL = theoreticalSPL - 12; // Estimación típica de -12dB variación

    // Cobertura basada en si alcanzamos la distancia objetivo
    const coverageDepth = acoustic.coverageDepth || state.targetDistance;
    coverage6dB = coverageDepth >= state.targetDistance ? 85 : 70;
    splUniformity = 75; // Valor por defecto cuando no hay datos de beamforming
  }

  // Calcular coherencia basada en datos existentes
  const avgCoherence = calcResult.acousticAnalysis.predictedCoherence || 0.8;
  const goodCoherencePercent = avgCoherence * 100;

  // Calcular timing basado en torres
  const towers = calcResult.towers.filter(t => !t.id.includes('Main PA'));
  let avgTemporalSpread = 0;
  let correctTimingPercent = 100;

  if (towers.length > 0) {
    // Verificar si los delays están correctamente configurados
    const timingIssues = towers.filter(t => t.headroomWarning).length;
    correctTimingPercent = ((towers.length - timingIssues) / towers.length) * 100;
    avgTemporalSpread = state.precedenceMs; // Spread objetivo
  }

  // Datos de subwoofer
  const subStats = calcResult.acousticAnalysis.subArrayStats;
  const avgSubRearRejection = subStats?.rearRejectionDB || 0;
  const subUniformity = subStats ? 80 : 100; // Si hay config de subs, asumir 80%

  // Calcular score global
  const overallScore = calculateOverallScore({
    avgSPL,
    minSPL,
    maxSPL,
    splUniformity,
    coverage6dB,
    coverageTarget: coverage6dB,
    avgCoherence,
    goodCoherencePercent,
    avgTemporalSpread,
    correctTimingPercent,
    avgSubRearRejection,
    subUniformity,
    overallScore: 0
  });

  return {
    avgSPL,
    minSPL,
    maxSPL,
    splUniformity,
    coverage6dB,
    coverageTarget: coverage6dB,
    avgCoherence,
    goodCoherencePercent,
    avgTemporalSpread,
    correctTimingPercent,
    avgSubRearRejection,
    subUniformity,
    overallScore
  };
}

/**
 * Enriquece warnings con datos de la tabla de alineación
 */
function enrichWarnings(
  warnings: UnifiedWarning[],
  calcResult: CalculationResult,
  state: AppState
): UnifiedWarning[] {
  const enrichedWarnings: UnifiedWarning[] = [...warnings];

  // Agregar warnings de torres con problemas de SPL
  calcResult.towers.forEach(tower => {
    if (tower.headroomWarning) {
      enrichedWarnings.push({
        id: `spl-headroom-${tower.id}`,
        severity: 'warning',
        category: 'spl',
        code: 'LOW_HEADROOM',
        message: `${tower.id}: SPL predicho (${tower.splAtTarget.toFixed(1)}dB) está por debajo del objetivo (${state.targetSPL}dB)`,
        source: 'unified',
        affectedSources: [tower.id],
        currentValue: tower.splAtTarget,
        targetValue: state.targetSPL
      });
    }
  });

  // Agregar warnings de coherencia
  if (calcResult.acousticAnalysis.predictedCoherence < 0.7) {
    enrichedWarnings.push({
      id: 'low-coherence',
      severity: 'warning',
      category: 'coherence',
      code: 'LOW_PREDICTED_COHERENCE',
      message: `Coherencia predicha baja (${(calcResult.acousticAnalysis.predictedCoherence * 100).toFixed(0)}%). Verificar alineación y condiciones ambientales.`,
      source: 'unified',
      currentValue: calcResult.acousticAnalysis.predictedCoherence,
      targetValue: 0.8
    });
  }

  // Agregar warnings estructurales existentes
  calcResult.acousticAnalysis.structuralWarnings.forEach((warning, idx) => {
    enrichedWarnings.push({
      id: `structural-${idx}`,
      severity: 'critical',
      category: 'system',
      code: 'STRUCTURAL_WARNING',
      message: warning,
      source: 'unified'
    });
  });

  return enrichedWarnings;
}

/**
 * Enriquece recomendaciones con datos de torres
 */
function enrichRecommendations(
  recommendations: UnifiedRecommendation[],
  calcResult: CalculationResult,
  state: AppState
): UnifiedRecommendation[] {
  const enriched: UnifiedRecommendation[] = [];

  // Generar recomendaciones de delay basadas en la tabla de alineación existente
  calcResult.towers.forEach((tower, idx) => {
    if (!tower.id.includes('Main PA')) {
      enriched.push({
        id: `delay-${tower.id}`,
        priority: 'high',
        action: 'adjust-delay',
        title: `Configurar delay para ${tower.id}`,
        description: `Establecer delay de ${tower.delayTime.toFixed(2)}ms (incluye ${state.precedenceMs}ms de margen Haas)`,
        targetSource: tower.id,
        adjustmentParams: {
          parameter: 'Delay',
          currentValue: 0,
          suggestedValue: tower.delayTime,
          unit: 'ms'
        },
        improvesCategories: ['timing', 'coherence']
      });

      // Recomendación de ganancia si hay gain trim
      if (Math.abs(tower.gainTrim) > 0.5) {
        enriched.push({
          id: `gain-${tower.id}`,
          priority: 'medium',
          action: 'adjust-gain',
          title: `Ajustar ganancia de ${tower.id}`,
          description: `Aplicar trim de ${tower.gainTrim > 0 ? '+' : ''}${tower.gainTrim.toFixed(1)}dB para uniformidad de cobertura`,
          targetSource: tower.id,
          adjustmentParams: {
            parameter: 'Gain Trim',
            currentValue: 0,
            suggestedValue: tower.gainTrim,
            unit: 'dB'
          },
          improvesCategories: ['spl', 'coverage']
        });
      }
    }
  });

  // Agregar recomendaciones originales que no sean duplicadas
  recommendations.forEach(rec => {
    const isDuplicate = enriched.some(e =>
      e.targetSource === rec.targetSource && e.action === rec.action
    );
    if (!isDuplicate) {
      enriched.push(rec);
    }
  });

  return enriched;
}

/**
 * Genera preset de procesador usando datos de torres existentes
 */
function generateEnrichedPreset(
  calcResult: CalculationResult,
  state: AppState
): UnifiedAnalysisResult['processorPreset'] {
  const sourceSettings: UnifiedAnalysisResult['processorPreset']['sourceSettings'] = [];

  // Agregar PA principal
  sourceSettings.push({
    sourceId: 'main-pa',
    sourceName: 'PA Principal',
    delay: 0,
    gain: 0,
    polarity: 'normal',
    hpf: state.crossoverFreq
  });

  // Agregar torres de delay desde los datos calculados
  calcResult.towers.forEach(tower => {
    if (!tower.id.includes('Main PA')) {
      sourceSettings.push({
        sourceId: tower.id.toLowerCase().replace(/\s+/g, '-'),
        sourceName: tower.id,
        delay: tower.delayTime,
        gain: tower.gainTrim,
        polarity: 'normal',
        hpf: state.crossoverFreq
      });
    }
  });

  // Agregar subwoofers si hay configuración
  if (state.subBoxCount > 0) {
    sourceSettings.push({
      sourceId: 'subwoofers',
      sourceName: 'Subwoofers',
      delay: calcResult.subAlignmentDelay,
      gain: 0,
      polarity: calcResult.subPolarityInvert ? 'inverted' : 'normal',
      lpf: state.crossoverFreq
    });
  }

  return {
    name: 'Preset Optimizado (Basado en Tabla de Alineación)',
    description: `Configuración calculada para ${state.targetSPL}dB SPL objetivo con ${state.precedenceMs}ms de margen Haas`,
    sourceSettings,
    notes: [
      `Delay incluye margen de precedencia de ${state.precedenceMs}ms`,
      'Verificar con medición en sitio antes de aplicar',
      'Los valores de ganancia son trim relativos al nivel nominal'
    ],
    verificationSteps: [
      'Verificar fase entre PA y delays con analizador',
      'Confirmar SPL en punto FOH',
      'Ajustar EQ si es necesario para compensar absorción del aire'
    ]
  };
}

/**
 * Calcula score de SPL
 */
function calculateSPLScore(metrics: UnifiedMetrics): number {
  // Score basado en uniformidad y cobertura
  const uniformityScore = metrics.splUniformity;
  const coverageScore = metrics.coverage6dB;

  return (uniformityScore * 0.4 + coverageScore * 0.6);
}

/**
 * Calcula score de cobertura
 */
function calculateCoverageScore(metrics: UnifiedMetrics): number {
  return metrics.coverage6dB;
}

/**
 * Calcula score global
 */
function calculateOverallScore(metrics: UnifiedMetrics): number {
  const splScore = calculateSPLScore(metrics);
  const coherenceScore = metrics.avgCoherence * 100;
  const timingScore = metrics.correctTimingPercent;
  const subScore = metrics.avgSubRearRejection > 0 ? Math.min(100, metrics.avgSubRearRejection * 8) : 80;

  // Ponderación: SPL 30%, Coherencia 25%, Timing 25%, Sub 20%
  return splScore * 0.3 + coherenceScore * 0.25 + timingScore * 0.25 + subScore * 0.2;
}

/**
 * Obtiene status basado en score
 */
function getStatusFromScore(score: number): UnifiedAnalysisResult['summary']['status'] {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 55) return 'acceptable';
  if (score >= 40) return 'needs-optimization';
  return 'critical';
}

export default enrichAnalysisWithExistingData;
