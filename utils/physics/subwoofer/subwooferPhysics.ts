/**
 * SUBWOOFER PHYSICS ENGINE
 *
 * Cálculos de física acústica específicos para subwoofers:
 * - Contornos (suelo, pared trasera, pared lateral) como FUENTES IMAGEN
 * - Espacio de referencia del SPL de datasheet (campo libre 4π o semiespacio 2π)
 * - Suma compleja de presiones (la superposición ya contiene el acoplamiento mutuo)
 *
 * Auditoría física 2026-10 (MED, subwooferPhysics.ts:66-124 y 192-242):
 *  - Se sumaba un "acoplamiento mutuo" heurístico de hasta +3.5 dB ADEMÁS de la
 *    suma compleja, que ya lo contiene: doble conteo.
 *  - Una pared a menos de λ/4 contaba +6 dB, cuando una fuente a λ/4 de una pared
 *    rígida produce un NULO por interferencia con su imagen (SBIR; Allison 1974):
 *    pared trasera a 1.07 m → +10 dB a 80 Hz donde la física da un nulo profundo.
 *  - Se añadían +6 dB de suelo a un SPL de datasheet que suele estar medido ya en
 *    semiespacio.
 *
 * Referencias:
 * - R. F. Allison, "The influence of room boundaries on loudspeaker power
 *   output", JAES 22(5):314–320 (1974).
 * - R. V. Waterhouse, "Output of a sound source in a reverberation chamber and
 *   other reflecting environments", JASA 30(1):4–13 (1958).
 * - J. B. Allen & D. A. Berkley, "Image method for efficiently simulating
 *   small-room acoustics", JASA 65(4):943–950 (1979) (método de imágenes).
 * - L. L. Beranek & T. J. Mellow, Acoustics: Sound Fields and Transducers
 *   (2012), cap. 13 (impedancia de radiación mutua: para fuentes de velocidad
 *   de volumen impuesta, la superposición de presiones da el campo completo).
 */

import {
  BoundaryCoupling,
  BoundaryCouplingType,
  Position3D,
  SubwooferElement,
  SplReferenceSpace
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

/** Velocidad del sonido de referencia (m/s) */
const SPEED_OF_SOUND_REF = 343;

/** Suelo de la ganancia informativa de contornos (dB): −40 dB = nulo profundo. */
const BOUNDARY_GAIN_FLOOR_DB = -40;

/**
 * Diferencia entre semiespacio y campo libre para una fuente sobre un plano
 * rígido: presión ×2 → 20·log10(2) = 6.02 dB.
 */
export const HALF_SPACE_GAIN_DB = 20 * Math.log10(2);

// ============================================================================
// ESPACIO DE REFERENCIA DEL DATASHEET
// ============================================================================

/**
 * Espacio de referencia del SPL de un modelo. Si el catálogo no lo indica
 * (`SpeakerModel.splReferenceSpace`), SUPUESTO declarado: subgraves en
 * semiespacio (2π: caja apoyada en el suelo, como la mayoría de hojas de datos de
 * subgraves) y el resto en campo libre (4π). Si un fabricante especifica el sub
 * en campo libre, el nivel real sobre el suelo es 6.02 dB mayor que el calculado.
 */
export const resolveSplReferenceSpace = (
  model?: { splReferenceSpace?: SplReferenceSpace; category?: string; type?: string } | null
): SplReferenceSpace => {
  if (model?.splReferenceSpace) return model.splReferenceSpace;
  return model?.category === 'sub' || model?.type === 'subwoofer' ? 'half-space' : 'full-space';
};

/** dB que hay que restar al SPL de datasheet para obtener el nivel de campo libre (4π). */
export const freeFieldOffsetDb = (space: SplReferenceSpace | undefined): number =>
  space === 'half-space' ? HALF_SPACE_GAIN_DB : 0;

// ============================================================================
// FUENTES IMAGEN (contornos rígidos perpendiculares)
// ============================================================================

interface ImagePlane {
  axis: 'x' | 'y' | 'z';
  /** Coordenada del plano en ese eje (m). */
  at: number;
  /** Sentido (+1/−1) del eje hacia el interior del recinto, donde están fuente y público. */
  roomSide: 1 | -1;
}

/**
 * Planos de contorno de un sub en ejes del motor {x: ancho, y: profundidad
 * (+ hacia el público), z: altura}:
 *  - suelo: siempre, a `groundDistance` por debajo de la caja;
 *  - pared trasera: a `wallDistance` DETRÁS de la caja (hacia −y), si existe;
 *  - pared lateral: a `sideWallDistance` hacia el lado exterior (signo de x), si existe.
 */
const boundaryPlanes = (source: Position3D, coupling: BoundaryCoupling): ImagePlane[] => {
  const planes: ImagePlane[] = [{ axis: 'z', at: source.z - Math.max(0, coupling.groundDistance ?? 0), roomSide: 1 }];
  if (coupling.wallDistance !== null && coupling.wallDistance !== undefined && coupling.wallDistance >= 0) {
    planes.push({ axis: 'y', at: source.y - coupling.wallDistance, roomSide: 1 });
  }
  if (coupling.sideWallDistance !== null && coupling.sideWallDistance !== undefined && coupling.sideWallDistance >= 0) {
    const side = source.x >= 0 ? 1 : -1;
    planes.push({ axis: 'x', at: source.x + side * coupling.sideWallDistance, roomSide: side === 1 ? -1 : 1 });
  }
  return planes;
};

/**
 * Fuente real + imágenes de todos los subconjuntos de planos (2^n fuentes para n
 * planos mutuamente perpendiculares; Allen & Berkley 1979). Reflexión rígida
 * (R = 1, sin cambio de fase): válida en LF para suelo y paredes duras.
 * Un plano se ignora si el observador está al otro lado (fuera del recinto).
 */
export const boundaryImageSources = (
  source: Position3D,
  coupling: BoundaryCoupling,
  observer?: Position3D
): Position3D[] => {
  // Observador en el lado del recinto (o sobre el plano); si no, el plano se ignora.
  const planes = boundaryPlanes(source, coupling).filter(pl =>
    !observer || (observer[pl.axis] - pl.at) * pl.roomSide >= 0
  );
  const images: Position3D[] = [];
  const n = planes.length;
  for (let mask = 0; mask < (1 << n); mask++) {
    const p = { ...source };
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const pl = planes[i];
        p[pl.axis] = 2 * pl.at - p[pl.axis];
      }
    }
    images.push(p);
  }
  return images;
};

