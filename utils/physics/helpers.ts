import { speedOfSoundCramer, windVectorStage } from './atmospheric';

const KELVIN_C = 273.15;

// --- MATH HELPERS ---

/**
 * Suelo (dB) de la suma coherente de dos fuentes iguales en contrafase.
 * La cancelación perfecta (−∞ dB) no existe en la práctica: −40 dB equivale a
 * |1 − a| = 0.01, es decir, un desajuste de amplitud de solo ~0.09 dB entre
 * las dos fuentes (a = 10^(−0.087/20)). Valores por debajo no son significativos.
 */
export const SUMMATION_FLOOR_DB = -40;

/**
 * Ganancia de la suma coherente de DOS fuentes de igual amplitud con diferencia
 * de fase φ, relativa a una sola fuente:
 *   |1 + e^{jφ}|² = 2 + 2·cos φ   →   G = 10·log10(2 + 2·cos φ)  [= 20·log10|2·cos(φ/2)|]
 * 0° → +6.02 dB, 90° → +3.01 dB, 120° → 0 dB, 150° → −5.72 dB, 180° → suelo.
 * (Auditoría física 2026-10: antes 20·log10(1 + cos φ), que da 0 dB a 90° y
 * −6 dB a 120°, con errores de 3/6/11.7 dB a 90/120/150°.)
 * Ref.: Kinsler et al., Fundamentals of Acoustics, 4ª ed., §1.10 (superposición
 * de ondas armónicas de igual frecuencia).
 * @param cosPhi cos φ (índice de coherencia)
 */
export const coherentSummationGainDb = (cosPhi: number): number => {
    const c = Math.min(1, Math.max(-1, cosPhi));
    return Math.max(SUMMATION_FLOOR_DB, 10 * Math.log10(2 + 2 * c));
};

export const sinc = (x: number): number => {
    if (Math.abs(x) < 0.0001) return 1.0;
    return Math.sin(x) / x;
};

// NOTA (F3.6): se eliminaron besselJ1 y calculatePistonDirectivity — código
// muerto (nadie los llamaba) y con matemática rota (la asintótica de Bessel
// usada desde x=0.01, y un sustituto 2·sin(x)/x² que diverge). Si se necesita
// directividad de pistón, implementar una J1 real primero.

// --- EXPERT RADIATORS: Harry Olson's Line Source ---
// Calculates attenuation at a specific angle for a line source of length L
export const calculateLineSourceDirectivity = (
    length: number,
    freq: number,
    angleDeg: number,
    speedOfSound: number
): number => {
    const lambda = speedOfSound / freq;
    const angleRad = (angleDeg * Math.PI) / 180;

    // R(alpha) = sin(x)/x, where x = (pi * L / lambda) * sin(alpha)
    const x = (Math.PI * length / lambda) * Math.sin(angleRad);
    const ratio = Math.abs(sinc(x));

    // Convert to dB
    const attenuation = -20 * Math.log10(Math.max(ratio, 0.0001));
    return attenuation;
};

// --- Cobertura vertical HF de un arreglo CURVO (J) ---
//
// Auditoría física 2026-10 (MED, index.ts:845-853): el aviso "Pérdida HF" usaba
// el sinc de Olson de una línea RECTA de longitud N·h a 8 kHz con el ángulo del
// oyente respecto al eje horizontal. En un arreglo curvo eso no vale: el
// proyecto de referencia (12 × K2 con 36° de splay) daba 41.4 dB de "pérdida" a
// todos los oyentes entre 15 y 35 m, cuando están dentro del abanico de cajas.
//
// Modelo: en un arreglo curvo cada caja cubre su propio sector angular (Ureda,
// "Analysis of loudspeaker line arrays", JAES 52(5), 2004; Heil & Urban, "Sound
// fields radiated by multiple sound sources arrays", AES Conv. 92, 1992, criterio
// WST de elemento isofásico). Cada caja es una línea isofásica de altura h, cuya
// directividad vertical es la de una fuente lineal (Olson, Acoustical Engineering, 1957):
//   R(Δ) = sinc((π·h/λ)·sin Δ)
// con Δ el ángulo entre el eje de la caja y la dirección caja→oyente. La caja
// i apunta a a_i = Σ_{j<i} splay_j (caja superior horizontal, misma convención
// que coupling.ts) y su centro sale de la cadena acumulada
// p_i = Σ_{j<i} h·(sin a_j, −cos a_j) + (h/2)·(sin a_i, −cos a_i)  [(y, z), m].
// Penalización = pérdida de la caja MEJOR apuntada al oyente, promediada en
// energía en 1/3 de octava (f·2^(±1/6)) para no depender de un nulo puntual.
// Es una COTA SUPERIOR de la pérdida (las cajas vecinas solo añaden energía) y
// sustituye al sinc de línea recta. Validez: oyente en campo lejano de cada caja
// (h²f/2c ≈ 1.4 m para 0.35 m a 8 kHz); sin site angle (no existe en AppState).

