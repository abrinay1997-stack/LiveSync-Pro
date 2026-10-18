/**
 * SYSTEMLEVELMAP.TS — Nivel del sistema en un plano de audiencia para el mapa 3D
 * (auditoría física 2026-10, MED heatmapEngine.ts:28-99).
 *
 * Antes, utils/heatmapEngine.ts pintaba el mapa del visor 3D con pesos inventados
 * (PA = 70 + 20·log10 N, subs = 115 + 18·log10 N, torres = 126 + 20·log10 N,
 * front fill = 105 dB fijos, outfill = PA − 6) y atenuaciones a ojo (−20 dB detrás
 * del escenario, −12 en los laterales, −15 detrás de subs cardioides). El PA quedaba
 * ~40 dB por debajo de las torres y el mapa "relativo" solo mostraba subs y torres;
 * además tomaba la distancia de las torres sin convertir pies.
 *
 * Ahora el nivel en cada punto sale de las MISMAS funciones del motor:
 *  - PA y torres: cajas de arrayElements.buildArrayElements (geometría de cadena,
 *    inclinación, directividad del elemento de elementDirectivity.ts, delay y
 *    ganancia configurada) sumadas en ENERGÍA, con 1/r, aire ISO 9613-1 y el término
 *    de público de coupling.calculateElementContribution, a la frecuencia
 *    representativa de 2 kHz (la del trim de torres y del modo 'program'). Es la
 *    misma suma que coupling.elementsEnergyLevelAtPoint, con α precalculado.
 *  - Subs y fills: splEngine.buildSystemSources + sourceLevelAtPoint('program', 'A'):
 *    suma compleja caja a caja por bandas de 1/3 oct (ronda 4) con PONDERACIÓN A
 *    (IEC 61672-1), porque el color compara con el objetivo del proyecto, un LEQ en
 *    dB(A). Sin ponderar, los 12 subs coherentes (136 dB de pico plano a 30 m)
 *    pintaban todo el mapa por encima del objetivo (ronda 4, corrección 4).
 *  - Nivel LEQ = nivel de programa (pico de catálogo) − factor de cresta
 *    (DEFAULT_CREST_FACTOR_DB = 12 dB), la misma conversión que
 *    calculateAcousticAnalysis usa para el LEQ entregado en el punto objetivo.
 *
 * Límites (estimación, se declara en la UI): subs y fills omnidireccionales (el
 * cardioide/end-fire no está en splEngine; pendiente de integrar el motor de subs
 * cuando se corrijan sus MED); directividad de las cajas evaluada a 2 kHz para un
 * nivel de banda ancha; layouts multizona con la geometría simplificada del motor
 * (un hang en x = 0 en buildArrayElements); sin reflexión de suelo.
 */

import type { AppState, ArrayElement } from '../../types';
import { findSpeakerModel } from '../../constants';
import { attenuationCoefficient } from './atmospheric';
import { calculatePhysics } from './helpers';
import { calculateOccupancyCorrection } from './acoustics';
import { calculateCrowdAttenuation } from './coupling';
import { buildArrayElements, GENERIC_PA_MODEL } from './arrayElements';
import { elementDirectivityDb, ElementDirectivityParams, FALLBACK_HORIZONTAL_CONTROL_HZ } from './elementDirectivity';
import { buildSystemSources, sourceLevelAtPoint, SplEnv, DEFAULT_CREST_FACTOR_DB } from './splEngine';
import { TOWER_TRIM_REFERENCE_FREQUENCY_HZ } from './alignment';

/** Frecuencia representativa de la directividad y el aire de las cajas (Hz): la del trim de torres. */
export const SYSTEM_MAP_TOP_FREQUENCY_HZ = TOWER_TRIM_REFERENCE_FREQUENCY_HZ;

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
 * Evaluador del nivel de PROGRAMA del sistema (dB SPL, pico de catálogo) en un punto.
 * Precalcula elementos, fuentes y α una sola vez; cada llamada suma en energía.
 */
