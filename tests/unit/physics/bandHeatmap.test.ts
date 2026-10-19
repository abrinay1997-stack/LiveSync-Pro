import { describe, it, expect } from 'vitest';
import {
    calculateBandHeatmaps,
    thirdOctaveSubFrequencies,
    bandTargetFromBroadband,
    bandTargetFromBroadbandA,
    HEATMAP_SPECTRUM_BAND_CENTRES_HZ,
    HEATMAP_SPECTRUM_MEAN_A_WEIGHTING_DB,
    HEATMAP_SPECTRUM_BANDS,
    HEATMAP_SUBFREQUENCIES_PER_BAND,
    calculateComplexPressureAtPoint,
    calculateHeatmap,
    generateBeamformingGrid,
    buildArrayElements,
    calculateBeamformingAnalysis,
    attenuationCoefficient,
    DEFAULT_CREST_FACTOR_DB
} from '../../../utils/physics';
import { aWeightingDb } from '../../../utils/physics/thirdOctave';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { ArrayElement, BeamformingGrid, SpeakerModel } from '../../../types';

/**
 * MAPA POR BANDAS DE 1/3 DE OCTAVA (auditoría física 2026-10, HIGH coupling.ts:547/810, index.ts:423)
 *
 * Antes: suma coherente, a una sola frecuencia, del SPL de PICO de banda ancha de
 * cada caja, comparada con el objetivo LEQ (proyecto de referencia a 1 kHz: máx.
 * 141.1 dB, 99.9 % de cobertura; saltos de hasta 31.5 dB entre celdas vecinas).
 * Ahora (bandHeatmap.ts): suma compleja en 5 subfrecuencias de la banda de 1/3 de
 * octava (IEC 61260-1), promedio en potencia, y
 *   L_banda = 10·log10(|p|²) − C − 10·log10(N_b),  C = 12 dB, N_b = 25 (63 Hz–16 kHz),
 * comparado con el objetivo por banda. Ronda 4B (MED-2): el objetivo del proyecto es un LAeq en dB(A),
 * así que el objetivo por banda es el nivel de banda de un programa rosa con ese LAeq:
 * L_obj − 10·log10 Σ_b 10^(A_b/10) = L_obj − 11.88 dB (antes L_obj − 10·log10 25 = L_obj − 13.98 dB,
 * objetivo plano: el mapa de 1 kHz quedaba 2.10 dB más optimista que el panel).
 * Los mapas por banda muestran la CAPACIDAD (plena potencia) por banda; el panel y el mapa 3D, la
 * operación al objetivo (MED-1).
 */

const C = 343;
const ENV = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: C };
const BAND_OFFSET = DEFAULT_CREST_FACTOR_DB + 10 * Math.log10(HEATMAP_SPECTRUM_BANDS); // 12 + 13.979 dB

const element = (over: Partial<ArrayElement> = {}): ArrayElement => ({
    index: 0, position: { x: 0, y: 0, z: 1.7 }, splayAngle: 0, delay: 0, gain: 0, model: 't',
    verticalDispersion: 90, horizontalDispersion: 120, nominalSPL: 120, ...over
});

/** Rejilla de un solo punto en (x, y) a 1.7 m (resolución 2 con los dos extremos iguales no vale: se usa 2×2 y se lee [0][0]). */
const pointGrid = (x: number, y: number): BeamformingGrid => ({
    xMin: x, xMax: x + 1, yMin: 0, yMax: 1, zMin: y, zMax: y + 1, xResolution: 2, yResolution: 2, zResolution: 1
});

