import { describe, it, expect } from 'vitest';
import {
    createSystemLevelEvaluator,
    computeSystemLeqGrid,
    systemMapNodeIndices,
    leqCoverageColor,
    systemMapEnv,
    SYSTEM_MAP_CORRECTION_NODES,
    buildSystemSources,
    systemLevelAtPoint,
    attenuationCoefficient
} from '../../../utils/physics';
import { aWeightingDb, thirdOctaveBandCentres, thirdOctaveSubFrequencies } from '../../../utils/physics/thirdOctave';
import { computeSystemLevelMetrics } from '../../../utils/physics/systemLevelMetrics';
import { coverageAreaExtents } from '../../../utils/physics/splEngine';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * MAPA DEL VISOR 3D CON EL NIVEL DEL MOTOR (auditoría física 2026-10, MED heatmapEngine.ts:28-99;
 * ronda 4B, MED-2)
 *
 * Ronda 3B: fuera los pesos inventados (PA 70 + 20·log10 N, subs 115 + 18·log10 N, torres
 * 126 + 20·log10 N…). Ronda 4: subs y fills por bandas con ponderación A, pero PA y torres seguían
 * en energía a 2 kHz sin ponderar: tres bases en un mapa (con objetivo 120 dB(A), cobertura 50.2 %
 * en el panel, 34.1 % en el mapa 3D y 91.3 % en el PDF).
 * Ronda 4B: TODAS las agrupaciones con splEngine.systemLevelAtPoint('program', 'A') − 12 dB de
 * cresta (la base del panel y del objetivo), exacta en una malla gruesa de 25 × 25 nodos e
 * interpolada como corrección sobre una forma fina (energía a 2 kHz con 1/r² y directividad), y en
 * operación (trim global para dar el objetivo en el punto objetivo, como el panel: MED-1).
 */

const env = systemMapEnv(REFERENCE_STATE);
const CREST = 12;

describe('Evaluador del nivel del sistema', () => {
    it('es exactamente la suma por bandas ponderada A de splEngine (la del panel), para todas las agrupaciones', () => {
        const level = createSystemLevelEvaluator(REFERENCE_STATE, env);
        const sources = buildSystemSources(REFERENCE_STATE, env.speedOfSound);
        for (const p of [{ x: 0, y: 30, z: 1.7 }, { x: -8, y: 66, z: 1.7 }, { x: 25, y: 20, z: 1.7 }, { x: 0, y: -10, z: 1.7 }]) {
            expect(level(p)).toBeCloseTo(systemLevelAtPoint(sources, p, env, 'program', 'A'), 9);
        }
    });

    it('una caja en eje: L = SPL + 10·log10((1/25)·Σ_b 10^(A_b/10)·(1/5)·Σ_j 10^(−α_j·r/10)) − 20·log10 r (cálculo independiente)', () => {
        // Antes (energía a 2 kHz sin ponderar): SPL − 20·log10 r − α(2 kHz)·r.
        const one: AppState = { ...REFERENCE_STATE, mainPASetup: 'mono', paBoxCount: 1, splayAngles: '0', paHeight: 1.7, subBoxCount: 0, towers: [] } as AppState;
        const e = systemMapEnv(one);
        const r = 50;
        const bands = thirdOctaveBandCentres(63, 16000);
        const sum = bands.reduce((s, fc) => {
            const fs = thirdOctaveSubFrequencies(fc, 5);
            const air = fs.reduce((a, f) => a + 10 ** (-attenuationCoefficient(101.325, e.temperature + 273.15, e.humidity, f) * r / 10), 0) / fs.length;
            return s + 10 ** (aWeightingDb(fc) / 10) * air;
        }, 0);
        const expected = 147 + 10 * Math.log10(sum / bands.length) - 20 * Math.log10(r);
        expect(createSystemLevelEvaluator(one, e)({ x: 0, y: r, z: 1.7 })).toBeCloseTo(expected, 6);
    });

    it('array recto en campo lejano: duplicar las cajas sube +6.03 dB (suma coherente; antes +3.01 dB con la suma de energía)', () => {
        // A 300 m en el eje de un array recto de 4.2 m, todas las bandas que pesan en la ponderación A
        // están en campo lejano (L²f/2c = 205 m a 8 kHz): la suma es coherente, 20·log10(12/6) = 6.02 dB.
        // La suma de energía caja a caja que usaba el mapa daba 10·log10 2 = 3.01 dB (error de 3 dB).
        const straight = (n: number) => ({ ...REFERENCE_STATE, mainPASetup: 'mono', paBoxCount: n, splayAngles: new Array(n).fill(0).join(','), paHeight: 4, subBoxCount: 0, towers: [] } as AppState);
        const p = { x: 0, y: 300, z: 1.7 };
        const d = createSystemLevelEvaluator(straight(12), env)(p) - createSystemLevelEvaluator(straight(6), env)(p);
        expect(d).toBeCloseTo(6.03, 2);
        expect(Math.abs(d - 20 * Math.log10(2))).toBeLessThan(0.05);
    });

    it('torre en pies: 196.85 ft da el mismo nivel que 60 m (antes se leía como 196.85 m)', () => {
        const ft: AppState = { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], distance: 196.85, distanceUnit: 'ft' }] } as AppState;
        const p = { x: -8, y: 66, z: 1.7 };
        expect(createSystemLevelEvaluator(ft, env)(p)).toBeCloseTo(createSystemLevelEvaluator(REFERENCE_STATE, env)(p), 2);
    });
});

