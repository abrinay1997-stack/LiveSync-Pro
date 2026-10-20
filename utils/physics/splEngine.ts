/**
 * SPL ENGINE — LA ÚNICA SUMA DEL SISTEMA (Fase 2 del plan de corrección; suma por
 * bandas desde la ronda 4 de la auditoría física 2026-10)
 *
 * Resuelve los hallazgos §7 (ruteo de sumas) y C3/C4 de la auditoría:
 * antes ningún número principal sumaba PA + subs + torres + fills juntos, se
 * promediaba en dB aritmético, y convivían dos convenciones de ganancia de
 * array. Este módulo centraliza:
 *
 *  1. Nivel de cada agrupación (hang del PA, subs, posición de torre, fills) por
 *     SUMA COMPLEJA CAJA A CAJA EN BANDAS DE 1/3 DE OCTAVA (ronda 4, ver abajo).
 *  2. Suma de energía de TODAS las agrupaciones en un punto (nunca media de dB).
 *  3. Estadísticas espaciales con promedio ENERGÉTICO (no aritmético de dB).
 *  4. Distinción pico vs LEQ vía factor de cresta (D1: default 12 dB).
 *
 * RONDA 4 (auditoría 2026-10, MED splEngine.ts:194-209). Antes cada agrupación era
 * UNA fuente puntual omnidireccional con divergencia esférica desde 1 m y ganancia
 * +20·log10 N ('peak') o +10·log10 N ('program', también para los subs). Frente a la
 * suma exacta de 12 cajas: 'peak' sobreestimaba +9–10 dB dentro de la zona de
 * Fresnel L²f/2c (frente cilíndrico; Ureda, JAES 52(5), 2004; Urban, Heil & Bauman,
 * JAES 51(10), 2003), 'program' infraestimaba −10.8 dB en campo lejano de baja
 * frecuencia (subs: suma coherente) y las torres contaban entero DELANTE de sí
 * mismas (sin directividad). Ahora, para cada agrupación con cajas i y cada banda b
 * de 1/3 de octava (IEC 61260-1, centros exactos en base 2):
 *
 *   |p_b|² = (1/n)·Σ_j |Σ_i s_i·g_i·D_i(f_b)·e^{−j·(k_j·r_i + ω_j·τ_i)}·e^{−a_j·r_i}/r_i|²   (n = 5 subfrecuencias, thirdOctave.ts)
 *   L      = L_1m + G + 10·log10( (1/N_b)·Σ_b |p_b|² )                     ('program')
 *
 *   L_1m  SPL de PICO de catálogo de UNA caja a 1 m (ruido rosa).
 *   G     trim de la agrupación (dB) y, en subgraves con dato de campo libre, +6.02 dB
 *         del suelo (resolveSplReferenceSpace, ronda 3C).
 *   D_i   directividad del elemento (elementDirectivity.ts) con su inclinación (cadena
 *         de arrayGeometry.computeLineArrayChain para el PA); null = omni (subs).
 *   a_j   absorción del aire ISO 9613-1 en amplitud (Np/m) a cada subfrecuencia.
 *   τ_i, s_i, g_i  retardo electrónico (s), polaridad (±1) y ganancia lineal 10^(G_i/20) de la caja i
 *         (ronda 5A: la caja invertida y retardada de un cardioide, los retardos de un end-fire;
 *         0 / +1 / 1 en el resto). Convención e^{+jωt}: un retardo τ multiplica por e^{−jωτ}, la
 *         misma que la propagación e^{−jkr} (ω_j·τ_i = k_j·c·τ_i).
 *   N_b   bandas entre las que el ruido rosa del ensayo reparte su energía a partes
 *         iguales: 25 bandas de 63 Hz a 16 kHz en cajas de rango completo (como
 *         bandHeatmap.HEATMAP_SPECTRUM_BANDS) y 6 de 31.5 a 100 Hz en subgraves
 *         (SUPUESTO declarado: banda de trabajo típica de un subgrave; la hoja de
 *         datos no la publica en el catálogo).
 *
 * Con una caja en eje y sin aire se reduce a L_1m − 20·log10 r. Con N cajas
 * coherentes en campo lejano tiende a L_1m + 20·log10 N − 20·log10 r; dentro de la
 * zona de Fresnel de una línea, a la ley cilíndrica. 'peak' = techo coherente (todas
 * las cajas en fase, Σ|p_i|): cota superior, no predicción.
 * Entre agrupaciones la suma es de ENERGÍA (programas decorrelacionados en banda
 * ancha; no se modela la interferencia L/R ni sub/main).
 *
 * RONDA 5A (subgraves). Antes los subs eran una línea omnidireccional sin retardos ni
 * polaridades aunque el proyecto fuera cardioide o end-fire. Ahora la agrupación 'subs' usa la
 * geometría y el procesado del arreglo CONFIGURADO, de la fuente única
 * subwoofer/subArrayLayout.buildConfiguredSubArray (la misma del motor de subgraves): en un CSA la
 * fila trasera invertida y retardada d/c, en un end-fire la columna con retardos i·d/c. La suma
 * compleja por bandas da así el rechazo trasero y la pérdida frontal reales del arreglo.
 *
 * Límites: espectro rosa ideal y factor de cresta fijo; sin respuesta en frecuencia
 * propia de cada caja ni filtros de DSP (subs y cajas de rango completo reparten su
 * energía en sus bandas supuestas, sin cruce); los hangs multizona miran todos
 * hacia +y; los fills sin ángulo; sin reflexión de suelo para las cajas elevadas
 * (los subs, apoyados en el suelo, usan su dato de semiespacio); subgraves como
 * monopolos (sin la directividad propia de la caja trasera de un CSA) con el paso
 * supuesto del motor de subgraves (SUB_ARRAY_SPACING_M = 1.5 m).
 *
 * Convención de ejes (unificada, F1.7a): {x: ancho, y: profundidad (0 = línea
 * de escenario, + hacia público), z: altura}.
 */

