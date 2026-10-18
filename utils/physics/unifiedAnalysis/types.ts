/**
 * UNIFIED PA ANALYSIS SYSTEM - TYPES
 *
 * Tipos unificados que consolidan todos los módulos de análisis:
 * - Subwoofer Analysis Engine
 * - Time Alignment System
 * - Crossover Integration
 * - Flexible Zones
 *
 * Proporciona una interfaz única para análisis completo de sistemas de PA.
 */

import { SubwooferAnalysisResult } from '../subwoofer/types';
import { TimeAlignmentAnalysisResult } from '../timeAlignment/types';
import { CrossoverIntegrationResult } from '../crossoverIntegration/types';
import { FlexibleZonesResult, ZoneDefinition } from '../flexibleZones/types';

// ============================================================================
// UNIFIED SOURCE TYPES
// ============================================================================

/**
 * Posición 3D unificada
 */
export interface Position3D {
  x: number;  // Lateral (metros, + = derecha)
  y: number;  // Profundidad (metros, + = hacia audiencia)
  z: number;  // Altura (metros, + = arriba)
}

/**
 * Tipo de fuente unificado
 */
export type UnifiedSourceType =
  | 'main-pa'
  | 'delay-tower'
  | 'frontfill'
  | 'sidefill'
  | 'outfill'
  | 'subwoofer'
  | 'infill'
  | 'monitor';

/**
 * Fuente de sonido unificada con todas las propiedades necesarias
 */
export interface UnifiedSource {
  /** Identificador único */
  id: string;
  /** Nombre descriptivo */
  name: string;
  /** Tipo de fuente */
  type: UnifiedSourceType;
  /** Posición 3D */
  position: Position3D;
  /** Orientación horizontal (grados, 0 = hacia audiencia) */
  orientation: number;
  /** Inclinación vertical (grados, negativo = hacia abajo) */
  tilt: number;
  /** Delay electrónico (ms) */
  delay: number;
  /** Ganancia/trim (dB) */
  gain: number;
  /** Polaridad */
  polarity: 'normal' | 'inverted';
  /** SPL nominal @ 1m (dB) */
  nominalSPL: number;
  /** Modelo del speaker */
  model: string;
  /** Habilitado */
  enabled: boolean;

  // === Propiedades de crossover ===
  /** Frecuencia de corte inferior (-3dB) en Hz */
  lowCutoff?: number;
  /** Frecuencia de corte superior (-3dB) en Hz */
  highCutoff?: number;
  /** Tipo de filtro de crossover */
  filterType?: 'LR12' | 'LR24' | 'LR48' | 'BW12' | 'BW18' | 'BW24' | 'BW48' | 'BESSEL' | 'FIR';
  /** Slope del filtro (dB/oct) */
  filterSlope?: number;

  // === Propiedades de subwoofer ===
  /** Configuración de boundary coupling (solo para subs) */
  boundaryCoupling?: {
    groundDistance: number;
    wallDistance: number | null;
    sideWallDistance: number | null;
  };
  /** Modo de array (solo para subs) */
  arrayMode?: 'omnidirectional' | 'cardioid' | 'endfire' | 'gradient';

  // === Propiedades adicionales ===
  /** Ángulo de cobertura horizontal (grados) */
  horizontalCoverage?: number;
  /** Ángulo de cobertura vertical (grados) */
  verticalCoverage?: number;
  /** Grupo al que pertenece */
  group?: string;
  /** Notas */
  notes?: string;
}

// ============================================================================
// VENUE DEFINITION
// ============================================================================

/**
 * Definición del venue/espacio
 */
export interface VenueDefinition {
  /** Nombre del venue */
  name: string;
  /** Tipo de venue */
  type: 'club' | 'theater' | 'arena' | 'outdoor' | 'festival' | 'corporate' | 'custom';
  /** Límites del área de análisis */
  bounds: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  /** Altura del techo (null para outdoor) */
  ceilingHeight: number | null;
  /** Características acústicas */
  acoustics?: {
    /** RT60 estimado (segundos) */
    rt60?: number;
    /** Absorción promedio (0-1) */
    avgAbsorption?: number;
  };
  /** Posición del escenario */
  stagePosition?: Position3D;
  /** Posición FOH */
  fohPosition?: Position3D;
}