describe('Proyecto de referencia', () => {
    const only = (over: Partial<AppState>) => createSystemLevelEvaluator({ ...REFERENCE_STATE, ...over } as AppState, env);

    it('a 30 m, a plena potencia: PA 116.94, torres 91.45, subs 98.63 dB(A) LAeq; sistema 117.02 dB(A) = capacidad del panel', () => {
        const p = { x: 0, y: 30, z: 1.7 };
        // Ronda 4: PA 115.6 y torres 91.5 dB (energía a 2 kHz sin ponderar), subs 98.63 dB(A), sistema
        // 115.66 dB. Ronda 4B: las tres agrupaciones en la misma base (bandas, ponderación A).
        expect(only({ towers: [], subBoxCount: 0 })(p) - CREST).toBeCloseTo(116.94, 2);
        expect(only({ paBoxCount: 0, subBoxCount: 0 })(p) - CREST).toBeCloseTo(91.45, 2);
        expect(only({ paBoxCount: 0, towers: [] })(p) - CREST).toBeCloseTo(98.63, 2);
        const sys = createSystemLevelEvaluator(REFERENCE_STATE, env)(p) - CREST;
        expect(sys).toBeCloseTo(117.02, 2);
        const panel = computeSystemLevelMetrics(REFERENCE_STATE, runSystemSimulation(REFERENCE_STATE).soundSpeed);
        expect(sys).toBeCloseTo(panel.capacityAtTargetDbA, 2);
    });

    it('detrás del escenario (PA mono, 30 m) el nivel cae 24.46 dB: lóbulo horizontal del K2 a 180° (20.2 dB) + pérdida de coherencia de la J por detrás', () => {
        // Ronda 3B–4 (energía a 2 kHz): 20.1 dB ≈ −20·log10(70/720). Con la suma compleja por bandas, la
        // curvatura de la J, que pone las cajas en fase hacia el público, deja de hacerlo por detrás.
        const mono = only({ mainPASetup: 'mono', towers: [], subBoxCount: 0 });
        const drop = mono({ x: 0, y: 30, z: 1.7 }) - mono({ x: 0, y: -30, z: 1.7 });
        expect(drop).toBeCloseTo(24.46, 2);
        expect(drop).toBeGreaterThan(-20 * Math.log10(70 / 720));
    });
});

