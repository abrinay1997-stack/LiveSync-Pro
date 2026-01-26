/**
 * FLEXIBLE ZONES SYSTEM - TYPES
 *
 * Sistema de zonas flexibles para análisis de cobertura por área.
 * Permite definir zonas personalizadas de audiencia con:
 * - Formas geométricas (rectángulo, polígono, círculo, elipse)
 * - Prioridades y pesos para optimización
 * - Métricas específicas por zona
 * - Comparación entre zonas
 */

// ============================================================================
// BASIC GEOMETRY TYPES
// ============================================================================

export interface Position2D {
  x: number;  // Lateral (metros)
  y: number;  // Profundidad (metros)
}

export interface Position3D extends Position2D {
  z: number;  // Altura (metros)
}

/**
 * Tipos de forma de zona soportados
 */
export type ZoneShape = 'rectangle' | 'polygon' | 'circle' | 'ellipse';

/**
 * Definición de rectángulo
 */
export interface RectangleDefinition {
  type: 'rectangle';
  /** Esquina inferior izquierda */
  origin: Position2D;
  /** Ancho (X) en metros */
  width: number;
  /** Profundidad (Y) en metros */
  depth: number;
  /** Rotación en grados (opcional) */
  rotation?: number;
}

/**
 * Definición de polígono
 */
export interface PolygonDefinition {
  type: 'polygon';
  /** Vértices del polígono (mínimo 3) */
  vertices: Position2D[];
}

/**
 * Definición de círculo
 */
export interface CircleDefinition {
  type: 'circle';
  /** Centro del círculo */
  center: Position2D;
  /** Radio en metros */
  radius: number;
}

/**
 * Definición de elipse
 */
export interface EllipseDefinition {
  type: 'ellipse';
  /** Centro de la elipse */
  center: Position2D;
  /** Radio en X (metros) */
  radiusX: number;
  /** Radio en Y (metros) */
  radiusY: number;
  /** Rotación en grados (opcional) */
  rotation?: number;
}

export type ShapeDefinition = RectangleDefinition | PolygonDefinition | CircleDefinition | EllipseDefinition;

// ============================================================================
// ZONE TYPES
// ============================================================================

/**
 * Categorías de zona predefinidas
 */
export type ZoneCategory =
  | 'vip'           // Zona VIP/premium
  | 'front'         // Zona frontal
  | 'middle'        // Zona media
  | 'rear'          // Zona trasera
  | 'side-left'     // Lateral izquierdo
  | 'side-right'    // Lateral derecho
  | 'balcony'       // Balcón
  | 'stage'         // Escenario (referencia)
  | 'mix-position'  // Posición de mezcla (FOH)
  | 'delay-zone'    // Zona de delay towers
  | 'frontfill-zone'// Zona de frontfills
  | 'sub-zone'      // Zona de subwoofers
  | 'custom';       // Zona personalizada

/**
 * Prioridad de optimización de la zona
 */
export type ZonePriority = 'critical' | 'high' | 'medium' | 'low' | 'reference-only';

/**
 * Definición completa de una zona
 */
export interface ZoneDefinition {
  /** Identificador único */
  id: string;
  /** Nombre descriptivo */
  name: string;
  /** Categoría de la zona */
  category: ZoneCategory;
  /** Definición geométrica */
  shape: ShapeDefinition;
  /** Color para visualización (hex) */
  color: string;
  /** Prioridad de optimización */
  priority: ZonePriority;
  /** Peso para cálculos ponderados (0-1) */
  weight: number;
  /** Altura del oyente en esta zona (metros) */
  listenerHeight: number;
  /** Objetivos de SPL para esta zona */
  splTargets?: {
    /** SPL mínimo aceptable (dB) */
    minimum: number;
    /** SPL objetivo (dB) */
    target: number;
    /** SPL máximo permitido (dB) */
    maximum: number;
  };
  /** Requisitos especiales */
  requirements?: {
    /** Coherencia mínima requerida en crossover */
    minCoherence?: number;
    /** Uniformidad máxima permitida (std dev en dB) */
    maxVariance?: number;
    /** Precedencia requerida */
    precedenceSource?: string;
  };
  /** Notas adicionales */
  notes?: string;
  /** Zona habilitada para análisis */
  enabled: boolean;
}

// ============================================================================
// ZONE ANALYSIS TYPES
// ============================================================================

/**
 * Estadísticas de SPL para una zona
 */