describe('Subfrecuencias y objetivo por banda', () => {
    it('banda de 1 kHz: 5 puntos medios logarítmicos dentro de los bordes IEC 61260-1 (890.9–1122.5 Hz)', () => {
        const f = thirdOctaveSubFrequencies(1000);
        expect(HEATMAP_SUBFREQUENCIES_PER_BAND).toBeGreaterThanOrEqual(5);
        expect(f).toHaveLength(5);
        const expected = [911.7, 954.8, 1000, 1047.3, 1096.8]; // 1000·2^((j+½)/15 − 1/6)
        f.forEach((v, j) => expect(v).toBeCloseTo(expected[j], 1));
        const lo = 1000 * 2 ** (-1 / 6), hi = 1000 * 2 ** (1 / 6);
        expect(lo).toBeCloseTo(890.9, 1);
        expect(hi).toBeCloseTo(1122.5, 1);
        f.forEach(v => { expect(v).toBeGreaterThan(lo); expect(v).toBeLessThan(hi); });
    });

    it('objetivo plano (Z) por banda = objetivo LEQ − 10·log10(25) = 105 − 13.98 = 91.02 dB', () => {
        expect(bandTargetFromBroadband(105)).toBeCloseTo(91.02, 2);
    });

    it('objetivo por banda en ponderación A: 105 dB(A) − 10·log10 Σ 10^(A_b/10) = 105 − 11.88 = 93.12 dB, y un rosa a ese nivel da LAeq = 105', () => {
        // IEC 61672-1:2013, Anexo E: ponderación A media de las 25 bandas de 62.5 Hz–16 kHz = −2.10 dB.
        expect(HEATMAP_SPECTRUM_BAND_CENTRES_HZ).toHaveLength(25);
        const sumA = HEATMAP_SPECTRUM_BAND_CENTRES_HZ.reduce((s, f) => s + 10 ** (aWeightingDb(f) / 10), 0);
        expect(10 * Math.log10(sumA)).toBeCloseTo(11.88, 2);
        expect(HEATMAP_SPECTRUM_MEAN_A_WEIGHTING_DB).toBeCloseTo(-2.10, 2);
        const t = bandTargetFromBroadbandA(105);
        expect(t).toBeCloseTo(93.12, 2);
        // Identidad que define el objetivo: Σ_b 10^((L_b + A_b)/10) con L_b = t en todas las bandas = 105 dB(A)
        const laeq = 10 * Math.log10(HEATMAP_SPECTRUM_BAND_CENTRES_HZ.reduce((s, f) => s + 10 ** ((t + aWeightingDb(f)) / 10), 0));
        expect(laeq).toBeCloseTo(105, 9);
    });
});

