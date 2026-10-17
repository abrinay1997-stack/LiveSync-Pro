/**
 * SUBWOOFER ARRAY MODE CALCULATIONS
 *
 * Cálculos para diferentes configuraciones de arrays de subwoofers:
 * - End-Fire: Máxima directividad hacia adelante
 * - Cardioid (CSA): Rechazo trasero para reducir ruido en escenario
 * - Gradient Cardioid: Configuración más sofisticada con mejor rechazo
 * - Arc: Cobertura amplia uniforme
 *
 * Referencias:
 * - D.B. (Don) Keele, Jr. - "Low-Frequency Array Design"
 * - Meyer Sound - "Subwoofer Array Application Guide"
 * - L-Acoustics - "SB18 Cardioid Subwoofer Configurations"
 */

import {
  SubwooferElement,
  SubArrayConfiguration,
  SubArrayMode,
  EffectivePattern,
  DelayMatrix,
  Position3D
} from './types';
import { SUMMATION_FLOOR_DB } from '../helpers';

// ============================================================================
// CONSTANTS
// ============================================================================

const SPEED_OF_SOUND = 343;

// ============================================================================
// FACTOR DE ARRAY EN CAMPO LEJANO (auditoría física 2026-10, MED)
// ============================================================================
//
// Antes el rechazo "teórico" era una tabla inventada: end-fire 15 + 2·(N−4) dB,
// CSA 12 + 2·min(N_f, N_r) dB, gradiente 15 × score, con multiplicadores 0.6/0.8
// por spacing. El ancho de haz era fijo (90/120/110°) y la banda útil f/8…2f.
// Ahora todo sale del factor de array de N monopolos en campo lejano.

/** Fuente puntual con su procesado (posición en m; +y = audiencia, x = ancho). */
export interface PointSourceDrive {
  x: number;
  y: number;
  delayMs: number;
  gainDb: number;
  polarity: 'normal' | 'inverted';
}

/**
 * Rechazo máximo que se informa (dB): 40 dB = −SUMMATION_FLOOR_DB (helpers.ts).
 * Un null perfecto (−∞) no existe en la práctica: un desajuste de 0.09 dB entre
 * cajas ya limita la cancelación a −40 dB.
 */
export const MAX_REPORTED_REJECTION_DB = -SUMMATION_FLOOR_DB;

/**
 * Normalización de la puntuación de la UI: 20 dB de rechazo = puntuación 1.
 * Es una escala de presentación, no una magnitud física. Coincide con la que ya
 * usaba end-fire (rechazo/20).
 */
export const REJECTION_FULL_SCORE_DB = 20;

/** Criterio declarado para la banda útil del patrón: rechazo trasero ≥ 10 dB. */
export const PATTERN_BAND_REJECTION_DB = 10;

/**
 * |AF(θ)| de N monopolos en campo lejano, en el plano horizontal:
 *   AF(θ) = Σ_i a_i·s_i·e^{−jω·τ_i}·e^{+jk·(x_i·sin θ + y_i·cos θ)}
 * con a_i = 10^(g_i/20), s_i = ±1 (polaridad), τ_i el delay, k = ω/c, y θ medido
 * desde +y (audiencia; θ = 180° es el escenario). Ref.: superposición de fuentes
 * puntuales en campo lejano (Kinsler et al., Fundamentals of Acoustics, 4ª ed.,
 * §7.3–7.4; Olson, Acoustical Engineering, §1.8). Límites: monopolos idénticos
 * sin directividad propia, campo lejano (r ≫ tamaño del array), sin suelo.
 */
export const arrayFactorMagnitude = (
  sources: PointSourceDrive[],
  frequency: number,
  thetaDeg: number,
  speedOfSound: number = SPEED_OF_SOUND
): number => {
  const omega = 2 * Math.PI * frequency;
  const k = omega / speedOfSound;
  const th = (thetaDeg * Math.PI) / 180;
  const ux = Math.sin(th);
  const uy = Math.cos(th);
  let re = 0;
  let im = 0;
  for (const s of sources) {
    const a = Math.pow(10, s.gainDb / 20) * (s.polarity === 'inverted' ? -1 : 1);
    const phase = -omega * (s.delayMs / 1000) + k * (s.x * ux + s.y * uy);
    re += a * Math.cos(phase);
    im += a * Math.sin(phase);
  }
  return Math.hypot(re, im);
};

