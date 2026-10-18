/**
 * SPL ENGINE — LA ÚNICA SUMA DEL SISTEMA (Fase 2 del plan de corrección)
 *
 * Resuelve los hallazgos §7 (ruteo de sumas) y C3/C4 de la auditoría:
 * antes ningún número principal sumaba PA + subs + torres + fills juntos, se
 * promediaba en dB aritmético, y convivían dos convenciones de ganancia de
 * array. Este módulo centraliza:
 *
 *  1. Ganancia de array única (F2.2): coherente (+6 dB/dup, techo teórico) y
 *     de programa (+3 dB/dup, suma de energía real broadband).
 *  2. Suma de energía de TODAS las fuentes en un punto (nunca media de dB).
 *  3. Estadísticas espaciales con promedio ENERGÉTICO (no aritmético de dB).
 *  4. Distinción pico vs LEQ vía factor de cresta (D1: default 12 dB).
 *
 * Convención de ejes (unificada, F1.7a): {x: ancho, y: profundidad (0 = línea
 * de escenario, + hacia público), z: altura}.
 */

import { AppState, SpeakerModel } from '../../types';
import { findSpeakerModel } from '../../constants';
import { toMeters } from './units';
import { attenuationCoefficient, stageWindVector } from './atmospheric';
import { getLayoutMultiplier } from './helpers';
import { calculateTowerDelayMs } from './delays';

// ============================================================================
// GANANCIA DE ARRAY — FUENTE ÚNICA (F2.2)
// ============================================================================

/** Techo coherente: N cajas en fase perfecta en eje → +6 dB por duplicación. */
export const arrayGainCoherent = (boxCount: number): number =>
    boxCount > 0 ? 20 * Math.log10(boxCount) : 0;

/** Suma de energía (broadband, fuentes no correlacionadas) → +3 dB por duplicación. */
export const arrayGainProgram = (boxCount: number): number =>
    boxCount > 0 ? 10 * Math.log10(boxCount) : 0;

// ============================================================================
// FACTOR DE CRESTA (D1)
// ============================================================================

/** Factor de cresta por defecto (dB) para material musical comprimido. */
export const DEFAULT_CREST_FACTOR_DB = 12;

// ============================================================================
// FUENTES DEL SISTEMA
// ============================================================================

export type SystemSourceKind = 'pa' | 'sub' | 'tower' | 'frontfill' | 'outfill';

export interface SystemSource {
    id: string;
    kind: SystemSourceKind;
    position: { x: number; y: number; z: number };
    /** SPL @1m de UNA caja (de datasheet, pico). */
    nominalSPL: number;
    /** Cajas acopladas en esta agrupación (para la ganancia de array). */
    boxCount: number;
    /** Delay electrónico aplicado (ms). */
    delayMs: number;
    /** Trim de ganancia (dB). */
    gainDb: number;
}

export interface SplEnv {
    temperature: number; // °C (ya corregida por ocupación si aplica — C1)
    humidity: number;    // % HR
    altitude: number;    // m
    speedOfSound: number;
    /** Banda representativa para la pérdida de aire broadband (Hz). */
    airRefFreq?: number;
}

// Resolvedor único (constants.findSpeakerModel). El genérico solo se usa si el
// modelo no existe, y en ese caso collectSpeakerModelWarnings lo avisa.
const findModel = (name: string, fallbackSPL: number): SpeakerModel => {
    const m = findSpeakerModel(name)?.model;
    return m || ({ name: 'Unknown', category: 'top', type: 'point_source_single', spl: fallbackSPL, weight: 40, verticalDispersion: 10 } as SpeakerModel);
};

/**
 * Construye TODAS las fuentes del sistema desde el AppState:
 * PA (L/R, mono o multi-zona), subs, torres (× posiciones) y fills.
 * Cada agrupación es UNA fuente con su nivel acoplado; la suma entre
 * agrupaciones es energética (no están correlacionadas broadband).
 */
