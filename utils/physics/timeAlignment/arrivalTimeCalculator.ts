/**
 * ARRIVAL TIME CALCULATOR
 *
 * Calcula tiempos de llegada de diferentes fuentes de sonido
 * a puntos específicos en el espacio. Fundamental para:
 * - Determinar qué fuente llega primero (precedencia)
 * - Calcular delays óptimos para torres
 * - Identificar zonas de conflicto temporal
 */

import {
  Position3D,
  SoundSource,
  ArrivalTime,
  ArrivalTimeMap,
  DelayTowerAlignment
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_SPEED_OF_SOUND = 343; // m/s @ 20°C

// ============================================================================
// BASIC CALCULATIONS
// ============================================================================

/**
 * Calcula la distancia 3D entre dos puntos
 */
export const calculateDistance3D = (p1: Position3D, p2: Position3D): number => {
  return Math.sqrt(
    Math.pow(p2.x - p1.x, 2) +
    Math.pow(p2.y - p1.y, 2) +
    Math.pow(p2.z - p1.z, 2)
  );
};

/**
 * Calcula la distancia 2D (horizontal) entre dos puntos
 */
export const calculateDistance2D = (p1: Position3D, p2: Position3D): number => {
  return Math.sqrt(
    Math.pow(p2.x - p1.x, 2) +
    Math.pow(p2.y - p1.y, 2)
  );
};

/**
 * Calcula el tiempo de propagación acústica
 *
 * @param distance - Distancia en metros
 * @param speedOfSound - Velocidad del sonido en m/s
 * @returns Tiempo en milisegundos
 */
export const calculatePropagationTime = (
  distance: number,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND
): number => {
  return (distance / speedOfSound) * 1000;
};

/**
 * Calcula el SPL a una distancia dada (inverse square law)
 *
 * @param nominalSPL - SPL a 1 metro (dB)
 * @param distance - Distancia en metros
 * @returns SPL estimado (dB)
 */
export const calculateSPLAtDistance = (
  nominalSPL: number,
  distance: number
): number => {
  if (distance <= 0) return nominalSPL;
  // SPL decreases by 6dB per doubling of distance
  const distanceLoss = 20 * Math.log10(Math.max(distance, 0.1));
  return nominalSPL - distanceLoss;
};

// ============================================================================
// ARRIVAL TIME CALCULATIONS
// ============================================================================

/**
 * Calcula el tiempo de llegada de una fuente a un punto
 *
 * @param source - Fuente de sonido
 * @param listenerPoint - Punto de escucha
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateArrivalTime = (
  source: SoundSource,
  listenerPoint: Position3D,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND
): ArrivalTime => {
  const distance = calculateDistance3D(source.position, listenerPoint);
  const propagationTime = calculatePropagationTime(distance, speedOfSound);
  const totalArrivalTime = propagationTime + source.delay;
  const splAtPoint = calculateSPLAtDistance(source.nominalSPL, distance);

  return {
    sourceId: source.id,
    sourceName: source.name,
    sourceType: source.type,
    distance,
    propagationTime,
    electronicDelay: source.delay,
    totalArrivalTime,
    splAtPoint
  };
};

/**
 * Calcula los tiempos de llegada de todas las fuentes a un punto
 *
 * @param sources - Array de fuentes de sonido
 * @param listenerPoint - Punto de escucha
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateArrivalTimeMap = (
  sources: SoundSource[],
  listenerPoint: Position3D,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND
): ArrivalTimeMap => {
  // Filtrar solo fuentes habilitadas
  const enabledSources = sources.filter(s => s.enabled);

  // Calcular llegadas para cada fuente
  const arrivals = enabledSources.map(source =>
    calculateArrivalTime(source, listenerPoint, speedOfSound)
  );

  // Ordenar por tiempo de llegada
  const sortedByTime = [...arrivals].sort((a, b) =>
    a.totalArrivalTime - b.totalArrivalTime
  );

  // Ordenar por SPL para encontrar dominante
  const sortedBySPL = [...arrivals].sort((a, b) =>
    b.splAtPoint - a.splAtPoint
  );

  const firstArrival = sortedByTime[0] || createEmptyArrival();
  const lastArrival = sortedByTime[sortedByTime.length - 1] || createEmptyArrival();
  const dominantSource = sortedBySPL[0] || createEmptyArrival();

  const temporalSpread = arrivals.length > 0
    ? lastArrival.totalArrivalTime - firstArrival.totalArrivalTime
    : 0;

  return {
    listenerPoint,
    arrivals,
    firstArrival,
    lastArrival,
    temporalSpread,
    dominantSource
  };
};

/**
 * Crea un ArrivalTime vacío para casos edge
 */
const createEmptyArrival = (): ArrivalTime => ({
  sourceId: '',
  sourceName: 'None',
  sourceType: 'main-pa',
  distance: 0,
  propagationTime: 0,
  electronicDelay: 0,
  totalArrivalTime: 0,
  splAtPoint: 0
});

// ============================================================================
// DELAY TOWER ALIGNMENT
// ============================================================================

/**
 * Calcula la alineación óptima para una torre de delay
 *
 * El objetivo es que la torre llegue DESPUÉS del PA principal,
 * pero con un margen pequeño (típicamente 5-15ms) para mantener
 * la precedencia del PA pero reforzar el sonido.
 *
 * @param tower - Fuente de la torre de delay
 * @param mainPA - Fuente del PA principal
 * @param referencePoint - Punto de referencia para cálculo (punto de cobertura de la torre)
 * @param precedenceMargin - Margen de precedencia deseado (ms)
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateDelayTowerAlignment = (
  tower: SoundSource,
  mainPA: SoundSource,
  referencePoint: Position3D,
  precedenceMargin: number = 10,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND
): DelayTowerAlignment => {
  // Calcular tiempos de llegada actuales
  const paArrival = calculateArrivalTime(mainPA, referencePoint, speedOfSound);
  const towerArrival = calculateArrivalTime(tower, referencePoint, speedOfSound);

  // Distancias
  const distanceFromPA = paArrival.distance;
  const distanceFromTower = towerArrival.distance;

  // Tiempo que tarda el PA en llegar al punto de referencia
  const paTime = paArrival.totalArrivalTime;

  // Tiempo de propagación de la torre (sin delay electrónico)
  const towerPropagationTime = towerArrival.propagationTime;

  // Delay óptimo: la torre debe llegar 'precedenceMargin' ms DESPUÉS del PA
  // towerDelay + towerPropagation = paTime + precedenceMargin
  const optimalDelay = paTime + precedenceMargin - towerPropagationTime;

  // Asegurar que el delay no sea negativo
  const safeOptimalDelay = Math.max(0, optimalDelay);

  // Error actual
  const currentDelay = tower.delay;
  const delayError = currentDelay - safeOptimalDelay;

  // Margen de precedencia actual
  // Positivo = torre llega después del PA (correcto)
  // Negativo = torre llega antes del PA (incorrecto)
  const currentTowerArrival = towerPropagationTime + currentDelay;
  const precedenceMarginActual = currentTowerArrival - paTime;

  // Determinar estado
  let alignmentStatus: DelayTowerAlignment['alignmentStatus'];
  let recommendation: string;

  if (Math.abs(delayError) < 1) {
    alignmentStatus = 'perfect';
    recommendation = 'Alineación perfecta. No requiere ajustes.';
  } else if (Math.abs(delayError) < 3) {
    alignmentStatus = 'good';
    recommendation = `Alineación buena. Ajuste fino opcional: ${delayError > 0 ? 'reducir' : 'aumentar'} ${Math.abs(delayError).toFixed(1)}ms.`;
  } else if (Math.abs(delayError) < 8) {
    alignmentStatus = 'acceptable';
    recommendation = `Alineación aceptable. Recomendado ${delayError > 0 ? 'reducir' : 'aumentar'} delay en ${Math.abs(delayError).toFixed(1)}ms.`;
  } else if (Math.abs(delayError) < 15) {
    alignmentStatus = 'needs-adjustment';
    recommendation = `ATENCIÓN: Delay ${delayError > 0 ? 'excesivo' : 'insuficiente'}. Ajustar a ${safeOptimalDelay.toFixed(2)}ms.`;
  } else {
    alignmentStatus = 'critical';
    recommendation = `CRÍTICO: Delay muy ${delayError > 0 ? 'alto' : 'bajo'}. La torre ${delayError < 0 ? 'llega antes del PA, causando confusión de localización' : 'llega demasiado tarde, causando eco perceptible'}. Configurar a ${safeOptimalDelay.toFixed(2)}ms.`;
  }

  // Advertencia adicional si la torre llega antes del PA
  if (precedenceMarginActual < 0) {
    recommendation = `CRÍTICO: La torre llega ${Math.abs(precedenceMarginActual).toFixed(1)}ms ANTES del PA. Esto invierte la precedencia. Aumentar delay a ${safeOptimalDelay.toFixed(2)}ms.`;
    alignmentStatus = 'critical';
  }

  return {
    towerId: tower.id,
    towerName: tower.name,
    position: tower.position,
    currentDelay,
    optimalDelay: safeOptimalDelay,
    delayError,
    referencePoint,
    distanceFromPA,
    distanceFromTower,
    precedenceMargin: precedenceMarginActual,
    alignmentStatus,
    recommendation
  };
};

/**
 * Calcula el punto de referencia óptimo para una torre de delay
 *
 * El punto de referencia es típicamente donde la torre comienza
 * a ser más fuerte que el PA, o el punto medio de su zona de cobertura.
 *
 * @param tower - Posición de la torre
 * @param mainPA - Posición del PA
 * @param venueDepth - Profundidad total del venue
 */
export const calculateTowerReferencePoint = (
  tower: SoundSource,
  mainPA: SoundSource,
  venueDepth: number
): Position3D => {
  // El punto de referencia está típicamente entre la torre y el fondo del venue
  // pero más cerca de la torre (donde comienza su cobertura efectiva)

  // Calcular el punto donde torre y PA tienen igual SPL (intersección)
  // Esto es donde la torre empieza a dominar
  const towerY = tower.position.y;
  const paY = mainPA.position.y;

  // Punto medio entre la torre y el fondo
  const referenceY = towerY + (venueDepth - towerY) * 0.3; // 30% hacia el fondo desde la torre

  return {
    x: 0, // Centro
    y: referenceY,
    z: 1.2 // Altura de oyente
  };
};

/**
 * Calcula los puntos de iso-tiempo para una fuente
 * (puntos donde el tiempo de llegada es el mismo)
 *
 * @param source - Fuente de sonido
 * @param targetTime - Tiempo objetivo (ms)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @param resolution - Resolución angular (grados)
 */
export const calculateIsochronePoints = (
  source: SoundSource,
  targetTime: number,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND,
  resolution: number = 5
): { x: number; y: number }[] => {
  const points: { x: number; y: number }[] = [];

  // El tiempo objetivo incluye el delay electrónico
  const propagationTime = targetTime - source.delay;

  // Si el tiempo de propagación es negativo, no hay puntos válidos
  if (propagationTime <= 0) {
    return [];
  }

  // Calcular la distancia que corresponde a este tiempo de propagación
  const distance = (propagationTime / 1000) * speedOfSound;

  // Generar puntos en un círculo (proyectado a 2D, ignorando altura)
  const sourceX = source.position.x;
  const sourceY = source.position.y;

  for (let angle = 0; angle < 360; angle += resolution) {
    const rad = (angle * Math.PI) / 180;
    const x = sourceX + distance * Math.sin(rad);
    const y = sourceY + distance * Math.cos(rad);

    // Solo incluir puntos hacia la audiencia (y > 0)
    if (y > 0) {
      points.push({ x, y });
    }
  }

  return points;
};

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Encuentra la fuente más cercana a un punto
 */
export const findClosestSource = (
  sources: SoundSource[],
  point: Position3D
): SoundSource | null => {
  if (sources.length === 0) return null;

  let closest = sources[0];
  let minDistance = calculateDistance3D(closest.position, point);

  for (const source of sources.slice(1)) {
    const distance = calculateDistance3D(source.position, point);
    if (distance < minDistance) {
      minDistance = distance;
      closest = source;
    }
  }

  return closest;
};

/**
 * Calcula la velocidad del sonido basada en temperatura
 *
 * @param temperatureCelsius - Temperatura en grados Celsius
 * @returns Velocidad del sonido en m/s
 */
export const calculateSpeedOfSound = (temperatureCelsius: number): number => {
  // Fórmula simplificada: c = 331.3 + 0.606 * T
  return 331.3 + 0.606 * temperatureCelsius;
};

/**
 * Convierte milisegundos a distancia
 */
export const msToDistance = (
  ms: number,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND
): number => {
  return (ms / 1000) * speedOfSound;
};

/**
 * Convierte distancia a milisegundos
 */
export const distanceToMs = (
  distance: number,
  speedOfSound: number = DEFAULT_SPEED_OF_SOUND
): number => {
  return (distance / speedOfSound) * 1000;
};