/**
 * Rechazo trasero en el eje (dB) = 20·log10(|AF(0°)| / |AF(180°)|), limitado a
 * ±MAX_REPORTED_REJECTION_DB. Es positivo si el array radia más hacia la audiencia.
 */
export const axialRejectionDb = (
  sources: PointSourceDrive[],
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): number => {
  const front = arrayFactorMagnitude(sources, frequency, 0, speedOfSound);
  const rear = arrayFactorMagnitude(sources, frequency, 180, speedOfSound);
  if (front <= 0 && rear <= 0) return 0;
  if (rear <= 0) return MAX_REPORTED_REJECTION_DB;
  if (front <= 0) return -MAX_REPORTED_REJECTION_DB;
  const r = 20 * Math.log10(front / rear);
  return Math.max(-MAX_REPORTED_REJECTION_DB, Math.min(MAX_REPORTED_REJECTION_DB, r));
};

/**
 * Rechazo trasero en el eje promediado en ENERGÍA sobre la banda de octava centrada
 * en `centerHz` (bordes fc/√2…fc·√2, IEC 61260-1, base 2), con 25 muestras en
 * pasos de 1/24 de octava:
 *   R = 10·log10( Σ|AF(0°, f)|² / Σ|AF(180°, f)|² ),  limitado a ±40 dB.
 * Es más representativo que el valor en una sola frecuencia, donde el null puede
 * ser teórico (−∞).
 */
export const bandAxialRejectionDb = (
  sources: PointSourceDrive[],
  centerHz: number,
  speedOfSound: number = SPEED_OF_SOUND
): number => {
  let front = 0;
  let rear = 0;
  for (let j = -12; j <= 12; j++) {
    const f = centerHz * Math.pow(2, j / 24);
    front += arrayFactorMagnitude(sources, f, 0, speedOfSound) ** 2;
    rear += arrayFactorMagnitude(sources, f, 180, speedOfSound) ** 2;
  }
  if (front <= 0 && rear <= 0) return 0;
  if (rear <= 0) return MAX_REPORTED_REJECTION_DB;
  if (front <= 0) return -MAX_REPORTED_REJECTION_DB;
  const r = 10 * Math.log10(front / rear);
  return Math.max(-MAX_REPORTED_REJECTION_DB, Math.min(MAX_REPORTED_REJECTION_DB, r));
};

/**
 * Ancho de haz a −6 dB (grados) en el plano horizontal: 2·θ₆, donde θ₆ es el
 * primer ángulo (barrido de 0 a 180° en pasos de 1°) con |AF(θ)| ≤ ½·|AF(0)|.
 * Devuelve 360 si nunca cae 6 dB.
 */
export const beamwidth6dBDeg = (
  sources: PointSourceDrive[],
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): number => {
  const on = arrayFactorMagnitude(sources, frequency, 0, speedOfSound);
  if (on <= 0) return 360;
  for (let th = 1; th <= 180; th++) {
    if (arrayFactorMagnitude(sources, frequency, th, speedOfSound) <= 0.5 * on) return 2 * th;
  }
  return 360;
};

/**
 * Banda contigua alrededor de la frecuencia objetivo donde el rechazo trasero en el
 * eje es ≥ PATTERN_BAND_REJECTION_DB. Barrido en 1/24 de octava entre 20 y 200 Hz.
 * Devuelve null si la frecuencia objetivo no cumple el criterio.
 */
export const patternBandHz = (
  sources: PointSourceDrive[],
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): { min: number; max: number } | null => {
  const ok = (f: number) => axialRejectionDb(sources, f, speedOfSound) >= PATTERN_BAND_REJECTION_DB;
  if (!ok(targetFrequency)) return null;
  const step = Math.pow(2, 1 / 24);
  let min = targetFrequency;
  while (min / step >= 20 && ok(min / step)) min /= step;
  let max = targetFrequency;
  while (max * step <= 200 && ok(max * step)) max *= step;
  return { min, max };
};

// ============================================================================
// END-FIRE ARRAY CALCULATIONS
// ============================================================================

