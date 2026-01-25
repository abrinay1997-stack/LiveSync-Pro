/**
 * SUBWOOFER PHYSICS ENGINE
 *
 * Cálculos de física acústica específicos para subwoofers:
 * - Ground Plane Coupling (acoplamiento con suelo/paredes)
 * - Mutual Coupling (interacción entre elementos cercanos)
 * - Pressure contribution calculations
 *
 * Referencias:
 * - Beranek, L. "Acoustics" (boundary loading)
 * - D.B. Keele "Low-Frequency Loudspeaker Assessment"
 * - Meyer Sound technical notes on subwoofer arrays
 */

import {
  BoundaryCoupling,
  BoundaryCouplingType,
  Position3D,
  SubwooferElement
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

/** Velocidad del sonido de referencia (m/s) */
const SPEED_OF_SOUND_REF = 343;

/** Frecuencia de referencia para cálculos (Hz) */
const REFERENCE_FREQUENCY = 80;

// ============================================================================
// GROUND PLANE COUPLING
// ============================================================================

/**
 * Calcula la ganancia por acoplamiento con superficies reflectantes
 *
 * Principio físico:
 * - Un subwoofer en espacio libre radia en todas direcciones (full-space, 4π sr)
 * - Sobre una superficie reflectante, la energía se concentra en half-space (2π sr) = +6dB
 * - En una esquina pared-suelo, quarter-space (π sr) = +12dB
 * - En una esquina triple, eighth-space (π/2 sr) = +18dB
 *
 * El coupling es efectivo cuando la distancia a la superficie es < λ/4
 *
 * @param groundHeight - Altura del sub sobre el suelo (m)
 * @param wallDistance - Distancia a pared trasera (m), null si no hay
 * @param sideWallDistance - Distancia a pared lateral (m), null si no hay
 * @param frequency - Frecuencia de análisis (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns Configuración de boundary coupling con ganancia calculada
 */
export const calculateBoundaryCoupling = (
  groundHeight: number,
  wallDistance: number | null,
  sideWallDistance: number | null,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): BoundaryCoupling => {
  const wavelength = speedOfSound / frequency;
  const quarterWavelength = wavelength / 4;

  // Determinar qué superficies proporcionan coupling efectivo
  // El coupling es efectivo si la distancia < λ/4
  const groundCoupled = groundHeight < quarterWavelength;
  const wallCoupled = wallDistance !== null && wallDistance < quarterWavelength;
  const sideWallCoupled = sideWallDistance !== null && sideWallDistance < quarterWavelength;

  // Contar superficies acopladas
  const coupledSurfaces = [groundCoupled, wallCoupled, sideWallCoupled].filter(Boolean).length;

  // Determinar tipo de coupling y ganancia base
  let couplingType: BoundaryCouplingType;
  let baseCouplingGain: number;

  switch (coupledSurfaces) {
    case 3:
      couplingType = 'eighth-space';
      baseCouplingGain = 18; // +18dB teórico (raro en práctica)
      break;
    case 2:
      couplingType = 'quarter-space';
      baseCouplingGain = 12; // +12dB teórico
      break;
    case 1:
      couplingType = 'half-space';
      baseCouplingGain = 6; // +6dB teórico
      break;
    default:
      couplingType = 'full-space';
      baseCouplingGain = 0;
  }

  // Aplicar rolloff por frecuencia
  // El coupling es más efectivo en frecuencias bajas
  // Por encima de cierta frecuencia, el efecto disminuye
  let frequencyRolloff = 0;

  if (frequency > 100) {
    // Rolloff gradual: -1dB por cada 50Hz sobre 100Hz
    frequencyRolloff = Math.min(baseCouplingGain, (frequency - 100) / 50);
  }

  // Aplicar rolloff por distancia (transición gradual)
  let distanceRolloff = 0;

  if (groundCoupled && groundHeight > 0) {
    // Transición suave cuando se acerca a λ/4
    const groundRatio = groundHeight / quarterWavelength;
    if (groundRatio > 0.5) {
      distanceRolloff += (groundRatio - 0.5) * 4; // Hasta -2dB
    }
  }

  if (wallCoupled && wallDistance !== null && wallDistance > 0) {
    const wallRatio = wallDistance / quarterWavelength;
    if (wallRatio > 0.5) {
      distanceRolloff += (wallRatio - 0.5) * 4;
    }
  }

  // Calcular ganancia final
  const couplingGain = Math.max(0, baseCouplingGain - frequencyRolloff - distanceRolloff);

  // Calcular frecuencia máxima efectiva del coupling
  // El coupling deja de ser efectivo cuando λ/4 < distancia más pequeña
  const minDistance = Math.min(
    groundHeight || Infinity,
    wallDistance || Infinity,
    sideWallDistance || Infinity
  );

  const effectiveMaxFrequency = minDistance > 0
    ? speedOfSound / (4 * minDistance)
    : 500; // Default alto si está directamente sobre superficie

  return {
    groundDistance: groundHeight,
    wallDistance,
    sideWallDistance,
    couplingGain,
    couplingType,
    effectiveMaxFrequency: Math.min(effectiveMaxFrequency, 500) // Cap at 500Hz
  };
};

/**
 * Calcula el coupling para una configuración típica de sub en suelo
 * Wrapper simplificado para el caso más común
 */
export const calculateGroundPlaneCoupling = (
  isOnGround: boolean,
  distanceToRearWall: number | null,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): number => {
  const coupling = calculateBoundaryCoupling(
    isOnGround ? 0 : 2, // Si no está en suelo, asumir 2m de altura (volado)
    distanceToRearWall,
    null,
    frequency,
    speedOfSound
  );

  return coupling.couplingGain;
};

// ============================================================================
// MUTUAL COUPLING
// ============================================================================

/**
 * Calcula el factor de mutual coupling entre subwoofers cercanos
 *
 * Cuando múltiples subwoofers están físicamente cerca (< λ/2),
 * la impedancia acústica de radiación cambia debido a la interacción
 * de los campos cercanos. Esto resulta en:
 * - Mayor eficiencia de radiación
 * - Cambio en el patrón direccional
 * - Aumento del SPL efectivo
 *
 * Este modelo simplificado calcula un factor multiplicador
 * basado en la proximidad de otros elementos.
 *
 * @param positions - Posiciones de todos los subwoofers
 * @param targetIndex - Índice del sub para el cual calcular
 * @param frequency - Frecuencia de análisis (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns Factor de coupling (1.0 = sin efecto, >1.0 = boost)
 */
export const calculateMutualCoupling = (
  positions: Position3D[],
  targetIndex: number,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): number => {
  if (positions.length <= 1) {
    return 1.0; // Sin otros elementos, no hay mutual coupling
  }

  const wavelength = speedOfSound / frequency;
  const halfWavelength = wavelength / 2;
  const targetPos = positions[targetIndex];

  let couplingFactor = 1.0;
  let nearbyCount = 0;

  for (let i = 0; i < positions.length; i++) {
    if (i === targetIndex) continue;

    const otherPos = positions[i];

    // Calcular distancia 3D
    const distance = Math.sqrt(
      Math.pow(targetPos.x - otherPos.x, 2) +
      Math.pow(targetPos.y - otherPos.y, 2) +
      Math.pow(targetPos.z - otherPos.z, 2)
    );

    // Mutual coupling significativo si distancia < λ/2
    if (distance < halfWavelength) {
      nearbyCount++;

      // Modelo de coupling basado en proximidad
      // Más cerca = más coupling
      const proximityRatio = 1 - (distance / halfWavelength);

      // El efecto máximo es aproximadamente +1dB por elemento cercano
      // cuando están muy juntos, disminuyendo con la distancia
      const elementContribution = 0.12 * proximityRatio; // ~1dB max en escala lineal

      couplingFactor += elementContribution;
    }
  }

  // Limitar el factor máximo (modelo se vuelve menos preciso con muchos elementos)
  const maxFactor = 1.5; // ~3.5dB máximo de boost por mutual coupling
  couplingFactor = Math.min(couplingFactor, maxFactor);

  return couplingFactor;
};

/**
 * Convierte factor de coupling lineal a dB
 */
export const mutualCouplingToDb = (factor: number): number => {
  return 20 * Math.log10(factor);
};

/**
 * Calcula los factores de mutual coupling para todos los elementos de un array
 *
 * @param elements - Array de elementos de subwoofer
 * @param frequency - Frecuencia de análisis (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns Array de factores de coupling para cada elemento
 */
export const calculateArrayMutualCoupling = (
  elements: SubwooferElement[],
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): number[] => {
  const positions = elements.map(e => e.position);

  return elements.map((_, idx) =>
    calculateMutualCoupling(positions, idx, frequency, speedOfSound)
  );
};

// ============================================================================
// PRESSURE CALCULATIONS
// ============================================================================

/**
 * Calcula la contribución de presión de un subwoofer en un punto
 *
 * @param element - Elemento de subwoofer
 * @param observerPoint - Punto de observación
 * @param frequency - Frecuencia (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns Componentes real e imaginario de la presión
 */
export const calculateSubwooferPressureContribution = (
  element: SubwooferElement,
  observerPoint: Position3D,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): { real: number; imag: number; spl: number; phase: number } => {
  // Calcular distancia
  const dx = observerPoint.x - element.position.x;
  const dy = observerPoint.y - element.position.y;
  const dz = observerPoint.z - element.position.z;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

  // Evitar división por cero
  const safeDistance = Math.max(distance, 0.1);

  // SPL base del elemento (@ 1m)
  const baseSPL = element.nominalSPL;

  // Pérdida por distancia (inverse square law)
  const distanceLoss = 20 * Math.log10(safeDistance);

  // Ganancia por boundary coupling
  const boundaryCouplingGain = element.boundaryCoupling.couplingGain;

  // Ganancia por mutual coupling
  const mutualCouplingGain = mutualCouplingToDb(element.mutualCouplingFactor);

  // Gain trim del elemento
  const gainTrim = element.gain;

  // SPL total
  const totalSPL = baseSPL - distanceLoss + boundaryCouplingGain + mutualCouplingGain + gainTrim;

  // Convertir SPL a presión (escala lineal relativa)
  const pressure = Math.pow(10, totalSPL / 20);

  // Calcular fase
  // Tiempo de propagación + delay electrónico
  const propagationTime = safeDistance / speedOfSound;
  const electronicDelay = element.delay / 1000; // ms a segundos
  const totalTime = propagationTime + electronicDelay;

  // Fase en radianes
  let phase = (2 * Math.PI * frequency * totalTime) % (2 * Math.PI);

  // Aplicar inversión de polaridad si corresponde
  if (element.polarity === 'inverted') {
    phase = (phase + Math.PI) % (2 * Math.PI);
  }

  // Componentes complejos
  const real = pressure * Math.cos(phase);
  const imag = pressure * Math.sin(phase);

  return {
    real,
    imag,
    spl: totalSPL,
    phase
  };
};

/**
 * Suma vectorial de contribuciones de múltiples subwoofers
 *
 * @param elements - Array de elementos de subwoofer
 * @param observerPoint - Punto de observación
 * @param frequency - Frecuencia (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns SPL total y fase resultante
 */
export const calculateTotalSubwooferPressure = (
  elements: SubwooferElement[],
  observerPoint: Position3D,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): { spl: number; phase: number; contributors: number } => {
  let realSum = 0;
  let imagSum = 0;

  // Sumar contribuciones de todos los elementos
  for (const element of elements) {
    const contrib = calculateSubwooferPressureContribution(
      element,
      observerPoint,
      frequency,
      speedOfSound
    );

    realSum += contrib.real;
    imagSum += contrib.imag;
  }

  // Calcular magnitud total
  const magnitude = Math.sqrt(realSum * realSum + imagSum * imagSum);

  // Convertir a SPL
  const spl = 20 * Math.log10(Math.max(magnitude, 1e-10));

  // Calcular fase resultante
  const phase = Math.atan2(imagSum, realSum);

  return {
    spl,
    phase,
    contributors: elements.length
  };
};

// ============================================================================
// DIRECTIVITY (SIMPLIFIED MODEL)
// ============================================================================

/**
 * Calcula la directividad de un subwoofer en función del ángulo
 *
 * Los subwoofers son aproximadamente omnidireccionales en bajas frecuencias,
 * pero muestran cierta directividad a medida que aumenta la frecuencia.
 *
 * Este modelo simplificado asume un patrón omnidireccional con
 * ligera caída en ángulos extremos para frecuencias más altas.
 *
 * @param angle - Ángulo desde el eje frontal (grados)
 * @param frequency - Frecuencia (Hz)
 * @returns Atenuación en dB (siempre <= 0)
 */
export const calculateSubwooferDirectivity = (
  angle: number,
  frequency: number
): number => {
  // Normalizar ángulo a 0-180
  const normalizedAngle = Math.abs(((angle % 360) + 360) % 360);
  const effectiveAngle = normalizedAngle > 180 ? 360 - normalizedAngle : normalizedAngle;

  // Por debajo de 80Hz, prácticamente omnidireccional
  if (frequency < 80) {
    return 0;
  }

  // Factor de directividad basado en frecuencia
  // Más directivo a frecuencias más altas dentro del rango de subs
  const directivityFactor = Math.min(1, (frequency - 80) / 120); // 0-1 de 80Hz a 200Hz

  // Atenuación máxima a 180° (trasero)
  const maxAttenuation = directivityFactor * 3; // Hasta -3dB a 180° @ 200Hz

  // Atenuación basada en ángulo (coseno suavizado)
  const angleRatio = effectiveAngle / 180;
  const attenuation = -maxAttenuation * Math.pow(angleRatio, 2);

  return attenuation;
};
