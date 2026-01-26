/**
 * UNIFIED RECOMMENDATIONS ENGINE
 *
 * Genera recomendaciones priorizadas basadas en:
 * - Análisis de todos los módulos
 * - Warnings detectados
 * - Métricas del sistema
 *
 * También genera la configuración de procesador recomendada.
 */

import {
  UnifiedSource,
  UnifiedRecommendation,
  UnifiedProcessorPreset,
  UnifiedWarning,
  UnifiedMetrics,
  RecommendationPriority,
  RecommendationAction,
  WarningCategory
} from './types';

import { SubwooferAnalysisResult } from '../subwoofer/types';
import { TimeAlignmentAnalysisResult } from '../timeAlignment/types';
import { CrossoverIntegrationResult } from '../crossoverIntegration/types';
import { FlexibleZonesResult } from '../flexibleZones/types';

// ============================================================================
// RECOMMENDATION GENERATION
// ============================================================================

let recommendationIdCounter = 0;

/**
 * Genera ID único para recomendación
 */
const generateRecommendationId = (): string => {
  return `rec-${++recommendationIdCounter}-${Date.now()}`;
};

/**
 * Genera todas las recomendaciones basadas en el análisis
 */
export const generateRecommendations = (
  sources: UnifiedSource[],
  warnings: UnifiedWarning[],
  metrics: UnifiedMetrics,
  subwooferAnalysis: SubwooferAnalysisResult | null,
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null,
  crossoverAnalysis: CrossoverIntegrationResult | null,
  zoneAnalysis: FlexibleZonesResult | null
): UnifiedRecommendation[] => {
  const recommendations: UnifiedRecommendation[] = [];

  // Recomendaciones de crossover/polaridad
  if (crossoverAnalysis?.summary.needsPolarityAdjustment) {
    recommendations.push({
      id: generateRecommendationId(),
      priority: 'critical',
      action: 'invert-polarity',
      title: 'Invertir polaridad de subwoofers',
      description: 'La fase entre subs y PA está invertida, causando cancelación en el crossover. Invertir polaridad de subs mejorará significativamente la respuesta.',
      improvesCategories: ['coherence', 'spl'],
      estimatedImprovement: {
        metric: 'Coherencia',
        improvement: 50,
        unit: '%'
      }
    });
  }

  // Recomendaciones de delay de subs
  if (crossoverAnalysis?.alignmentRecommendations) {
    for (const rec of crossoverAnalysis.alignmentRecommendations) {
      if (Math.abs(rec.delayAdjustment) > 0.5) {
        recommendations.push({
          id: generateRecommendationId(),
          priority: Math.abs(rec.delayAdjustment) > 3 ? 'high' : 'medium',
          action: 'adjust-delay',
          title: `Ajustar delay de ${rec.sourceName}`,
          description: rec.reason,
          targetSource: rec.sourceId,
          adjustmentParams: {
            parameter: 'delay',
            currentValue: rec.currentDelay,
            suggestedValue: rec.recommendedDelay,
            unit: 'ms'
          },
          estimatedImprovement: {
            metric: 'SPL en crossover',
            improvement: rec.estimatedImprovement,
            unit: 'dB'
          },
          improvesCategories: ['coherence']
        });
      }
    }
  }

  // Recomendaciones de delay towers
  if (timeAlignmentAnalysis?.delayTowerAlignments) {
    for (const alignment of timeAlignmentAnalysis.delayTowerAlignments) {
      if (alignment.alignmentStatus === 'critical' || alignment.alignmentStatus === 'needs-adjustment') {
        const source = sources.find(s => s.id === alignment.towerId);
        recommendations.push({
          id: generateRecommendationId(),
          priority: alignment.alignmentStatus === 'critical' ? 'critical' : 'high',
          action: 'adjust-delay',
          title: `Ajustar delay de torre: ${source?.name || alignment.towerId}`,
          description: alignment.recommendation,
          targetSource: alignment.towerId,
          adjustmentParams: {
            parameter: 'delay',
            currentValue: alignment.currentDelay,
            suggestedValue: alignment.optimalDelay,
            unit: 'ms'
          },
          estimatedImprovement: {
            metric: 'Error de timing',
            improvement: Math.abs(alignment.delayError),
            unit: 'ms reducción'
          },
          improvesCategories: ['timing']
        });
      }
    }
  }

  // Recomendaciones de frontfills
  if (timeAlignmentAnalysis?.frontfillAlignments) {
    for (const alignment of timeAlignmentAnalysis.frontfillAlignments) {
      if (alignment.status !== 'optimal') {
        const source = sources.find(s => s.id === alignment.frontfillId);

        if (alignment.status === 'needs-delay' || alignment.status === 'needs-both') {
          recommendations.push({
            id: generateRecommendationId(),
            priority: 'medium',
            action: 'adjust-delay',
            title: `Ajustar delay de frontfill: ${source?.name || alignment.frontfillId}`,
            description: alignment.recommendation,
            targetSource: alignment.frontfillId,
            adjustmentParams: {
              parameter: 'delay',
              currentValue: source?.delay || 0,
              suggestedValue: alignment.optimalDelay,
              unit: 'ms'
            },
            improvesCategories: ['timing']
          });
        }

        if (alignment.status === 'needs-gain' || alignment.status === 'needs-both') {
          recommendations.push({
            id: generateRecommendationId(),
            priority: 'low',
            action: 'adjust-gain',
            title: `Ajustar nivel de frontfill: ${source?.name || alignment.frontfillId}`,
            description: `Ajustar ganancia para balance óptimo con PA principal`,
            targetSource: alignment.frontfillId,
            adjustmentParams: {
              parameter: 'gain',
              currentValue: source?.gain || 0,
              suggestedValue: (source?.gain || 0) + alignment.optimalGain,
              unit: 'dB'
            },
            improvesCategories: ['spl', 'coverage']
          });
        }
      }
    }
  }

  // Recomendaciones de zonas con problemas
  if (zoneAnalysis?.results) {
    for (const result of zoneAnalysis.results) {
      // Solo procesar zonas con issues críticos
      const criticalIssues = result.issues.filter(i => i.severity === 'critical');

      for (const issue of criticalIssues) {
        let action: RecommendationAction = 'verify-measurement';
        let title = '';
        let description = '';

        switch (issue.code) {
          case 'SPL_BELOW_MINIMUM':
            action = 'adjust-gain';
            title = `Aumentar nivel en zona: ${result.zoneName}`;
            description = 'SPL por debajo del mínimo requerido. Aumentar nivel de fuentes que cubren esta zona.';
            break;
          case 'LOW_COVERAGE':
            action = 'adjust-angle';
            title = `Mejorar cobertura en zona: ${result.zoneName}`;
            description = 'Cobertura insuficiente. Revisar ángulos de arrays o agregar fills.';
            break;
          case 'LOW_COHERENCE':
            action = 'adjust-delay';
            title = `Corregir coherencia en zona: ${result.zoneName}`;
            description = 'Problemas de suma subs/PA. Verificar delay y polaridad.';
            break;
          case 'CANCELLATION_ZONES':
            action = 'invert-polarity';
            title = `Corregir cancelación en zona: ${result.zoneName}`;
            description = 'Cancelación severa detectada. Invertir polaridad de subs o ajustar delay.';
            break;
          default:
            title = `Revisar zona: ${result.zoneName}`;
            description = issue.description;
        }

        recommendations.push({
          id: generateRecommendationId(),
          priority: 'high',
          action,
          title,
          description,
          targetZone: result.zoneId,
          improvesCategories: [mapIssueCategoryToWarningCategory(issue.affectedMetric)]
        });
      }
    }
  }

  // Recomendaciones basadas en métricas globales
  if (metrics.splUniformity < 60) {
    recommendations.push({
      id: generateRecommendationId(),
      priority: 'medium',
      action: 'adjust-angle',
      title: 'Mejorar uniformidad de SPL',
      description: `Uniformidad de ${metrics.splUniformity.toFixed(0)}% indica alta variación. Revisar ángulos de arrays y balance entre zonas.`,
      improvesCategories: ['spl', 'coverage']
    });
  }

  if (metrics.avgCoherence < 0.5) {
    // Si no hay ya una recomendación de polaridad
    const hasPolarityRec = recommendations.some(r => r.action === 'invert-polarity');
    if (!hasPolarityRec) {
      recommendations.push({
        id: generateRecommendationId(),
        priority: 'high',
        action: 'adjust-delay',
        title: 'Mejorar coherencia subs/PA',
        description: `Coherencia promedio baja (${(metrics.avgCoherence * 100).toFixed(0)}%). Optimizar delay de subwoofers.`,
        improvesCategories: ['coherence']
      });
    }
  }

  if (metrics.avgTemporalSpread > 30) {
    recommendations.push({
      id: generateRecommendationId(),
      priority: 'medium',
      action: 'adjust-delay',
      title: 'Reducir spread temporal',
      description: `Spread temporal promedio de ${metrics.avgTemporalSpread.toFixed(1)}ms. Revisar delays de todas las fuentes.`,
      improvesCategories: ['timing']
    });
  }

  // Ordenar por prioridad
  const priorityOrder: Record<RecommendationPriority, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3
  };

  recommendations.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  // Eliminar duplicados (mismo targetSource y action)
  const seen = new Set<string>();
  const uniqueRecommendations = recommendations.filter(rec => {
    const key = `${rec.targetSource || ''}-${rec.action}-${rec.targetZone || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return uniqueRecommendations;
};

/**
 * Mapea categoría de issue a categoría de warning
 */
const mapIssueCategoryToWarningCategory = (issueCategory: string): WarningCategory => {
  switch (issueCategory) {
    case 'spl': return 'spl';
    case 'coverage': return 'coverage';
    case 'coherence': return 'coherence';
    case 'timing': return 'timing';
    case 'lf': return 'subwoofer';
    default: return 'system';
  }
};

// ============================================================================
// PROCESSOR PRESET GENERATION
// ============================================================================

/**
 * Genera preset de procesador basado en recomendaciones
 */
export const generateProcessorPreset = (
  sources: UnifiedSource[],
  recommendations: UnifiedRecommendation[],
  crossoverAnalysis: CrossoverIntegrationResult | null,
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null
): UnifiedProcessorPreset => {
  const sourceSettings: UnifiedProcessorPreset['sourceSettings'] = [];
  const notes: string[] = [];
  const verificationSteps: string[] = [];

  // Procesar cada fuente
  for (const source of sources) {
    if (!source.enabled) continue;

    let delay = source.delay;
    let gain = source.gain;
    let polarity = source.polarity;
    let hpf = source.lowCutoff;
    let lpf = source.highCutoff;

    // Aplicar recomendaciones
    const sourceRecs = recommendations.filter(r => r.targetSource === source.id);

    for (const rec of sourceRecs) {
      if (rec.adjustmentParams) {
        switch (rec.adjustmentParams.parameter) {
          case 'delay':
            delay = rec.adjustmentParams.suggestedValue;
            break;
          case 'gain':
            gain = rec.adjustmentParams.suggestedValue;
            break;
        }
      }

      if (rec.action === 'invert-polarity' && source.type === 'subwoofer') {
        polarity = polarity === 'normal' ? 'inverted' : 'normal';
      }
    }

    // Si es sub y hay recomendación global de polaridad
    if (source.type === 'subwoofer') {
      const polarityRec = recommendations.find(
        r => r.action === 'invert-polarity' && !r.targetSource
      );
      if (polarityRec) {
        polarity = polarity === 'normal' ? 'inverted' : 'normal';
      }
    }

    // Usar datos de crossover si disponibles
    if (crossoverAnalysis?.processorSettings) {
      if (source.type === 'subwoofer') {
        delay = crossoverAnalysis.processorSettings.subwoofers.delay;
        polarity = crossoverAnalysis.processorSettings.subwoofers.polarity;
        lpf = crossoverAnalysis.processorSettings.subwoofers.lpfFrequency;
        hpf = crossoverAnalysis.processorSettings.subwoofers.hpfFrequency;
      } else if (source.type === 'main-pa') {
        hpf = crossoverAnalysis.processorSettings.mainPA.hpfFrequency;
      }
    }

    // Usar datos de time alignment para delays
    if (timeAlignmentAnalysis) {
      const towerAlignment = timeAlignmentAnalysis.delayTowerAlignments.find(
        a => a.towerId === source.id
      );
      if (towerAlignment) {
        delay = towerAlignment.optimalDelay;
      }

      const frontfillAlignment = timeAlignmentAnalysis.frontfillAlignments.find(
        a => a.frontfillId === source.id
      );
      if (frontfillAlignment) {
        delay = frontfillAlignment.optimalDelay;
      }
    }

    sourceSettings.push({
      sourceId: source.id,
      sourceName: source.name,
      delay: Math.round(delay * 100) / 100,
      gain: Math.round(gain * 10) / 10,
      polarity,
      hpf: hpf || undefined,
      lpf: lpf || undefined
    });
  }

  // Generar notas
  const hasPolarityChange = recommendations.some(r => r.action === 'invert-polarity');
  if (hasPolarityChange) {
    notes.push('IMPORTANTE: Se requiere inversión de polaridad en subwoofers');
  }

  const delayRecs = recommendations.filter(r => r.action === 'adjust-delay');
  if (delayRecs.length > 0) {
    notes.push(`Se ajustaron delays en ${delayRecs.length} fuente(s)`);
  }

  if (crossoverAnalysis) {
    notes.push(`Crossover optimizado para ${crossoverAnalysis.crossoverFrequency}Hz`);
  }

  // Generar pasos de verificación
  verificationSteps.push('1. Aplicar todos los ajustes de delay en el procesador');
  verificationSteps.push('2. Verificar polaridad de subwoofers');
  verificationSteps.push('3. Medir respuesta en frecuencia en punto FOH');
  verificationSteps.push('4. Verificar fase subs/PA en analizador a frecuencia de crossover');
  verificationSteps.push('5. Hacer paseo de escucha por diferentes zonas');
  verificationSteps.push('6. Verificar cobertura y nivel en zonas extremas');

  return {
    name: 'Preset Optimizado',
    description: 'Configuración generada automáticamente basada en análisis unificado',
    sourceSettings,
    notes,
    verificationSteps
  };
};

// ============================================================================
// QUICK FIX SUGGESTIONS
// ============================================================================

/**
 * Genera sugerencias de arreglo rápido para problemas críticos
 */
export const generateQuickFixes = (
  warnings: UnifiedWarning[]
): { issue: string; quickFix: string }[] => {
  const fixes: { issue: string; quickFix: string }[] = [];

  const criticalWarnings = warnings.filter(w => w.severity === 'critical');

  for (const warning of criticalWarnings) {
    let quickFix = '';

    switch (warning.code) {
      case 'LOW_COHERENCE':
      case 'CANCELLATION_ZONES':
        quickFix = 'Invertir polaridad de subs en el procesador';
        break;
      case 'PRECEDENCE_INVERTED':
        quickFix = 'Aumentar delay de la torre hasta que llegue después del PA';
        break;
      case 'SPL_BELOW_MINIMUM':
        quickFix = 'Aumentar nivel general o agregar fuentes';
        break;
      case 'DELAY_CRITICAL':
        quickFix = 'Ajustar delay al valor óptimo indicado';
        break;
      case 'NO_MAIN_PA':
        quickFix = 'Definir una fuente como PA principal';
        break;
      default:
        quickFix = 'Revisar configuración y mediciones';
    }

    if (quickFix) {
      fixes.push({
        issue: warning.message,
        quickFix
      });
    }
  }

  return fixes;
};

// ============================================================================
// PRIORITY CALCULATION
// ============================================================================

/**
 * Calcula prioridad basada en impacto
 */
export const calculateRecommendationImpact = (
  recommendation: UnifiedRecommendation,
  metrics: UnifiedMetrics
): number => {
  let impact = 0;

  // Mayor impacto si mejora categorías con score bajo
  for (const category of recommendation.improvesCategories) {
    switch (category) {
      case 'coherence':
        if (metrics.avgCoherence < 0.5) impact += 30;
        break;
      case 'timing':
        if (metrics.correctTimingPercent < 70) impact += 25;
        break;
      case 'coverage':
        if (metrics.coverage6dB < 80) impact += 25;
        break;
      case 'spl':
        if (metrics.splUniformity < 60) impact += 20;
        break;
      case 'subwoofer':
        if (metrics.subUniformity < 60) impact += 15;
        break;
    }
  }

  // Bonus por mejora estimada
  if (recommendation.estimatedImprovement) {
    impact += Math.min(20, recommendation.estimatedImprovement.improvement * 2);
  }

  return impact;
};