export const createSystemLevelEvaluator = (
    state: AppState,
    env: SplEnv = systemMapEnv(state),
    frequency: number = SYSTEM_MAP_TOP_FREQUENCY_HZ
) => {
    const paModel = findSpeakerModel(state.paModel, { category: 'top' })?.model ?? GENERIC_PA_MODEL;
    const tops: ArrayElement[] = buildArrayElements(state, paModel, env.speedOfSound);
    const others = buildSystemSources(state, env.speedOfSound)
        .filter(s => s.kind === 'sub' || s.kind === 'frontfill' || s.kind === 'outfill');

    // Aire ISO 9613-1 a la frecuencia representativa, con la presión de
    // calculateAtmosphericLossAtFrequency (la que usa calculateElementContribution).
    const pKPa = 101.325 * Math.pow(1 - (0.0065 * env.altitude) / 288.15, 5.255);
    const alphaDbPerM = attenuationCoefficient(pKPa, env.temperature + 273.15, env.humidity, frequency);
    const amp2 = tops.map(e => Math.pow(10, (e.nominalSPL + e.gain) / 10));
    const dir: ElementDirectivityParams[] = tops.map(e => ({
        nominalVerticalDeg: e.verticalDispersion,
        nominalHorizontalDeg: e.horizontalDispersion,
        elementHeight: e.elementHeight ?? 0.3,
        horizontalControlHz: e.horizontalControlHz ?? FALLBACK_HORIZONTAL_CONTROL_HZ,
        speedOfSound: env.speedOfSound
    }));
    const crowdDensity = 2.0; // el valor por defecto de calculateElementContribution

    return (p: { x: number; y: number; z: number }): number => {
        let power = 0;
        for (let i = 0; i < tops.length; i++) {
            const e = tops[i];
            const dx = p.x - e.position.x, dy = p.y - e.position.y, dz = p.z - e.position.z;
            const horiz = Math.sqrt(dx * dx + dy * dy);
            const r = Math.sqrt(horiz * horiz + dz * dz);
            const az = Math.atan2(dx, dy) * (180 / Math.PI);
            const el = Math.atan2(dz, horiz) * (180 / Math.PI) + e.splayAngle;
            let db = elementDirectivityDb(az, el, frequency, dir[i]) - alphaDbPerM * r;
            if (p.z < 2.0 && e.delay > 0 && e.position.z < 5 && horiz > 10) {
                db -= calculateCrowdAttenuation(horiz - 10, frequency, crowdDensity) * 0.5;
            }
            const rr = Math.max(r, 0.1);
            power += amp2[i] * Math.pow(10, db / 10) / (rr * rr);
        }
        for (const s of others) power += Math.pow(10, sourceLevelAtPoint(s, p, env, 'program', 'A') / 10);
        return power > 0 ? 10 * Math.log10(power) : -Infinity;
    };
};

export interface SystemLeqGrid {
    /** Celdas por lado. */
    resolution: number;
    /** Lado del cuadrado (m), centrado en (0, 0); fila py ↔ y = py·(L/res) − L/2, columna px ↔ x. */
    worldSizeM: number;
    /** LEQ estimado por celda (dB), fila mayor: índice py·res + px. */
    leq: Float32Array;
    /** Objetivo LEQ del proyecto (dB). */
    targetLeq: number;
    crestFactorDb: number;
    frequencyHz: number;
}

/**
 * LEQ estimado del sistema en una malla cuadrada a la altura de oído (mapa del visor 3D).
 * Convención del visor: columna → x (ancho), fila → y del motor (profundidad, + hacia el público).
 */
export const computeSystemLeqGrid = (state: AppState, resolution = 128, worldSizeM = 120): SystemLeqGrid => {
    const env = systemMapEnv(state);
    const level = createSystemLevelEvaluator(state, env);
    const crest = DEFAULT_CREST_FACTOR_DB;
    const leq = new Float32Array(resolution * resolution);
    const step = worldSizeM / resolution;
    for (let py = 0; py < resolution; py++) {
        for (let px = 0; px < resolution; px++) {
            const p = { x: px * step - worldSizeM / 2, y: py * step - worldSizeM / 2, z: SYSTEM_MAP_EAR_HEIGHT_M };
            leq[py * resolution + px] = level(p) - crest;
        }
    }
    return { resolution, worldSizeM, leq, targetLeq: state.targetSPL, crestFactorDb: crest, frequencyHz: SYSTEM_MAP_TOP_FREQUENCY_HZ };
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
