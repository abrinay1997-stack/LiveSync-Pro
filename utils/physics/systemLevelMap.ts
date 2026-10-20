/**
 * SYSTEMLEVELMAP.TS — Nivel del sistema en un plano de audiencia para el mapa 3D
 * (auditoría física 2026-10, MED heatmapEngine.ts:28-99; ronda 4B, MED-2).
 *
 * Antes de la ronda 3B, utils/heatmapEngine.ts pintaba el mapa del visor 3D con pesos
 * inventados (PA = 70 + 20·log10 N, subs = 115 + 18·log10 N, torres = 126 + 20·log10 N…).
 * Hasta la ronda 4B, PA y torres se sumaban en ENERGÍA a 2 kHz SIN PONDERAR y solo los subs y
 * fills iban por bandas con ponderación A: tres bases en un mismo mapa. Con objetivo 120 dB(A)
 * la cobertura (LAeq ≥ objetivo − 6) salía 50.2 % en el panel, 34.1 % en el mapa 3D y 91.3 % en
 * el PDF (mapa de 1 kHz por banda).
 *
 * Ahora TODAS las agrupaciones (PA, subs, torres, fills) usan la base del panel
 * (systemLevelMetrics.ts) y del objetivo: LAeq = splEngine.systemLevelAtPoint(…, 'program', 'A')
 * − factor de cresta (suma compleja caja a caja por bandas de 1/3 oct, directividad del
 * elemento, aire ISO 9613-1, ponderación A de IEC 61672-1, energía entre agrupaciones).
 *
 * Coste: la suma por bandas cuesta ~0.4 ms por punto en el proyecto de referencia, 6–7 s para
 * las 16 384 celdas de la textura de 128 × 128. Se calcula EXACTA en una malla gruesa de
 * SYSTEM_MAP_CORRECTION_NODES × SYSTEM_MAP_CORRECTION_NODES nodos (que caen sobre celdas de la
 * malla fina) y se interpola como CORRECCIÓN sobre una forma fina barata de cada agrupación:
 *
 *   S_g(p) = L_1m + G + 10·log10 Σ_i D_i(f₀)²·10^(−α(f₀)·r_i/10)/r_i²     (energía a f₀ = 2 kHz)
 *   Δ_g    = L_g,bandas(nodo) − S_g(nodo)                                  (en los nodos)
 *   L_g(p) = S_g(p) + bilineal(Δ_g)(p);   LAeq(p) = 10·log10 Σ_g 10^(L_g/10) − C
 *
 * La forma S_g conserva la divergencia 1/r² y el lóbulo de cada caja (los cambios rápidos cerca de
 * las fuentes); Δ_g, que varía despacio, aporta el espectro, la ponderación A y la coherencia
 * dentro de la agrupación. En los nodos el resultado es exacto. El error medido frente a la suma
 * exacta en las 16 384 celdas y el tiempo están en RONDA4B_CORRECCIONES_AUDITORIA.md (MED-2).
 *
 * Límites (estimación, se declara en la UI): los del motor de splEngine (espectro rosa ideal,
 * cresta fija, subs como monopolos con la geometría y el procesado del arreglo configurado —ronda
 * 5A—, sin reflexión de suelo de las cajas elevadas, hangs multizona mirando a +y) más el error de
 * interpolación (la forma fina de los subs es energética: el patrón cardioide/end-fire llega por
 * la corrección interpolada, que varía despacio en LF).
 */

import type { AppState } from '../../types';
import { attenuationCoefficient } from './atmospheric';
import { calculatePhysics } from './helpers';
import { calculateOccupancyCorrection } from './acoustics';
import { calculateCrowdAttenuation } from './coupling';
import { elementDirectivityDb } from './elementDirectivity';
import { buildSystemSources, sourceLevelAtPoint, systemLevelAtPoint, SplEnv, SystemSource, DEFAULT_CREST_FACTOR_DB } from './splEngine';
import { TOWER_TRIM_REFERENCE_FREQUENCY_HZ } from './alignment';

/** Frecuencia de la forma fina S_g (directividad y aire, Hz): la del trim de torres. */
export const SYSTEM_MAP_TOP_FREQUENCY_HZ = TOWER_TRIM_REFERENCE_FREQUENCY_HZ;

/** Nodos por lado de la malla gruesa donde se evalúa la suma por bandas exacta. */
export const SYSTEM_MAP_CORRECTION_NODES = 25;

/** Altura del plano de audiencia (m). */
export const SYSTEM_MAP_EAR_HEIGHT_M = 1.7;

/**
 * Entorno de la suma del sistema, igual que systemEngine: velocidad del sonido de
 * calculatePhysics (altitud convertida de pies si hace falta) y T/HR corregidas por
 * ocupación (calculateOccupancyCorrection).
 */