// ============================================================================
// ANALYSIS OPTIONS
// ============================================================================

/**
 * Opciones para el análisis unificado
 */
export interface UnifiedAnalysisOptions {
  // === General ===
  /** Velocidad del sonido (m/s) */
  speedOfSound?: number;
  /** Altura del oyente (m) */
  listenerHeight?: number;
  /** Resolución del análisis (m) */
  resolution?: number;
  /** Temperatura ambiente (°C) para corrección de velocidad del sonido */
  temperature?: number;
  /** Humedad relativa (%) */
  humidity?: number;

  // === Módulos a incluir ===
  /** Incluir análisis de subwoofers */
  includeSubwooferAnalysis?: boolean;
  /** Incluir análisis de time alignment */
  includeTimeAlignment?: boolean;
  /** Incluir análisis de crossover */
  includeCrossoverAnalysis?: boolean;
  /** Incluir análisis de zonas */
  includeZoneAnalysis?: boolean;

  // === Subwoofer ===
  /** Frecuencias para análisis de subs */
  subFrequencies?: number[];
  /** Incluir mutual coupling */
  includeMutualCoupling?: boolean;

  // === Time Alignment ===
  /** Margen de precedencia para delays (ms) */
  delayPrecedenceMargin?: number;
  /** Margen de precedencia para frontfills (ms) */
  frontfillPrecedenceMargin?: number;

  // === Crossover ===
  /** Frecuencia de crossover (Hz) */
  crossoverFrequency?: number;
  /** Tipo de filtro de crossover */
  crossoverFilterType?: 'LR12' | 'LR24' | 'LR48' | 'BW24';
  /** Incluir barrido de frecuencia */
  includeFrequencySweep?: boolean;

  // === Zonas ===
  /** Zonas a analizar */
  zones?: ZoneDefinition[];
  /** Generar comparaciones entre zonas */
  generateZoneComparisons?: boolean;

  // === Rendimiento ===
  /** Usar modo rápido (menor precisión) */
  fastMode?: boolean;
  /** Timeout máximo (ms) */
  maxComputeTime?: number;
}

// ============================================================================
// UNIFIED METRICS
// ============================================================================

/**
 * Métricas globales del sistema
 */
export interface UnifiedMetrics {
  // === SPL ===
  /** SPL promedio en área de audiencia */
  avgSPL: number;
  /** SPL mínimo */
  minSPL: number;
  /** SPL máximo */
  maxSPL: number;
  /** Uniformidad de SPL (100 - stdDev * factor) */
  splUniformity: number;

  // === Cobertura ===
  /** % del área con cobertura -6dB */
  coverage6dB: number;
  /** % del área con cobertura adecuada */
  coverageTarget: number;

  // === Coherencia ===
  /** Coherencia promedio en crossover */
  avgCoherence: number;
  /** % del área con buena coherencia */
  goodCoherencePercent: number;

  // === Timing ===
  /** Spread temporal promedio (ms) */
  avgTemporalSpread: number;
  /** % de área con timing correcto */
  correctTimingPercent: number;

  // === Baja Frecuencia ===
  /** Rechazo trasero promedio de subs (dB) */
  avgSubRearRejection: number;
  /** Uniformidad de subs */
  subUniformity: number;

  // === Score Global ===
  /** Score unificado (0-100) */
  overallScore: number;

  /**
   * Base de avgSPL/minSPL/maxSPL/coverage6dB cuando las calcula resultIntegrator (ronda 4):
   * LAeq estimado (ponderación A, menos el factor de cresta) sobre el área del mapa, EN
   * OPERACIÓN (ronda 4B, MED-1: sistema ajustado para dar el objetivo en el punto objetivo;
   * systemLevelMetrics.computeSystemLevelMetrics). La capacidad va en `operation`/`fullPower`.
   */
  levelBasis?: {
    quantity: 'LAeq';
    weighting: 'A';
    crestFactorDb: number;
    targetLeqDbA: number;
    sampleCount: number;
    area: { depthMinM: number; depthMaxM: number; widthM: number };
    /** Ajuste de operación: drive = min(0, objetivo − L_obj) y capacidad en el punto objetivo. */
    operation?: {
      /** Trim global aplicado (dB, ≤ 0). */
      offsetDb: number;
      /** LAeq a plena potencia en el punto objetivo (dB(A)). */
      capacityAtTargetDbA: number;
      /** Capacidad − objetivo (dB) = acousticAnalysis.systemHeadroom. */
      headroomDb: number;
      targetPoint: { x: number; y: number; z: number };
    };
    /** Estadísticas a plena potencia (capacidad) sobre la misma malla. */
    fullPower?: { min: number; max: number; avg: number; coverage6dB: number };
    description: string;
  };
}