// ============================================================================
// GANANCIA DE CONTORNOS (informativa)
// ============================================================================

/**
 * Configuración de contornos de un sub y su ganancia INFORMATIVA.
 *
 * `couplingGain` (dB) = ganancia de presión de la fuente con sus imágenes
 * respecto a la misma fuente en campo libre, en campo lejano, en la dirección
 * frontal horizontal (+y):
 *   G = 20·log10 |Σ_i exp(j·k·(û·r_i))|,  û = (0, 1, 0),  k = 2πf/c
 * Suelo o pared lateral (paralelos a û) → ×2 (+6.02 dB) a cualquier distancia;
 * pared trasera a distancia d → 2·|cos(k·d)| → NULO en d = λ/4 (SBIR, Allison
 * 1974) y +6.02 dB en d = λ/2. Suelo −40 dB.
 * El cálculo de presión (calculateSubwooferPressureContribution) NO suma este
 * número: usa las imágenes con la geometría real de cada observador.
 *
 * `couplingType` describe la carga en baja frecuencia: superficies a menos de
 * λ/4 (régimen en que la imagen suma casi en fase hacia los lados).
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

  const groundCoupled = groundHeight < quarterWavelength;
  const wallCoupled = wallDistance !== null && wallDistance < quarterWavelength;
  const sideWallCoupled = sideWallDistance !== null && sideWallDistance < quarterWavelength;
  const coupledSurfaces = [groundCoupled, wallCoupled, sideWallCoupled].filter(Boolean).length;
  const couplingType: BoundaryCouplingType =
    coupledSurfaces >= 3 ? 'eighth-space' : coupledSurfaces === 2 ? 'quarter-space' : coupledSurfaces === 1 ? 'half-space' : 'full-space';

  const coupling: BoundaryCoupling = {
    groundDistance: groundHeight,
    wallDistance,
    sideWallDistance,
    couplingGain: 0,
    couplingType,
    effectiveMaxFrequency: 500
  };

  // Ganancia frontal en campo lejano con las imágenes (fuente en el origen).
  const k = (2 * Math.PI * frequency) / speedOfSound;
  const images = boundaryImageSources({ x: 0, y: 0, z: 0 }, coupling);
  let re = 0, im = 0;
  for (const img of images) {
    re += Math.cos(k * img.y);
    im += Math.sin(k * img.y);
  }
  coupling.couplingGain = Math.max(BOUNDARY_GAIN_FLOOR_DB, 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-12)));

  // Frecuencia por debajo de la cual la superficie más cercana está a < λ/4.
  const minDistance = Math.min(
    groundHeight > 0 ? groundHeight : Infinity,
    wallDistance && wallDistance > 0 ? wallDistance : Infinity,
    sideWallDistance && sideWallDistance > 0 ? sideWallDistance : Infinity
  );
  coupling.effectiveMaxFrequency = Number.isFinite(minDistance) ? Math.min(500, speedOfSound / (4 * minDistance)) : 500;
  return coupling;
};

/**
 * Ganancia informativa de contornos para el caso común (sub en suelo, pared
 * trasera opcional). Ver calculateBoundaryCoupling.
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
// MUTUAL COUPLING (ya contenido en la superposición)
// ============================================================================

/**
 * Factor de acoplamiento mutuo: SIEMPRE 1.
 *
 * Antes se sumaba hasta +3.5 dB (0.12 por vecino a < λ/2) además de la suma
 * compleja de presiones. Para fuentes compactas de velocidad de volumen impuesta
 * (cono controlado por masa, régimen de subgraves), el aumento de la resistencia
 * de radiación por los vecinos (impedancia mutua) es exactamente la interferencia
 * constructiva que ya da la superposición de presiones; sumarlo otra vez es un
 * doble conteo (Beranek & Mellow 2012, cap. 13; Waterhouse 1958). Se conserva la
 * firma por compatibilidad.
 */