export const systemMapEnv = (state: AppState): SplEnv => {
    const altM = state.altitudeUnit === 'ft' ? state.altitude * 0.3048 : state.altitude;
    const physics = calculatePhysics(state.temperature, state.humidity, altM, state.windSpeed, state.windDirection);
    const occ = calculateOccupancyCorrection(state.temperature, state.humidity, state.venueOccupancy || 0, state.venueType, 0);
    return {
        temperature: occ.correctedTemperature,
        humidity: occ.correctedHumidity,
        altitude: altM,
        speedOfSound: physics.speedOfSound
    };
};

/**
 * Evaluador EXACTO del nivel de PROGRAMA del sistema (dB(A), pico de catálogo, sin restar la
 * cresta) en un punto: splEngine.systemLevelAtPoint(…, 'program', 'A'), la misma función que el
 * panel y el punto objetivo. Precalcula las fuentes una sola vez.
 */
export const createSystemLevelEvaluator = (state: AppState, env: SplEnv = systemMapEnv(state)) => {
    const sources = buildSystemSources(state, env.speedOfSound);
    return (p: { x: number; y: number; z: number }): number => systemLevelAtPoint(sources, p, env, 'program', 'A');
};

/**
 * Forma fina barata de una agrupación (dB, misma referencia que sourceLevelAtPoint): energía caja
 * a caja con la directividad del elemento y el aire a f₀, el término de público de las torres a f₀
 * y la distancia limitada a 0.1 m como en splEngine.
 */
const createShapeEvaluator = (source: SystemSource, env: SplEnv, f0: number) => {
    const pKPa = 101.325 * Math.pow(1 - 2.25577e-5 * env.altitude, 5.25588); // la de splEngine
    const alpha = attenuationCoefficient(pKPa, env.temperature + 273.15, env.humidity, f0);
    const base = source.nominalSPL + source.gainDb;
    const els = source.elements;
    const crowd = source.kind === 'tower';
    return (p: { x: number; y: number; z: number }): number => {
        let power = 0;
        for (let i = 0; i < els.length; i++) {
            const e = els[i];
            const dx = p.x - e.position.x, dy = p.y - e.position.y, dz = p.z - e.position.z;
            const horiz = Math.sqrt(dx * dx + dy * dy);
            const r = Math.max(Math.sqrt(horiz * horiz + dz * dz), 0.1);
            let db = -alpha * r;
            if (e.directivity) {
                db += elementDirectivityDb(Math.atan2(dx, dy) * (180 / Math.PI), Math.atan2(dz, horiz) * (180 / Math.PI) + e.tiltDeg, f0, e.directivity);
            }
            if (crowd && p.z < 2.0 && e.position.z < 5 && horiz > 10) {
                db -= calculateCrowdAttenuation(horiz - 10, f0, 2.0) * 0.5;
            }
            power += Math.pow(10, db / 10) / (r * r);
        }
        return base + 10 * Math.log10(Math.max(power, 1e-30));
    };
};

export interface SystemLeqGrid {
    /** Celdas por lado. */
    resolution: number;
    /** Lado del cuadrado (m), centrado en (0, 0); fila py ↔ y = py·(L/res) − L/2, columna px ↔ x. */
    worldSizeM: number;
    /** LEQ estimado por celda (dB(A)), fila mayor: índice py·res + px. */
    leq: Float32Array;
    /** Objetivo LEQ del proyecto (dB(A)). */
    targetLeq: number;
    crestFactorDb: number;
    /** Frecuencia de la forma fina S_g (Hz); el nivel es de banda ancha ponderado A. */
    frequencyHz: number;
    /** Nodos por lado de la malla gruesa con la suma por bandas exacta. */
    correctionNodes: number;
    /**
     * Trim global de operación ya aplicado a `leq` (dB, ≤ 0): min(0, objetivo − LAeq a plena
     * potencia en el punto objetivo), el mismo que el panel (systemLevelMetrics, MED-1). 0 si se
     * pidió el mapa a plena potencia o si el sistema no alcanza el objetivo.
     */
    operatingOffsetDb: number;
    /** LAeq a plena potencia en el punto objetivo (0, targetDistance, 1.7 m), dB(A). */
    capacityAtTargetDbA: number;
}

/** Índices de la malla fina que hacen de nodos (incluyen 0 y res − 1). */
export const systemMapNodeIndices = (resolution: number, nodes: number = SYSTEM_MAP_CORRECTION_NODES): number[] => {
    const n = Math.max(2, Math.min(resolution, Math.floor(nodes)));
    const idx: number[] = [];
    for (let k = 0; k < n; k++) idx.push(Math.round((k * (resolution - 1)) / (n - 1)));
    return idx;
};

/**
 * LAeq estimado del sistema EN OPERACIÓN (por defecto; `operating: false` = plena potencia) en una
 * malla cuadrada a la altura de oído (mapa del visor 3D). Convención del visor: columna → x
 * (ancho), fila → y del motor (profundidad, + hacia el público).
 * Ver el encabezado: suma por bandas exacta en los nodos e interpolación de la corrección.
 */
