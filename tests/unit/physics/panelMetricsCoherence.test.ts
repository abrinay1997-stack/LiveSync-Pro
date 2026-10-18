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
 *
 * Ronda 4B (MED-1): las métricas se dan EN OPERACIÓN (systemLevelMetrics.ts): el sistema se ajusta
 * con un trim global drive = min(0, objetivo − L_obj) para dar el objetivo en el punto objetivo
 * (0, targetDistance, 1.7 m), y la cobertura cuenta L(p) + drive ≥ objetivo − 6 dB. Antes contaba
 * L(p) a PLENA POTENCIA (capacidad): 100 % para cualquier objetivo ≤ 115.7 dB(A) en el proyecto
 * de referencia. La capacidad (headroom y estadísticas a plena potencia) va aparte en levelBasis.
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

    it('mín./máx./prom./cobertura se recalculan exactamente desde splEngine con la misma malla (en operación)', () => {
        const m = panel(REFERENCE_STATE);
        const c = runSystemSimulation(REFERENCE_STATE).soundSpeed; // la c exacta del motor (Cramer)
        const e = { ...env, speedOfSound: c };
        const grid = buildCoverageAreaGrid(REFERENCE_STATE, 25);
        const sources = buildSystemSources(REFERENCE_STATE, c);
        const leq = grid.map(p => systemLevelAtPoint(sources, p, e, 'program', 'A') - 12);
        // Trim global de operación: el punto objetivo (0, 30, 1.7) queda exactamente en el objetivo.
        const lObj = systemLevelAtPoint(sources, { x: 0, y: REFERENCE_STATE.targetDistance, z: 1.7 }, e, 'program', 'A') - 12;
        const drive = Math.min(0, REFERENCE_STATE.targetSPL - lObj);
        const op = leq.map(l => l + drive);
        const avg = 10 * Math.log10(op.reduce((s, l) => s + 10 ** (l / 10), 0) / op.length);
        expect(m.minSPL).toBeCloseTo(Math.min(...op), 6);
        expect(m.maxSPL).toBeCloseTo(Math.max(...op), 6);
        expect(m.avgSPL).toBeCloseTo(avg, 6);
        expect(m.coverage6dB).toBeCloseTo(100 * op.filter(l => l >= REFERENCE_STATE.targetSPL - 6).length / op.length, 6);
        expect(m.levelBasis?.sampleCount).toBe(625);
        expect(m.levelBasis?.operation?.offsetDb).toBeCloseTo(drive, 9);
        expect(m.levelBasis?.fullPower?.avg).toBeCloseTo(10 * Math.log10(leq.reduce((s, l) => s + 10 ** (l / 10), 0) / leq.length), 6);
    });

    it('proyecto de referencia EN OPERACIÓN a 105 dB(A): 97.7 / 113.2 / 104.2 dB(A) y cobertura 93.6 % (antes 100 % a plena potencia)', () => {
        const m = panel(REFERENCE_STATE);
        // Antes (ronda 4) este test fijaba 109.7 / 125.2 / 116.2 dB(A) y 100 %: niveles A PLENA
        // POTENCIA, comparados con el objetivo. Eso mide capacidad: el 100 % salía igual para
        // cualquier objetivo ≤ 115.7 dB(A). Con el sistema ajustado a 105 dB(A) en el punto
        // objetivo (drive = 105 − 117.02 = −12.02 dB), 40 de los 625 puntos quedan más de 6 dB
        // por debajo: 585/625 = 93.6 %. Referencia independiente: script del auditor
        // map_vs_panel.ts ("operando al objetivo 93.6 %").
        expect(m.minSPL).toBeCloseTo(97.73, 1);
        expect(m.maxSPL).toBeCloseTo(113.23, 1);
        expect(m.avgSPL).toBeCloseTo(104.18, 1);
        expect(m.coverage6dB).toBeCloseTo(93.6, 6);
        // La variación no depende del trim: 15.5 dB como antes.
        expect(m.maxSPL - m.minSPL).toBeCloseTo(15.5, 1);
        // Capacidad, aparte: los niveles a plena potencia del test anterior y el headroom del motor.
        expect(m.levelBasis!.fullPower!.min).toBeCloseTo(109.7, 1);
        expect(m.levelBasis!.fullPower!.max).toBeCloseTo(125.2, 1);
        expect(m.levelBasis!.fullPower!.avg).toBeCloseTo(116.2, 1);
        expect(m.levelBasis!.fullPower!.coverage6dB).toBe(100);
        expect(m.levelBasis!.operation!.capacityAtTargetDbA).toBeCloseTo(117.02, 2);
        expect(m.levelBasis!.operation!.headroomDb).toBeCloseTo(runSystemSimulation(REFERENCE_STATE).acousticAnalysis.systemHeadroom, 9);
    });

    it('la cobertura en operación no depende del objetivo mientras haya headroom (95 / 105 / 115 → 93.6 %); sin headroom (120) opera a plena potencia: 50.2 %', () => {
        const lo = panel({ ...REFERENCE_STATE, targetSPL: 95 });
        const mid = panel(REFERENCE_STATE);
        const hi115 = panel({ ...REFERENCE_STATE, targetSPL: 115 });
        expect(lo.coverage6dB).toBeCloseTo(93.6, 6);
        expect(hi115.coverage6dB).toBeCloseTo(93.6, 6);
        // El trim desplaza los niveles en operación (−10 dB de 105 a 95), no la física.
        expect(mid.avgSPL - lo.avgSPL).toBeCloseTo(10, 6);
        expect(lo.levelBasis!.fullPower!.avg).toBeCloseTo(mid.levelBasis!.fullPower!.avg, 9);
        const hi = panel({ ...REFERENCE_STATE, targetSPL: 120 });
        expect(hi.levelBasis!.operation!.offsetDb).toBe(0);
        expect(hi.levelBasis!.operation!.headroomDb).toBeCloseTo(-2.98, 2);
        expect(hi.coverage6dB).toBeCloseTo(50.24, 2);
        expect(hi.avgSPL).toBeCloseTo(mid.levelBasis!.fullPower!.avg, 6);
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
