/**
 * UNIFIED RESULT AGGREGATOR
 *
 * Agrega resultados de todos los módulos en:
 * - Métricas unificadas
 * - Warnings consolidados
 * - Scores por categoría
 */

import {
  UnifiedMetrics,
  UnifiedWarning,
  WarningSeverity,
  WarningCategory,
  UnifiedAnalysisSummary,
  SystemStatus
} from './types';

import { SubwooferAnalysisResult } from '../subwoofer/types';
import { TimeAlignmentAnalysisResult } from '../timeAlignment/types';
import { CrossoverIntegrationResult } from '../crossoverIntegration/types';
import { FlexibleZonesResult } from '../flexibleZones/types';

// ============================================================================
// METRICS AGGREGATION
// ============================================================================

/**
 * Agrega métricas de todos los módulos
 */
export const aggregateMetrics = (
  subwooferAnalysis: SubwooferAnalysisResult | null,
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null,
  crossoverAnalysis: CrossoverIntegrationResult | null,
  zoneAnalysis: FlexibleZonesResult | null
): UnifiedMetrics => {
  // Valores por defecto
  let avgSPL = 0;
  let minSPL = 0;
  let maxSPL = 0;
  let splUniformity = 100;
  let coverage6dB = 100;
  let coverageTarget = 100;
  let avgCoherence = 1;
  let goodCoherencePercent = 100;
  let avgTemporalSpread = 0;
  let correctTimingPercent = 100;
  let avgSubRearRejection = 0;
  let subUniformity = 100;

  // Extraer de zone analysis (más completo para SPL)
  if (zoneAnalysis && zoneAnalysis.results.length > 0) {
    const results = zoneAnalysis.results;

    // Promedios ponderados por área
    const totalArea = results.reduce((sum, r) => sum + r.areaSquareMeters, 0);

    if (totalArea > 0) {
      avgSPL = results.reduce((sum, r) => sum + r.splStats.avg * r.areaSquareMeters, 0) / totalArea;
      minSPL = Math.min(...results.map(r => r.splStats.min));
      maxSPL = Math.max(...results.map(r => r.splStats.max));

      const avgStdDev = results.reduce((sum, r) => sum + r.splStats.stdDev * r.areaSquareMeters, 0) / totalArea;
      splUniformity = Math.max(0, 100 - avgStdDev * 10);

      coverage6dB = results.reduce((sum, r) => sum + r.coverage.coverage6dB * r.areaSquareMeters, 0) / totalArea;
      coverageTarget = results.reduce((sum, r) => sum + r.coverage.coverageMinimum * r.areaSquareMeters, 0) / totalArea;
    }

    // Coherencia de zonas
    const zonesWithCoherence = results.filter(r => r.coherence !== null);
    if (zonesWithCoherence.length > 0) {
      avgCoherence = zonesWithCoherence.reduce((sum, r) => sum + r.coherence!.avgCoherence, 0) / zonesWithCoherence.length;
      goodCoherencePercent = zonesWithCoherence.reduce((sum, r) => sum + r.coherence!.goodCoherencePercent, 0) / zonesWithCoherence.length;
    }

    // Timing de zonas
    const zonesWithTiming = results.filter(r => r.timing !== null);
    if (zonesWithTiming.length > 0) {
      avgTemporalSpread = zonesWithTiming.reduce((sum, r) => sum + r.timing!.avgTemporalSpread, 0) / zonesWithTiming.length;
      const zonesWithCorrectTiming = zonesWithTiming.filter(r => !r.timing!.hasPrecedenceConflicts);
      correctTimingPercent = (zonesWithCorrectTiming.length / zonesWithTiming.length) * 100;
    }

    // LF de zonas
    const zonesWithLF = results.filter(r => r.lowFrequency !== null);
    if (zonesWithLF.length > 0) {
      subUniformity = zonesWithLF.reduce((sum, r) => sum + r.lowFrequency!.subUniformity, 0) / zonesWithLF.length;
    }
  }

  // Mejorar con datos de crossover si disponible
  if (crossoverAnalysis && crossoverAnalysis.enabled) {
    avgCoherence = crossoverAnalysis.coherenceMap.stats.avgCoherence;
    goodCoherencePercent = crossoverAnalysis.coherenceMap.stats.goodCoveragePercent;
  }

  // Mejorar con datos de time alignment si disponible
  if (timeAlignmentAnalysis && timeAlignmentAnalysis.enabled) {
    avgTemporalSpread = timeAlignmentAnalysis.timeContourMap.stats.avgSpread;

    const totalSources = timeAlignmentAnalysis.delayTowerAlignments.length + timeAlignmentAnalysis.frontfillAlignments.length;
    if (totalSources > 0) {
      const alignedDelays = timeAlignmentAnalysis.delayTowerAlignments.filter(
        a => a.alignmentStatus === 'perfect' || a.alignmentStatus === 'good'
      ).length;
      const alignedFrontfills = timeAlignmentAnalysis.frontfillAlignments.filter(
        a => a.status === 'optimal'
      ).length;
      correctTimingPercent = ((alignedDelays + alignedFrontfills) / totalSources) * 100;
    }
  }

  // Datos de subwoofer
  if (subwooferAnalysis && subwooferAnalysis.enabled) {
    avgSubRearRejection = subwooferAnalysis.summary.avgRejection;

    if (subwooferAnalysis.metrics.length > 0) {
      subUniformity = 100 - (subwooferAnalysis.metrics.reduce((sum, m) => sum + m.uniformity, 0) / subwooferAnalysis.metrics.length);
    }
  }

  // Calcular score global
  const overallScore = calculateOverallScore({
    avgSPL,
    splUniformity,
    coverage6dB,
    avgCoherence,
    goodCoherencePercent,
    avgTemporalSpread,
    correctTimingPercent,
    avgSubRearRejection,
    subUniformity
  });

  return {
    avgSPL,
    minSPL,
    maxSPL,
    splUniformity,
    coverage6dB,
    coverageTarget,
    avgCoherence,
    goodCoherencePercent,
    avgTemporalSpread,
    correctTimingPercent,
    avgSubRearRejection,
    subUniformity,
    overallScore
  };
};

