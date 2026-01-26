/**
 * TIME ALIGNMENT SYSTEM - TYPES
 *
 * Tipos e interfaces para el sistema de alineación temporal.
 * Este sistema es crítico para:
 * - Alineación de delay towers con el PA principal
 * - Precedencia de frontfills (efecto Haas)
 * - Coherencia temporal entre sistemas
 * - Visualización de tiempos de llegada
 */

// ============================================================================
// BASIC TYPES
// ============================================================================

/**
 * Posición 2D para cálculos de tiempo
 */
export interface Position2D {
  x: number;  // Metros, lateral (+ = derecha)
  y: number;  // Metros, profundidad (+ = hacia audiencia)
}

/**
 * Posición 3D completa
 */
export interface Position3D extends Position2D {
  z: number;  // Metros, altura
}

/**
 * Fuente de sonido genérica
 */
export interface SoundSource {
  id: string;
  name: string;
  type: 'main-pa' | 'delay-tower' | 'frontfill' | 'outfill' | 'subwoofer' | 'sidefill';
  position: Position3D;
  /** Delay electrónico aplicado (ms) */
  delay: number;
  /** SPL de referencia a 1m (dB) */
  nominalSPL: number;
  /** Si está activo/habilitado */
  enabled: boolean;
}

// ============================================================================
// ARRIVAL TIME TYPES
// ============================================================================

/**
 * Tiempo de llegada desde una fuente a un punto
 */
export interface ArrivalTime {
  /** ID de la fuente */
  sourceId: string;
  /** Nombre de la fuente */
  sourceName: string;
  /** Tipo de fuente */
  sourceType: SoundSource['type'];
  /** Distancia física (metros) */
  distance: number;
  /** Tiempo de propagación acústica (ms) */
  propagationTime: number;
  /** Delay electrónico (ms) */
  electronicDelay: number;
  /** Tiempo total de llegada (ms) */
  totalArrivalTime: number;
  /** SPL estimado en el punto (dB) */
  splAtPoint: number;
}

/**
 * Mapa de tiempos de llegada para un punto específico
 */
export interface ArrivalTimeMap {
  /** Punto de observación */
  listenerPoint: Position3D;
  /** Tiempos de llegada de cada fuente */
  arrivals: ArrivalTime[];
  /** Primera llegada (referencia) */
  firstArrival: ArrivalTime;
  /** Última llegada */
  lastArrival: ArrivalTime;
  /** Spread temporal total (ms) */
  temporalSpread: number;
  /** Fuente dominante (mayor SPL) */
  dominantSource: ArrivalTime;
}

// ============================================================================
// PRECEDENCE EFFECT (HAAS) TYPES
// ============================================================================

/**
 * Análisis de precedencia entre dos fuentes
 * Basado en el efecto Haas (1-50ms de diferencia)
 */
export interface PrecedenceAnalysis {
  /** Fuente primaria (llega primero) */
  primarySource: ArrivalTime;
  /** Fuente secundaria (llega después) */
  secondarySource: ArrivalTime;
  /** Diferencia de tiempo (ms) - positivo = secundaria llega después */
  timeDifference: number;
  /** Diferencia de nivel (dB) - positivo = primaria más fuerte */
  levelDifference: number;
  /** Estado de precedencia */
  status: PrecedenceStatus;
  /** Descripción del efecto percibido */
  perceptualEffect: string;
  /** Delay recomendado para secundaria (ms) */
  recommendedDelay: number;
  /** Ganancia recomendada para secundaria (dB) */
  recommendedGain: number;
}

/**
 * Estados de precedencia según el efecto Haas
 */
export type PrecedenceStatus =
  | 'optimal'        // 1-5ms: Localización clara hacia primaria, refuerzo de secundaria
  | 'acceptable'     // 5-15ms: Aún buena fusión, ligero ensanchamiento
  | 'marginal'       // 15-30ms: Empezando a percibirse como eco
  | 'echo'           // 30-50ms: Echo claro, mala inteligibilidad
  | 'distinct'       // >50ms: Fuentes claramente separadas
  | 'reversed';      // Secundaria llega primero (problema)

// ============================================================================
// DELAY TOWER ANALYSIS
// ============================================================================

/**
 * Análisis de alineación de torre de delay
 */
export interface DelayTowerAlignment {
  /** ID de la torre */
  towerId: string;
  /** Nombre de la torre */
  towerName: string;
  /** Posición de la torre */
  position: Position3D;
  /** Delay actual configurado (ms) */
  currentDelay: number;
  /** Delay óptimo calculado (ms) */
  optimalDelay: number;
  /** Diferencia con óptimo (ms) */
  delayError: number;
  /** Punto de referencia para cálculo */
  referencePoint: Position3D;
  /** Distancia al PA principal desde referencia (m) */
  distanceFromPA: number;
  /** Distancia de la torre a referencia (m) */
  distanceFromTower: number;
  /** Margen de precedencia (ms) - cuánto antes llega la torre vs PA */
  precedenceMargin: number;
  /** Estado de alineación */
  alignmentStatus: 'perfect' | 'good' | 'acceptable' | 'needs-adjustment' | 'critical';
  /** Recomendación */
  recommendation: string;
}

