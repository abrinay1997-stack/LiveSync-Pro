/**
 * RESULT INTEGRATOR
 *
 * Integra los datos del CalculationResult existente
 * con el UnifiedAnalysisResult para evitar duplicación
 * y asegurar consistencia.
 */

import type { CalculationResult, AppState, SpeakerModel, ArrayElement } from '../../../types';
import type { UnifiedAnalysisResult, UnifiedMetrics, UnifiedWarning, UnifiedRecommendation } from './types';
import type { SubwooferAnalysisResult } from '../subwoofer/types';
import { calculateSubwooferAnalysis } from '../subwoofer';
import { SPEAKER_MODELS } from '../../../constants';

/**
 * Ejecuta el motor REAL de subwoofers usando el AppState.
 *
 * El orquestador genérico (basado en UnifiedSource[]) devuelve null porque
 * no posee el AppState. Aquí, en el puente con AppState, sí lo tenemos, así
 * que corremos la física real (boundary/mutual coupling, heatmaps LF,
 * crossover). Nunca se fabrican valores: si no hay subs o el motor falla,
 * se devuelve null y la UI muestra "no disponible".
 */
function runRealSubwooferAnalysis(
  calcResult: CalculationResult,
  state: AppState
): SubwooferAnalysisResult | null {
  if (!state.subBoxCount || state.subBoxCount <= 0) return null;

  const subModelData = Object.values(SPEAKER_MODELS)
    .flat()
    .find(m => state.subModel.includes(m.name)) as SpeakerModel | undefined;
  if (!subModelData) return null;

  // Elementos del PA principal (delay === 0) desde el beamforming ya calculado.
  // Solo se usan para el análisis de crossover sub/main.
  const beamElements = calcResult.acousticAnalysis.beamformingAnalysis?.elements ?? [];
  const paElements: ArrayElement[] = beamElements.filter(e => e.delay === 0);

  try {
    return calculateSubwooferAnalysis(state, subModelData, paElements, {
      speedOfSound: calcResult.soundSpeed,
      listenerHeight: 1.2,
      includeCrossoverAnalysis: paElements.length > 0
    });
  } catch (err) {
    console.error('Subwoofer analysis failed:', err);
    return null;
  }
}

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

  // Motor real de subwoofers (el orquestador genérico devuelve null)
  const realSubwooferAnalysis = runRealSubwooferAnalysis(calcResult, state);

  // Enriquecer métricas con datos reales del beamforming + motor de subs
  const enrichedMetrics = enrichMetrics(unifiedResult.metrics, beamforming, calcResult, state, realSubwooferAnalysis);

  // Enriquecer warnings con información de la tabla de alineación
  const enrichedWarnings = enrichWarnings(unifiedResult.warnings, calcResult, state);

  // Enriquecer recomendaciones con datos de torres existentes
  const enrichedRecommendations = enrichRecommendations(
    unifiedResult.recommendations,
    calcResult,
    state
  );

  // Actualizar scores basados en métricas enriquecidas
  const overallScore = calculateOverallScore(enrichedMetrics);

  // Regenerar topIssues basándose en warnings filtrados (sin falsos positivos de timing)
  const topIssues = enrichedWarnings
    .filter(w => w.severity === 'critical' || w.severity === 'warning')
    .slice(0, 3)
    .map(w => w.message);

  // Regenerar topRecommendations basándose en recomendaciones filtradas
  const topRecommendations = enrichedRecommendations
    .filter(r => r.priority === 'critical' || r.priority === 'high')
    .slice(0, 3)
    .map(r => r.description);

  // Generar descripción basada en estado real
  const criticalCount = enrichedWarnings.filter(w => w.severity === 'critical').length;
  const warningCount = enrichedWarnings.filter(w => w.severity === 'warning').length;

  let oneLiner = unifiedResult.summary.oneLiner;
  let paragraph = unifiedResult.summary.paragraph;

  if (criticalCount === 0 && warningCount === 0) {
    oneLiner = 'Sistema correctamente configurado. Todos los parámetros dentro de rangos óptimos.';
    paragraph = 'El análisis no detectó problemas críticos. Los delays están configurados correctamente según la Tabla de Alineación y las métricas de cobertura son adecuadas.';
  } else if (criticalCount === 0) {
    oneLiner = `Sistema funcional con ${warningCount} advertencia(s) menor(es).`;
  }

  const enrichedSummary = {
    ...unifiedResult.summary,
    categoryScores: {
      ...unifiedResult.summary.categoryScores,
      spl: calculateSPLScore(enrichedMetrics),
      coverage: calculateCoverageScore(enrichedMetrics),
      timing: 100 // Los delays están correctos según calcResult.towers
    },
    overallScore,
    topIssues,
    topRecommendations,
    oneLiner,
    paragraph
  };
  enrichedSummary.status = getStatusFromScore(enrichedSummary.overallScore);

  // Generar preset de procesador usando datos de torres existentes
  const enrichedPreset = generateEnrichedPreset(calcResult, state);

  return {
    ...unifiedResult,
    subwooferAnalysis: realSubwooferAnalysis,
    metrics: enrichedMetrics,
    warnings: enrichedWarnings,
    recommendations: enrichedRecommendations,
    processorPreset: enrichedPreset,
    summary: enrichedSummary
  };
}