/**
 * Calcula score global basado en métricas
 */
const calculateOverallScore = (metrics: Partial<UnifiedMetrics>): number => {
  let score = 0;
  let weights = 0;

  // SPL y uniformidad (25 puntos)
  if (metrics.splUniformity !== undefined) {
    score += (metrics.splUniformity / 100) * 25;
    weights += 25;
  }

  // Cobertura (25 puntos)
  if (metrics.coverage6dB !== undefined) {
    score += (metrics.coverage6dB / 100) * 25;
    weights += 25;
  }

  // Coherencia (20 puntos)
  if (metrics.avgCoherence !== undefined) {
    // avgCoherence va de -1 a 1, normalizar a 0-1
    const normalizedCoherence = (metrics.avgCoherence + 1) / 2;
    score += normalizedCoherence * 20;
    weights += 20;
  }

  // Timing (15 puntos)
  if (metrics.correctTimingPercent !== undefined) {
    score += (metrics.correctTimingPercent / 100) * 15;
    weights += 15;
  }

  // Subwoofer (15 puntos)
  if (metrics.subUniformity !== undefined) {
    score += (metrics.subUniformity / 100) * 15;
    weights += 15;
  }

  return weights > 0 ? Math.round((score / weights) * 100) : 50;
};

// ============================================================================
// WARNING AGGREGATION
// ============================================================================

let warningIdCounter = 0;

/**
 * Genera ID único para warning
 */
const generateWarningId = (): string => {
  return `warn-${++warningIdCounter}-${Date.now()}`;
};

/**
 * Agrega warnings de todos los módulos
 */