export const calculateMutualCoupling = (
  _positions: Position3D[],
  _targetIndex: number,
  _frequency: number,
  _speedOfSound: number = SPEED_OF_SOUND_REF
): number => 1.0;

/**
 * Convierte factor de coupling lineal a dB
 */
export const mutualCouplingToDb = (factor: number): number => {
  return 20 * Math.log10(factor);
};

/** Factores de acoplamiento mutuo del array: todos 1 (ver calculateMutualCoupling). */
export const calculateArrayMutualCoupling = (
  elements: SubwooferElement[],
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): number[] => {
  const positions = elements.map(e => e.position);
  return elements.map((_, idx) => calculateMutualCoupling(positions, idx, frequency, speedOfSound));
};

// ============================================================================
// PRESSURE CALCULATIONS
// ============================================================================

/**
 * Contribución de presión de un subwoofer (con sus imágenes) en un punto.
 *
 *   p = A₁ · Σ_i exp(−j·2πf·(r_i/c + τ)) / r_i,   A₁ = 10^((L_ff + g)/20)
 *   L_ff = SPL_datasheet − (6.02 dB si el dato es de semiespacio)
 * con r_i la distancia de la fuente i (real o imagen) al observador, τ el delay
 * electrónico y g el trim. Un sub apoyado en el suelo con dato de semiespacio
 * recupera exactamente el SPL de datasheet − 20·log10(r) (su imagen coincide
 * con él); ya no se suman +6 dB de suelo ni el acoplamiento mutuo.
 * Validez: contornos rígidos e infinitos, fuente puntual omnidireccional (LF),
 * sin absorción del aire (despreciable < 200 Hz a estas distancias).
 *
 * @returns real/imag (convención de fase 2πf·t), SPL de la contribución y fase.
 */
export const calculateSubwooferPressureContribution = (
  element: SubwooferElement,
  observerPoint: Position3D,
  frequency: number,
  speedOfSound: number = SPEED_OF_SOUND_REF
): { real: number; imag: number; spl: number; phase: number } => {
  const freeFieldLevel = element.nominalSPL - freeFieldOffsetDb(element.splReferenceSpace) + element.gain;
  const amplitude1m = Math.pow(10, freeFieldLevel / 20);
  const electronicDelay = element.delay / 1000; // ms → s
  const polarityShift = element.polarity === 'inverted' ? Math.PI : 0;

  let real = 0;
  let imag = 0;
  for (const src of boundaryImageSources(element.position, element.boundaryCoupling, observerPoint)) {
    const distance = Math.max(0.1, Math.hypot(
      observerPoint.x - src.x, observerPoint.y - src.y, observerPoint.z - src.z
    ));
    const phase = 2 * Math.PI * frequency * (distance / speedOfSound + electronicDelay) + polarityShift;
    const amp = amplitude1m / distance;
    real += amp * Math.cos(phase);
    imag += amp * Math.sin(phase);
  }

  const magnitude = Math.hypot(real, imag);
  return {
    real,
    imag,
    spl: 20 * Math.log10(Math.max(magnitude, 1e-10)),
    phase: Math.atan2(imag, real)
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
