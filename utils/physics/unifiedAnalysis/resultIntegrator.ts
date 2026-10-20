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
import { findSpeakerModel } from '../../../constants';
import { computeSystemLevelMetrics, SYSTEM_METRICS_GRID_POINTS_PER_SIDE } from '../systemLevelMetrics';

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

  const subModelData: SpeakerModel | undefined = findSpeakerModel(state.subModel, { category: 'sub' })?.model;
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
 * Enriquece métricas con datos reales del sistema completo.
 *
 * Las métricas SPL (mín./máx./prom./cobertura) son el LAeq estimado de splEngine
 * (PA + subs + torres + fills, suma por bandas ponderada A − cresta) sobre el área
 * del mapa por bandas (ronda 4), en operación al objetivo (ronda 4B, MED-1).
 * `beamforming` ya no aporta la cobertura; se conserva en la firma por compatibilidad.
 */
function enrichMetrics(
  metrics: UnifiedMetrics,
  beamforming: CalculationResult['acousticAnalysis']['beamformingAnalysis'],
  calcResult: CalculationResult,
  state: AppState,
  realSubwooferAnalysis: SubwooferAnalysisResult | null = null
): UnifiedMetrics {
  const acoustic = calcResult.acousticAnalysis;

  // --- NIVEL DEL SISTEMA (splEngine): suma REAL de TODAS las fuentes ---
  // Ronda 4 de la auditoría física (2026-10), corrección 4: las cinco métricas comparten base
  // (antes: pico plano en una malla de 3 m + cobertura del mapa de 1 kHz sobre otra área):
  //  - nivel = LAeq estimado: suma por bandas de 1/3 oct de splEngine (caja a caja, con
  //    directividad) ponderada A (IEC 61672-1) menos el factor de cresta (12 dB);
  //  - área = la del mapa por bandas (splEngine.coverageAreaExtents), malla de 25 × 25.
  // Ronda 4B (MED-1): las métricas se dan EN OPERACIÓN, con el sistema ajustado para dar el
  // objetivo en el punto objetivo (drive = min(0, objetivo − L_obj)); antes la cobertura se
  // medía a plena potencia (capacidad): 100 % en el proyecto de referencia para cualquier
  // objetivo ≤ 115.7 dB(A), cuando en operación a 105 dB(A) es 93.6 %. La capacidad
  // (headroom y estadísticas a plena potencia) va aparte en levelBasis.
  // Fuente única: systemLevelMetrics.computeSystemLevelMetrics (también la usa el PDF).
  const lm = computeSystemLevelMetrics(state, calcResult.soundSpeed, {
    gridPointsPerSide: SYSTEM_METRICS_GRID_POINTS_PER_SIDE
  });
  const crestFactorDb = lm.crestFactorDb;

  const avgSPL = lm.operating.avg;
  const minSPL = lm.operating.min;
  const maxSPL = lm.operating.max;
  const area = lm.area;

  // Uniformidad SPL: basada en variación real del sistema completo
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

  // Cobertura −6 dB del MISMO cálculo y EN OPERACIÓN (antes: a plena potencia; y antes de la
  // ronda 4, el mapa de 1 kHz por banda o una estimación geométrica acotada entre 50 % y 95 %).
  const coverage6dB = lm.sampleCount > 0 ? lm.operating.coverage6dB : 0;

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
    overallScore,
    levelBasis: {
      quantity: 'LAeq',
      weighting: 'A',
      crestFactorDb,
      targetLeqDbA: state.targetSPL,
      sampleCount: lm.sampleCount,
      area,
      operation: {
        offsetDb: lm.operatingOffsetDb,
        capacityAtTargetDbA: lm.capacityAtTargetDbA,
        headroomDb: lm.headroomDb,
        targetPoint: lm.targetPoint
      },
      fullPower: lm.fullPower,
      description: `LAeq estimado EN OPERACIÓN: suma por bandas de 1/3 oct (caja a caja, con directividad) ponderada A menos ${crestFactorDb} dB de cresta, PA + subs + torres + fills, sobre el área del mapa (${area.depthMinM}–${area.depthMaxM.toFixed(0)} m × ${area.widthM.toFixed(0)} m, ${lm.sampleCount} puntos a 1.7 m), con el sistema ${lm.operatingOffsetDb < 0 ? `atenuado ${(-lm.operatingOffsetDb).toFixed(1)} dB para dar ${state.targetSPL} dB(A) en el punto objetivo (${state.targetDistance} m)` : `a plena potencia (no alcanza ${state.targetSPL} dB(A) en el punto objetivo)`}. Capacidad en el punto objetivo: ${lm.capacityAtTargetDbA.toFixed(1)} dB(A) (headroom ${lm.headroomDb >= 0 ? '+' : ''}${lm.headroomDb.toFixed(1)} dB).`
    }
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
        message: `${tower.id}: LAeq predicho en su zona a plena potencia (${tower.splAtTarget.toFixed(1)} dB(A)) por debajo del objetivo (${state.targetSPL} dB(A) LEQ)`,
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
    // Retardo del main cuando el sub llega después (subs detrás o end-fire); las torres ya lo incluyen.
    delay: calcResult.subMainAlignment?.mainDelayMs ?? 0,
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