/**
 * Enriquece métricas con datos reales del beamforming y sistema completo
 *
 * NOTA: El beamforming solo analiza el PA principal. Para métricas del sistema
 * completo (incluyendo subs, frontfills, outfills), hacemos suma científica
 * de presiones sonoras donde es posible.
 */
function enrichMetrics(
  metrics: UnifiedMetrics,
  beamforming: CalculationResult['acousticAnalysis']['beamformingAnalysis'],
  calcResult: CalculationResult,
  state: AppState,
  realSubwooferAnalysis: SubwooferAnalysisResult | null = null
): UnifiedMetrics {
  const acoustic = calcResult.acousticAnalysis;

  // Datos base del PA (de beamforming si existe)
  let paAvgSPL = 0;
  let paMinSPL = 0;
  let paMaxSPL = 0;
  let paCoverage6dB = 0;
  let hasBeamformingData = false;

  // Verificar si hay datos válidos del beamforming
  const hasValidBeamforming = beamforming &&
    beamforming.enabled &&
    beamforming.heatmaps &&
    beamforming.heatmaps.length > 0 &&
    beamforming.heatmaps[0].avgSPL > 0;

  if (hasValidBeamforming) {
    // Usar el heatmap de 1kHz como referencia principal
    const primaryHeatmap = beamforming.heatmaps[0];
    paAvgSPL = primaryHeatmap.avgSPL;
    paMinSPL = primaryHeatmap.minSPL;
    paMaxSPL = primaryHeatmap.maxSPL;
    paCoverage6dB = primaryHeatmap.coverage6dB;
    hasBeamformingData = true;
  } else {
    // Estimar basándose en datos acústicos básicos
    const theoreticalSPL = acoustic.maxTheoreticalSPL || state.targetSPL || 95;
    paMaxSPL = theoreticalSPL;
    paAvgSPL = theoreticalSPL - 6; // Típico -6dB promedio vs máximo
    paMinSPL = theoreticalSPL - 12; // Variación típica

    // Cobertura estimada basada en distancia
    const coverageDepth = acoustic.coverageDepth || state.targetDistance;
    const coverageRatio = Math.min(1, coverageDepth / state.targetDistance);
    paCoverage6dB = coverageRatio * 85; // Máximo 85% sin beamforming
  }

  // Contribución de subwoofers (suma científica en banda LF)
  let subContributionSPL = 0;
  if (state.subBoxCount > 0) {
    // Cada sub contribuye aproximadamente +3dB por duplicación
    const subCoupling = Math.log2(state.subBoxCount) * 3;
    // SPL base de subs (típico 130dB @ 1m, -6dB por distancia)
    const subDistance = state.subDistance || 5;
    const subAttenuation = 20 * Math.log10(subDistance / 1);
    subContributionSPL = 130 + subCoupling - subAttenuation;
  }

  // Sistema completo: suma científica de PA + Subs (donde aplica)
  // Para frecuencias cruzadas, la suma es: SPL_total = 10*log10(10^(SPL1/10) + 10^(SPL2/10))
  let avgSPL = paAvgSPL;
  let minSPL = paMinSPL;
  let maxSPL = paMaxSPL;

  // En la región de crossover, hay suma de energía
  if (subContributionSPL > 0 && paAvgSPL > 0) {
    // Suma aproximada solo para el promedio (crossover region)
    const summedSPL = 10 * Math.log10(
      Math.pow(10, paAvgSPL / 10) + Math.pow(10, subContributionSPL / 10) * 0.3
    );
    // Limitar el incremento a algo razonable (+2-4dB por subs)
    avgSPL = Math.min(paAvgSPL + 4, summedSPL);
  }

  // Uniformidad SPL: basada en variación real
  const variation = maxSPL - minSPL;
  let splUniformity: number;
  if (variation <= 0) {
    splUniformity = 100;
  } else if (variation <= 3) {
    splUniformity = 95; // Excelente: ±1.5dB
  } else if (variation <= 6) {
    splUniformity = 85; // Bueno: ±3dB
  } else if (variation <= 10) {
    splUniformity = 70; // Aceptable: ±5dB
  } else if (variation <= 15) {
    splUniformity = 55; // Marginal: ±7.5dB
  } else {
    splUniformity = Math.max(30, 100 - variation * 3); // Pobre
  }

  // Cobertura -6dB: más realista
  let coverage6dB: number;
  if (hasBeamformingData && paCoverage6dB > 0 && paCoverage6dB < 100) {
    // Usar dato real del beamforming
    coverage6dB = paCoverage6dB;
  } else {
    // Estimar basándose en geometría y física
    const throwDistance = acoustic.coverageDepth || state.targetDistance;
    const targetDistance = state.targetDistance;

    // Factores que afectan cobertura
    const distanceRatio = Math.min(1, throwDistance / targetDistance);
    const boxCount = state.paBoxCount || 1;
    const arrayCoverage = Math.min(1, boxCount / 8); // Más cajas = mejor cobertura lateral

    // Penalizaciones
    const isOutdoor = state.venueType === 'outdoor';
    const outdoorPenalty = isOutdoor ? 0.9 : 1.0; // -10% outdoor
    const humidityPenalty = state.humidity > 70 ? 0.95 : 1.0; // Alta humedad

    // Cálculo final
    const baseCoverage = (distanceRatio * 0.6 + arrayCoverage * 0.4) * 100;
    coverage6dB = Math.min(95, baseCoverage * outdoorPenalty * humidityPenalty);
    coverage6dB = Math.max(50, coverage6dB); // Mínimo 50% si el sistema existe
  }

  // Coherencia
  const avgCoherence = acoustic.predictedCoherence || 0.8;
  const goodCoherencePercent = avgCoherence * 100;

  // Timing
  const delayTowers = calcResult.towers.filter(t => !t.id.includes('Main PA'));
  let avgTemporalSpread = state.precedenceMs;
  let correctTimingPercent = 100;

  if (delayTowers.length > 0) {
    const timingIssues = delayTowers.filter(t => t.headroomWarning).length;
    correctTimingPercent = ((delayTowers.length - timingIssues) / delayTowers.length) * 100;
  }

  // Subwoofer metrics: preferir el motor REAL (rechazo/uniformidad calculados
  // desde los heatmaps LF). Solo si el motor no está disponible se recurre a
  // las heurísticas por modo/subArrayStats.
  let avgSubRearRejection: number;
  let subUniformity: number;

  if (realSubwooferAnalysis && realSubwooferAnalysis.enabled && realSubwooferAnalysis.metrics.length > 0) {
    avgSubRearRejection = realSubwooferAnalysis.summary.avgRejection;
    // uniformity del motor = stdDev de SPL (dB); menor stdDev = más uniforme.
    // Mapear a 0-100: 0 dB → 100%, 12 dB → 0%.
    const avgStdDev = realSubwooferAnalysis.metrics.reduce((s, m) => s + m.uniformity, 0) / realSubwooferAnalysis.metrics.length;
    subUniformity = Math.max(0, Math.min(100, 100 - (avgStdDev / 12) * 100));
  } else {
    const subStats = acoustic.subArrayStats;
    avgSubRearRejection = subStats?.rearRejectionDB || 0;
    subUniformity = 100;
    if (state.subBoxCount > 0) {
      subUniformity = (state.subArrayMode === 'cardioid' || state.subArrayMode === 'end-fire') ? 85 : 70;
    }
  }

  // Score global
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
 * IMPORTANTE: Elimina advertencias de timing del análisis base que usan datos incorrectos
 * (el análisis base usa delay=0 porque no conoce los delays calculados)
 */
function enrichWarnings(
  warnings: UnifiedWarning[],
  calcResult: CalculationResult,
  state: AppState
): UnifiedWarning[] {
  // FILTRAR advertencias de timing del análisis base
  // Estas son generadas con delay=0 y no reflejan la configuración real
  const filteredWarnings = warnings.filter(w => {
    // Eliminar advertencias de timing que hablan de "ANTES del PA" o "precedencia"
    if (w.category === 'timing') {
      const isBaseFalsePositive =
        w.message.includes('ANTES') ||
        w.message.includes('precedencia') ||
        w.message.includes('invierte') ||
        w.message.includes('llega') ||
        w.code === 'TOWER_ARRIVES_BEFORE_PA' ||
        w.code === 'DELAY_ERROR' ||
        w.code === 'DELAY_TOO_LOW' ||
        w.code === 'DELAY_TOO_HIGH';

      if (isBaseFalsePositive) {
        return false; // Eliminar esta advertencia falsa
      }
    }
    return true;
  });

  const enrichedWarnings: UnifiedWarning[] = [...filteredWarnings];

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

  // CONSOLIDAR advertencias similares para evitar duplicados
  return consolidateSimilarWarnings(enrichedWarnings);
}

/**
 * Consolida advertencias similares en una sola con resumen
 * Agrupa por código y categoría, resumiendo los detalles
 */
function consolidateSimilarWarnings(warnings: UnifiedWarning[]): UnifiedWarning[] {
  const grouped = new Map<string, UnifiedWarning[]>();

  // Agrupar por código + categoría
  warnings.forEach(w => {
    const key = `${w.category}-${w.code}`;
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key)!.push(w);
  });

  const consolidated: UnifiedWarning[] = [];

  grouped.forEach((group, key) => {
    if (group.length === 1) {
      // Si solo hay una, mantenerla como está
      consolidated.push(group[0]);
    } else {
      // Consolidar múltiples advertencias similares
      const first = group[0];
      const values: number[] = [];
      const sources: string[] = [];
      const zones: string[] = [];

      group.forEach(w => {
        if (w.currentValue !== undefined) values.push(w.currentValue);
        if (w.affectedSources) sources.push(...w.affectedSources);
        if (w.affectedZones) zones.push(...w.affectedZones);
      });

      // Crear mensaje consolidado
      let consolidatedMessage = '';

      // Detectar tipos específicos de advertencias para mensajes más claros
      if (first.code === 'PROBLEM_ZONE' || first.message.includes('cancelación') || first.message.includes('contrafase')) {
        const avgLoss = values.length > 0 ? (values.reduce((a, b) => a + b, 0) / values.length) : 0;
        const minLoss = values.length > 0 ? Math.min(...values) : 0;
        const maxLoss = values.length > 0 ? Math.max(...values) : 0;
        consolidatedMessage = `${group.length} zonas con cancelación/contrafase detectadas. Pérdida: ${minLoss.toFixed(1)}dB a ${maxLoss.toFixed(1)}dB (promedio ${avgLoss.toFixed(1)}dB)`;
      } else if (first.message.includes('comb filtering') || first.message.includes('interferencia')) {
        consolidatedMessage = `${group.length} zonas con interferencia detectadas (comb filtering). Verificar alineación temporal.`;
      } else if (first.message.includes('desalineación') || first.message.includes('coherencia reducida')) {
        consolidatedMessage = `${group.length} zonas con desalineación temporal. Coherencia reducida en múltiples puntos.`;
      } else {
        // Mensaje genérico para otros tipos
        consolidatedMessage = `${first.message} (${group.length} ocurrencias)`;
      }

      consolidated.push({
        id: `consolidated-${key}`,
        severity: first.severity,
        category: first.category,
        code: first.code,
        message: consolidatedMessage,
        source: 'unified',
        affectedSources: [...new Set(sources)],
        affectedZones: [...new Set(zones)],
        currentValue: values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : undefined,
        targetValue: first.targetValue
      });
    }
  });

  // Ordenar por severidad
  return consolidated.sort((a, b) => {
    const order: Record<string, number> = { critical: 0, warning: 1, info: 2 };
    return (order[a.severity] || 2) - (order[b.severity] || 2);
  });
}

