/**
 * SUBWOOFER ANALYSIS ENGINE - TYPES
 *
 * Tipos e interfaces para el motor de análisis de subwoofers profesional.
 * Incluye modelado de:
 * - Contornos (suelo, paredes) como fuentes imagen y espacio de referencia del dato
 * - (El acoplamiento mutuo ya está en la suma compleja: mutualCouplingFactor = 1)
 * - Configuraciones de array (end-fire, CSA, gradient)
 * - Análisis de crossover con PA principal
 */

// ============================================================================
// BOUNDARY COUPLING TYPES
// ============================================================================

/**
 * Carga de baja frecuencia (superficies a menos de λ/4). Descriptivo: la presión
 * se calcula con fuentes imagen (subwooferPhysics.boundaryImageSources), que dan
 * +6 dB por superficie solo cuando la imagen llega en fase y un nulo cuando la
 * diferencia de camino es λ/2 (pared a λ/4; Allison 1974).
 * - full-space: sin superficies cercanas
 * - half-space: una superficie (suelo o pared)
 * - quarter-space: dos superficies
 * - eighth-space: esquina de tres superficies
 */
export type BoundaryCouplingType = 'full-space' | 'half-space' | 'quarter-space' | 'eighth-space';

/**
 * Espacio de referencia del SPL de datasheet: campo libre (4π) o semiespacio
 * (2π, caja sobre el suelo). Ver subwooferPhysics.resolveSplReferenceSpace.
 */
export type SplReferenceSpace = 'full-space' | 'half-space';

/**
 * Configuración de boundary coupling (acoplamiento con superficies)
 */
export interface BoundaryCoupling {
  /** Distancia al suelo en metros (0 = sobre suelo) */
  groundDistance: number;
  /** Distancia a pared trasera en metros (null = sin pared cercana) */
  wallDistance: number | null;
  /** Distancia a pared lateral en metros (null = sin pared lateral) */
  sideWallDistance: number | null;
  /**
   * Ganancia INFORMATIVA de los contornos (dB, campo lejano frontal, respecto a
   * campo libre). La presión se calcula con fuentes imagen, no con este número.
   */
  couplingGain: number;
  /** Tipo de coupling determinado */
  couplingType: BoundaryCouplingType;
  /** Frecuencia efectiva máxima del coupling (Hz) */
  effectiveMaxFrequency: number;
}

// ============================================================================
// SUBWOOFER ELEMENT TYPES
// ============================================================================

/**
 * Posición 3D de un elemento
 */
export interface Position3D {
  x: number;  // Lateral (+ = derecha desde centro de escenario)
  y: number;  // Profundidad (+ = hacia audiencia)
  z: number;  // Altura (+ = arriba)
}

/**
 * Elemento de subwoofer con propiedades extendidas para análisis
 */
export interface SubwooferElement {
  /** Identificador único */
  id: string;
  /** Posición en el espacio */
  position: Position3D;
  /** Ángulo de orientación horizontal (grados, 0 = hacia audiencia) */
  orientation: number;
  /** Modelo del subwoofer */
  model: string;
  /** SPL nominal @ 1m (dB) */
  nominalSPL: number;
  /** Delay electrónico aplicado (ms) */
  delay: number;
  /** Polaridad */
  polarity: 'normal' | 'inverted';
  /** Trim de ganancia (dB) */
  gain: number;
  /** Configuración de boundary coupling */
  boundaryCoupling: BoundaryCoupling;
  /**
   * Obsoleto: siempre 1. El acoplamiento mutuo ya está en la suma compleja de
   * presiones (auditoría física 2026-10); se conserva por compatibilidad.
   */
  mutualCouplingFactor: number;
  /** Espacio de referencia de `nominalSPL`; si falta se trata como campo libre (4π). */
  splReferenceSpace?: SplReferenceSpace;
  /** Rol en el array */
  role: 'front' | 'rear' | 'side' | 'single';
  /** Índice en el grupo (para arrays) */
  groupIndex: number;
}

// ============================================================================
// ARRAY CONFIGURATION TYPES
// ============================================================================

/**
 * Modos de configuración de array de subwoofers
 */
