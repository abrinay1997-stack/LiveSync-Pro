/**
 * BANDHEATMAP.TS — Mapa de cobertura por bandas de 1/3 de octava (auditoría
 * física 2026-10, HIGH coupling.ts:547, 810; index.ts:423).
 *
 * Antes: el mapa era la suma coherente, a UNA sola frecuencia, del SPL de PICO
 * de banda ancha de la hoja de datos de cada caja, y se comparaba con el
 * objetivo LEQ. Dos errores: (1) dominio — un nivel de pico de banda ancha
 * contra un LEQ (sin factor de cresta) y el total de banda ancha asignado a una
 * sola banda; (2) una frecuencia pura produce nulos y picos de interferencia que
 * oscilan 30 dB entre celdas vecinas y que no existen en una banda de programa.
 * Proyecto de referencia a 1 kHz: máx. 141 dB y 99.9 % de cobertura frente a
 * 105 dB LEQ.
 *
 * Ahora, para cada banda de 1/3 de octava centrada en f_c (IEC 61260-1):
 *  1. Suma COMPLEJA de todos los elementos (PA y torres, con su directividad,
 *     delay, ganancia, 1/r, aire ISO 9613-1 y público) en n ≥ 5 subfrecuencias
 *     f_j = f_c·2^((j + ½)/(3n) − 1/6), j = 0…n−1 (puntos medios de n tramos
 *     logarítmicos iguales de la banda; con n impar la central es f_c).
 *  2. Promedio en POTENCIA sobre las subfrecuencias: |p|²_banda = (1/n)·Σ_j |p(f_j)|².
 *     El espaciado logarítmico pondera igual cada fracción de octava (ruido rosa).
 *  3. Nivel de banda LEQ:
 *        L_banda = 10·log10(|p|²_banda) − C − 10·log10(N_b)
 *     · C = factor de cresta (12 dB, DEFAULT_CREST_FACTOR_DB): el SPL máximo de
 *       catálogo es de PICO, medido con ruido rosa de factor de cresta 4 (12 dB),
 *       la convención de L-Acoustics para su "Max SPL"; es también el valor del
 *       motor para música comprimida (D1). AES2 mide potencia con ruido rosa de
 *       6 dB de cresta y AES75 (M-Noise) con cresta creciente en frecuencia: con
 *       esos datos C cambia y debe ajustarse por modelo.
 *     · N_b = número de bandas de 1/3 de octava entre las que el ruido rosa del
 *       ensayo reparte su energía a partes iguales: 25 bandas de 63 Hz a 16 kHz
 *       (centros nominales de IEC 61260-1), el rango útil típico de un elemento
 *       de line array de rango completo. Cada banda lleva 1/N_b de la potencia.
 *  4. Para comparar con el objetivo LEQ de banda ancha L_obj, el objetivo de
 *     cada banda es el nivel (sin ponderar) que tendría en esa banda un programa
 *     rosa cuyo LAeq de banda ancha fuera L_obj. El objetivo del proyecto está en
 *     dB(A) (ronda 4B de la auditoría, MED-2): con las N_b bandas iguales a L_b,
 *        L_obj = 10·log10 Σ_b 10^((L_b + A_b)/10)  →  L_b = L_obj − 10·log10 Σ_b 10^(A_b/10)
 *     (A_b = ponderación A de IEC 61672-1 en el centro de la banda). Para el espectro
 *     de 63 Hz–16 kHz: 10·log10 Σ 10^(A_b/10) = 11.88 dB (antes 10·log10 25 = 13.98 dB,
 *     objetivo plano): el objetivo por banda sube 2.10 dB y el mapa de 1 kHz deja de
 *     ser 2 dB más optimista que el panel (LAeq de banda ancha). La cobertura es el %
 *     de puntos con L_banda ≥ objetivo_banda − 6.
 *
 * Coste: la geometría (distancia, ángulos, puertas de público) se calcula una
 * vez por punto y elemento para todas las bandas; la directividad una vez por
 * banda (el lóbulo P(x) de elementDirectivity ya es la envolvente de banda) y el
 * aire α(f_j) una vez por subfrecuencia para toda la rejilla. Solo la fase y la
 * amplitud con el aire se evalúan por subfrecuencia.
 *
 * Límites: espectro rosa ideal y C fijo; sin respuesta en frecuencia propia de
 * cada caja ni filtros de DSP; sin reflexión de suelo (como el mapa anterior).
 */

