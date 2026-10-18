import { describe, it, expect } from 'vitest';
import {
    createSystemLevelEvaluator,
    computeSystemLeqGrid,
    leqCoverageColor,
    systemMapEnv,
    SYSTEM_MAP_TOP_FREQUENCY_HZ,
    buildArrayElements,
    elementsEnergyLevelAtPoint,
    buildSystemSources,
    sourceLevelAtPoint,
    attenuationCoefficient,
    DEFAULT_CREST_FACTOR_DB
} from '../../../utils/physics';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * MAPA DEL VISOR 3D CON EL NIVEL DEL MOTOR (auditoría física 2026-10, MED heatmapEngine.ts:28-99)
 *
 * Antes: pesos inventados (PA 70 + 20·log10 N, subs 115 + 18·log10 N, torres
 * 126 + 20·log10 N, front fill 105 dB) y atenuaciones a ojo; en el proyecto de
 * referencia el PA quedaba 42.2 dB por debajo de las torres a 30 m del escenario
 * (scripts/ronda3b_map3d.ts) y la distancia en pies de las torres se leía como metros.
 * Ahora (systemLevelMap.ts): PA y torres = suma de energía caja a caja con la
 * directividad del elemento a 2 kHz (coupling.elementsEnergyLevelAtPoint); subs y
 * fills = splEngine.sourceLevelAtPoint('program', 'A') (ponderación A desde la ronda 4); LEQ = programa − 12 dB de cresta.
 */

const env = systemMapEnv(REFERENCE_STATE);
const CREST = DEFAULT_CREST_FACTOR_DB;

describe('Evaluador del nivel del sistema', () => {
    it('es exactamente la suma de energía de las funciones del motor (cajas + subs/fills de splEngine)', () => {
        const level = createSystemLevelEvaluator(REFERENCE_STATE, env);
        const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model;
        const tops = buildArrayElements(REFERENCE_STATE, pa, env.speedOfSound);
        const others = buildSystemSources(REFERENCE_STATE, env.speedOfSound).filter(s => ['sub', 'frontfill', 'outfill'].includes(s.kind));
        for (const p of [{ x: 0, y: 30, z: 1.7 }, { x: -8, y: 66, z: 1.7 }, { x: 25, y: 20, z: 1.7 }, { x: 0, y: -10, z: 1.7 }]) {
            const lt = elementsEnergyLevelAtPoint(tops, p, SYSTEM_MAP_TOP_FREQUENCY_HZ, env);
            const expected = 10 * Math.log10(10 ** (lt / 10) + others.reduce((s, o) => s + 10 ** (sourceLevelAtPoint(o, p, env, 'program', 'A') / 10), 0));
            expect(level(p)).toBeCloseTo(expected, 6);
        }
    });

    it('una caja en eje: L = SPL − 20·log10 r − α(2 kHz)·r (cálculo independiente)', () => {
        const one: AppState = { ...REFERENCE_STATE, mainPASetup: 'mono', paBoxCount: 1, splayAngles: '0', paHeight: 1.7, subBoxCount: 0, towers: [] } as AppState;
        const e = systemMapEnv(one);
        const level = createSystemLevelEvaluator(one, e);
        const r = 50;
        const pKPa = 101.325; // altitud 0
        const alpha = attenuationCoefficient(pKPa, e.temperature + 273.15, e.humidity, 2000);
        expect(level({ x: 0, y: r, z: 1.7 })).toBeCloseTo(147 - 20 * Math.log10(r) - alpha * r, 6);
    });

    it('sin pesos inventados: duplicar las cajas de un array recto sube +3.01 dB en campo lejano (antes +6.02 dB con 20·log10 N)', () => {
        const straight = (n: number) => ({ ...REFERENCE_STATE, mainPASetup: 'mono', paBoxCount: n, splayAngles: new Array(n).fill(0).join(','), paHeight: 4, subBoxCount: 0, towers: [] } as AppState);
        const p = { x: 0, y: 300, z: 1.7 };
        const d = createSystemLevelEvaluator(straight(12), env)(p) - createSystemLevelEvaluator(straight(6), env)(p);
        expect(d).toBeCloseTo(10 * Math.log10(2), 1);
    });

    it('torre en pies: 196.85 ft da el mismo nivel que 60 m (antes se leía como 196.85 m)', () => {
        const ft: AppState = { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], distance: 196.85, distanceUnit: 'ft' }] } as AppState;
        const p = { x: -8, y: 66, z: 1.7 };
        expect(createSystemLevelEvaluator(ft, env)(p)).toBeCloseTo(createSystemLevelEvaluator(REFERENCE_STATE, env)(p), 2);
    });
});

describe('Proyecto de referencia', () => {
    const only = (over: Partial<AppState>) => createSystemLevelEvaluator({ ...REFERENCE_STATE, ...over } as AppState, env);
    const paOnly = only({ towers: [], subBoxCount: 0 });
    const towersOnly = only({ paBoxCount: 0, subBoxCount: 0 });

    it('a 30 m el PA domina: 115.6 dB LEQ frente a 91.5 dB de las torres (antes el PA quedaba 42.2 dB por DEBAJO)', () => {
        const p = { x: 0, y: 30, z: 1.7 };
        expect(paOnly(p) - CREST).toBeCloseTo(115.6, 1);
        expect(towersOnly(p) - CREST).toBeCloseTo(91.5, 1);
        // Sistema: 117.8 → 115.7 dB desde la ronda 4. Los subs (splEngine) ya no son una fuente
        // puntual con +10·log10 N (plano) sino la suma coherente por bandas de los 12 KS28 PONDERADA A
        // (el color compara con el objetivo en dB(A)): 110.63 dB(A) de pico, 98.63 LAeq a 30 m
        // (scripts/ronda4_line_sum_ref.py; sin ponderar serían 136.02 / 124.02 dB). Energía con el PA
        // y las torres: 10·log10(10^11.56 + 10^9.863 + 10^9.15) = 115.7 dB.
        expect(createSystemLevelEvaluator(REFERENCE_STATE, env)(p) - CREST).toBeCloseTo(115.66, 1);
    });

    it('detrás del escenario (PA mono, 30 m) el nivel cae 20.1 dB ≈ el lóbulo horizontal del K2 a 180°: −20·log10(70/720) = 20.2 dB', () => {
        // Antes: −20 dB fijos "detrás del escenario" sin relación con el modelo de caja.
        const mono = only({ mainPASetup: 'mono', towers: [], subBoxCount: 0 });
        const drop = mono({ x: 0, y: 30, z: 1.7 }) - mono({ x: 0, y: -30, z: 1.7 });
        expect(drop).toBeCloseTo(-20 * Math.log10(70 / 720), 0);
        expect(drop).toBeCloseTo(20.1, 1);
    });

    it('la malla del visor (128 × 128, 120 m) guarda LEQ = programa − 12 dB con fila ↔ profundidad y columna ↔ ancho', () => {
        const g = computeSystemLeqGrid(REFERENCE_STATE, 128, 120);
        expect(g.leq).toHaveLength(128 * 128);
        expect(g.targetLeq).toBe(105);
        expect(g.crestFactorDb).toBe(12);
        // celda (py, px) ↔ (x, y) = (px·120/128 − 60, py·120/128 − 60): py = 96 → y = 30 m, px = 64 → x = 0
        const level = createSystemLevelEvaluator(REFERENCE_STATE, env);
        expect(g.leq[96 * 128 + 64]).toBeCloseTo(level({ x: 0, y: 30, z: 1.7 }) - 12, 3);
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