export type SubArrayMode =
  | 'omnidirectional'      // Sin procesamiento direccional
  | 'cardioid-front-back'  // CSA clásico: front + rear invertido/delayed
  | 'cardioid-gradient'    // Gradient: procesamiento más sofisticado
  | 'endfire'              // End-fire: línea con delays progresivos
  | 'arc'                  // Arco: para cobertura amplia
  | 'left-right-mono';     // L/R sumados a mono (común en festivales)

/**
 * Patrón efectivo resultante del array
 */
export type EffectivePattern = 'omni' | 'cardioid' | 'hypercardioid' | 'supercardioid' | 'figure8';

/**
 * Matriz de delays para configuraciones complejas
 */
export interface DelayMatrix {
  /** IDs de elementos */
  elementIds: string[];
  /** Delays en ms para cada elemento */
  delays: number[];
  /** Polaridades */
  polarities: ('normal' | 'inverted')[];
  /** Ganancias relativas (dB) */
  gains: number[];
}

/**
 * Configuración completa de array de subwoofers
 */
export interface SubArrayConfiguration {
  /** Modo de operación */
  mode: SubArrayMode;
  /** Elementos del array */
  elements: SubwooferElement[];
  /** Frecuencia objetivo para optimización (Hz) */
  targetFrequency: number;
  /** Elementos frontales (para cardioid/endfire) */
  frontElements: SubwooferElement[];
  /** Elementos traseros (para cardioid) */
  rearElements: SubwooferElement[];
  /** Matriz de delays calculados */
  delayMatrix: DelayMatrix;
  /** Rechazo trasero teórico (dB) */
  theoreticalRearRejection: number;
  /** Patrón efectivo resultante */
  effectivePattern: EffectivePattern;
  /** Ancho del lóbulo principal a -6dB (grados) */
  beamwidth6dB: number;
  /** Frecuencia mínima efectiva del patrón (Hz) */
  patternMinFrequency: number;
  /** Frecuencia máxima efectiva del patrón (Hz) */
  patternMaxFrequency: number;
  /** Score de optimización (0-1) */
  optimizationScore: number;
  /** Notas sobre la configuración */
  configurationNotes: string[];
}

// ============================================================================
// CROSSOVER ANALYSIS TYPES
// ============================================================================

/**
 * Análisis de la región de crossover entre subs y tops
 */
export interface CrossoverAnalysis {
  /** Frecuencia de crossover configurada (Hz) */
  crossoverFrequency: number;
  /** Tipo de filtro de crossover */
  filterType: string;
  /** Fase relativa tops/subs en crossover (grados) */
  phaseAtCrossover: number;
  /** Respuesta sumada en crossover (dB relativo a individual) */
  summedResponseAtXover: number;
  /** Delay de alineación recomendado (ms) */
  alignmentDelay: number;
  /** A quién aplicar el delay */
  delayTarget: 'subs' | 'tops' | 'none';
  /** Polaridad recomendada para subs */
  alignmentPolarity: 'normal' | 'inverted';
  /** Índice de coherencia (0-1) */
  coherenceIndex: number;
  /** Respuesta por frecuencia en región de crossover */
  frequencyResponse: {
    frequency: number;
    subsLevel: number;
    topsLevel: number;
    summedLevel: number;
    phase: number;
  }[];
  /** Estado general */
  status: 'optimal' | 'acceptable' | 'problematic' | 'critical';
  /** Recomendación textual */
  recommendation: string;
}

// ============================================================================
// HEATMAP & METRICS TYPES
// ============================================================================

/**
 * Grid adaptativo para análisis de baja frecuencia
 * Resolución basada en longitud de onda
 */
export interface LFGrid {
  /** Límites del área de análisis */
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** Resolución en metros (adaptativa por frecuencia) */
  resolution: number;
  /** Número de puntos en X */
  xPoints: number;
  /** Número de puntos en Y */
  yPoints: number;
  /** Altura de análisis (Z) */
  listenerHeight: number;
}

/**
 * Heatmap de baja frecuencia con datos extendidos
 */