describe('Casos analíticos', () => {
    it('una fuente en eje: L = SPL − 20·log10 r + 10·log10(media_j 10^(−α_j·r/10)) − 12 − 13.98', () => {
        const r = 40;
        const h = calculateBandHeatmaps([element()], pointGrid(0, r), [4000], 105, ENV)[0];
        const alphas = thirdOctaveSubFrequencies(4000).map(f => attenuationCoefficient(101.325, 293.15, 50, f));
        const air = 10 * Math.log10(alphas.reduce((s, a) => s + 10 ** (-a * r / 10), 0) / alphas.length);
        const expected = 120 - 20 * Math.log10(r) + air - BAND_OFFSET;
        expect(h.splMatrix[0][0]).toBeCloseTo(expected, 6);
    });

    it('dos fuentes coherentes con un nulo en f_c: la banda da media_j(2 + 2·cos(π·f_j/f_c)) = −13.8 dB (una frecuencia: < −40 dB)', () => {
        // Diferencia de camino Δ = c/(2·f_c): contrafase exacta en f_c = 1 kHz.
        const fc = 1000, r = 30, delta = C / (2 * fc);
        const els = [element(), element({ index: 1, position: { x: 0, y: -delta, z: 1.7 } })];
        const one = calculateBandHeatmaps([els[0]], pointGrid(0, r), [fc], 105, ENV)[0].splMatrix[0][0];
        const two = calculateBandHeatmaps(els, pointGrid(0, r), [fc], 105, ENV)[0].splMatrix[0][0];
        // Referencia independiente (aire y 1/r casi iguales en las dos rutas a 30 m: tolerancia 0.1 dB)
        const g = thirdOctaveSubFrequencies(fc).map(f => 2 + 2 * Math.cos(Math.PI * f / fc));
        const expected = 10 * Math.log10(g.reduce((s, x) => s + x, 0) / g.length);
        expect(expected).toBeCloseTo(-13.8, 1);
        expect(two - one).toBeCloseTo(expected, 1);
        const single = calculateComplexPressureAtPoint(els, { x: 0, y: r, z: 1.7 }, fc, 20, 50, 0, C).spl
            - calculateComplexPressureAtPoint([els[0]], { x: 0, y: r, z: 1.7 }, fc, 20, 50, 0, C).spl;
        expect(single).toBeLessThan(-40);
    });

    it('dos fuentes con Δ de muchas longitudes de onda: la banda tiende a la suma de potencias (+3.01 dB ± 1 dB)', () => {
        const fc = 4000, r = 30, delta = 3.0; // Δ/λ ≈ 35: la banda abarca ~8 dientes del peine
        const els = [element(), element({ index: 1, position: { x: 0, y: -delta, z: 1.7 } })];
        const one = calculateBandHeatmaps([els[0]], pointGrid(0, r), [fc], 105, ENV)[0].splMatrix[0][0];
        const two = calculateBandHeatmaps(els, pointGrid(0, r), [fc], 105, ENV)[0].splMatrix[0][0];
        // 1/r y aire de la fuente retrasada: −20·log10(33/30) − Δα·3 m ≈ −0.83 dB → suma de potencias +2.6 dB
        const second = -20 * Math.log10((r + delta) / r) - attenuationCoefficient(101.325, 293.15, 50, fc) * delta;
        const powerSum = 10 * Math.log10(1 + 10 ** (second / 10));
        expect(Math.abs((two - one) - powerSum)).toBeLessThan(1);
    });

    it('con 1 subfrecuencia, C = 0 y N_b = 1 coincide con la suma coherente de un punto (calculateComplexPressureAtPoint)', () => {
        const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model as SpeakerModel;
        const els = buildArrayElements(REFERENCE_STATE, pa, C);
        const grid = generateBeamformingGrid(5, 60, -20, 20, 0, 9, 'low');
        const h = calculateBandHeatmaps(els, grid, [2000], 105, ENV, { subFrequencies: 1, crestFactorDb: 0, spectrumBands: 1 })[0];
        for (const idx of [0, 137, 312, 624]) {
            const p = h.points[idx];
            const ref = calculateComplexPressureAtPoint(els, p.position, 2000, 20, 50, 0, C).spl;
            expect(p.spl).toBeCloseTo(ref, 6);
        }
    });
});