export const computeSystemLeqGrid = (
    state: AppState,
    resolution = 128,
    worldSizeM = 120,
    options: { correctionNodes?: number; operating?: boolean } = {}
): SystemLeqGrid => {
    const env = systemMapEnv(state);
    const crest = DEFAULT_CREST_FACTOR_DB;
    const f0 = SYSTEM_MAP_TOP_FREQUENCY_HZ;
    const sources = buildSystemSources(state, env.speedOfSound).filter(s => s.elements.length > 0);
    const shapes = sources.map(s => createShapeEvaluator(s, env, f0));
    const step = worldSizeM / resolution;
    const coord = (i: number) => i * step - worldSizeM / 2;
    const leq = new Float32Array(resolution * resolution);

    // Operación (ronda 4B, MED-1/MED-2): el color compara con el objetivo el LAeq con el sistema
    // ajustado para dar el objetivo en el punto objetivo, como la cobertura del panel. Sin esto, un
    // sistema con 12 dB de headroom pintaba de rojo ("demasiado alto") casi todo el mapa.
    const capacityAtTarget = sources.length > 0
        ? systemLevelAtPoint(sources, { x: 0, y: state.targetDistance, z: SYSTEM_MAP_EAR_HEIGHT_M }, env, 'program', 'A') - crest
        : -Infinity;
    const drive = (options.operating ?? true) && Number.isFinite(capacityAtTarget) ? Math.min(0, state.targetSPL - capacityAtTarget) : 0;

    // Malla gruesa: nodos sobre celdas de la malla fina; segmento y peso de cada índice fino.
    const nodeIdx = systemMapNodeIndices(resolution, options.correctionNodes ?? SYSTEM_MAP_CORRECTION_NODES);
    const nN = nodeIdx.length;
    const segK = new Int32Array(resolution);
    const segT = new Float64Array(resolution);
    for (let k = 0, i = 0; i < resolution; i++) {
        while (k < nN - 2 && i > nodeIdx[k + 1]) k++;
        segK[i] = k;
        segT[i] = (i - nodeIdx[k]) / (nodeIdx[k + 1] - nodeIdx[k]);
    }
    // Δ_g en los nodos = suma por bandas exacta − forma fina
    const delta = sources.map(() => new Float64Array(nN * nN));
    for (let ky = 0; ky < nN; ky++) {
        for (let kx = 0; kx < nN; kx++) {
            const p = { x: coord(nodeIdx[kx]), y: coord(nodeIdx[ky]), z: SYSTEM_MAP_EAR_HEIGHT_M };
            for (let g = 0; g < sources.length; g++) {
                delta[g][ky * nN + kx] = sourceLevelAtPoint(sources[g], p, env, 'program', 'A') - shapes[g](p);
            }
        }
    }

    for (let py = 0; py < resolution; py++) {
        const ky = segK[py], ty = segT[py];
        for (let px = 0; px < resolution; px++) {
            const kx = segK[px], tx = segT[px];
            const p = { x: coord(px), y: coord(py), z: SYSTEM_MAP_EAR_HEIGHT_M };
            let power = 0;
            for (let g = 0; g < sources.length; g++) {
                const d = delta[g];
                const i00 = ky * nN + kx;
                const corr = (1 - ty) * ((1 - tx) * d[i00] + tx * d[i00 + 1])
                    + ty * ((1 - tx) * d[i00 + nN] + tx * d[i00 + nN + 1]);
                power += Math.pow(10, (shapes[g](p) + corr) / 10);
            }
            leq[py * resolution + px] = power > 0 ? 10 * Math.log10(power) - crest + drive : -Infinity;
        }
    }
    return {
        resolution, worldSizeM, leq, targetLeq: state.targetSPL, crestFactorDb: crest, frequencyHz: f0,
        correctionNodes: nN, operatingOffsetDb: drive, capacityAtTargetDbA: capacityAtTarget
    };
};

/**
 * Color RGBA de una celda según su LEQ respecto al objetivo T (dB):
 * ≥ T+6 rojo · [T+3, T+6) naranja · [T, T+3) amarillo · [T−6, T) verde (dentro del
 * criterio de cobertura −6 dB) · [T−12, T−6) cian · [T−24, T−12) azul · resto transparente.
 */
export const leqCoverageColor = (leq: number, target: number): [number, number, number, number] => {
    if (!Number.isFinite(leq)) return [30, 41, 59, 0];
    const d = leq - target;
    if (d >= 6) return [239, 68, 68, 180];
    if (d >= 3) return [249, 115, 22, 160];
    if (d >= 0) return [234, 179, 8, 150];
    if (d >= -6) return [34, 197, 94, 130];
    if (d >= -12) return [6, 182, 212, 90];
    if (d >= -24) return [59, 130, 246, 50];
    return [30, 41, 59, 0];
};