// ============================================================================
// FRONTFILL ANALYSIS
// ============================================================================

/**
 * Análisis de frontfill (precedencia crítica)
 */
export interface FrontfillAlignment {
  /** ID del frontfill */
  frontfillId: string;
  /** Posición del frontfill */
  position: Position3D;
  /** Delay actual (ms) */
  currentDelay: number;
  /** Delay óptimo para precedencia (ms) */
  optimalDelay: number;
  /** Ganancia actual (dB) */
  currentGain: number;
  /** Ganancia óptima para balance (dB) */
  optimalGain: number;
  /** Zona de cobertura (distancia máxima efectiva) */
  coverageZone: {
    startY: number;  // Desde (metros desde escenario)
    endY: number;    // Hasta (metros desde escenario)
  };
  /** Punto de transición PA-Frontfill */
  transitionPoint: Position3D;
  /** Análisis de precedencia con PA */
  precedenceWithPA: PrecedenceAnalysis;
  /** Estado */
  status: 'optimal' | 'needs-delay' | 'needs-gain' | 'needs-both' | 'out-of-range';
  /** Recomendación */
  recommendation: string;
}

// ============================================================================
// CONTOUR MAP TYPES
// ============================================================================

/**
 * Punto de un mapa de contornos de tiempo
 */
export interface TimeContourPoint {
  x: number;
  y: number;
  /** Tiempo de llegada de la primera fuente (ms) */
  firstArrivalTime: number;
  /** ID de la primera fuente en llegar */
  firstSourceId: string;
  /** Tiempo de llegada del PA principal (ms) */
  paArrivalTime: number;
  /** Diferencia con PA (ms) - negativo = otra fuente llega antes */
  differenceFromPA: number;
  /** Fuente dominante en este punto */
  dominantSourceId: string;
}

/**
 * Línea de isocrona (mismo tiempo de llegada)
 */
export interface IsochroneLine {
  /** Tiempo de llegada (ms) */
  time: number;
  /** Puntos que forman la línea */
  points: Position2D[];
  /** Fuente de referencia */
  sourceId: string;
}

/**
 * Mapa completo de contornos de tiempo
 */
export interface TimeContourMap {
  /** Grid de análisis */
  grid: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
    resolution: number;
    xPoints: number;
    yPoints: number;
  };
  /** Matriz de datos [y][x] */
  data: TimeContourPoint[][];
  /** Líneas de isocrona para el PA */
  paIsochroneLines: IsochroneLine[];
  /** Líneas de isocrona para delays */
  delayIsochroneLines: IsochroneLine[];
  /** Zona de precedencia (donde cada fuente tiene prioridad) */
  precedenceZones: {
    sourceId: string;
    sourceName: string;
    polygon: Position2D[];
    area: number;  // metros cuadrados
  }[];
  /** Estadísticas */
  stats: {
    maxSpread: number;      // Máximo spread temporal
    avgSpread: number;      // Spread promedio
    conflictZones: number;  // Número de zonas con problemas
  };
}

// ============================================================================
// ANALYSIS RESULT TYPES
// ============================================================================

/**
 * Advertencia del sistema de time alignment
 */
export interface TimeAlignmentWarning {
  severity: 'info' | 'warning' | 'critical';
  code: string;
  message: string;
  sourceId?: string;
  recommendation?: string;
}

/**
 * Resultado completo del análisis de time alignment
 */
export interface TimeAlignmentAnalysisResult {
  /** Si el análisis está habilitado */
  enabled: boolean;
  /** Fuentes de sonido analizadas */
  sources: SoundSource[];
  /** Análisis de torres de delay */
  delayTowerAlignments: DelayTowerAlignment[];
  /** Análisis de frontfills */
  frontfillAlignments: FrontfillAlignment[];
  /** Mapa de contornos de tiempo */
  timeContourMap: TimeContourMap;
  /** Punto de referencia principal (FOH típicamente) */
  referencePoint: Position3D;
  /** Advertencias y recomendaciones */
  warnings: TimeAlignmentWarning[];
  /** Tiempo de cómputo (ms) */
  computeTimeMs: number;
  /** Resumen */
  summary: {
    totalSources: number;
    alignedSources: number;
    misalignedSources: number;
    maxDelayError: number;
    overallScore: number;  // 0-100
    primaryRecommendation: string;
  };
}

// ============================================================================
// CALCULATION OPTIONS
// ============================================================================

/**
 * Opciones para el cálculo de time alignment
 */
export interface TimeAlignmentOptions {
  /** Velocidad del sonido (m/s) */
  speedOfSound?: number;
  /** Margen de precedencia deseado para delays (ms) */
  delayPrecedenceMargin?: number;
  /** Margen de precedencia deseado para frontfills (ms) */
  frontfillPrecedenceMargin?: number;
  /** Altura del oyente (m) */
  listenerHeight?: number;
  /** Punto de referencia personalizado */
  referencePoint?: Position3D;
  /** Resolución del mapa de contornos (m) */
  contourResolution?: number;
  /** Incluir cálculo de contornos */
  includeContourMap?: boolean;
}