import type { ArrayElement, BeamformingGrid, BeamformingPoint, BeamformingPointResult, HeatmapData } from '../../types';
import { attenuationCoefficient } from './atmospheric';
import { calculateCrowdAttenuation } from './coupling';
import { elementDirectivityDb, ElementDirectivityParams, FALLBACK_HORIZONTAL_CONTROL_HZ } from './elementDirectivity';
import { DEFAULT_CREST_FACTOR_DB } from './splEngine';
import { thirdOctaveSubFrequencies, thirdOctaveBandCentres, aWeightingDb } from './thirdOctave';

/** Subfrecuencias por banda de 1/3 de octava (mínimo exigido por la auditoría: 5). */
export const HEATMAP_SUBFREQUENCIES_PER_BAND = 5;

/** Bandas de 1/3 de octava de 63 Hz a 16 kHz (IEC 61260-1): reparto del ruido rosa de ensayo. */
export const HEATMAP_SPECTRUM_BANDS = 25;

/** Centros exactos (base 2) de esas 25 bandas: 62.5 Hz … 16 kHz. */
export const HEATMAP_SPECTRUM_BAND_CENTRES_HZ: readonly number[] = thirdOctaveBandCentres(63, 16000);

/**
 * Ponderación A media del espectro rosa de ensayo (dB): 10·log10((1/N_b)·Σ_b 10^(A_b/10)) sobre
 * HEATMAP_SPECTRUM_BAND_CENTRES_HZ = −2.10 dB (IEC 61672-1:2013, Anexo E).
 */
export const HEATMAP_SPECTRUM_MEAN_A_WEIGHTING_DB = 10 * Math.log10(
    HEATMAP_SPECTRUM_BAND_CENTRES_HZ.reduce((s, f) => s + Math.pow(10, aWeightingDb(f) / 10), 0) / HEATMAP_SPECTRUM_BAND_CENTRES_HZ.length
);

/** Altura de oído del plano del mapa (m). */
const EAR_HEIGHT_M = 1.7;

/** Altura de caja por defecto (m), la de helpers.getElementHeight sin tipo. */
const DEFAULT_ELEMENT_HEIGHT_M = 0.3;

export interface BandHeatmapEnv {
    temperature: number; // °C
    humidity: number;    // % HR
    altitude: number;    // m
    speedOfSound: number; // m/s
}

export interface BandHeatmapOptions {
    /** Subfrecuencias por banda (por defecto 5). */
    subFrequencies?: number;
    /** Factor de cresta C (dB) del SPL de catálogo (por defecto 12). */
    crestFactorDb?: number;
    /** Bandas de 1/3 de octava del espectro rosa N_b (por defecto 25). */
    spectrumBands?: number;
    /** Densidad de público (personas/m²) para el término de público (por defecto 2, como calculateElementContribution). */
    crowdDensity?: number;
    /**
     * Ponderación del objetivo de banda ancha (por defecto 'A', la del objetivo del proyecto; 'Z' = el
     * objetivo plano anterior a la ronda 4B, L_obj − 10·log10 N_b).
     */
    targetWeighting?: 'A' | 'Z';
}

/** Subfrecuencias de la banda de 1/3 de octava centrada en fc (definición única en thirdOctave.ts). */
export { thirdOctaveSubFrequencies };

/** Objetivo por banda (dB) para un objetivo LEQ PLANO (Z) de banda ancha con espectro rosa en N_b bandas. */
export const bandTargetFromBroadband = (targetLeq: number, spectrumBands: number = HEATMAP_SPECTRUM_BANDS): number =>
    targetLeq - 10 * Math.log10(spectrumBands);

/**
 * Objetivo por banda (dB, nivel de banda sin ponderar) para un objetivo LAeq de banda ancha en dB(A)
 * con espectro rosa en N_b bandas: L_obj − 10·log10 N_b − (ponderación A media del espectro).
 * Con las 25 bandas de 63 Hz–16 kHz = L_obj − 10·log10 Σ_b 10^(A_b/10) = L_obj − 11.88 dB
 * (ronda 4B, MED-2). Identidad: un programa rosa con ese nivel en cada banda da LAeq = L_obj.
 */