export const aggregateWarnings = (
  subwooferAnalysis: SubwooferAnalysisResult | null,
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null,
  crossoverAnalysis: CrossoverIntegrationResult | null,
  zoneAnalysis: FlexibleZonesResult | null
): UnifiedWarning[] => {
  const warnings: UnifiedWarning[] = [];

  // Warnings de subwoofer
  if (subwooferAnalysis?.warnings) {
    for (const w of subwooferAnalysis.warnings) {
      warnings.push({
        id: generateWarningId(),
        severity: w.severity as WarningSeverity,
        category: 'subwoofer',
        code: w.code,
        message: w.message,
        source: 'subwoofer',
        frequency: w.frequency
      });
    }
  }

  // Warnings de time alignment
  if (timeAlignmentAnalysis?.warnings) {
    for (const w of timeAlignmentAnalysis.warnings) {
      warnings.push({
        id: generateWarningId(),
        severity: w.severity as WarningSeverity,
        category: 'timing',
        code: w.code,
        message: w.message,
        source: 'timeAlignment',
        affectedSources: w.sourceId ? [w.sourceId] : undefined
      });
    }
  }

  // Warnings de crossover
  if (crossoverAnalysis?.warnings) {
    for (const w of crossoverAnalysis.warnings) {
      warnings.push({
        id: generateWarningId(),
        severity: w.severity as WarningSeverity,
        category: 'coherence',
        code: w.code,
        message: w.message,
        source: 'crossover',
        frequency: w.frequency,
        affectedSources: w.involvedSources
      });
    }
  }

  // Warnings de zonas
  if (zoneAnalysis?.warnings) {
    for (const w of zoneAnalysis.warnings) {
      warnings.push({
        id: generateWarningId(),
        severity: w.severity as WarningSeverity,
        category: 'zone',
        code: w.code,
        message: w.message,
        source: 'zones',
        affectedZones: w.affectedZones
      });
    }
  }

  // Issues de zonas individuales
  if (zoneAnalysis?.results) {
    for (const result of zoneAnalysis.results) {
      for (const issue of result.issues) {
        // Solo agregar issues críticos y warnings para evitar duplicados
        if (issue.severity !== 'info') {
          warnings.push({
            id: generateWarningId(),
            severity: issue.severity as WarningSeverity,
            category: mapIssueCategoryToWarningCategory(issue.affectedMetric),
            code: issue.code,
            message: `[${result.zoneName}] ${issue.description}`,
            source: 'zones',
            affectedZones: [result.zoneId],
            currentValue: issue.currentValue,
            targetValue: issue.targetValue
          });
        }
      }
    }
  }

  // Ordenar por severidad
  const severityOrder: Record<WarningSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2
  };

  warnings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return warnings;
};

/**
 * Mapea categoría de issue a categoría de warning
 */
const mapIssueCategoryToWarningCategory = (
  issueCategory: string
): WarningCategory => {
  switch (issueCategory) {
    case 'spl':
      return 'spl';
    case 'coverage':
      return 'coverage';
    case 'coherence':
      return 'coherence';
    case 'timing':
      return 'timing';
    case 'lf':
      return 'subwoofer';
    default:
      return 'system';
  }
};

// ============================================================================
// SUMMARY GENERATION
// ============================================================================

/**
 * Determina el estado del sistema basado en el score
 */
const determineSystemStatus = (score: number): SystemStatus => {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 55) return 'acceptable';
  if (score >= 40) return 'needs-optimization';
  return 'critical';
};

/**
 * Genera el resumen ejecutivo
 */