/**
 * Enriquece recomendaciones con datos de torres
 * IMPORTANTE: Filtra recomendaciones de delay del análisis base (usan delay=0)
 */
function enrichRecommendations(
  recommendations: UnifiedRecommendation[],
  calcResult: CalculationResult,
  state: AppState
): UnifiedRecommendation[] {
  const enriched: UnifiedRecommendation[] = [];

  // Obtener IDs de torres de delay para filtrar después
  const delayTowerIds = new Set(
    calcResult.towers
      .filter(t => !t.id.includes('Main PA'))
      .map(t => t.id.toLowerCase().replace(/\s+/g, '-'))
  );

  // Generar recomendaciones de delay basadas en la tabla de alineación existente
  // Estas son las CORRECTAS porque usan calcResult.towers.delayTime
  calcResult.towers.forEach((tower, idx) => {
    if (!tower.id.includes('Main PA')) {
      enriched.push({
        id: `delay-${tower.id}`,
        priority: 'medium', // Cambiar a medium ya que el delay YA está calculado correctamente
        action: 'adjust-delay',
        title: `Delay recomendado para ${tower.id}`,
        description: `Delay de ${tower.delayTime.toFixed(2)}ms (distancia ${tower.slantDistanceMeters.toFixed(1)}m + ${state.precedenceMs}ms Haas)`,
        targetSource: tower.id,
        adjustmentParams: {
          parameter: 'Delay',
          currentValue: tower.delayTime, // Ya está calculado correctamente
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

  // Agregar recomendaciones originales pero FILTRAR las de adjust-delay
  // porque esas se generaron con delay=0 y dan valores incorrectos
  recommendations.forEach(rec => {
    // Filtrar recomendaciones de delay del análisis base (usan datos incorrectos)
    if (rec.action === 'adjust-delay') {
      return; // Ignorar estas, usamos las nuestras con datos correctos
    }

    // Filtrar también recomendaciones que mencionen valores de delay incorrectos
    if (rec.description && rec.description.includes('Aumentar delay a')) {
      return; // Estas vienen del análisis base con delay=0
    }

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