export interface CurvedArrayHfInput {
    boxCount: number;
    /** Ángulos entre cajas (°), positivos hacia abajo. */
    splayAnglesDeg: number[];
    /** Altura de la caja (m). */
    elementHeight: number;
    /** Altura del centro del arreglo (m). */
    arrayCenterHeight: number;
    /** Oyente: distancia horizontal (m) y altura del oído (m). */
    listenerDistance: number;
    listenerHeight: number;
    /** Frecuencia de análisis (Hz). */
    frequency: number;
    speedOfSound: number;
}

export interface CurvedArrayHfResult {
    /** Pérdida HF (dB) de la caja mejor apuntada (cota superior). */
    penaltyDb: number;
    /** Índice de la caja mejor apuntada (0 = superior). */
    bestBoxIndex: number;
    /** Ángulo (°) entre el eje de esa caja y la dirección caja→oyente (+ = oyente por debajo). */
    offAimDeg: number;
    /** Ángulo de depresión (°) del oyente visto desde el centro del arreglo. */
    listenerDepressionDeg: number;
}

export const curvedArrayHfPenalty = (p: CurvedArrayHfInput): CurvedArrayHfResult => {
    const n = Math.max(1, Math.floor(p.boxCount));
    const h = p.elementHeight;
    // Cadena acumulada desde el punto de cuelgue superior (y = 0, z = 0).
    const boxes: { y: number; z: number; aim: number }[] = [];
    let hy = 0, hz = 0, aim = 0;
    for (let i = 0; i < n; i++) {
        if (i > 0) aim += p.splayAnglesDeg[i - 1] || 0;
        const a = (aim * Math.PI) / 180;
        boxes.push({ y: hy + (h / 2) * Math.sin(a), z: hz - (h / 2) * Math.cos(a), aim });
        hy += h * Math.sin(a);
        hz -= h * Math.cos(a);
    }
    // Centro del arreglo a arrayCenterHeight.
    const meanZ = boxes.reduce((s, b) => s + b.z, 0) / n;
    const shift = p.arrayCenterHeight - meanZ;
    for (const b of boxes) b.z += shift;

    const subFreqs = [p.frequency / Math.pow(2, 1 / 6), p.frequency, p.frequency * Math.pow(2, 1 / 6)];
    let best = { penaltyDb: Infinity, bestBoxIndex: 0, offAimDeg: 0 };
    boxes.forEach((b, i) => {
        const depression = (Math.atan2(b.z - p.listenerHeight, p.listenerDistance - b.y) * 180) / Math.PI;
        const offAim = depression - b.aim;
        const s = Math.sin((offAim * Math.PI) / 180);
        const meanSq = subFreqs.reduce((acc, f) => {
            const x = (Math.PI * h * f / p.speedOfSound) * s;
            return acc + sinc(x) ** 2;
        }, 0) / subFreqs.length;
        const loss = Math.min(40, -10 * Math.log10(Math.max(meanSq, 1e-4)));
        if (loss < best.penaltyDb) best = { penaltyDb: loss, bestBoxIndex: i, offAimDeg: offAim };
    });
    const listenerDepressionDeg = (Math.atan2(p.arrayCenterHeight - p.listenerHeight, p.listenerDistance) * 180) / Math.PI;
    return { ...best, listenerDepressionDeg };
};