import { AppState, SpeakerModel } from '../../types';
import { findSpeakerModel } from '../../constants';
import { toMeters } from './units';
import { attenuationCoefficient, stageWindVector } from './atmospheric';
import { getLayoutMultiplier, getElementHeight } from './helpers';
import { calculateTowerDelayMs } from './delays';
import { computeLineArrayChain } from './arrayGeometry';
import { elementDirectivityDb, ElementDirectivityParams, resolveHorizontalDirectivity } from './elementDirectivity';
import { thirdOctaveBandCentres, thirdOctaveSubFrequencies, DEFAULT_SUBFREQUENCIES_PER_BAND, aWeightingDb } from './thirdOctave';
import { calculateCrowdAttenuation } from './coupling';
import { resolveSplReferenceSpace, HALF_SPACE_GAIN_DB } from './subwoofer/subwooferPhysics';
import { buildConfiguredSubArray, SUB_ARRAY_SPACING_M } from './subwoofer/subArrayLayout';

// ============================================================================
// GANANCIA DE ARRAY — LÍMITES DE FORMA CERRADA (F2.2)
// ============================================================================

/**
 * Techo coherente: N cajas en fase perfecta en eje → +6 dB por duplicación.
 * Es el límite de campo lejano de la suma por bandas; ya no se usa para predecir niveles.
 */
export const arrayGainCoherent = (boxCount: number): number =>
    boxCount > 0 ? 20 * Math.log10(boxCount) : 0;

/**
 * Suma de energía (fuentes no correlacionadas) → +3 dB por duplicación.
 * Límite de fuentes decorrelacionadas; ya no se usa para predecir niveles.
 */
export const arrayGainProgram = (boxCount: number): number =>
    boxCount > 0 ? 10 * Math.log10(boxCount) : 0;

// ============================================================================
// FACTOR DE CRESTA (D1)
// ============================================================================

/** Factor de cresta por defecto (dB) para material musical comprimido. */
export const DEFAULT_CREST_FACTOR_DB = 12;

// ============================================================================
// BANDAS DEL ESPECTRO DE ENSAYO (ronda 4)
// ============================================================================

/** Rango nominal del ruido rosa de ensayo de una caja de rango completo (Hz): 25 bandas de 1/3 oct. */
export const TOP_SPECTRUM_RANGE_HZ: readonly [number, number] = [63, 16000];
/**
 * Rango nominal supuesto del ruido rosa de ensayo de un subgrave (Hz): 6 bandas de
 * 1/3 oct de 31.5 a 100 Hz (SUPUESTO declarado; sustituir por el de cada hoja de datos).
 */
export const SUB_SPECTRUM_RANGE_HZ: readonly [number, number] = [31.5, 100];
/** Separación entre subgraves en línea (m): la del motor de subgraves (subwoofer/subArrayLayout.ts). */
export const SUB_LINE_SPACING_M = SUB_ARRAY_SPACING_M;

// ============================================================================
// FUENTES DEL SISTEMA
// ============================================================================

export type SystemSourceKind = 'pa' | 'sub' | 'tower' | 'frontfill' | 'outfill';

