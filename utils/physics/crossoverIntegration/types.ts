/**
 * CROSSOVER INTEGRATION SYSTEM - TYPES
 *
 * Tipos para la integración unificada de:
 * - Análisis de crossover (subs ↔ PA)
 * - Time alignment en la región de crossover
 * - Coherencia de fase espacial
 * - Visualización de la interacción subs/PA
 */

// ============================================================================
// POSITION TYPES (Re-used from other modules for consistency)
// ============================================================================

export interface Position2D {
  x: number;  // Lateral (metros)
  y: number;  // Profundidad (metros)
}

export interface Position3D {
  x: number;  // Lateral (metros)
  y: number;  // Profundidad (metros)
  z: number;  // Altura (metros)
}

// ============================================================================
// SOURCE TYPES
// ============================================================================

/**
 * Tipo de fuente en el sistema
 */
export type SourceCategory = 'subwoofer' | 'main-pa' | 'fill' | 'frontfill';

/**
 * Fuente de sonido con información de crossover
 */
export interface CrossoverSource {
  /** Identificador único */
  id: string;
  /** Nombre descriptivo */
  name: string;
  /** Categoría de la fuente */
  category: SourceCategory;
  /** Posición 3D */
  position: Position3D;
  /** Orientación (grados, 0 = hacia audiencia) */
  orientation: number;
  /** Delay electrónico (ms) */
  delay: number;
  /** Ganancia/trim (dB) */
  gain: number;
  /** Polaridad */
  polarity: 'normal' | 'inverted';
  /** SPL nominal @ 1m (dB) */
  nominalSPL: number;
  /** Frecuencia de corte inferior (-3dB) en Hz */
  lowCutoff: number;
  /** Frecuencia de corte superior (-3dB) en Hz */
  highCutoff: number;
  /** Tipo de filtro de crossover */
  filterType: CrossoverFilterType;
  /** Slope del filtro (dB/oct) */
  filterSlope: number;
  /** Habilitado */
  enabled: boolean;
}

/**
 * Tipos de filtro de crossover soportados
 */
export type CrossoverFilterType =
  | 'LR12'   // Linkwitz-Riley 12dB/oct
  | 'LR24'   // Linkwitz-Riley 24dB/oct (estándar profesional)
  | 'LR48'   // Linkwitz-Riley 48dB/oct
  | 'BW12'   // Butterworth 12dB/oct
  | 'BW18'   // Butterworth 18dB/oct
  | 'BW24'   // Butterworth 24dB/oct
  | 'BW48'   // Butterworth 48dB/oct
  | 'BESSEL' // Bessel (phase-linear)
  | 'FIR';   // FIR (linear phase, latencia alta)

// ============================================================================
// COHERENCE ANALYSIS TYPES
// ============================================================================

/**
 * Estado de coherencia en un punto
 */
export type CoherenceStatus =
  | 'optimal'      // Fase < 30°, suma perfecta
  | 'good'         // Fase 30-60°, suma buena
  | 'acceptable'   // Fase 60-90°, suma aceptable
  | 'marginal'     // Fase 90-120°, cancelación parcial
  | 'problematic'  // Fase 120-150°, cancelación significativa
  | 'critical';    // Fase > 150°, cancelación severa

/**
 * Análisis de coherencia en un punto específico
 */
export interface PointCoherenceAnalysis {
  /** Posición del punto */
  position: Position2D;
  /** Altura de análisis */
  listenerHeight: number;
  /** Frecuencia de crossover */
  crossoverFrequency: number;
  /** Tiempo de llegada de subs (ms) */
  subArrivalTime: number;
  /** Tiempo de llegada de PA (ms) */
  paArrivalTime: number;
  /** Diferencia de tiempo (ms) - positivo = subs llegan después */
  timeDelta: number;
  /** Fase relativa en crossover (grados, -180 a +180) */
  phaseAtCrossover: number;
  /** SPL de subs en este punto (dB) */
  subSPL: number;
  /** SPL de PA en este punto (dB) */
  paSPL: number;
  /** SPL sumado considerando fase (dB) */
  summedSPL: number;
  /** Ganancia/pérdida por suma (dB) */
  summationGain: number;
  /** Índice de coherencia (0-1) */
  coherenceIndex: number;
  /** Estado de coherencia */
  status: CoherenceStatus;
}

/**
 * Mapa espacial de coherencia de crossover
 */