/**
 * Calcula los delays óptimos para una configuración End-Fire
 *
 * End-Fire: Subwoofers en línea perpendicular a la audiencia,
 * con delays progresivos para que todas las ondas lleguen
 * en fase hacia adelante y en contrafase hacia atrás.
 *
 * Configuración típica:
 * [SUB 0] --- [SUB 1] --- [SUB 2] --- [SUB 3] ---> AUDIENCIA
 *  (rear)                                (front)
 *
 * El sub más trasero dispara primero (0ms), cada uno hacia adelante
 * tiene delay adicional igual al tiempo de propagación del spacing.
 *
 * @param count - Número de subwoofers en línea
 * @param spacing - Espaciado entre subs (metros)
 * @param targetFrequency - Frecuencia objetivo para optimización (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns Configuración de delays
 */
export const calculateEndFireDelays = (
  count: number,
  spacing: number,
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): {
  delays: number[];
  theoreticalRejection: number;
  effectivePattern: EffectivePattern;
  notes: string[];
} => {
  const wavelength = speedOfSound / targetFrequency;
  const notes: string[] = [];

  // Validar spacing vs wavelength
  // Spacing óptimo es aproximadamente λ/4 para la frecuencia objetivo
  const optimalSpacing = wavelength / 4;
  const spacingRatio = spacing / optimalSpacing;

  if (spacingRatio < 0.5) {
    notes.push(`Spacing muy pequeño (${spacing.toFixed(2)}m). Óptimo para ${targetFrequency}Hz: ${optimalSpacing.toFixed(2)}m`);
  } else if (spacingRatio > 1.5) {
    notes.push(`Spacing excesivo puede causar grating lobes. Considerar reducir a ${optimalSpacing.toFixed(2)}m`);
  }

  // Calcular delays
  // Tiempo de propagación por el spacing
  const propagationTime = (spacing / speedOfSound) * 1000; // ms

  const delays: number[] = [];
  for (let i = 0; i < count; i++) {
    // Sub 0 = más trasero = 0ms
    // Cada sub hacia adelante añade propagationTime
    delays.push(i * propagationTime);
  }

  // Rechazo teórico: factor de array en campo lejano (axialRejectionDb) con el
  // sub i en y = i·spacing (0 = el más trasero) y delay i·spacing/c. En el eje
  // trasero la fase entre subs vecinos es 2kd → |AF(180°)| = |sin(N·kd)/sin(kd)|,
  // frente a |AF(0°)| = N. Con d = λ/4 y N par el null es teórico (se limita a
  // 40 dB); con N impar queda 20·log10(N). Antes: tabla 15 + 2·(N−4) dB sin fuente.
  const sources: PointSourceDrive[] = delays.map((delayMs, i) => ({
    x: 0, y: i * spacing, delayMs, gainDb: 0, polarity: 'normal'
  }));
  const theoreticalRejection = count >= 2 ? axialRejectionDb(sources, targetFrequency, speedOfSound) : 0;

  const effectivePattern: EffectivePattern = theoreticalRejection > 10 ? 'hypercardioid' : 'cardioid';

  return {
    delays,
    theoreticalRejection: Math.round(theoreticalRejection * 10) / 10,
    effectivePattern,
    notes
  };
};

// ============================================================================
// CARDIOID SUBWOOFER ARRAY (CSA) CALCULATIONS
// ============================================================================