/** Una caja de una agrupación. */
export interface SystemSourceElement {
    /** Centro acústico (m). */
    position: { x: number; y: number; z: number };
    /** Inclinación del eje bajo la horizontal (°, splay acumulado; + hacia abajo). El eje mira a +y. */
    tiltDeg: number;
    /** Directividad del elemento (elementDirectivity.ts); null = omnidireccional. */
    directivity: ElementDirectivityParams | null;
    /** Retardo electrónico propio de la caja (ms; 0 si falta). Ronda 5A: cardioide / end-fire. */
    delayMs?: number;
    /** Polaridad de la caja: −1 invertida, +1 normal (si falta). */
    polarity?: 1 | -1;
    /** Ganancia relativa de la caja (dB; 0 si falta). */
    gainDb?: number;
}

export interface SystemSource {
    id: string;
    kind: SystemSourceKind;
    /** Posición de referencia de la agrupación (m): la caja superior o el centro de la línea. */
    position: { x: number; y: number; z: number };
    /** SPL @1m de UNA caja (de datasheet, pico). */
    nominalSPL: number;
    /** Cajas acopladas en esta agrupación (= elements.length). */
    boxCount: number;
    /** Delay electrónico aplicado (ms). */
    delayMs: number;
    /** Trim de ganancia (dB), incluido el +6.02 dB de suelo de un subgrave con dato de campo libre. */
    gainDb: number;
    /** Cajas de la agrupación (posición, inclinación y directividad). */
    elements: SystemSourceElement[];
    /** Centros exactos (Hz) de las bandas de 1/3 oct entre las que el SPL de catálogo reparte su energía. */
    bandCentresHz: number[];
}

export interface SplEnv {
    temperature: number; // °C (ya corregida por ocupación si aplica — C1)
    humidity: number;    // % HR
    altitude: number;    // m
    speedOfSound: number;
    /** Obsoleto desde la ronda 4: el aire se evalúa en cada subfrecuencia de cada banda. */
    airRefFreq?: number;
}

// Resolvedor único (constants.findSpeakerModel). El genérico solo se usa si el
// modelo no existe, y en ese caso collectSpeakerModelWarnings lo avisa.
const findModel = (name: string, fallbackSPL: number): SpeakerModel => {
    const m = findSpeakerModel(name)?.model;
    return m || ({ name: 'Unknown', category: 'top', type: 'point_source_single', spl: fallbackSPL, weight: 40, verticalDispersion: 10 } as SpeakerModel);
};

/** Parámetros de directividad de una caja de rango completo (los mismos que arrayElements.buildArrayElements). */
const topDirectivity = (model: SpeakerModel, speedOfSound: number): ElementDirectivityParams => {
    const h = resolveHorizontalDirectivity(model);
    return {
        nominalVerticalDeg: model.verticalDispersion || 10,
        nominalHorizontalDeg: h.deg,
        elementHeight: getElementHeight(model),
        horizontalControlHz: h.controlHz,
        speedOfSound
    };
};

const TOP_BANDS = thirdOctaveBandCentres(TOP_SPECTRUM_RANGE_HZ[0], TOP_SPECTRUM_RANGE_HZ[1]);
const SUB_BANDS = thirdOctaveBandCentres(SUB_SPECTRUM_RANGE_HZ[0], SUB_SPECTRUM_RANGE_HZ[1]);

/** Hang de line array: cadena con pivote frontal (arrayGeometry), caja superior en (x, y, topZ). */
const makeLineArray = (
    id: string, kind: SystemSourceKind, x: number, topZ: number, model: SpeakerModel,
    boxCount: number, splays: number[], speedOfSound: number, y = 0, gainDb = 0, delayMs = 0
): SystemSource => {
    const dir = topDirectivity(model, speedOfSound);
    const chain = computeLineArrayChain(boxCount, splays, dir.elementHeight, { y, z: topZ });
    return {
        id, kind, position: { x, y, z: topZ }, nominalSPL: model.spl, boxCount, delayMs, gainDb,
        elements: chain.centres.map((c, i) => ({ position: { x, y: c.y, z: c.z }, tiltDeg: chain.tilts[i], directivity: dir })),
        bandCentresHz: TOP_BANDS
    };
};

/**
 * Agrupación de subgraves del proyecto: el arreglo CONFIGURADO (omni / cardioide / end-fire) en el
 * suelo, con la fila frontal en y = subDistance. Geometría, retardos, polaridades y ganancias de la
 * fuente única subwoofer/subArrayLayout.buildConfiguredSubArray (la del motor de subgraves).
 * Ronda 5A de la auditoría física: antes, línea omnidireccional sin procesado en todos los modos.
 * `spacingM` solo para estudios y tests (por defecto, el paso del motor de subgraves, 1.5 m).
 */