export const generateSummary = (
  metrics: UnifiedMetrics,
  warnings: UnifiedWarning[],
  subwooferAnalysis: SubwooferAnalysisResult | null,
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null,
  crossoverAnalysis: CrossoverIntegrationResult | null,
  zoneAnalysis: FlexibleZonesResult | null
): UnifiedAnalysisSummary => {
  const overallScore = metrics.overallScore;
  const status = determineSystemStatus(overallScore);

  // Calcular scores por categoría
  const categoryScores = {
    spl: Math.round(metrics.splUniformity),
    coverage: Math.round(metrics.coverage6dB),
    coherence: Math.round(((metrics.avgCoherence + 1) / 2) * 100),
    timing: Math.round(metrics.correctTimingPercent),
    subwoofer: Math.round(metrics.subUniformity)
  };

  // Contar warnings por severidad
  const warningCounts = {
    critical: warnings.filter(w => w.severity === 'critical').length,
    warning: warnings.filter(w => w.severity === 'warning').length,
    info: warnings.filter(w => w.severity === 'info').length
  };

  // Top 3 issues (warnings críticos primero)
  const criticalWarnings = warnings.filter(w => w.severity === 'critical');
  const topIssues = criticalWarnings.slice(0, 3).map(w => w.message);

  // Agregar warnings normales si no hay suficientes críticos
  if (topIssues.length < 3) {
    const normalWarnings = warnings.filter(w => w.severity === 'warning');
    const needed = 3 - topIssues.length;
    topIssues.push(...normalWarnings.slice(0, needed).map(w => w.message));
  }

  // Top 3 recomendaciones basadas en análisis
  const topRecommendations: string[] = [];

  // Recomendaciones de crossover
  if (crossoverAnalysis?.summary.needsPolarityAdjustment) {
    topRecommendations.push('Invertir polaridad de subwoofers');
  }
  if (crossoverAnalysis?.summary.needsDelayAdjustment) {
    topRecommendations.push('Ajustar delay de subwoofers para mejorar coherencia');
  }

  // Recomendaciones de time alignment
  if (timeAlignmentAnalysis?.delayTowerAlignments) {
    const misalignedTowers = timeAlignmentAnalysis.delayTowerAlignments.filter(
      a => a.alignmentStatus === 'critical' || a.alignmentStatus === 'needs-adjustment'
    );
    if (misalignedTowers.length > 0) {
      topRecommendations.push(`Ajustar delay de ${misalignedTowers.length} torre(s) de delay`);
    }
  }

  // Recomendaciones de zonas
  if (zoneAnalysis?.summary.primaryRecommendation) {
    topRecommendations.push(zoneAnalysis.summary.primaryRecommendation);
  }

  // Recomendaciones de subwoofer
  if (subwooferAnalysis?.summary.primaryRecommendation) {
    topRecommendations.push(subwooferAnalysis.summary.primaryRecommendation);
  }

  // Limitar a 3
  topRecommendations.splice(3);

  // Generar one-liner
  let oneLiner = '';
  switch (status) {
    case 'excellent':
      oneLiner = 'Sistema optimizado - rendimiento excelente en todas las áreas.';
      break;
    case 'good':
      oneLiner = 'Buen rendimiento general con oportunidades menores de mejora.';
      break;
    case 'acceptable':
      oneLiner = 'Rendimiento aceptable - se recomiendan ajustes para optimizar.';
      break;
    case 'needs-optimization':
      oneLiner = 'Sistema requiere optimización - varios problemas detectados.';
      break;
    case 'critical':
      oneLiner = 'ATENCIÓN: Sistema con problemas críticos que requieren corrección inmediata.';
      break;
  }

  // Generar párrafo descriptivo
  let paragraph = `El análisis del sistema de PA muestra un score general de ${overallScore}/100 (${status}). `;

  if (warningCounts.critical > 0) {
    paragraph += `Se detectaron ${warningCounts.critical} problema(s) crítico(s) que requieren atención inmediata. `;
  }

  // Agregar info sobre categorías problemáticas
  const weakCategories = Object.entries(categoryScores)
    .filter(([_, score]) => score < 60)
    .map(([cat]) => cat);

  if (weakCategories.length > 0) {
    paragraph += `Las áreas que requieren mayor atención son: ${weakCategories.join(', ')}. `;
  }

  // Agregar top recomendación
  if (topRecommendations.length > 0) {
    paragraph += `Recomendación principal: ${topRecommendations[0]}`;
  }

  return {
    status,
    overallScore,
    categoryScores,
    warningCounts,
    topIssues,
    topRecommendations,
    oneLiner,
    paragraph
  };
};

// ============================================================================
// CATEGORY SCORE HELPERS
// ============================================================================

/**
 * Calcula score de SPL
 */
export const calculateSPLScore = (metrics: UnifiedMetrics): number => {
  // Basado en uniformidad principalmente
  return Math.round(metrics.splUniformity);
};

/**
 * Calcula score de cobertura
 */
export const calculateCoverageScore = (metrics: UnifiedMetrics): number => {
  return Math.round(metrics.coverage6dB);
};

/**
 * Calcula score de coherencia
 */
export const calculateCoherenceScore = (metrics: UnifiedMetrics): number => {
  // avgCoherence va de -1 a 1
  return Math.round(((metrics.avgCoherence + 1) / 2) * 100);
};

/**
 * Calcula score de timing
 */
export const calculateTimingScore = (metrics: UnifiedMetrics): number => {
  return Math.round(metrics.correctTimingPercent);
};

/**
 * Calcula score de subwoofer
 */
export const calculateSubwooferScore = (metrics: UnifiedMetrics): number => {
  // Combinar uniformidad y rechazo trasero
  const uniformityScore = metrics.subUniformity;
  const rejectionScore = Math.min(100, metrics.avgSubRearRejection * 5); // 20dB = 100%

  return Math.round((uniformityScore * 0.6 + rejectionScore * 0.4));
};
