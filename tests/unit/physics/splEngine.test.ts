import { describe, it, expect } from 'vitest';
import {
    arrayGainCoherent,
    arrayGainProgram,
    buildSystemSources,
    systemLevelAtPoint,
    systemStats,
    buildAudienceGrid,
    systemHeadroomLeq,
    DEFAULT_CREST_FACTOR_DB,
    SplEnv
} from '../../../utils/physics/splEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

const env: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343 };

describe('splEngine: ganancia de array única (F2.2)', () => {
    it('coherente = +6 dB por duplicación', () => {
        expect(arrayGainCoherent(1)).toBeCloseTo(0, 6);
        expect(arrayGainCoherent(2)).toBeCloseTo(6.02, 1);
        expect(arrayGainCoherent(4)).toBeCloseTo(12.04, 1);
        expect(arrayGainCoherent(12)).toBeCloseTo(21.58, 1);
    });
    it('programa = +3 dB por duplicación', () => {
        expect(arrayGainProgram(2)).toBeCloseTo(3.01, 1);
        expect(arrayGainProgram(4)).toBeCloseTo(6.02, 1);
        expect(arrayGainProgram(12)).toBeCloseTo(10.79, 1);
    });
    it('0 cajas → 0 dB (sin NaN)', () => {
        expect(arrayGainCoherent(0)).toBe(0);
        expect(arrayGainProgram(0)).toBe(0);
    });
});

describe('splEngine: la suma contempla TODAS las fuentes (§7 / B3)', () => {
    const sources = buildSystemSources(REFERENCE_STATE, 343);

    it('construye PA L/R + subs + torres (referencia estéreo + 2 torres)', () => {
        const kinds = sources.map(s => s.kind);
        expect(kinds.filter(k => k === 'pa').length).toBe(2);      // estéreo L/R
        expect(kinds.filter(k => k === 'sub').length).toBe(1);      // cluster de subs
        expect(kinds.filter(k => k === 'tower').length).toBe(2);    // 2 posiciones
    });

    it('CRITERIO CENTRAL: quitar los subs BAJA el nivel del sistema en un punto', () => {
        const point = { x: 0, y: 15, z: 1.7 };
        const withSubs = systemLevelAtPoint(sources, point, env);
        const noSubs = systemLevelAtPoint(sources.filter(s => s.kind !== 'sub'), point, env);
        expect(withSubs).toBeGreaterThan(noSubs);
        // Antes, apagar los subs no cambiaba ningún número principal
        expect(withSubs - noSubs).toBeGreaterThan(0.5);
    });

    it('quitar las torres BAJA el nivel en un punto lejano cercano a la torre', () => {
        const nearTower = { x: 0, y: 58, z: 1.7 };
        const withTowers = systemLevelAtPoint(sources, nearTower, env);
        const noTowers = systemLevelAtPoint(sources.filter(s => s.kind !== 'tower'), nearTower, env);
        expect(withTowers).toBeGreaterThan(noTowers);
    });

    it('estéreo: el eje central recibe aporte de ambos hangs (no de uno solo)', () => {
        const center = { x: 0, y: 20, z: 1.7 };
        const both = systemLevelAtPoint(sources.filter(s => s.kind === 'pa'), center, env);
        const oneHang = systemLevelAtPoint(sources.filter(s => s.id === 'pa-L'), center, env);
        // Dos hangs simétricos equidistantes del centro ≈ +3 dB sobre uno (energía)
        expect(both - oneHang).toBeCloseTo(3.01, 1);
    });
});

describe('splEngine: promedio ENERGÉTICO, no aritmético de dB (C4)', () => {
    it('systemStats.avg usa energía (≥ media aritmética de los mismos dB)', () => {
        const sources = buildSystemSources(REFERENCE_STATE, 343);
        const grid = buildAudienceGrid(REFERENCE_STATE, 4);
        const stats = systemStats(sources, grid, env, REFERENCE_STATE.targetSPL);

        // Recalcular media aritmética de los mismos puntos
        const levels = grid.map(p => systemLevelAtPoint(sources, p, env));
        const arithmetic = levels.reduce((a, b) => a + b, 0) / levels.length;

        expect(stats.avg).toBeGreaterThanOrEqual(arithmetic - 1e-6);
        expect(stats.sampleCount).toBe(grid.length);
        expect(stats.max).toBeGreaterThanOrEqual(stats.avg);
        expect(stats.avg).toBeGreaterThanOrEqual(stats.min);
    });
});

describe('splEngine: headroom LEQ con factor de cresta (D1)', () => {
    it('resta el factor de cresta a la capacidad pico', () => {
        expect(systemHeadroomLeq(120, 100, 12)).toBe(8);   // (120−12)−100
        expect(systemHeadroomLeq(120, 100, 0)).toBe(20);    // sin cresta = pico
    });
    it('default de cresta = 12 dB', () => {
        expect(systemHeadroomLeq(120, 100)).toBe(120 - DEFAULT_CREST_FACTOR_DB - 100);
    });
});