export const buildSubwooferSource = (
    state: Pick<AppState, 'subBoxCount' | 'subArrayMode' | 'crossoverFreq' | 'subDistance'>,
    subModel: SpeakerModel,
    speedOfSound: number,
    options: { spacingM?: number } = {}
): SystemSource => {
    // Dato de semiespacio (supuesto por defecto en subgraves) = fuente sobre el suelo
    // rígido con su imagen coincidente; si el dato es de campo libre, el suelo suma 6.02 dB.
    const groundGain = resolveSplReferenceSpace({ ...subModel, category: 'sub' }) === 'full-space' ? HALF_SPACE_GAIN_DB : 0;
    const y = state.subDistance || 0;
    const layout = buildConfiguredSubArray(state, subModel, speedOfSound, options);
    return {
        id: 'subs',
        kind: 'sub',
        position: { x: 0, y, z: 0 },
        nominalSPL: subModel.spl,
        boxCount: layout.elements.length,
        delayMs: 0,
        gainDb: groundGain,
        elements: layout.elements.map(e => ({
            position: { x: e.position.x, y: y + e.position.y, z: e.position.z },
            tiltDeg: 0,
            directivity: null,
            delayMs: e.delayMs,
            polarity: e.polarity === 'inverted' ? -1 : 1,
            gainDb: e.gainDb
        })),
        bandCentresHz: SUB_BANDS
    };
};

/**
 * Construye TODAS las fuentes del sistema desde el AppState:
 * PA (L/R, mono o multi-zona), subs, torres (× posiciones) y fills.
 * Cada agrupación lleva sus cajas (suma compleja por bandas dentro de ella);
 * la suma entre agrupaciones es energética.
 */
export const buildSystemSources = (state: AppState, speedOfSound: number): SystemSource[] => {
    const sources: SystemSource[] = [];
    const paModel = findModel(state.paModel, 140);
    const paZ = state.paHeight;
    const halfW = state.stageWidth / 2;
    const splays = (state.splayAngles || '').split(',').map(v => parseFloat(v.trim())).filter(v => !isNaN(v));

    // --- PA MAIN (cadena real de cada hang, como arrayElements.buildArrayElements) ---
    if (state.paBoxCount > 0) {
        if (state.stageLayout === 'proscenium') {
            if (state.mainPASetup === 'stereo') {
                sources.push(makeLineArray('pa-L', 'pa', -halfW, paZ, paModel, state.paBoxCount, splays, speedOfSound));
                sources.push(makeLineArray('pa-R', 'pa', halfW, paZ, paModel, state.paBoxCount, splays, speedOfSound));
            } else {
                sources.push(makeLineArray('pa-C', 'pa', 0, paZ, paModel, state.paBoxCount, splays, speedOfSound));
            }
        } else {
            // Multi-zona: N arrays repartidos (aprox. simétrica alrededor del centro), todos hacia +y
            const n = getLayoutMultiplier(state.stageLayout);
            for (let i = 0; i < n; i++) {
                const x = n === 1 ? 0 : (i - (n - 1) / 2) * (state.stageWidth || 12);
                sources.push(makeLineArray(`pa-z${i}`, 'pa', x, paZ, paModel, state.paBoxCount, splays, speedOfSound));
            }
        }
    }

    // --- SUBS: arreglo configurado (omni / cardioide / end-fire), ronda 5A ---
    if (state.subBoxCount > 0) {
        sources.push(buildSubwooferSource(state, findModel(state.subModel, 135), speedOfSound));
    }

    // --- TORRES DE DELAY (una fuente por posición física: columna recta) ---
    (state.towers || []).forEach((t, ti) => {
        const towerModel = findModel(t.model, 138);
        const distM = toMeters(t.distance, t.distanceUnit);
        const { delayMs } = calculateTowerDelayMs({
            paHeight: paZ,
            towerDistance: distM,
            towerHeight: t.height || 0,
            venueDepth: Math.max(state.targetDistance, distM + 20),
            precedenceMs: state.precedenceMs || 0,
            speedOfSound,
            // Viento por trayecto (nulo en interior), igual que la tabla de delays.
            wind: stageWindVector(state)
        });
        for (let i = 0; i < t.count; i++) {
            const x = t.count === 1 ? 0 : (i - (t.count - 1) / 2) * (t.width || 16);
            // Columna recta sin inclinación, caja superior a t.height (igual que arrayElements)
            sources.push(makeLineArray(`tower-${ti}-${i}`, 'tower', x, t.height || 0, towerModel, t.boxCount,
                new Array(t.boxCount).fill(0), speedOfSound, distM, t.level || 0, delayMs));
        }
    });

    // --- FRONT FILL: cajas en línea al borde del escenario ---
    if (state.frontFill?.enabled && state.frontFill.count > 0) {
        const ffModel = findModel(state.frontFill.model, 130);
        const n = state.frontFill.count;
        const spacing = state.frontFill.spacing || 2;
        const dir = topDirectivity(ffModel, speedOfSound);
        sources.push({
            id: 'frontfill',
            kind: 'frontfill',
            position: { x: 0, y: 1, z: 0.5 },
            nominalSPL: ffModel.spl,
            boxCount: n,
            delayMs: 0,
            gainDb: 0,
            elements: Array.from({ length: n }, (_, i) => ({
                position: { x: (i - (n - 1) / 2) * spacing, y: 1, z: 0.5 },
                tiltDeg: 0,
                directivity: dir
            })),
            bandCentresHz: TOP_BANDS
        });
    }

    // --- OUT FILL (L/R): columnas rectas ---
    if (state.outFill?.enabled && state.outFill.count > 0) {
        const ofModel = findModel(state.outFill.model, 138);
        const xOff = halfW + 2;
        const n = state.outFill.count;
        sources.push(makeLineArray('outfill-L', 'outfill', -xOff, paZ * 0.8, ofModel, n, new Array(n).fill(0), speedOfSound));
        sources.push(makeLineArray('outfill-R', 'outfill', xOff, paZ * 0.8, ofModel, n, new Array(n).fill(0), speedOfSound));
    }

    return sources;
};