describe('Proyecto de referencia (12×K2 estéreo + 2 torres de 8×Kara II, objetivo 105 dB LEQ)', () => {
    const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model as SpeakerModel;
    const bf = calculateBeamformingAnalysis(REFERENCE_STATE, pa, 343.51)!;
    const at = (f: number) => bf.heatmaps.find(h => h.frequency === f)!;

    it('1 kHz: máx. 114.9 dB y media 105.5 dB por banda (antes 141.1 / 131.4 dB de pico a una frecuencia)', () => {
        const h = at(1000);
        expect(h.levelType).toBe('band_leq');
        expect(h.bandTargetWeighting).toBe('A');
        expect(h.bandTargetSPL).toBeCloseTo(93.12, 2); // 91.02 con el objetivo plano (antes de la ronda 4B)
        expect(h.maxSPL).toBeCloseTo(114.9, 1);
        expect(h.avgSPL).toBeCloseTo(105.5, 1);
        expect(h.maxSPL).toBeLessThan(130);
        // Mapa antiguo con los mismos elementos y rejilla, para dejar la diferencia medida:
        const old = calculateHeatmap(bf.elements, h.grid, 1000, 105, 20, 50, 0, 343.51);
        expect(old.maxSPL).toBeCloseTo(141.1, 1);
        // Margen sobre el objetivo en el punto medio: antes 131.4 − 105 = 26.4 dB; ahora 105.5 − 93.1 = 12.4 dB
        // (12 dB de factor de cresta + 2.10 dB del objetivo en dB(A) − 0.1 dB del promedio en banda;
        // con el objetivo plano de la ronda 3B la diferencia era 11.9 dB).
        expect((old.avgSPL - 105) - (h.avgSPL - h.bandTargetSPL!)).toBeCloseTo(14.0, 1);
    });

    it('cobertura −6 dB por banda (capacidad, objetivo en dB(A)): 100 % a 1 kHz, 82.0 % a 8 kHz y 24.6 % a 16 kHz (aire ISO 9613-1)', () => {
        // JUSTIFICACIÓN: el sistema de referencia (24 K2 + 16 Kara II para 30 m) tiene ~15 dB de
        // margen LEQ a 1 kHz (systemHeadroom del motor = 15.6 dB en el punto objetivo, calculado
        // de forma independiente con splEngine); por eso la cobertura a 1 kHz sigue siendo total
        // aun restando 12 dB de cresta. Lo que cambia: el nivel deja de ser 26 dB optimista en
        // dominio (pico vs LEQ), y la cobertura cae donde la física lo dicta (16 kHz).
        // Ronda 4B: con el objetivo por banda en dB(A) (+2.10 dB) 8 kHz pasa de 93.0 a 82.0 % y 16 kHz de
        // 31.4 a 24.6 %.
        expect(at(1000).coverage6dB).toBeCloseTo(100, 0);
        expect(at(8000).coverage6dB).toBeCloseTo(82.0, 0);
        expect(at(16000).coverage6dB).toBeCloseTo(24.6, 0);
    });

    it('la cobertura responde al objetivo: 120 dB(A) LEQ → 67.5 % a 1 kHz (91.0 % con el objetivo plano)', () => {
        const env = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.51 };
        const h = calculateBandHeatmaps(bf.elements, at(1000).grid, [1000], 120, env)[0];
        expect(h.bandTargetSPL).toBeCloseTo(108.12, 2);
        expect(h.coverage6dB).toBeCloseTo(67.5, 0);
        // El objetivo plano anterior sigue disponible y da el valor que fijaba este test (106.02 dB, 91.0 %)
        const z = calculateBandHeatmaps(bf.elements, at(1000).grid, [1000], 120, env, { targetWeighting: 'Z' })[0];
        expect(z.bandTargetSPL).toBeCloseTo(106.02, 2);
        expect(z.coverage6dB).toBeCloseTo(91.0, 0);
    });

    it('sin nulos de una sola frecuencia: salto p95 entre celdas vecinas 3.8 dB (antes 13.5 dB) a 1 kHz', () => {
        const jumps = (m: number[][]) => {
            const v: number[] = [];
            for (let a = 0; a < m.length; a++) for (let b = 0; b < m[a].length; b++) {
                if (a + 1 < m.length) v.push(Math.abs(m[a + 1][b] - m[a][b]));
                if (b + 1 < m[a].length) v.push(Math.abs(m[a][b + 1] - m[a][b]));
            }
            v.sort((x, y) => x - y);
            return { p95: v[Math.floor(0.95 * v.length)], max: v[v.length - 1] };
        };
        const band = jumps(at(1000).splMatrix);
        const single = jumps(calculateHeatmap(bf.elements, at(1000).grid, 1000, 105, 20, 50, 0, 343.51).splMatrix);
        expect(band.p95).toBeCloseTo(3.8, 0);
        expect(single.p95).toBeCloseTo(13.5, 0);
        expect(band.max).toBeLessThan(single.max / 2);
    });
});
