import { describe, it, expect } from 'vitest';
import {
    sourceBandPowerAtPoint,
    systemLevelAtPoint,
    buildSystemSources,
    buildCoverageAreaGrid,
    adaptiveSubFrequencyCount,
    THIRD_OCTAVE_RELATIVE_BANDWIDTH,
    SystemSource,
    SplEnv
} from '../../../utils/physics/splEngine';
import { thirdOctaveSubFrequencies } from '../../../utils/physics/thirdOctave';
import { attenuationCoefficient } from '../../../utils/physics/atmospheric';
import { calculateBandHeatmaps } from '../../../utils/physics/bandHeatmap';
import { generateBeamformingGrid } from '../../../utils/physics/coupling';
import { buildArrayElements } from '../../../utils/physics/arrayElements';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

/**
 * DISCRETIZACIÓN DE BANDA DE LA SUMA DE LÍNEA (ronda 4B de la auditoría física 2026-10, LOW-1)
 *
 * La ronda 4 declaró la suma por bandas de splEngine "idéntica a la suma exacta a < 0.005 dB", pero esa
 * referencia usaba las MISMAS 5 subfrecuencias por banda: verificaba el código, no la discretización.
 * Frente a la integral de banda densa (2001 subfrecuencias, reimplementada aquí):
 *  - en la mediatriz de una línea de 12 cajas, |Δ| ≤ 0.06 dB (250 Hz–8 kHz, 5–80 m);
 *  - fuera de la mediatriz y cerca (línea centrada 4 m sobre el oído), el nivel POR BANDA llega a −3.2 dB
 *    a 8 kHz y 3 m: la interferencia oscila B·f·Δr/c veces dentro de la banda y 5 muestras no bastan;
 *  - el LAeq de banda ancha del sistema (lo que usan el panel, el mapa 3D y las torres) cambia ≤ 0.02 dB.
 * Para niveles por banda cerca del arreglo existe `subFrequencies: 'adaptive'`
 * (≥ 4 muestras por periodo de la interferencia, adaptiveSubFrequencyCount).
 */

const C = 343;
const env: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: C };
const H = 0.35;

/** Línea recta de 12 cajas omnidireccionales con el centro a `centreAboveEar` m sobre el oído (1.7 m). */
const line = (centreAboveEar: number, fc: number): SystemSource => ({
    id: 'line', kind: 'pa', position: { x: 0, y: 0, z: 1.7 + centreAboveEar }, nominalSPL: 0, boxCount: 12, delayMs: 0, gainDb: 0,
    elements: Array.from({ length: 12 }, (_, i) => ({ position: { x: 0, y: 0, z: 1.7 + centreAboveEar + (i - 5.5) * H }, tiltDeg: 0, directivity: null })),
    bandCentresHz: [fc]
});

/** Integral de banda densa independiente: (1/n)·Σ_j |Σ_i e^{−a_j r_i}·e^{−j k_j r_i}/r_i|², n = 2001. */
const denseBandDb = (src: SystemSource, P: { x: number; y: number; z: number }, n = 2001) => {
    const fc = src.bandCentresHz[0];
    const r = src.elements.map(e => Math.hypot(P.x - e.position.x, P.y - e.position.y, P.z - e.position.z));
    let p2 = 0;
    for (const f of thirdOctaveSubFrequencies(fc, n)) {
        const k = 2 * Math.PI * f / C;
        const a = attenuationCoefficient(101.325, 293.15, 50, f) * Math.LN10 / 20;
        let re = 0, im = 0;
        r.forEach(ri => { const m = Math.exp(-a * ri) / ri; re += m * Math.cos(k * ri); im -= m * Math.sin(k * ri); });
        p2 += re * re + im * im;
    }
    return 10 * Math.log10(p2 / n);
};
const engineBandDb = (src: SystemSource, P: { x: number; y: number; z: number }, sub?: number | 'adaptive') =>
    10 * Math.log10(sourceBandPowerAtPoint(src, P, env, 'program', sub === undefined ? {} : { subFrequencies: sub })[0]);