export interface CoherenceMap {
  /** Configuración del grid */
  grid: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
    resolution: number;
    xPoints: number;
    yPoints: number;
  };
  /** Frecuencia de crossover analizada */
  crossoverFrequency: number;
  /** Matriz de análisis de coherencia [y][x] */
  data: PointCoherenceAnalysis[][];
  /** Datos simplificados para visualización */
  visualizationData: {
    /** Mapa de coherencia (0-1) */
    coherenceValues: number[][];
    /** Mapa de ganancia por suma (dB) */
    summationGain: number[][];
    /** Mapa de fase (grados) */
    phaseValues: number[][];
    /** Mapa de SPL sumado */
    summedSPL: number[][];
  };
  /** Estadísticas del mapa */
  stats: CoherenceMapStats;
  /** Zonas problemáticas identificadas */
  problemZones: ProblemZone[];
}

/**
 * Estadísticas del mapa de coherencia
 */
export interface CoherenceMapStats {
  /** Coherencia promedio (0-1) */
  avgCoherence: number;
  /** Coherencia mínima */
  minCoherence: number;
  /** Coherencia máxima */
  maxCoherence: number;
  /** % del área con coherencia > 0.7 */
  goodCoveragePercent: number;
  /** % del área con coherencia < 0.3 (cancelación) */
  cancellationPercent: number;
  /** Ganancia promedio por suma (dB) */
  avgSummationGain: number;
  /** Peor pérdida por cancelación (dB, negativo) */
  worstCancellation: number;
  /** SPL sumado promedio */
  avgSummedSPL: number;
  /** Uniformidad de SPL sumado (std dev) */
  summedSPLUniformity: number;
}

/**
 * Zona con problemas de coherencia
 */
export interface ProblemZone {
  /** Centro de la zona */
  center: Position2D;
  /** Radio aproximado (m) */
  radius: number;
  /** Coherencia promedio en la zona */
  avgCoherence: number;
  /** Pérdida de SPL (dB) */
  splLoss: number;
  /** Descripción del problema */
  description: string;
  /** Tipo de problema */
  type: 'cancellation' | 'comb-filtering' | 'timing-mismatch';
}

// ============================================================================
// FREQUENCY SWEEP ANALYSIS
// ============================================================================

/**
 * Análisis de coherencia en múltiples frecuencias
 */
export interface FrequencySweepAnalysis {
  /** Frecuencias analizadas (Hz) */
  frequencies: number[];
  /** Análisis por frecuencia */
  byFrequency: {
    frequency: number;
    avgCoherence: number;
    avgPhase: number;
    avgSummationGain: number;
    problemPercent: number;
  }[];
  /** Frecuencia óptima de crossover sugerida */
  suggestedCrossover: number;
  /** Rango problemático de frecuencias */
  problematicRange: {
    low: number;
    high: number;
    reason: string;
  } | null;
}

// ============================================================================
// ALIGNMENT RECOMMENDATIONS
// ============================================================================

/**
 * Recomendación de alineación para crossover
 */
export interface CrossoverAlignmentRecommendation {
  /** Fuente objetivo */
  sourceId: string;
  /** Nombre de la fuente */
  sourceName: string;
  /** Delay actual (ms) */
  currentDelay: number;
  /** Delay recomendado (ms) */
  recommendedDelay: number;
  /** Cambio necesario (ms) */
  delayAdjustment: number;
  /** Polaridad actual */
  currentPolarity: 'normal' | 'inverted';
  /** Polaridad recomendada */
  recommendedPolarity: 'normal' | 'inverted';
  /** Ganancia adicional recomendada (dB) */
  gainAdjustment: number;
  /** Coherencia antes del ajuste */
  coherenceBefore: number;
  /** Coherencia después del ajuste (estimada) */
  coherenceAfter: number;
  /** Mejora estimada en dB */
  estimatedImprovement: number;
  /** Prioridad (1 = más urgente) */
  priority: number;
  /** Razón de la recomendación */
  reason: string;
}

/**
 * Recomendación de frecuencia de crossover
 */
export interface CrossoverFrequencyRecommendation {
  /** Frecuencia de crossover actual */
  currentFrequency: number;
  /** Frecuencia recomendada */
  recommendedFrequency: number;
  /** Razón */
  reason: string;
  /** Mejora esperada en coherencia */
  coherenceImprovement: number;
  /** Consideraciones */
  considerations: string[];
}

// ============================================================================
// PROCESSOR SETTINGS
// ============================================================================