// ============================================================================
// UNIFIED WARNINGS & RECOMMENDATIONS
// ============================================================================

/**
 * Severidad de warning
 */
export type WarningSeverity = 'info' | 'warning' | 'critical';

/**
 * Categoría de warning
 */
export type WarningCategory =
  | 'spl'
  | 'coverage'
  | 'coherence'
  | 'timing'
  | 'subwoofer'
  | 'zone'
  | 'system';

/**
 * Warning unificado
 */
export interface UnifiedWarning {
  /** ID único del warning */
  id: string;
  /** Severidad */
  severity: WarningSeverity;
  /** Categoría */
  category: WarningCategory;
  /** Código del warning */
  code: string;
  /** Mensaje descriptivo */
  message: string;
  /** Módulo origen */
  source: 'subwoofer' | 'timeAlignment' | 'crossover' | 'zones' | 'unified';
  /** Fuentes afectadas */
  affectedSources?: string[];
  /** Zonas afectadas */
  affectedZones?: string[];
  /** Frecuencia relacionada */
  frequency?: number;
  /** Valor actual del problema */
  currentValue?: number;
  /** Valor objetivo */
  targetValue?: number;
}

/**
 * Prioridad de recomendación
 */
export type RecommendationPriority = 'critical' | 'high' | 'medium' | 'low';

/**
 * Tipo de acción de recomendación
 */
export type RecommendationAction =
  | 'adjust-delay'
  | 'adjust-gain'
  | 'invert-polarity'
  | 'reposition'
  | 'add-source'
  | 'adjust-angle'
  | 'change-crossover'
  | 'verify-measurement';

/**
 * Recomendación unificada
 */
export interface UnifiedRecommendation {
  /** ID único */
  id: string;
  /** Prioridad */
  priority: RecommendationPriority;
  /** Tipo de acción */
  action: RecommendationAction;
  /** Título corto */
  title: string;
  /** Descripción detallada */
  description: string;
  /** Fuente objetivo */
  targetSource?: string;
  /** Zona objetivo */
  targetZone?: string;
  /** Parámetros de ajuste */
  adjustmentParams?: {
    parameter: string;
    currentValue: number;
    suggestedValue: number;
    unit: string;
  };
  /** Mejora estimada */
  estimatedImprovement?: {
    metric: string;
    improvement: number;
    unit: string;
  };
  /** Categorías que mejora */
  improvesCategories: WarningCategory[];
}

// ============================================================================
// PROCESSOR PRESET
// ============================================================================

/**
 * Configuración de procesador recomendada
 */
export interface UnifiedProcessorPreset {
  /** Nombre del preset */
  name: string;
  /** Descripción */
  description: string;
  /** Configuraciones por fuente */
  sourceSettings: {
    sourceId: string;
    sourceName: string;
    delay: number;
    gain: number;
    polarity: 'normal' | 'inverted';
    hpf?: number;
    lpf?: number;
  }[];
  /** Notas importantes */
  notes: string[];
  /** Pasos de verificación */
  verificationSteps: string[];
}

// ============================================================================
// MAIN RESULT TYPE
// ============================================================================

/**
 * Estado general del sistema
 */
export type SystemStatus =
  | 'excellent'
  | 'good'
  | 'acceptable'
  | 'needs-optimization'
  | 'critical';

/**
 * Resultado completo del análisis unificado
 */
export interface UnifiedAnalysisResult {
  /** Análisis habilitado */
  enabled: boolean;

  /** Timestamp del análisis */
  timestamp: Date;

  /** Versión del motor de análisis */
  engineVersion: string;

  // === Inputs ===
  /** Fuentes analizadas */
  sources: UnifiedSource[];
  /** Venue */
  venue: VenueDefinition;
  /** Zonas (si se incluyeron) */
  zones: ZoneDefinition[];
  /** Opciones utilizadas */
  options: UnifiedAnalysisOptions;