describe('Suma de línea frente a la integral de banda densa', () => {
    it('en la mediatriz de la línea, 5 subfrecuencias: |Δ| ≤ 0.06 dB (250 Hz–8 kHz, 5–80 m)', () => {
        let worst = 0;
        for (const fc of [250, 1000, 4000, 8000]) {
            for (const d of [5, 10, 20, 40, 80]) {
                const src = line(0, fc);
                const P = { x: 0, y: d, z: 1.7 };
                worst = Math.max(worst, Math.abs(engineBandDb(src, P) - denseBandDb(src, P)));
            }
        }
        expect(worst).toBeLessThan(0.06);
    });

    it('fuera de la mediatriz y cerca (centro 4 m sobre el oído, 3 m): −3.1 dB a 8 kHz con 5 subfrecuencias; < 0.1 dB en modo adaptativo', () => {
        const src = line(4, 8000);
        const P = { x: 0, y: 3, z: 1.7 };
        const exact = denseBandDb(src, P);
        expect(engineBandDb(src, P) - exact).toBeCloseTo(-3.1, 1); // −3.18 sin aire (script del auditor linesum_check.py)
        // Modo adaptativo: Δr de la línea en ese punto ≈ 2.4 m → B·f·Δr/c ≈ 13 periodos → 53 subfrecuencias
        const r = src.elements.map(e => Math.hypot(P.y, P.z - e.position.z));
        const n = adaptiveSubFrequencyCount(8000, Math.max(...r) - Math.min(...r), C);
        expect(n).toBe(2 * Math.floor(Math.ceil(4 * THIRD_OCTAVE_RELATIVE_BANDWIDTH * 8000 * (Math.max(...r) - Math.min(...r)) / C + 1) / 2) + 1);
        expect(n).toBeGreaterThan(41);
        expect(Math.abs(engineBandDb(src, P, 'adaptive') - exact)).toBeLessThan(0.1);
    });

    it('el modo adaptativo no cambia nada lejos o en baja frecuencia (n = 5 cuando la interferencia no oscila en la banda)', () => {
        expect(adaptiveSubFrequencyCount(250, 0.5, C)).toBe(5);
        const src = line(0, 250);
        const P = { x: 0, y: 40, z: 1.7 };
        expect(engineBandDb(src, P, 'adaptive')).toBeCloseTo(engineBandDb(src, P), 12);
    });

    it('LAeq de banda ancha del sistema de referencia: 5 frente a 41 subfrecuencias ≤ 0.02 dB en el área del panel', () => {
        const sources = buildSystemSources(REFERENCE_STATE, 343.99);
        const e = { ...env, speedOfSound: 343.99 };
        const grid = buildCoverageAreaGrid(REFERENCE_STATE, 25).filter((_, i) => i % 4 === 0); // 157 puntos
        let worst = 0;
        for (const p of grid) {
            const a = systemLevelAtPoint(sources, p, e, 'program', 'A');
            const b = systemLevelAtPoint(sources, p, e, 'program', 'A', { subFrequencies: 41 });
            worst = Math.max(worst, Math.abs(a - b));
        }
        expect(worst).toBeLessThan(0.02);
    });

    it('mapa por bandas del proyecto de referencia a 8 kHz (L/R + torres coherentes): con 5 subfrecuencias hay celdas a > 5 dB de la integral densa; el modo adaptativo queda en p95 < 0.5 dB', () => {
        // Medido en la malla del motor (2500 celdas, RONDA4B LOW-1): n = 5 da p95 2.7 dB y máx. 11.9 dB a
        // 8 kHz frente a 241 subfrecuencias; el adaptativo, p95 0.25 dB y máx. 0.97 dB (×5.5 de tiempo).
        const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model;
        const els = buildArrayElements(REFERENCE_STATE, pa, 343.99);
        const grid = generateBeamformingGrid(5, 60, -20, 20, 0, 9, 'low');
        const e = { ...env, speedOfSound: 343.99 };
        const at = (sub: number | 'adaptive') => calculateBandHeatmaps(els, grid, [8000], 105, e, { subFrequencies: sub })[0].splMatrix.flat();
        const dense = at(161), five = at(5), adaptive = at('adaptive');
        const err = (a: number[]) => a.map((v, i) => Math.abs(v - dense[i])).sort((x, y) => x - y);
        const e5 = err(five), eA = err(adaptive);
        expect(e5[e5.length - 1]).toBeGreaterThan(5);
        expect(eA[Math.floor(0.95 * eA.length)]).toBeLessThan(0.5);
        expect(eA[eA.length - 1]).toBeLessThan(1.5);
    });
});