export interface ZoneSPLStats {
  /** SPL mínimo en la zona (dB) */
  min: number;
  /** SPL máximo en la zona (dB) */
  max: number;
  /** SPL promedio (dB) */
  avg: number;
  /** Desviación estándar (dB) */
  stdDev: number;
  /** SPL en el percentil 10 (dB) */
  p10: number;
  /** SPL en el percentil 90 (dB) */
  p90: number;
  /** Diferencia max-min (dB) */
  range: number;
  /** Puntos de medición en la zona */
  sampleCount: number;
}

/**
 * Análisis de cobertura para una zona
 */
export interface ZoneCoverageAnalysis {
  /** % del área con SPL >= target - 3dB */
  coverage3dB: number;
  /** % del área con SPL >= target - 6dB */
  coverage6dB: number;
  /** % del área con SPL >= minimum */
  coverageMinimum: number;
  /** % del área con SPL > maximum (over-coverage) */
  overCoverage: number;
  /** Uniformidad (100 - stdDev * factor) */
  uniformityScore: number;
}

/**
 * Análisis de coherencia para una zona (en crossover)
 */
export interface ZoneCoherenceAnalysis {
  /** Coherencia promedio (0-1) */
  avgCoherence: number;
  /** Coherencia mínima */
  minCoherence: number;
  /** % del área con buena coherencia (>0.7) */
  goodCoherencePercent: number;
  /** % del área con cancelación (<0.3) */
  cancellationPercent: number;
  /** Ganancia de suma promedio (dB) */
  avgSummationGain: number;
}

/**
 * Análisis de time alignment para una zona
 */
export interface ZoneTimeAnalysis {
  /** Tiempo de llegada promedio del PA (ms) */
  avgPAarrival: number;
  /** Fuente dominante en la mayoría de la zona */
  dominantSource: string;
  /** % de la zona donde el PA es dominante */
  paDominancePercent: number;
  /** Spread temporal promedio (ms) */
  avgTemporalSpread: number;
  /** Hay conflictos de precedencia */
  hasPrecedenceConflicts: boolean;
}

/**
 * Análisis de baja frecuencia para una zona
 */
export interface ZoneLFAnalysis {
  /** SPL de subs promedio (dB) */
  avgSubSPL: number;
  /** Uniformidad de subs */
  subUniformity: number;
  /** Rechazo trasero promedio (dB) - si aplica */
  avgRearRejection: number;
  /** Frecuencias con problemas */
  problematicFrequencies: number[];
}

/**
 * Estado general de la zona
 */
export type ZoneStatus = 'excellent' | 'good' | 'acceptable' | 'needs-attention' | 'critical';

/**
 * Resultado del análisis de una zona
 */
export interface ZoneAnalysisResult {
  /** ID de la zona */
  zoneId: string;
  /** Nombre de la zona */
  zoneName: string;
  /** Categoría */
  category: ZoneCategory;
  /** Prioridad */
  priority: ZonePriority;
  /** Estadísticas de SPL (por frecuencia si disponible) */
  splStats: ZoneSPLStats;
  /** Análisis de cobertura */
  coverage: ZoneCoverageAnalysis;
  /** Análisis de coherencia (si se incluye crossover) */
  coherence: ZoneCoherenceAnalysis | null;
  /** Análisis de timing (si se incluye time alignment) */
  timing: ZoneTimeAnalysis | null;
  /** Análisis de baja frecuencia (si se incluye subs) */
  lowFrequency: ZoneLFAnalysis | null;
  /** Score general de la zona (0-100) */
  overallScore: number;
  /** Estado de la zona */
  status: ZoneStatus;
  /** Cumple objetivos de SPL */
  meetsSPLTargets: boolean;
  /** Cumple requisitos especiales */
  meetsRequirements: boolean;
  /** Problemas identificados */
  issues: ZoneIssue[];
  /** Recomendaciones */
  recommendations: string[];
  /** Área de la zona (m²) */
  areaSquareMeters: number;
  /** Centroide de la zona */
  centroid: Position2D;
}

/**
 * Problema identificado en una zona
 */
export interface ZoneIssue {
  /** Severidad */
  severity: 'info' | 'warning' | 'critical';
  /** Código del problema */
  code: string;
  /** Descripción */
  description: string;
  /** Métrica afectada */
  affectedMetric: 'spl' | 'coverage' | 'coherence' | 'timing' | 'lf' | 'general';
  /** Valor actual */
  currentValue?: number;
  /** Valor objetivo */
  targetValue?: number;
  /** Ubicación aproximada del problema */
  location?: Position2D;
}

// ============================================================================
// ZONE COMPARISON TYPES
// ============================================================================