/**
 * Configuración de procesador para crossover óptimo
 */
export interface ProcessorSettings {
  /** Configuración de subwoofers */
  subwoofers: {
    delay: number;
    polarity: 'normal' | 'inverted';
    hpfFrequency: number;
    lpfFrequency: number;
    filterType: CrossoverFilterType;
    gain: number;
  };
  /** Configuración de PA */
  mainPA: {
    delay: number;
    polarity: 'normal' | 'inverted';
    hpfFrequency: number;
    lpfFrequency: number | null;
    filterType: CrossoverFilterType;
    gain: number;
  };
  /** Notas de configuración */
  notes: string[];
  /** Verificaciones recomendadas */
  verificationSteps: string[];
}

// ============================================================================
// WARNING TYPES
// ============================================================================

/**
 * Advertencia del sistema de crossover
 */
export interface CrossoverWarning {
  /** Severidad */
  severity: 'info' | 'warning' | 'critical';
  /** Código único */
  code: string;
  /** Mensaje */
  message: string;
  /** Frecuencia relacionada */
  frequency?: number;
  /** Ubicación relacionada */
  location?: Position2D;
  /** Fuentes involucradas */
  involvedSources?: string[];
  /** Recomendación */
  recommendation?: string;
}

// ============================================================================
// MAIN RESULT TYPES
// ============================================================================

/**
 * Resultado completo del análisis de integración de crossover
 */
export interface CrossoverIntegrationResult {
  /** Análisis habilitado */
  enabled: boolean;
  /** Frecuencia de crossover analizada */
  crossoverFrequency: number;
  /** Fuentes de subwoofer */
  subwooferSources: CrossoverSource[];
  /** Fuentes de PA */
  paSources: CrossoverSource[];
  /** Mapa de coherencia espacial */
  coherenceMap: CoherenceMap;
  /** Análisis de barrido de frecuencia (si se solicita) */
  frequencySweep: FrequencySweepAnalysis | null;
  /** Recomendaciones de alineación */
  alignmentRecommendations: CrossoverAlignmentRecommendation[];
  /** Recomendación de frecuencia de crossover */
  frequencyRecommendation: CrossoverFrequencyRecommendation | null;
  /** Configuración de procesador recomendada */
  processorSettings: ProcessorSettings;
  /** Advertencias */
  warnings: CrossoverWarning[];
  /** Tiempo de cómputo (ms) */
  computeTimeMs: number;
  /** Resumen */
  summary: CrossoverIntegrationSummary;
}

/**
 * Resumen del análisis de crossover
 */
export interface CrossoverIntegrationSummary {
  /** Puntuación general (0-100) */
  overallScore: number;
  /** Estado general */
  status: 'excellent' | 'good' | 'acceptable' | 'needs-work' | 'critical';
  /** Coherencia promedio en área de audiencia */
  avgCoherence: number;
  /** Porcentaje de área con buena coherencia */
  goodAreaPercent: number;
  /** Ganancia neta por suma (dB promedio) */
  netSummationGain: number;
  /** Si se necesita ajuste de delay */
  needsDelayAdjustment: boolean;
  /** Si se necesita ajuste de polaridad */
  needsPolarityAdjustment: boolean;
  /** Recomendación principal */
  primaryRecommendation: string;
  /** Beneficio esperado del ajuste */
  expectedBenefit: string;
}

// ============================================================================
// OPTIONS
// ============================================================================

/**
 * Opciones para el análisis de integración de crossover
 */
export interface CrossoverIntegrationOptions {
  /** Frecuencia de crossover a analizar (Hz) */
  crossoverFrequency?: number;
  /** Tipo de filtro de crossover */
  filterType?: CrossoverFilterType;
  /** Slope del filtro (dB/oct) */
  filterSlope?: number;
  /** Resolución del mapa (m) */
  mapResolution?: number;
  /** Altura del oyente (m) */
  listenerHeight?: number;
  /** Velocidad del sonido (m/s) */
  speedOfSound?: number;
  /** Incluir análisis de barrido de frecuencia */
  includeFrequencySweep?: boolean;
  /** Rango de frecuencias para barrido */
  sweepRange?: { low: number; high: number };
  /** Punto de referencia para optimización */
  referencePoint?: Position3D;
  /** Umbral de coherencia para "buena" cobertura */
  goodCoherenceThreshold?: number;
  /** Límites del área de análisis */
  analysisArea?: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
}