/**
 * Calcula la configuración para Cardioid Subwoofer Array (CSA)
 *
 * CSA clásico: Subwoofers frontales + traseros invertidos y con delay.
 * El sub trasero llega al frente en fase opuesta, cancelando el sonido
 * hacia el escenario mientras suma hacia la audiencia.
 *
 * Configuración típica (vista lateral):
 *
 *    ESCENARIO
 *       ↑
 *    [REAR] (invertido, con delay)
 *      |
 *    spacing
 *      |
 *    [FRONT] (normal, 0ms)
 *       ↓
 *    AUDIENCIA
 *
 * @param frontCount - Número de subs frontales
 * @param rearCount - Número de subs traseros
 * @param spacing - Distancia front-rear (metros)
 * @param targetFrequency - Frecuencia objetivo (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateCSAConfiguration = (
  frontCount: number,
  rearCount: number,
  spacing: number,
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): {
  frontDelays: number[];
  frontPolarities: ('normal' | 'inverted')[];
  frontGains: number[];
  rearDelays: number[];
  rearPolarities: ('normal' | 'inverted')[];
  rearGains: number[];
  theoreticalRejection: number;
  effectivePattern: EffectivePattern;
  notes: string[];
} => {
  const wavelength = speedOfSound / targetFrequency;
  const notes: string[] = [];

  // Spacing óptimo para CSA: entre λ/5 y λ/3
  const minOptimalSpacing = wavelength / 5;
  const maxOptimalSpacing = wavelength / 3;

  if (spacing < minOptimalSpacing) {
    notes.push(`Spacing muy pequeño para CSA efectivo. Mínimo recomendado: ${minOptimalSpacing.toFixed(2)}m`);
  } else if (spacing > maxOptimalSpacing) {
    notes.push(`Spacing excesivo para CSA. Máximo recomendado: ${maxOptimalSpacing.toFixed(2)}m`);
  }

  // Delay para rear subs
  // El rear debe llegar al punto frontal en contrafase
  // Delay = tiempo de propagación del spacing
  const propagationDelay = (spacing / speedOfSound) * 1000; // ms

  // Front: sin delay, polaridad normal
  const frontDelays = new Array(frontCount).fill(0);
  const frontPolarities: ('normal' | 'inverted')[] = new Array(frontCount).fill('normal');
  const frontGains = new Array(frontCount).fill(0);

  // Rear: con delay, polaridad invertida
  const rearDelays = new Array(rearCount).fill(propagationDelay);
  const rearPolarities: ('normal' | 'inverted')[] = new Array(rearCount).fill('inverted');

  // Ganancia del rear: 0 dB. Para monopolos en campo lejano, el rear (más cerca
  // del escenario en una distancia d) llega antes en d/c; con delay d/c llega a la
  // vez que el front y, con polaridad invertida y la misma amplitud, se anula
  // (1 − a = 0 con a = 1). Antes se recomendaba −2 dB sin fuente, lo que limita el
  // null a 20·log10(1 − 10^(−2/20)) = −13.7 dB. En campo cercano el rear queda más
  // cerca del oyente trasero: la corrección sería 20·log10(r/(r + d)), según la
  // distancia del escenario. Se deja a la medición.
  const rearGains = new Array(rearCount).fill(0);

  // Rechazo teórico: factor de array en campo lejano. Front en y = 0, rear en
  // y = −spacing (hacia el escenario), con los delays, polaridades y ganancias de
  // arriba. El desbalance N_f ≠ N_r reduce el null de forma natural:
  // |AF(180°)| = |N_f − N_r|. Antes era la tabla 12 + 2·min(N_f, N_r) dB con un
  // ×0.8 por desbalance, sin fuente.
  const spacingRatio = spacing / (wavelength / 4);
  if (spacingRatio < 0.5 || spacingRatio > 2.0) {
    notes.push('Spacing fuera de rango óptimo. Considerar ajustar configuración.');
  }
  if (Math.abs(frontCount - rearCount) > 1) {
    notes.push('Desbalance front/rear reduce efectividad del patrón cardioid.');
  }
  const sources: PointSourceDrive[] = [
    ...frontDelays.map((delayMs, i) => ({ x: 0, y: 0, delayMs, gainDb: frontGains[i], polarity: frontPolarities[i] })),
    ...rearDelays.map((delayMs, i) => ({ x: 0, y: -spacing, delayMs, gainDb: rearGains[i], polarity: rearPolarities[i] }))
  ];
  const theoreticalRejection = frontCount > 0 && rearCount > 0 ? axialRejectionDb(sources, targetFrequency, speedOfSound) : 0;

  const effectivePattern: EffectivePattern = theoreticalRejection > 10 ? 'cardioid' : 'omni';

  return {
    frontDelays,
    frontPolarities,
    frontGains,
    rearDelays,
    rearPolarities,
    rearGains,
    theoreticalRejection: Math.round(theoreticalRejection * 10) / 10,
    effectivePattern,
    notes
  };
};

// ============================================================================
// GRADIENT CARDIOID CALCULATIONS
// ============================================================================

/**
 * Calcula configuración de Gradient Cardioid
 *
 * Método más sofisticado que combina técnicas de gradient pressure
 * para mejor control del patrón a través del rango de frecuencias.
 *
 * @param frontPositions - Posiciones de subs frontales
 * @param rearPositions - Posiciones de subs traseros
 * @param targetFrequency - Frecuencia objetivo
 * @param speedOfSound - Velocidad del sonido
 */