export interface LFHeatmapData {
  /** Frecuencia de este heatmap (Hz) */
  frequency: number;
  /** Configuración del grid */
  grid: LFGrid;
  /** Matriz de valores SPL [y][x] */
  splData: number[][];
  /** Matriz de valores de fase [y][x] (radianes) */
  phaseData: number[][];
  /** Mapa de rechazo trasero (dB) - solo para arrays direccionales */
  rearRejectionMap?: number[][];
  /** Estadísticas */
  stats: {
    minSPL: number;
    maxSPL: number;
    avgSPL: number;
    stdDev: number;
    coverage6dB: number;  // % del área con SPL > max - 6dB
    frontAvgSPL: number;  // Promedio zona frontal
    rearAvgSPL: number;   // Promedio zona trasera
    rejection: number;    // frontAvg - rearAvg (dB)
  };
  /** Power Alley (eje central) */
  powerAlley: {
    positions: number[];  // Distancias Y
    splValues: number[];  // SPL en cada posición
    peakSPL: number;
    peakDistance: number;
  };
}

/**
 * Métricas por frecuencia del análisis de subs
 */
export interface SubFrequencyMetrics {
  /** Frecuencia analizada (Hz) */
  frequency: number;
  /** SPL promedio en zona frontal (dB) */
  frontSPL: number;
  /** SPL promedio en zona trasera (dB) */
  rearSPL: number;
  /** Rechazo front-to-rear (dB) */
  rejection: number;
  /** Cobertura -6dB (%) */
  coverage6dB: number;
  /** SPL en Power Alley (eje central) */
  powerAlleySPL: number;
  /** Uniformidad (desviación estándar en dB) */
  uniformity: number;
  /** Longitud de onda (m) */
  wavelength: number;
}

// ============================================================================
// ANALYSIS RESULT TYPES
// ============================================================================

/**
 * Advertencia del análisis de subwoofers
 */
export interface SubwooferWarning {
  /** Severidad */
  severity: 'info' | 'warning' | 'critical';
  /** Código de la advertencia */
  code: string;
  /** Mensaje descriptivo */
  message: string;
  /** Frecuencia relacionada (si aplica) */
  frequency?: number;
  /** Acción recomendada */
  recommendation?: string;
}

/**
 * Resultado completo del análisis de subwoofers
 */
export interface SubwooferAnalysisResult {
  /** Indica si el análisis está habilitado/disponible */
  enabled: boolean;
  /** Configuración del array analizado */
  configuration: SubArrayConfiguration;
  /** Heatmaps de baja frecuencia por frecuencia */
  lfHeatmaps: LFHeatmapData[];
  /** Frecuencias analizadas (Hz) */
  frequencies: number[];
  /** Métricas por frecuencia */
  metrics: SubFrequencyMetrics[];
  /** Análisis de crossover con PA (si aplica) */
  crossoverAnalysis: CrossoverAnalysis | null;
  /** Advertencias y recomendaciones */
  warnings: SubwooferWarning[];
  /** Tiempo de cómputo (ms) */
  computeTimeMs: number;
  /** Resumen ejecutivo */
  summary: {
    arrayType: string;
    elementCount: number;
    avgRejection: number;
    avgCoverage: number;
    overallScore: number;  // 0-100
    primaryRecommendation: string;
  };
}

// ============================================================================
// CALCULATION OPTIONS
// ============================================================================

/**
 * Opciones para el cálculo de análisis de subwoofers
 */
export interface SubwooferAnalysisOptions {
  /** Frecuencias a analizar (por defecto: octavas de 31.5Hz a 200Hz) */
  frequencies?: number[];
  /** Incluir análisis de crossover */
  includeCrossoverAnalysis?: boolean;
  /** Resolución del grid (puntos por longitud de onda, default: 4) */
  gridResolution?: number;
  /** Altura del oyente (m, default: 1.2) */
  listenerHeight?: number;
  /** Límites del área de análisis (si no se especifica, se calcula automáticamente) */
  analysisArea?: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  /** Velocidad del sonido (m/s) */
  speedOfSound?: number;
  /** Incluir cálculo de mutual coupling */
  includeMutualCoupling?: boolean;
}