// --- EXPERT DIFFRACTION: Maekawa ---
export const calculateDiffractionLoss = (
    pathDirect: number,
    pathObstructed: number,
    freq: number,
    speedOfSound: number
): number => {
    const delta = Math.abs(pathObstructed - pathDirect);
    const lambda = speedOfSound / freq;
    // Fresnel Number N
    const N = (2 * delta) / lambda;
    
    // Maekawa Formula: Loss = 10 * log10(3 + 20*N)
    const loss = 10 * Math.log10(3 + 20 * N);
    return Math.max(0, loss);
};

// --- Helper: Altura de elemento (caja) por modelo (F3.4) ---
// Antes todo usaba 0.3 m fijo (y 0.35 hardcodeado en un sitio), errando hasta
// 2× las frecuencias de grating lobe (c/d) y el límite de acople WST (c/2d).
// Prefiere el valor explícito del modelo; si falta, estima por tipo de caja.
export const getElementHeight = (model?: { type?: string; elementHeight?: number }): number => {
  if (model?.elementHeight && model.elementHeight > 0) return model.elementHeight;
  switch (model?.type) {
    case 'line_array_large': return 0.38;
    case 'line_array_medium': return 0.25;
    case 'line_array_compact': return 0.17;
    default: return 0.3;
  }
};

// --- Helper: Layout Multiplier ---
export const getLayoutMultiplier = (layout: string): number => {
  switch (layout) {
    case 'arena_360':
    case 'circular': return 4; // N, S, E, W
    case 'thrust': return 3; // L, C, R
    case 'traverse': return 2; // Side A, Side B
    default: return 1; // Proscenium
  }
};

export const getZoneLabel = (layout: string, index: number): string => {
    if (layout === 'arena_360' || layout === 'circular') {
        const zones = ['North', 'South', 'East', 'West'];
        return zones[index] || `Zone ${index+1}`;
    }
    if (layout === 'thrust') {
        const zones = ['Left', 'Center', 'Right'];
        return zones[index] || `Zone ${index+1}`;
    }
    if (layout === 'traverse') {
        const zones = ['Side A', 'Side B'];
        return zones[index] || `Zone ${index+1}`;
    }
    return ''; // Proscenium usually handles itself
};

// --- Basic Physics ---

/**
 * Condiciones físicas del aire en sitio.
 *
 * - `speedOfSound`: velocidad del sonido en aire EN REPOSO, Cramer (1993) con
 *   humedad, presión (altitud) y CO2 (atmospheric.speedOfSoundCramer). Antes:
 *   √(γRT)·(1 + 0.0016·HR·T/293.15) + w·cos(dir), es decir, humedad ~4× corta y
 *   el viento sumado a TODOS los trayectos (también en interior).
 * - `wind`: vector de viento en ejes del escenario (m/s), nulo en interior. Se
 *   aplica por trayecto con atmospheric.effectiveSoundSpeed / travelTimeMs
 *   (c_eff = c + v·û): delays de torres, alineación sub↔main y drift.
 * La temperatura es la medida EN SITIO (no se resta gradiente por altitud).
 */
export const calculatePhysics = (
  tempC: number,
  humidity: number,
  altitudeM: number,
  windSpeed: number = 0,
  windDir: number = 0,
  venueType: 'indoor' | 'outdoor' | 'semi-outdoor' = 'outdoor'
) => {
  const tempK = tempC + KELVIN_C;

  // Presión barométrica por altitud (fórmula barométrica internacional, kPa)
  const pressureKPa = 101.325 * Math.pow(1 - 2.25577e-5 * altitudeM, 5.25588);

  // Cramer (1993) — aire en reposo
  const c = speedOfSoundCramer(tempC, humidity, pressureKPa * 1000);

  return {
    speedOfSound: c,
    wind: windVectorStage(windSpeed, windDir, venueType),
    localTemp: tempC,
    tempK,
    pressure: pressureKPa
  };
};