  // === Resultados por módulo ===
  /** Resultado de análisis de subwoofers */
  subwooferAnalysis: SubwooferAnalysisResult | null;
  /** Resultado de análisis de time alignment */
  timeAlignmentAnalysis: TimeAlignmentAnalysisResult | null;
  /** Resultado de análisis de crossover */
  crossoverAnalysis: CrossoverIntegrationResult | null;
  /** Resultado de análisis de zonas */
  zoneAnalysis: FlexibleZonesResult | null;

  // === Métricas Unificadas ===
  /** Métricas globales */
  metrics: UnifiedMetrics;

  // === Warnings y Recomendaciones ===
  /** Todos los warnings consolidados */
  warnings: UnifiedWarning[];
  /** Recomendaciones priorizadas */
  recommendations: UnifiedRecommendation[];

  // === Configuración Sugerida ===
  /** Preset de procesador recomendado */
  processorPreset: UnifiedProcessorPreset;

  // === Meta ===
  /** Tiempo de cómputo total (ms) */
  computeTimeMs: number;
  /** Tiempos por módulo */
  moduleTimings: {
    subwoofer: number;
    timeAlignment: number;
    crossover: number;
    zones: number;
    aggregation: number;
  };

  // === Resumen Ejecutivo ===
  /** Resumen del análisis */
  summary: UnifiedAnalysisSummary;
}

/**
 * Resumen ejecutivo del análisis
 */
export interface UnifiedAnalysisSummary {
  /** Estado general del sistema */
  status: SystemStatus;
  /** Score global (0-100) */
  overallScore: number;
  /** Scores por categoría */
  categoryScores: {
    spl: number;
    coverage: number;
    coherence: number;
    timing: number;
    subwoofer: number;
  };
  /** Número de warnings por severidad */
  warningCounts: {
    critical: number;
    warning: number;
    info: number;
  };
  /** Top 3 issues */
  topIssues: string[];
  /** Top 3 recomendaciones */
  topRecommendations: string[];
  /** Descripción en una línea */
  oneLiner: string;
  /** Párrafo descriptivo */
  paragraph: string;
}

// ============================================================================
// ANALYSIS PROFILE PRESETS
// ============================================================================

/**
 * Perfil de análisis predefinido
 */
export interface AnalysisProfile {
  /** Nombre del perfil */
  name: string;
  /** Descripción */
  description: string;
  /** Opciones del perfil */
  options: Partial<UnifiedAnalysisOptions>;
}

/**
 * Perfiles de análisis disponibles
 */
export const ANALYSIS_PROFILES: Record<string, AnalysisProfile> = {
  quick: {
    name: 'Quick Check',
    description: 'Análisis rápido para verificación básica',
    options: {
      fastMode: true,
      resolution: 4,
      includeSubwooferAnalysis: false,
      includeFrequencySweep: false,
      generateZoneComparisons: false
    }
  },
  standard: {
    name: 'Standard',
    description: 'Análisis estándar balanceado',
    options: {
      fastMode: false,
      resolution: 2,
      includeSubwooferAnalysis: true,
      includeTimeAlignment: true,
      includeCrossoverAnalysis: true,
      includeZoneAnalysis: true
    }
  },
  detailed: {
    name: 'Detailed',
    description: 'Análisis detallado completo',
    options: {
      fastMode: false,
      resolution: 1,
      includeSubwooferAnalysis: true,
      includeTimeAlignment: true,
      includeCrossoverAnalysis: true,
      includeZoneAnalysis: true,
      includeFrequencySweep: true,
      generateZoneComparisons: true,
      includeMutualCoupling: true
    }
  },
  subwooferFocus: {
    name: 'Subwoofer Focus',
    description: 'Enfocado en análisis de subwoofers',
    options: {
      includeSubwooferAnalysis: true,
      includeMutualCoupling: true,
      includeCrossoverAnalysis: true,
      includeFrequencySweep: true,
      subFrequencies: [31.5, 40, 50, 63, 80, 100, 125]
    }
  },
  alignmentFocus: {
    name: 'Alignment Focus',
    description: 'Enfocado en time alignment y crossover',
    options: {
      includeTimeAlignment: true,
      includeCrossoverAnalysis: true,
      includeFrequencySweep: true,
      resolution: 1.5
    }
  }
};