export const calculateGradientCardioid = (
  frontPositions: Position3D[],
  rearPositions: Position3D[],
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): {
  frontConfig: { delay: number; gain: number; polarity: 'normal' | 'inverted' }[];
  rearConfig: { delay: number; gain: number; polarity: 'normal' | 'inverted' }[];
  theoreticalRejection: number;
  effectivePattern: EffectivePattern;
  optimizationScore: number;
  notes: string[];
} => {
  const notes: string[] = [];

  // Calcular centro geométrico de cada grupo
  const frontCenter = {
    x: frontPositions.reduce((s, p) => s + p.x, 0) / frontPositions.length,
    y: frontPositions.reduce((s, p) => s + p.y, 0) / frontPositions.length,
    z: frontPositions.reduce((s, p) => s + p.z, 0) / frontPositions.length
  };

  const rearCenter = {
    x: rearPositions.reduce((s, p) => s + p.x, 0) / rearPositions.length,
    y: rearPositions.reduce((s, p) => s + p.y, 0) / rearPositions.length,
    z: rearPositions.reduce((s, p) => s + p.z, 0) / rearPositions.length
  };

  // Calcular spacing efectivo
  const spacing = Math.sqrt(
    Math.pow(frontCenter.x - rearCenter.x, 2) +
    Math.pow(frontCenter.y - rearCenter.y, 2) +
    Math.pow(frontCenter.z - rearCenter.z, 2)
  );

  const wavelength = speedOfSound / targetFrequency;
  const propagationDelay = (spacing / speedOfSound) * 1000;

  // Configuración front: 0 ms, 0 dB, polaridad normal. Rear: delay = d/c entre
  // los centros de los grupos, 0 dB, invertido (mismo razonamiento que el CSA:
  // null en el eje trasero para monopolos en campo lejano). Antes había un
  // "microDelay" del 10 % del tiempo de propagación hasta el centro del grupo y un
  // rear a −3 dB, ambos sin base física (auditoría 2026-10, LOW/MED).
  const frontConfig = frontPositions.map(() => ({
    delay: 0,
    gain: 0,
    polarity: 'normal' as const
  }));
  const rearConfig = rearPositions.map(() => ({
    delay: propagationDelay,
    gain: 0,
    polarity: 'inverted' as const
  }));

  // Rechazo teórico con las posiciones reales (factor de array en campo lejano)
  const sources: PointSourceDrive[] = [
    ...frontPositions.map((p, i) => ({ x: p.x, y: p.y, delayMs: frontConfig[i].delay, gainDb: frontConfig[i].gain, polarity: frontConfig[i].polarity })),
    ...rearPositions.map((p, i) => ({ x: p.x, y: p.y, delayMs: rearConfig[i].delay, gainDb: rearConfig[i].gain, polarity: rearConfig[i].polarity }))
  ];
  const rejectionDb = frontPositions.length > 0 && rearPositions.length > 0
    ? axialRejectionDb(sources, targetFrequency, speedOfSound)
    : 0;
  const theoreticalRejection = Math.round(rejectionDb * 10) / 10;
  // Puntuación de presentación: rechazo / 20 dB, entre 0 y 1 (REJECTION_FULL_SCORE_DB)
  const optimizationScore = Math.max(0, Math.min(1, rejectionDb / REJECTION_FULL_SCORE_DB));
  const effectivePattern: EffectivePattern = theoreticalRejection > 12 ? 'cardioid' : 'omni';

  const spacingRatio = spacing / (wavelength / 4);
  if (rejectionDb < PATTERN_BAND_REJECTION_DB) {
    notes.push(`Configuración sub-óptima: rechazo teórico ${theoreticalRejection} dB a ${targetFrequency} Hz (spacing = ${spacingRatio.toFixed(2)}·λ/4). Considerar ajustar spacing o posiciones.`);
  }

  return {
    frontConfig,
    rearConfig,
    theoreticalRejection,
    effectivePattern,
    optimizationScore,
    notes
  };
};

// ============================================================================
// ARC ARRAY CALCULATIONS
// ============================================================================

/**
 * Calcula configuración para array en arco
 *
 * Los arcos proporcionan cobertura más uniforme en el plano horizontal
 * a costa de algo de directividad.
 *
 * @param count - Número de subwoofers
 * @param arcAngle - Ángulo total del arco (grados)
 * @param radius - Radio del arco (metros desde el centro)
 */