// ============================================================================
// NIVEL EN UN PUNTO Y ESTADÍSTICAS
// ============================================================================

/** Datos por banda de una agrupación para un entorno (k y aire por subfrecuencia). */
interface PreparedBands {
    envKey: string;
    /** k_j (rad/m) por banda y subfrecuencia. */
    k: number[][];
    /** Absorción del aire en amplitud (Np/m) por banda y subfrecuencia. */
    airNp: number[][];
}

const preparedCache = new WeakMap<SystemSource, PreparedBands>();

const prepareBands = (source: SystemSource, env: SplEnv): PreparedBands => {
    const envKey = `${env.temperature}|${env.humidity}|${env.altitude}|${env.speedOfSound}|${source.bandCentresHz.length}`;
    const cached = preparedCache.get(source);
    if (cached && cached.envKey === envKey) return cached;
    const tempK = env.temperature + 273.15;
    // Presión por altitud: la misma fórmula que la versión anterior de splEngine.
    const pKPa = 101.325 * Math.pow(1 - 2.25577e-5 * env.altitude, 5.25588);
    const k: number[][] = [];
    const airNp: number[][] = [];
    for (const fc of source.bandCentresHz) {
        const fs = thirdOctaveSubFrequencies(fc, DEFAULT_SUBFREQUENCIES_PER_BAND);
        k.push(fs.map(f => (2 * Math.PI * f) / env.speedOfSound));
        // ISO 9613-1: α en dB/m → amplitud 10^(−α·r/20) = exp(−α·ln10/20·r)
        airNp.push(fs.map(f => attenuationCoefficient(pKPa, tempK, env.humidity, f) * Math.LN10 / 20));
    }
    const prep = { envKey, k, airNp };
    preparedCache.set(source, prep);
    return prep;
};

/** Ancho relativo de una banda de 1/3 de octava: 2^(1/6) − 2^(−1/6) = 0.2316 (IEC 61260-1, G = 2). */
export const THIRD_OCTAVE_RELATIVE_BANDWIDTH = Math.pow(2, 1 / 6) - Math.pow(2, -1 / 6);
/** Muestras por periodo de |p(f)|² en el modo adaptativo y tope de subfrecuencias por banda. */
export const ADAPTIVE_SAMPLES_PER_PERIOD = 4;
export const ADAPTIVE_MAX_SUBFREQUENCIES = 81;

/**
 * Subfrecuencias necesarias en la banda f_c para promediar |p|² de una agrupación cuyas distancias al
 * punto difieren como mucho Δr (m): la interferencia entre dos caminos oscila en frecuencia con periodo
 * c/Δr, así que la banda (ancho B·f_c) contiene B·f_c·Δr/c periodos; se toman
 * ADAPTIVE_SAMPLES_PER_PERIOD muestras por periodo, con un mínimo de 5 (el valor fijo) y número impar
 * (la central es f_c). Ronda 4B de la auditoría física, LOW-1: con 5 subfrecuencias fijas el nivel POR
 * BANDA llega a −3.2 dB de error cerca del arreglo y fuera de su mediatriz (8 kHz a 3 m); el LAeq de
 * banda ancha, ≤ 0.02 dB.
 */