export const buildSystemSources = (state: AppState, speedOfSound: number): SystemSource[] => {
    const sources: SystemSource[] = [];
    const paModel = findModel(state.paModel, 140);
    const paZ = state.paHeight;
    const halfW = state.stageWidth / 2;

    // --- PA MAIN ---
    if (state.paBoxCount > 0) {
        if (state.stageLayout === 'proscenium') {
            if (state.mainPASetup === 'stereo') {
                sources.push(makePA('pa-L', -halfW, paZ, paModel, state.paBoxCount));
                sources.push(makePA('pa-R', halfW, paZ, paModel, state.paBoxCount));
            } else {
                sources.push(makePA('pa-C', 0, paZ, paModel, state.paBoxCount));
            }
        } else {
            // Multi-zona: N arrays repartidos (aprox. simétrica alrededor del centro)
            const n = getLayoutMultiplier(state.stageLayout);
            for (let i = 0; i < n; i++) {
                const x = n === 1 ? 0 : (i - (n - 1) / 2) * (state.stageWidth || 12);
                sources.push(makePA(`pa-z${i}`, x, paZ, paModel, state.paBoxCount));
            }
        }
    }

    // --- SUBS (una agrupación acoplada, en el suelo, al frente del escenario) ---
    if (state.subBoxCount > 0) {
        const subModel = findModel(state.subModel, 135);
        sources.push({
            id: 'subs',
            kind: 'sub',
            position: { x: 0, y: state.subDistance || 0, z: 0 },
            nominalSPL: subModel.spl,
            boxCount: state.subBoxCount,
            delayMs: 0,
            gainDb: 0
        });
    }

    // --- TORRES DE DELAY (una fuente por posición física) ---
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
            sources.push({
                id: `tower-${ti}-${i}`,
                kind: 'tower',
                position: { x, y: distM, z: t.height || 0 },
                nominalSPL: towerModel.spl,
                boxCount: t.boxCount,
                delayMs,
                gainDb: t.level || 0
            });
        }
    });

    // --- FRONT FILL ---
    if (state.frontFill?.enabled && state.frontFill.count > 0) {
        const ffModel = findModel(state.frontFill.model, 130);
        sources.push({
            id: 'frontfill',
            kind: 'frontfill',
            position: { x: 0, y: 1, z: 0.5 },
            nominalSPL: ffModel.spl,
            boxCount: state.frontFill.count,
            delayMs: 0,
            gainDb: 0
        });
    }

    // --- OUT FILL (L/R) ---
    if (state.outFill?.enabled && state.outFill.count > 0) {
        const ofModel = findModel(state.outFill.model, 138);
        const xOff = halfW + 2;
        sources.push(makeFill('outfill-L', -xOff, paZ * 0.8, ofModel, state.outFill.count));
        sources.push(makeFill('outfill-R', xOff, paZ * 0.8, ofModel, state.outFill.count));
    }

    return sources;
};

const makePA = (id: string, x: number, z: number, model: SpeakerModel, boxCount: number): SystemSource => ({
    id, kind: 'pa', position: { x, y: 0, z }, nominalSPL: model.spl, boxCount, delayMs: 0, gainDb: 0
});

const makeFill = (id: string, x: number, z: number, model: SpeakerModel, count: number): SystemSource => ({
    id, kind: 'outfill', position: { x, y: 0, z }, nominalSPL: model.spl, boxCount: count, delayMs: 0, gainDb: 0
});

// ============================================================================
// NIVEL EN UN PUNTO Y ESTADÍSTICAS
// ============================================================================

const dist3D = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number =>
    Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

/**
 * Nivel de UNA fuente en un punto (dB @ punto): nivel acoplado − distancia − aire.
 * mode 'peak'    → ganancia de array coherente (techo).
 * mode 'program' → ganancia de energía (nivel de programa broadband).
 */
export const sourceLevelAtPoint = (
    source: SystemSource,
    point: { x: number; y: number; z: number },
    env: SplEnv,
    mode: 'peak' | 'program'
): number => {
    const gain = mode === 'peak' ? arrayGainCoherent(source.boxCount) : arrayGainProgram(source.boxCount);
    const d = Math.max(dist3D(source.position, point), 1);
    const distanceLoss = 20 * Math.log10(d);

    const tempK = env.temperature + 273.15;
    const pressureKPa = 101.325 * Math.pow(1 - 2.25577e-5 * env.altitude, 5.25588);
    const airLoss = attenuationCoefficient(pressureKPa, tempK, env.humidity, env.airRefFreq || 2000) * d;

    return source.nominalSPL + gain + source.gainDb - distanceLoss - airLoss;
};

/**
 * SUMA DEL SISTEMA en un punto: energía de TODAS las fuentes.
 * Esta es la única función que contempla PA + subs + torres + fills juntos.
 */
export const systemLevelAtPoint = (
    sources: SystemSource[],
    point: { x: number; y: number; z: number },
    env: SplEnv,
    mode: 'peak' | 'program' = 'program'
): number => {
    if (sources.length === 0) return -Infinity;
    let power = 0;
    for (const s of sources) {
        power += Math.pow(10, sourceLevelAtPoint(s, point, env, mode) / 10);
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
    mode: 'peak' | 'program' = 'program'
): SystemStats => {
    if (points.length === 0) return { min: -Infinity, max: -Infinity, avg: -Infinity, coverage6dB: 0, sampleCount: 0 };
    let min = Infinity, max = -Infinity, power = 0, covered = 0;
    for (const p of points) {
        const l = systemLevelAtPoint(sources, p, env, mode);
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