export const calculateArcConfiguration = (
  count: number,
  arcAngle: number,
  radius: number
): {
  positions: Position3D[];
  orientations: number[];
  delays: number[];
  notes: string[];
} => {
  const notes: string[] = [];
  const positions: Position3D[] = [];
  const orientations: number[] = [];
  const delays: number[] = [];

  // Ángulo entre elementos
  const angleStep = arcAngle / (count - 1);
  const startAngle = -arcAngle / 2;

  for (let i = 0; i < count; i++) {
    const angle = startAngle + i * angleStep;
    const angleRad = (angle * Math.PI) / 180;

    // Posición en el arco
    positions.push({
      x: radius * Math.sin(angleRad),
      y: -radius * Math.cos(angleRad), // Negativo porque Y+ es hacia audiencia
      z: 0
    });

    // Orientación: apuntando hacia el centro/audiencia
    orientations.push(angle);

    // Delays: típicamente 0 para arcos simétricos
    delays.push(0);
  }

  if (arcAngle > 120) {
    notes.push('Arco muy abierto (>120°). Puede causar cancelaciones laterales.');
  }

  if (count < 3) {
    notes.push('Se recomiendan al menos 3 elementos para un arco efectivo.');
  }

  return {
    positions,
    orientations,
    delays,
    notes
  };
};

// ============================================================================
// CONFIGURATION BUILDER
// ============================================================================

/**
 * Construye una configuración completa de array basada en el modo seleccionado
 *
 * @param elements - Elementos de subwoofer existentes
 * @param mode - Modo de array deseado
 * @param targetFrequency - Frecuencia objetivo
 * @param speedOfSound - Velocidad del sonido
 */