export const adaptiveSubFrequencyCount = (fc: number, pathSpreadM: number, speedOfSound: number): number => {
    const periods = (THIRD_OCTAVE_RELATIVE_BANDWIDTH * fc * Math.max(0, pathSpreadM)) / speedOfSound;
    let n = Math.max(DEFAULT_SUBFREQUENCIES_PER_BAND, Math.ceil(ADAPTIVE_SAMPLES_PER_PERIOD * periods) + 1);
    if (n % 2 === 0) n++;
    return Math.min(ADAPTIVE_MAX_SUBFREQUENCIES, n);
};

/** Opciones de la suma por bandas. */
export interface BandSumOptions {
    /**
     * Subfrecuencias por banda: 5 por defecto (suficiente para el LAeq de banda ancha, ≤ 0.02 dB), un
     * número fijo, o 'adaptive' (adaptiveSubFrequencyCount) cuando se usan niveles POR BANDA cerca de
     * la agrupación.
     */
    subFrequencies?: number | 'adaptive';
}

/**
 * |p_b|² relativa (una caja en eje a 1 m = 1) de una agrupación en cada una de sus
 * bandas, promediada en potencia sobre las subfrecuencias de la banda.
 * mode 'program' → suma COMPLEJA de las cajas (interferencia real dentro de la agrupación).
 * mode 'peak'    → techo coherente: amplitudes sumadas en fase (cota superior).
 */
export const sourceBandPowerAtPoint = (
    source: SystemSource,
    point: { x: number; y: number; z: number },
    env: SplEnv,
    mode: 'peak' | 'program' = 'program',
    options: BandSumOptions = {}
): number[] => {
    const subOpt = options.subFrequencies ?? DEFAULT_SUBFREQUENCIES_PER_BAND;
    const prep = subOpt === DEFAULT_SUBFREQUENCIES_PER_BAND ? prepareBands(source, env) : null;
    const tempK = env.temperature + 273.15;
    const pKPa = 101.325 * Math.pow(1 - 2.25577e-5 * env.altitude, 5.25588);
    const nB = source.bandCentresHz.length;
    const els = source.elements;
    const nE = els.length;
    const out: number[] = new Array(nB).fill(0);
    if (nE === 0) return out;
    // Geometría por elemento (independiente de la banda)
    const r = new Float64Array(nE), az = new Float64Array(nE), el = new Float64Array(nE), horiz = new Float64Array(nE);
    // Procesado por caja (ronda 5A): camino eléctrico equivalente c·τ_i (m), polaridad y ganancia.
    const extraPath = new Float64Array(nE), sign = new Float64Array(nE);
    for (let i = 0; i < nE; i++) {
        const e = els[i];
        extraPath[i] = ((e.delayMs || 0) / 1000) * env.speedOfSound;
        sign[i] = (e.polarity === -1 ? -1 : 1) * (e.gainDb ? Math.pow(10, e.gainDb / 20) : 1);
        const dx = point.x - e.position.x, dy = point.y - e.position.y, dz = point.z - e.position.z;
        horiz[i] = Math.sqrt(dx * dx + dy * dy);
        r[i] = Math.max(Math.sqrt(horiz[i] * horiz[i] + dz * dz), 0.1);
        // Misma convención que coupling.calculateAngles: θ_off = elevación + inclinación
        az[i] = Math.atan2(dx, dy) * (180 / Math.PI);
        el[i] = Math.atan2(dz, horiz[i]) * (180 / Math.PI) + e.tiltDeg;
    }
    // Término de público de las torres: el mismo (conservador, 50 %) que
    // calculateElementContribution y bandHeatmap, para que la suma coincida con el mapa.
    const crowd = source.kind === 'tower' && point.z < 2.0;
    const amp = new Float64Array(nE);
    // Dispersión de caminos para el modo adaptativo: distancia + camino eléctrico del retardo.
    let rMin = Infinity, rMax = -Infinity;
    for (let i = 0; i < nE; i++) {
        const re = r[i] + extraPath[i];
        if (re < rMin) rMin = re;
        if (re > rMax) rMax = re;
    }
    for (let b = 0; b < nB; b++) {
        const fc = source.bandCentresHz[b];
        let kb: number[], ab: number[];
        if (prep) {
            kb = prep.k[b]; ab = prep.airNp[b];
        } else {
            const n = subOpt === 'adaptive' ? adaptiveSubFrequencyCount(fc, rMax - rMin, env.speedOfSound) : Math.max(1, Math.floor(subOpt));
            const fs = thirdOctaveSubFrequencies(fc, n);
            kb = fs.map(f => (2 * Math.PI * f) / env.speedOfSound);
            ab = fs.map(f => attenuationCoefficient(pKPa, tempK, env.humidity, f) * Math.LN10 / 20);
        }
        const nS = kb.length;
        for (let i = 0; i < nE; i++) {
            const d = els[i].directivity;
            let a = d ? Math.pow(10, elementDirectivityDb(az[i], el[i], fc, d) / 20) : 1;
            if (crowd && els[i].position.z < 5 && horiz[i] > 10) {
                a *= Math.pow(10, -(calculateCrowdAttenuation(horiz[i] - 10, fc, 2.0) * 0.5) / 20);
            }
            amp[i] = (a / r[i]) * sign[i];
        }
        let p2 = 0;
        for (let j = 0; j < nS; j++) {
            let re = 0, im = 0;
            for (let i = 0; i < nE; i++) {
                const a = amp[i] * Math.exp(-ab[j] * r[i]);
                if (mode === 'peak') {
                    // Techo coherente: Σ|p_i| (la polaridad no cuenta).
                    re += Math.abs(a);
                } else {
                    const ph = kb[j] * (r[i] + extraPath[i]);
                    re += a * Math.cos(ph);
                    im -= a * Math.sin(ph);
                }
            }
            p2 += re * re + im * im;
        }
        out[b] = p2 / nS;
    }
    return out;
};

