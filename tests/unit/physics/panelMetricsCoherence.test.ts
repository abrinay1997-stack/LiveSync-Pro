import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { enrichAnalysisWithExistingData } from '../../../utils/physics/unifiedAnalysis/resultIntegrator';
import {
    buildSystemSources,
    buildCoverageAreaGrid,
    coverageAreaExtents,
    systemLevelAtPoint,
    sourceLevelAtPoint,
    SplEnv
} from '../../../utils/physics/splEngine';
import { aWeightingDb } from '../../../utils/physics/thirdOctave';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';
import type { UnifiedAnalysisResult } from '../../../utils/physics/unifiedAnalysis/types';

/**
 * COHERENCIA DE LAS "MÉTRICAS SPL DEL SISTEMA INTEGRADO" (ronda 4 de la auditoría 2026-10, corrección 4)
 *
 * Antes: mín./máx./prom. = pico de programa PLANO (Z) de splEngine sobre una malla de 3 m hasta la
 * distancia objetivo, y la cobertura = la del mapa de 1 kHz (LEQ de banda contra objetivo por banda)
 * sobre otra área. Proyecto de referencia: 131.4 / 147.0 / 138.3 dB y 100 %, mezclando dominios
 * (y comparando con un objetivo que la UI declara en dB(A) LEQ).
 * Ahora las cinco métricas salen del MISMO cálculo: LAeq estimado = suma por bandas de splEngine
 * ponderada A (IEC 61672-1:2013) − 12 dB de cresta, sobre el área del mapa por bandas, malla 25 × 25.
 */

const env: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.99 };
const emptyBase = (): UnifiedAnalysisResult => ({
    metrics: {}, warnings: [], recommendations: [], summary: { categoryScores: {}, oneLiner: '', paragraph: '' }, processorPreset: {}
} as unknown as UnifiedAnalysisResult);

const panel = (state: AppState) => enrichAnalysisWithExistingData(emptyBase(), runSystemSimulation(state), state).metrics;

describe('Panel del análisis unificado: una sola base (LAeq ponderado A sobre el área del mapa)', () => {

    it('IEC 61672-1 ponderación A en los valores de control de la Tabla 3: 63 Hz −26.2, 1 kHz 0.0, 10 kHz −2.5 dB', () => {
        expect(aWeightingDb(63)).toBeCloseTo(-26.2, 1);
        expect(aWeightingDb(1000)).toBeCloseTo(0, 2);
        expect(aWeightingDb(10000)).toBeCloseTo(-2.5, 1);
    });

    it('mín./máx./prom./cobertura se recalculan exactamente desde splEngine con la misma malla', () => {
        const m = panel(REFERENCE_STATE);
        const c = runSystemSimulation(REFERENCE_STATE).soundSpeed; // la c exacta del motor (Cramer)
        const grid = buildCoverageAreaGrid(REFERENCE_STATE, 25);
        const sources = buildSystemSources(REFERENCE_STATE, c);
        const leq = grid.map(p => systemLevelAtPoint(sources, p, { ...env, speedOfSound: c }, 'program', 'A') - 12);
        const avg = 10 * Math.log10(leq.reduce((s, l) => s + 10 ** (l / 10), 0) / leq.length);
        expect(m.minSPL).toBeCloseTo(Math.min(...leq), 6);
        expect(m.maxSPL).toBeCloseTo(Math.max(...leq), 6);
        expect(m.avgSPL).toBeCloseTo(avg, 6);
        expect(m.coverage6dB).toBeCloseTo(100 * leq.filter(l => l >= REFERENCE_STATE.targetSPL - 6).length / leq.length, 6);
        expect(m.levelBasis?.sampleCount).toBe(625);
    });

    it('proyecto de referencia: 109.7 / 125.2 / 116.2 dB(A) LAeq y 100 % (antes 131.4 / 147.0 / 138.3 dB de pico plano)', () => {
        const m = panel(REFERENCE_STATE);
        expect(m.minSPL).toBeCloseTo(109.7, 1);
        expect(m.maxSPL).toBeCloseTo(125.2, 1);
        expect(m.avgSPL).toBeCloseTo(116.2, 1);
        // El sistema tiene ~11 dB de margen LAeq medio sobre 105 dB(A): el 100 % es físico, no un
        // tope (la cobertura responde al objetivo, ver el test siguiente).
        expect(m.coverage6dB).toBe(100);
    });

    it('la cobertura responde al objetivo (antes venía del mapa de 1 kHz): 120 dB(A) → < 100 %', () => {
        const hi = panel({ ...REFERENCE_STATE, targetSPL: 120 });
        expect(hi.coverage6dB).toBeLessThan(100);
        expect(hi.coverage6dB).toBeGreaterThan(0);
        // Mismos niveles: el objetivo no cambia la física
        expect(hi.avgSPL).toBeCloseTo(panel(REFERENCE_STATE).avgSPL, 6);
    });

    it('área = la del mapa por bandas (5 → 60 m, 40 m de ancho en el proyecto de referencia)', () => {
        const a = coverageAreaExtents(REFERENCE_STATE);
        expect(a).toEqual({ depthMin: 5, depthMax: 60, halfWidth: 20 });
        const bf = runSystemSimulation(REFERENCE_STATE).acousticAnalysis.beamformingAnalysis!;
        expect(bf.heatmaps[0].grid.zMax).toBe(60);
        expect(bf.heatmaps[0].grid.xMax).toBe(20);
    });

    it('con ponderación A los subs ya no fijan el nivel: 12 KS28 a 30 m 110.63 dB(A) frente a 136.02 dB planos', () => {
        // Referencia independiente: scripts/ronda4_line_sum_ref.py (apartados 2 y 3).
        const subs = buildSystemSources(REFERENCE_STATE, 343.99).find(s => s.kind === 'sub')!;
        const p = { x: 0, y: 30, z: 1.7 };
        expect(sourceLevelAtPoint(subs, p, env, 'program', 'Z')).toBeCloseTo(136.023, 2);
        expect(sourceLevelAtPoint(subs, p, env, 'program', 'A')).toBeCloseTo(110.629, 2);
    });
});