export const buildArrayConfiguration = (
  elements: SubwooferElement[],
  mode: SubArrayMode,
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): SubArrayConfiguration => {
  const notes: string[] = [];

  // Separar elementos front/rear si aplica
  const frontElements = elements.filter(e => e.role === 'front' || e.role === 'single');
  const rearElements = elements.filter(e => e.role === 'rear');

  let delayMatrix: DelayMatrix = {
    elementIds: elements.map(e => e.id),
    delays: elements.map(e => e.delay),
    polarities: elements.map(e => e.polarity),
    gains: elements.map(e => e.gain)
  };

  let theoreticalRearRejection = 0;
  let effectivePattern: EffectivePattern = 'omni';
  let beamwidth6dB = 360;
  let optimizationScore = 0; // modos direccionales con < 2 elementos: sin patrón posible

  switch (mode) {
    case 'endfire': {
      // Calcular spacing promedio entre elementos
      const positions = frontElements.map(e => e.position);
      let totalSpacing = 0;
      for (let i = 1; i < positions.length; i++) {
        totalSpacing += Math.sqrt(
          Math.pow(positions[i].x - positions[i - 1].x, 2) +
          Math.pow(positions[i].y - positions[i - 1].y, 2)
        );
      }
      const avgSpacing = positions.length > 1 ? totalSpacing / (positions.length - 1) : 1;

      const endFireResult = calculateEndFireDelays(frontElements.length, avgSpacing, targetFrequency, speedOfSound);

      delayMatrix = {
        elementIds: frontElements.map(e => e.id),
        delays: endFireResult.delays,
        polarities: frontElements.map(() => 'normal'),
        gains: frontElements.map(() => 0)
      };

      theoreticalRearRejection = endFireResult.theoreticalRejection;
      effectivePattern = endFireResult.effectivePattern;
      notes.push(...endFireResult.notes);
      break;
    }

    case 'cardioid-front-back': {
      // Calcular spacing front-rear
      const frontCenter = {
        x: frontElements.reduce((s, e) => s + e.position.x, 0) / frontElements.length,
        y: frontElements.reduce((s, e) => s + e.position.y, 0) / frontElements.length
      };
      const rearCenter = rearElements.length > 0
        ? {
            x: rearElements.reduce((s, e) => s + e.position.x, 0) / rearElements.length,
            y: rearElements.reduce((s, e) => s + e.position.y, 0) / rearElements.length
          }
        : frontCenter;

      const spacing = Math.sqrt(
        Math.pow(frontCenter.x - rearCenter.x, 2) +
        Math.pow(frontCenter.y - rearCenter.y, 2)
      );

      const csaResult = calculateCSAConfiguration(
        frontElements.length,
        rearElements.length,
        spacing || 1,
        targetFrequency,
        speedOfSound
      );

      const allIds = [...frontElements.map(e => e.id), ...rearElements.map(e => e.id)];
      const allDelays = [...csaResult.frontDelays, ...csaResult.rearDelays];
      const allPolarities = [...csaResult.frontPolarities, ...csaResult.rearPolarities];
      const allGains = [...csaResult.frontGains, ...csaResult.rearGains];

      delayMatrix = {
        elementIds: allIds,
        delays: allDelays,
        polarities: allPolarities,
        gains: allGains
      };

      theoreticalRearRejection = csaResult.theoreticalRejection;
      effectivePattern = csaResult.effectivePattern;
      notes.push(...csaResult.notes);
      break;
    }

    case 'cardioid-gradient': {
      const gradientResult = calculateGradientCardioid(
        frontElements.map(e => e.position),
        rearElements.map(e => e.position),
        targetFrequency,
        speedOfSound
      );

      const allIds = [...frontElements.map(e => e.id), ...rearElements.map(e => e.id)];
      const allDelays = [
        ...gradientResult.frontConfig.map(c => c.delay),
        ...gradientResult.rearConfig.map(c => c.delay)
      ];
      const allPolarities = [
        ...gradientResult.frontConfig.map(c => c.polarity),
        ...gradientResult.rearConfig.map(c => c.polarity)
      ];
      const allGains = [
        ...gradientResult.frontConfig.map(c => c.gain),
        ...gradientResult.rearConfig.map(c => c.gain)
      ];

      delayMatrix = {
        elementIds: allIds,
        delays: allDelays,
        polarities: allPolarities,
        gains: allGains
      };

      theoreticalRearRejection = gradientResult.theoreticalRejection;
      effectivePattern = gradientResult.effectivePattern;
      notes.push(...gradientResult.notes);
      break;
    }

    case 'omnidirectional':
    case 'left-right-mono':
    default:
      // Sin procesamiento especial
      effectivePattern = 'omni';
      beamwidth6dB = 360;
      theoreticalRearRejection = 0;
      optimizationScore = 1.0;
      break;
  }

  // Ancho de haz, rechazo en el eje y banda útil desde el factor de array en campo
  // lejano con las POSICIONES REALES de los elementos y el procesado calculado
  // (auditoría 2026-10, MED). Antes: 90/120/110° fijos, puntuación rechazo/20 o
  // rechazo/15 según el modo, y banda f/8…2f, todo sin fuente.
  let patternMinFrequency = 20;
  let patternMaxFrequency = 200;
  if (mode === 'endfire' || mode === 'cardioid-front-back' || mode === 'cardioid-gradient') {
    const byId = new Map(elements.map(e => [e.id, e] as const));
    const sources: PointSourceDrive[] = delayMatrix.elementIds
      .map((id, i) => {
        const e = byId.get(id);
        return e ? { x: e.position.x, y: e.position.y, delayMs: delayMatrix.delays[i], gainDb: delayMatrix.gains[i], polarity: delayMatrix.polarities[i] } : null;
      })
      .filter((s): s is PointSourceDrive => s !== null);
    if (sources.length >= 2) {
      theoreticalRearRejection = Math.round(axialRejectionDb(sources, targetFrequency, speedOfSound) * 10) / 10;
      beamwidth6dB = beamwidth6dBDeg(sources, targetFrequency, speedOfSound);
      optimizationScore = Math.max(0, Math.min(1, theoreticalRearRejection / REJECTION_FULL_SCORE_DB));
      const band = patternBandHz(sources, targetFrequency, speedOfSound);
      if (band) {
        patternMinFrequency = Math.round(band.min * 10) / 10;
        patternMaxFrequency = Math.round(band.max * 10) / 10;
      } else {
        patternMinFrequency = 0;
        patternMaxFrequency = 0;
        notes.push(`Sin banda con rechazo trasero ≥ ${PATTERN_BAND_REJECTION_DB} dB alrededor de ${targetFrequency} Hz.`);
      }
    }
  }

  return {
    mode,
    elements,
    targetFrequency,
    frontElements,
    rearElements,
    delayMatrix,
    theoreticalRearRejection,
    effectivePattern,
    beamwidth6dB,
    patternMinFrequency,
    patternMaxFrequency,
    optimizationScore: Math.min(1, optimizationScore),
    configurationNotes: notes
  };
};