describe('Malla del visor (128 × 128, 120 m)', () => {
    const g = computeSystemLeqGrid(REFERENCE_STATE, 128, 120);
    const level = createSystemLevelEvaluator(REFERENCE_STATE, env);
    const step = 120 / 128;
    const at = (py: number, px: number) => ({ x: px * step - 60, y: py * step - 60, z: 1.7 });

    it('en operación: trim = 105 − 117.02 dB y el punto objetivo (0, 30 m) queda en el objetivo', () => {
        expect(g.leq).toHaveLength(128 * 128);
        expect(g.targetLeq).toBe(105);
        expect(g.crestFactorDb).toBe(12);
        expect(g.capacityAtTargetDbA).toBeCloseTo(117.02, 2);
        expect(g.operatingOffsetDb).toBeCloseTo(105 - g.capacityAtTargetDbA, 9);
        // celda (py, px) ↔ (x, y) = (px·120/128 − 60, py·120/128 − 60): py = 96 → y = 30 m, px = 64 → x = 0
        expect(g.leq[96 * 128 + 64]).toBeCloseTo(105, 1);
        // A plena potencia, la misma celda da la capacidad
        const full = computeSystemLeqGrid(REFERENCE_STATE, 128, 120, { operating: false });
        expect(full.operatingOffsetDb).toBe(0);
        expect(full.leq[96 * 128 + 64]).toBeCloseTo(117.02, 1);
    });

    it('en los nodos de la malla gruesa (25 × 25, sobre celdas finas) el nivel es la suma por bandas exacta', () => {
        const idx = systemMapNodeIndices(128);
        expect(idx).toHaveLength(SYSTEM_MAP_CORRECTION_NODES);
        expect(idx[0]).toBe(0);
        expect(idx[idx.length - 1]).toBe(127);
        for (const [ky, kx] of [[0, 0], [12, 12], [19, 12], [5, 20], [24, 24]]) {
            const py = idx[ky], px = idx[kx];
            expect(g.leq[py * 128 + px]).toBeCloseTo(level(at(py, px)) - CREST + g.operatingOffsetDb, 3);
        }
    });

    it('entre nodos, error frente a la suma exacta: p95 < 0.4 dB y máx. < 2 dB (muestra de 324 celdas)', () => {
        // Medido en las 16 384 celdas (RONDA4B, MED-2): p50 0.006, p95 0.26, máx. 1.85 dB (bajo los hangs,
        // ≥ objetivo + 11 dB); celdas graduadas p95 0.24, máx. 0.99 dB.
        const err: number[] = [];
        for (let py = 3; py < 128; py += 7) for (let px = 3; px < 128; px += 7) {
            err.push(Math.abs(g.leq[py * 128 + px] - (level(at(py, px)) - CREST + g.operatingOffsetDb)));
        }
        err.sort((a, b) => a - b);
        expect(err.length).toBe(324);
        expect(err[Math.floor(0.95 * err.length)]).toBeLessThan(0.4);
        expect(err[err.length - 1]).toBeLessThan(2);
    });

    it('misma cobertura que el panel dentro de la resolución de malla: 105 dB(A) → 95.5 % (panel 93.6 %); 120 dB(A) → 53.0 % (panel 50.2 %; antes 34.1 %)', () => {
        const cov = (grid: typeof g, target: number) => {
            const a = coverageAreaExtents(REFERENCE_STATE);
            let n = 0, c = 0;
            for (let py = 0; py < 128; py++) for (let px = 0; px < 128; px++) {
                const p = at(py, px);
                if (p.y < a.depthMin || p.y > a.depthMax || Math.abs(p.x) > a.halfWidth) continue;
                n++;
                if (grid.leq[py * 128 + px] >= target - 6) c++;
            }
            return 100 * c / n;
        };
        // El panel muestrea 625 puntos (25 × 25) del área; el mapa, 2494 celdas de 0.94 m. Con 41 × 41
        // puntos el panel da 94.5 %: la diferencia es de muestreo, no de base.
        expect(cov(g, 105)).toBeCloseTo(95.5, 1);
        const g120 = computeSystemLeqGrid({ ...REFERENCE_STATE, targetSPL: 120 } as AppState, 128, 120);
        expect(g120.operatingOffsetDb).toBe(0); // sin headroom: plena potencia
        expect(cov(g120, 120)).toBeCloseTo(53.0, 1);
    });
});

describe('Color por diferencia con el objetivo', () => {
    it('umbrales: ≥+6 rojo, +3…+6 naranja, 0…+3 amarillo, −6…0 verde, −12…−6 cian, −24…−12 azul, resto transparente', () => {
        const T = 105;
        expect(leqCoverageColor(T + 6, T)[0]).toBe(239);
        expect(leqCoverageColor(T + 3, T)[0]).toBe(249);
        expect(leqCoverageColor(T, T)[0]).toBe(234);
        expect(leqCoverageColor(T - 6, T)[1]).toBe(197);
        expect(leqCoverageColor(T - 12, T)[2]).toBe(212);
        expect(leqCoverageColor(T - 24, T)[2]).toBe(246);
        expect(leqCoverageColor(T - 24.1, T)[3]).toBe(0);
        expect(leqCoverageColor(-Infinity, T)[3]).toBe(0);
    });
});