/**
 * Ponderación frecuencial de un nivel de banda ancha: 'Z' = plana (sin ponderar),
 * 'A' = IEC 61672-1:2013 (thirdOctave.aWeightingDb), aplicada banda a banda en su centro.
 * El objetivo del proyecto (`targetSPL`) es un LEQ ponderado A (etiqueta de la UI), así que
 * todo lo que se compara con él debe calcularse con 'A' (ronda 4, corrección 4).
 */
export type FrequencyWeighting = 'Z' | 'A';

const weightCache = new Map<number, number>();
const bandWeightLinear = (fc: number, weighting: FrequencyWeighting): number => {
    if (weighting === 'Z') return 1;
    let w = weightCache.get(fc);
    if (w === undefined) {
        w = Math.pow(10, aWeightingDb(fc) / 10);
        weightCache.set(fc, w);
    }
    return w;
};

/**
 * Nivel de UNA agrupación en un punto (dB SPL referido al pico de catálogo):
 * L_1m + G + 10·log10((1/N_b)·Σ_b W_b·|p_b|²) con la suma por bandas de sourceBandPowerAtPoint
 * y W_b = 10^(A(f_b)/10) si weighting = 'A' (1 si 'Z').
 * mode 'program' → suma compleja caja a caja (predicción).
 * mode 'peak'    → techo coherente (cota superior).
 */
export const sourceLevelAtPoint = (
    source: SystemSource,
    point: { x: number; y: number; z: number },
    env: SplEnv,
    mode: 'peak' | 'program',
    weighting: FrequencyWeighting = 'Z',
    options: BandSumOptions = {}
): number => {
    const bands = sourceBandPowerAtPoint(source, point, env, mode, options);
    if (bands.length === 0) return -Infinity;
    let sum = 0;
    for (let b = 0; b < bands.length; b++) sum += bands[b] * bandWeightLinear(source.bandCentresHz[b], weighting);
    const mean = sum / bands.length;
    return source.nominalSPL + source.gainDb + 10 * Math.log10(Math.max(mean, 1e-30));
};

/**
 * SUMA DEL SISTEMA en un punto: energía de TODAS las fuentes.
 * Esta es la única función que contempla PA + subs + torres + fills juntos.
 */
export const systemLevelAtPoint = (
    sources: SystemSource[],
    point: { x: number; y: number; z: number },
    env: SplEnv,
    mode: 'peak' | 'program' = 'program',
    weighting: FrequencyWeighting = 'Z',
    options: BandSumOptions = {}
): number => {
    if (sources.length === 0) return -Infinity;
    let power = 0;
    for (const s of sources) {
        power += Math.pow(10, sourceLevelAtPoint(s, point, env, mode, weighting, options) / 10);
    }
    return 10 * Math.log10(power);
};

export interface SystemStats {
    min: number;
    max: number;
    /** Promedio ENERGÉTICO (no media aritmética de dB) — C4. */
    avg: number;
    /** % de puntos que alcanzan (target − 6 dB). */
    coverage6dB: number;
    sampleCount: number;
}