export const bandTargetFromBroadbandA = (targetLeqA: number, spectrumBands: number = HEATMAP_SPECTRUM_BANDS): number =>
    targetLeqA - 10 * Math.log10(spectrumBands) - HEATMAP_SPECTRUM_MEAN_A_WEIGHTING_DB;

/** Presión atmosférica (kPa) a la altitud, la misma fórmula que calculateAtmosphericLossAtFrequency. */
const pressureAtAltitudeKPa = (altitude: number): number =>
    101.325 * Math.pow(1 - (0.0065 * altitude) / 288.15, 5.255);

/**
 * Mapas de cobertura por banda de 1/3 de octava (uno por cada centro de `bandCentresHz`).
 * Plano horizontal a 1.7 m; grid.zMin/zMax = profundidad, grid.xMin/xMax = ancho
 * (misma convención que calculateHeatmap).
 */
export const calculateBandHeatmaps = (
    elements: ArrayElement[],
    grid: BeamformingGrid,
    bandCentresHz: number[],
    targetSPL: number,
    env: BandHeatmapEnv,
    options: BandHeatmapOptions = {}
): HeatmapData[] => {
    const nSub = Math.max(1, Math.floor(options.subFrequencies ?? HEATMAP_SUBFREQUENCIES_PER_BAND));
    const crest = options.crestFactorDb ?? DEFAULT_CREST_FACTOR_DB;
    const nBands = options.spectrumBands ?? HEATMAP_SPECTRUM_BANDS;
    const crowdDensity = options.crowdDensity ?? 2.0;
    const c = env.speedOfSound;
    const nB = bandCentresHz.length;
    const nE = elements.length;

    // --- Precálculo por banda y subfrecuencia ---
    const tempK = env.temperature + 273.15;
    const pKPa = pressureAtAltitudeKPa(env.altitude);
    const subF: number[][] = bandCentresHz.map(fc => thirdOctaveSubFrequencies(fc, nSub));
    const centreIdx = Math.floor(nSub / 2); // con n impar, la subfrecuencia central es f_c
    // ω_j y aire en neperios de amplitud por metro: 10^(−α·r/20) = exp(−α·ln10/20·r)
    const omega: number[][] = subF.map(fs => fs.map(f => 2 * Math.PI * f));
    const airNp: number[][] = subF.map(fs => fs.map(f => attenuationCoefficient(pKPa, tempK, env.humidity, f) * Math.LN10 / 20));

    // --- Precálculo por elemento ---
    const amp0 = elements.map(e => Math.pow(10, (e.nominalSPL + e.gain) / 20));
    const delayS = elements.map(e => e.delay / 1000);
    const dirParams: ElementDirectivityParams[] = elements.map(e => ({
        nominalVerticalDeg: e.verticalDispersion,
        nominalHorizontalDeg: e.horizontalDispersion,
        elementHeight: e.elementHeight ?? DEFAULT_ELEMENT_HEIGHT_M,
        horizontalControlHz: e.horizontalControlHz ?? FALLBACK_HORIZONTAL_CONTROL_HZ,
        speedOfSound: c
    }));

    const res = grid.xResolution;   // filas (profundidad)
    const cols = grid.yResolution;  // columnas (ancho)
    const zStep = (grid.zMax - grid.zMin) / (res - 1);
    const xStep = (grid.xMax - grid.xMin) / (cols - 1);

    const splMatrices: number[][][] = bandCentresHz.map(() => []);
    const pointsByBand: BeamformingPointResult[][] = bandCentresHz.map(() => []);
    const minSPL = new Array(nB).fill(Infinity);
    const maxSPL = new Array(nB).fill(-Infinity);
    const powerSum = new Array(nB).fill(0);
    const covered = new Array(nB).fill(0);
    const targetWeighting = options.targetWeighting ?? 'A';
    const bandTarget = targetWeighting === 'A' ? bandTargetFromBroadbandA(targetSPL, nBands) : bandTargetFromBroadband(targetSPL, nBands);
    const levelOffset = -crest - 10 * Math.log10(nBands);

    const re = new Float64Array(nB * nSub);
    const im = new Float64Array(nB * nSub);

    for (let iz = 0; iz < res; iz++) {
        const rows: number[][] = bandCentresHz.map(() => []);
        for (let ix = 0; ix < cols; ix++) {
            const obs: BeamformingPoint = { x: grid.xMin + ix * xStep, y: grid.zMin + iz * zStep, z: EAR_HEIGHT_M };
            re.fill(0);
            im.fill(0);
            const contribByBand: BeamformingPointResult['contributors'][] = bandCentresHz.map(() => new Array(nE));

            for (let e = 0; e < nE; e++) {
                const el = elements[e];
                const dx = obs.x - el.position.x;
                const dy = obs.y - el.position.y;
                const dz = obs.z - el.position.z;
                const horiz = Math.sqrt(dx * dx + dy * dy);
                const r = Math.sqrt(horiz * horiz + dz * dz);
                // Ángulos: misma convención que coupling.calculateAngles (θ_off = elevación + splay)
                const az = Math.atan2(dx, dy) * (180 / Math.PI);
                const elev = Math.atan2(dz, horiz) * (180 / Math.PI) + el.splayAngle;
                const base = amp0[e] / Math.max(r, 0.1);
                const crowdGate = obs.z < 2.0 && el.delay > 0 && el.position.z < 5 && horiz > 10 && crowdDensity > 0;

                for (let b = 0; b < nB; b++) {
                    const fc = bandCentresHz[b];
                    let a = base * Math.pow(10, elementDirectivityDb(az, elev, fc, dirParams[e]) / 20);
                    if (crowdGate) {
                        // Mismo término (conservador, 50 %) que calculateElementContribution
                        a *= Math.pow(10, -(calculateCrowdAttenuation(horiz - 10, fc, crowdDensity) * 0.5) / 20);
                    }
                    const tau = r / c + delayS[e];
                    const om = omega[b];
                    const an = airNp[b];
                    const off = b * nSub;
                    for (let j = 0; j < nSub; j++) {
                        const aj = a * Math.exp(-an[j] * r);
                        const ph = om[j] * tau;
                        re[off + j] += aj * Math.cos(ph);
                        im[off + j] += aj * Math.sin(ph);
                        if (j === centreIdx) {
                            contribByBand[b][e] = {
                                elementIndex: el.index,
                                pressure: aj,
                                phase: ((ph % (2 * Math.PI)) * 180) / Math.PI,
                                distance: r
                            };
                        }
                    }
                }
            }

            for (let b = 0; b < nB; b++) {
                const off = b * nSub;
                let p2 = 0;
                for (let j = 0; j < nSub; j++) p2 += re[off + j] * re[off + j] + im[off + j] * im[off + j];
                p2 /= nSub;
                const spl = 10 * Math.log10(Math.max(p2, 1e-20)) + levelOffset;
                const rc = re[off + centreIdx], ic = im[off + centreIdx];
                rows[b].push(spl);
                pointsByBand[b].push({
                    position: obs,
                    spl,
                    phase: Math.atan2(ic, rc) * (180 / Math.PI),
                    magnitude: Math.sqrt(p2),
                    contributors: contribByBand[b]
                });
                if (spl < minSPL[b]) minSPL[b] = spl;
                if (spl > maxSPL[b]) maxSPL[b] = spl;
                powerSum[b] += Math.pow(10, spl / 10);
                if (spl >= bandTarget - 6) covered[b]++;
            }
        }
        for (let b = 0; b < nB; b++) splMatrices[b].push(rows[b]);
    }

    const total = res * cols;
    return bandCentresHz.map((fc, b) => ({
        frequency: fc,
        grid,
        points: pointsByBand[b],
        splMatrix: splMatrices[b],
        minSPL: minSPL[b],
        maxSPL: maxSPL[b],
        avgSPL: 10 * Math.log10(powerSum[b] / total),
        coverage6dB: (covered[b] / total) * 100,
        levelType: 'band_leq' as const,
        bandTargetSPL: bandTarget,
        bandTargetWeighting: targetWeighting,
        crestFactorDb: crest,
        spectrumBands: nBands,
        subFrequencies: subF[b]
    }));
};