/**
 * Comparación entre dos zonas
 */
export interface ZoneComparison {
  /** ID de zona A */
  zoneAId: string;
  /** ID de zona B */
  zoneBId: string;
  /** Diferencia de SPL promedio (A - B) en dB */
  splDifference: number;
  /** Diferencia de cobertura */
  coverageDifference: number;
  /** Diferencia de score */
  scoreDifference: number;
  /** Zona con mejor rendimiento */
  betterZone: string;
  /** Descripción de la diferencia */
  comparisonSummary: string;
}

/**
 * Ranking de zonas
 */
export interface ZoneRanking {
  /** ID de la zona */
  zoneId: string;
  /** Nombre */
  zoneName: string;
  /** Posición en el ranking (1 = mejor) */
  rank: number;
  /** Score general */
  score: number;
  /** Indicador de cambio desde último análisis */
  trend?: 'improved' | 'stable' | 'degraded';
}

// ============================================================================
// PRESET TEMPLATES
// ============================================================================

/**
 * Plantilla de configuración de zonas
 */
export interface ZonePreset {
  /** Nombre del preset */
  name: string;
  /** Descripción */
  description: string;
  /** Tipo de venue */
  venueType: 'club' | 'theater' | 'arena' | 'outdoor' | 'festival' | 'custom';
  /** Definiciones de zonas */
  zones: Omit<ZoneDefinition, 'id'>[];
}

// ============================================================================
// MAIN RESULT TYPES
// ============================================================================

/**
 * Resultado completo del análisis de zonas
 */
export interface FlexibleZonesResult {
  /** Análisis habilitado */
  enabled: boolean;
  /** Zonas analizadas */
  zones: ZoneDefinition[];
  /** Resultados por zona */
  results: ZoneAnalysisResult[];
  /** Ranking de zonas */
  ranking: ZoneRanking[];
  /** Comparaciones entre zonas (si se solicita) */
  comparisons: ZoneComparison[];
  /** Estadísticas globales (todas las zonas combinadas) */
  globalStats: {
    /** SPL promedio global */
    avgSPL: number;
    /** Cobertura promedio */
    avgCoverage: number;
    /** Score promedio */
    avgScore: number;
    /** Zonas que cumplen objetivos */
    zonesMetingTargets: number;
    /** Total de zonas */
    totalZones: number;
    /** Área total cubierta (m²) */
    totalArea: number;
  };
  /** Warnings globales */
  warnings: {
    severity: 'info' | 'warning' | 'critical';
    code: string;
    message: string;
    affectedZones?: string[];
  }[];
  /** Tiempo de cómputo (ms) */
  computeTimeMs: number;
  /** Resumen ejecutivo */
  summary: {
    /** Status general */
    overallStatus: ZoneStatus;
    /** Score ponderado (por prioridad) */
    weightedScore: number;
    /** Mejor zona */
    bestZone: { id: string; name: string; score: number };
    /** Peor zona */
    worstZone: { id: string; name: string; score: number };
    /** Recomendación principal */
    primaryRecommendation: string;
  };
}

// ============================================================================
// OPTIONS
// ============================================================================

/**
 * Opciones para el análisis de zonas
 */
export interface FlexibleZonesOptions {
  /** Resolución del análisis (puntos por metro) */
  resolution?: number;
  /** Incluir análisis de coherencia de crossover */
  includeCoherence?: boolean;
  /** Incluir análisis de time alignment */
  includeTimingAnalysis?: boolean;
  /** Incluir análisis de baja frecuencia */
  includeLFAnalysis?: boolean;
  /** Frecuencia de crossover para análisis de coherencia */
  crossoverFrequency?: number;
  /** Generar comparaciones entre todas las zonas */
  generateComparisons?: boolean;
  /** Velocidad del sonido (m/s) */
  speedOfSound?: number;
  /** Punto de referencia para optimización */
  referencePoint?: Position3D;
}

// ============================================================================
// SOURCE TYPES (para compatibilidad con otros módulos)
// ============================================================================

/**
 * Fuente de sonido genérica para análisis de zonas
 */
export interface ZoneAnalysisSource {
  id: string;
  name: string;
  type: 'main-pa' | 'delay-tower' | 'frontfill' | 'subwoofer' | 'fill';
  position: Position3D;
  orientation: number;
  delay: number;
  gain: number;
  polarity: 'normal' | 'inverted';
  nominalSPL: number;
  enabled: boolean;
  // Para análisis de crossover
  lowCutoff?: number;
  highCutoff?: number;
}