/**
 * Estadísticas espaciales del sistema sobre una malla de puntos de audiencia.
 * El promedio es energético: 10·log10(mean(10^(L/10))). Antes el heatmap
 * promediaba dB aritméticamente (−3.8 a −12 dB de sesgo, ver C4).
 */
export const systemStats = (
    sources: SystemSource[],
    points: Array<{ x: number; y: number; z: number }>,
    env: SplEnv,
    targetSPL: number,
    mode: 'peak' | 'program' = 'program',
    options: { weighting?: FrequencyWeighting; offsetDb?: number } = {}
): SystemStats => {
    if (points.length === 0) return { min: -Infinity, max: -Infinity, avg: -Infinity, coverage6dB: 0, sampleCount: 0 };
    const weighting = options.weighting ?? 'Z';
    // offsetDb permite pasar de pico a LEQ (−factor de cresta) antes de comparar con el objetivo.
    const offset = options.offsetDb ?? 0;
    let min = Infinity, max = -Infinity, power = 0, covered = 0;
    for (const p of points) {
        const l = systemLevelAtPoint(sources, p, env, mode, weighting) + offset;
        min = Math.min(min, l);
        max = Math.max(max, l);
        power += Math.pow(10, l / 10);
        if (l >= targetSPL - 6) covered++;
    }
    return {
        min,
        max,
        avg: 10 * Math.log10(power / points.length),
        coverage6dB: (covered / points.length) * 100,
        sampleCount: points.length
    };
};

/**
 * Área de cobertura del mapa por bandas (la de calculateBeamformingAnalysis): profundidad de
 * 5 m a 1.5·max(objetivo, FOH); ancho max(3·escenario, 40 m), o el diámetro completo en
 * arena 360°. Fuente única para el mapa y para las métricas del análisis unificado.
 */
export const coverageAreaExtents = (
    state: Pick<AppState, 'targetDistance' | 'fohDistance' | 'stageLayout' | 'stageWidth'>
): { depthMin: number; depthMax: number; halfWidth: number } => {
    const depthMax = Math.max(state.targetDistance, state.fohDistance) * 1.5;
    const width = state.stageLayout === 'arena_360' ? depthMax * 2 : Math.max(state.stageWidth * 3, 40);
    return { depthMin: 5, depthMax, halfWidth: width / 2 };
};

/** Malla n × n sobre el área del mapa (coverageAreaExtents) a la altura de oído (m). */
export const buildCoverageAreaGrid = (
    state: Pick<AppState, 'targetDistance' | 'fohDistance' | 'stageLayout' | 'stageWidth'>,
    n = 25,
    listenerHeight = 1.7
): Array<{ x: number; y: number; z: number }> => {
    const { depthMin, depthMax, halfWidth } = coverageAreaExtents(state);
    const m = Math.max(2, Math.floor(n));
    const pts: Array<{ x: number; y: number; z: number }> = [];
    for (let iy = 0; iy < m; iy++) {
        const y = depthMin + (iy * (depthMax - depthMin)) / (m - 1);
        for (let ix = 0; ix < m; ix++) {
            pts.push({ x: -halfWidth + (ix * 2 * halfWidth) / (m - 1), y, z: listenerHeight });
        }
    }
    return pts;
};

/**
 * Malla rectangular de puntos de audiencia a la altura de oído.
 */
export const buildAudienceGrid = (
    state: AppState,
    resolution = 3,
    listenerHeight = 1.7
): Array<{ x: number; y: number; z: number }> => {
    const depth = Math.max(state.targetDistance, 10);
    const halfWidth = Math.max(state.stageWidth * 1.5, 15);
    const pts: Array<{ x: number; y: number; z: number }> = [];
    for (let y = 3; y <= depth; y += resolution) {
        for (let x = -halfWidth; x <= halfWidth; x += resolution) {
            pts.push({ x, y, z: listenerHeight });
        }
    }
    return pts;
};

/**
 * Headroom LEQ del sistema (D1): capacidad pico − factor de cresta − target.
 * `peakCapability` = nivel pico en el punto objetivo; `targetLeq` = objetivo
 * sostenido del usuario. Antes se comparaba capacidad pico contra LEQ sin
 * restar el factor de cresta (headroom optimista ~12 dB).
 */
export const systemHeadroomLeq = (
    peakCapability: number,
    targetLeq: number,
    crestFactorDb: number = DEFAULT_CREST_FACTOR_DB
): number => (peakCapability - crestFactorDb) - targetLeq;
