import { describe, it, expect } from 'vitest';
import {
    calculateSubMainArrivalAlignment,
    calculateSubMainAlignment,
    SUB_ACOUSTIC_CENTRE_HEIGHT_M,
    LISTENER_EAR_HEIGHT_M
} from '../../../utils/physics/alignment';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { enrichAnalysisWithExistingData } from '../../../utils/physics/unifiedAnalysis/resultIntegrator';
import type { UnifiedAnalysisResult } from '../../../utils/physics/unifiedAnalysis/types';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * ALINEACIÓN SUB ↔ MAIN CON GEOMETRÍA (auditoría física 2026-10, HIGH)
 *
 * Antes: delay de sub = subDistance/c → con subs en la línea del PA daba 0 ms
 * y "+6 dB" aunque el main estuviera colgado a 12 m.
 * Ahora: Δt = (|P_main − L| − |P_sub − L|)/c en un oyente de referencia (FOH o
 * 2/3 de la profundidad), y la suma en fc con G = 10·log10(2 + 2·cos φ).
 *
 * Cálculo independiente de referencia (ejemplo de la auditoría):
 *   main a 12 m, oyente a 20 m (oído 1.7 m), sub en el suelo (centro 0.5 m), c = 343 m/s
 *   |P_main − L| = √(20² + 10.3²) = 22.4964 m
 *   |P_sub − L|  = √(20² + 1.2²)  = 20.0360 m
 *   Δt = 2.4604 / 343 = 7.173 ms
 *   φ(80 Hz) = 360·80·0.007173 = 206.6°  → G = 10·log10(2 + 2·cos 206.6°) = −6.75 dB
 */

const C = 343;

describe('Alineación sub↔main con geometría real', () => {

    it('ejemplo de la auditoría: PA a 12 m, oyente a 20 m → Δt ≈ 7.2 ms (antes 0 ms)', () => {
        const r = calculateSubMainArrivalAlignment({
            mainPosition: { x: 0, y: 0, z: 12 },
            subPosition: { x: 0, y: 0, z: SUB_ACOUSTIC_CENTRE_HEIGHT_M },
            listener: { x: 0, y: 20, z: LISTENER_EAR_HEIGHT_M },
            crossoverFreq: 80,
            speedOfSound: C,
            filterType: 'LR24'
        });
        expect(r.mainPathM).toBeCloseTo(22.4964, 3);
        expect(r.subPathM).toBeCloseTo(20.0360, 3);
        expect(r.arrivalDifferenceMs).toBeCloseTo(7.173, 2);
        expect(r.subDelayMs).toBeCloseTo(7.173, 2);
        expect(r.mainDelayMs).toBe(0);
        // Sin delay: 206.6° a 80 Hz → −6.75 dB (la auditoría daba −6.7 dB)
        expect(r.uncompensatedPhaseDeg).toBeCloseTo(206.6, 0);
        expect(r.uncompensatedSummationDb).toBeCloseTo(-6.75, 1);
        // Con el delay y la polaridad recomendados, LR24 suma en fase: +6.02 dB
        expect(r.residualPhaseDeg).toBeCloseTo(0, 6);
        expect(r.residualSummationDb).toBeCloseTo(6.02, 2);
        expect(r.polarityInvert).toBe(false);
    });

    it('el estado del proyecto usa FOH como referencia y la altura del PA', () => {
        const state = {
            ...REFERENCE_STATE,
            mainPASetup: 'mono',
            paHeight: 12,
            fohDistance: 20,
            subDistance: 0
        } as AppState;
        const r = calculateSubMainAlignment(state, C);
        expect(r.referenceSource).toBe('foh');
        expect(r.referenceDistanceM).toBe(20);
        expect(r.arrivalDifferenceMs).toBeCloseTo(7.173, 2);
    });

    it('sin FOH la referencia es 2/3 de la profundidad de audiencia', () => {
        const state = { ...REFERENCE_STATE, mainPASetup: 'mono', fohDistance: 0, targetDistance: 30 } as AppState;
        const r = calculateSubMainAlignment(state, C);
        expect(r.referenceSource).toBe('two_thirds_depth');
        expect(r.referenceDistanceM).toBeCloseTo(20, 6);
        // PA a 6 m: √(20² + 4.3²) − √(20² + 1.2²) = 20.4570 − 20.0360 = 0.4210 m → 1.227 ms
        expect(r.arrivalDifferenceMs).toBeCloseTo(1.227, 2);
    });

    it('subs muy por detrás del PA: el main llega antes y es el main el que se retrasa', () => {
        const r = calculateSubMainArrivalAlignment({
            mainPosition: { x: 0, y: 0, z: 6 },
            subPosition: { x: 0, y: -5, z: SUB_ACOUSTIC_CENTRE_HEIGHT_M },
            listener: { x: 0, y: 20, z: LISTENER_EAR_HEIGHT_M },
            crossoverFreq: 80,
            speedOfSound: C,
            filterType: 'LR24'
        });
        // √(25² + 1.2²) − √(20² + 4.3²) = 25.0288 − 20.4570 = 4.5718 m → 13.33 ms
        expect(r.arrivalDifferenceMs).toBeCloseTo(-13.33, 1);
        expect(r.subDelayMs).toBe(0);
        expect(r.mainDelayMs).toBeCloseTo(13.33, 1);
        expect(r.uncompensatedPhaseDeg).toBeGreaterThanOrEqual(0);
        expect(r.uncompensatedPhaseDeg).toBeLessThan(360);
    });

    it('BW12: residuo de 180° corregido con inversión de polaridad', () => {
        const r = calculateSubMainArrivalAlignment({
            mainPosition: { x: 0, y: 0, z: 12 },
            subPosition: { x: 0, y: 0, z: SUB_ACOUSTIC_CENTRE_HEIGHT_M },
            listener: { x: 0, y: 20, z: LISTENER_EAR_HEIGHT_M },
            crossoverFreq: 80,
            speedOfSound: C,
            filterType: 'BW12'
        });
        expect(r.polarityInvert).toBe(true);
        expect(r.residualSummationDb).toBeCloseTo(6.02, 2);
        // Sin delay: 206.6° + 180° = 26.6° → +5.5 dB (la fase del filtro se suma)
        expect(r.uncompensatedPhaseDeg).toBeCloseTo(26.6, 0);
    });

    it('simulación completa del proyecto de referencia: delay de sub > 0 y coherente con la fase del análisis', () => {
        const res = runSystemSimulation(REFERENCE_STATE);
        const sm = res.subMainAlignment!;
        expect(sm).toBeDefined();
        // Estéreo 12 m de escenario, PA a 6 m, FOH a 40 m, subs en la línea de PA (x = 0):
        // √(6² + 40² + 4.3²) − √(40² + 1.2²) = 40.6754 − 40.0180 = 0.6574 m
        expect(sm.mainPathM - sm.subPathM).toBeCloseTo(0.6574, 3);
        expect(res.subAlignmentDelay).toBeCloseTo((0.6574 / res.soundSpeed) * 1000, 2);
        expect(res.subAlignmentDelay).toBeGreaterThan(1.8); // antes 0 ms
        // La fase del análisis acústico usa la misma diferencia de camino
        expect(res.acousticAnalysis.phaseAlignment.recommendedSubDelay).toBeCloseTo(res.subAlignmentDelay, 1);
        expect(res.subPolarityInvert).toBe(false); // LR24
    });
});

describe('End-fire: centro acústico equivalente (integración de la ronda 5, pendiente de la 5A)', () => {
    // subArrayLayout.ts: caja i (0 = la más trasera) en y_i = subDistance − (N−1−i)·d con retardo
    // i·d/c. Hacia el público llegan todas a la vez que la caja trasera sin retardo, así que el
    // delay sub↔main debe medirse desde (N−1)·d detrás de la caja frontal. Antes se tomaba la caja
    // frontal sin su retardo de procesado: con 4 cajas, 13 ms cortos; con 12, ≈ 48 ms.
    const base = { ...REFERENCE_STATE, mainPASetup: 'mono', paHeight: 12, fohDistance: 20, subDistance: 0, subBoxCount: 4 } as AppState;
    const dz = LISTENER_EAR_HEIGHT_M - SUB_ACOUSTIC_CENTRE_HEIGHT_M;

    it('llegada de cada caja (vuelo + retardo) = llegada de la caja trasera; el delay la incluye', () => {
        const omni = calculateSubMainAlignment({ ...base, subArrayMode: 'omni' } as AppState, C);
        const ef = calculateSubMainAlignment({ ...base, subArrayMode: 'end-fire' } as AppState, C);
        const arrivalsMs = [0, 1, 2, 3].map(i => (Math.hypot(20 + (3 - i) * 1.5, dz) + i * 1.5) / C * 1000);
        // Casi en el eje (oyente 1.2 m por encima del centro acústico, a 20 m): llegan juntas
        expect(Math.max(...arrivalsMs) - Math.min(...arrivalsMs)).toBeLessThan(0.02);
        // El sub llega más tarde exactamente lo que tarda la caja trasera frente a la frontal sin retardo
        const frontUndelayedMs = Math.hypot(20, dz) / C * 1000;
        expect(omni.arrivalDifferenceMs - ef.arrivalDifferenceMs).toBeCloseTo(arrivalsMs[0] - frontUndelayedMs, 6);
        expect(omni.arrivalDifferenceMs - ef.arrivalDifferenceMs).toBeCloseTo(4.5 / C * 1000, 1); // ≈ 13.1 ms
    });

    it('12 cajas: ≈ 48 ms más de llegada del sub; CSA y omni sin cambio', () => {
        const s12 = { ...base, subBoxCount: 12 } as AppState;
        const omni = calculateSubMainAlignment({ ...s12, subArrayMode: 'omni' } as AppState, C);
        const csa = calculateSubMainAlignment({ ...s12, subArrayMode: 'cardioid' } as AppState, C);
        const ef = calculateSubMainAlignment({ ...s12, subArrayMode: 'end-fire' } as AppState, C);
        expect(csa.arrivalDifferenceMs).toBe(omni.arrivalDifferenceMs);
        const extraMs = omni.arrivalDifferenceMs - ef.arrivalDifferenceMs;
        expect(extraMs).toBeGreaterThan(47.5);
        expect(extraMs).toBeLessThan(11 * 1.5 / C * 1000 + 1e-9); // ≤ (N−1)·d/c (el desnivel acorta un poco)
    });
});

describe('Main retrasado (end-fire): torres, front fill y preset lo heredan (auditoría ronda 5, A1)', () => {
    // Con un end-fire de 12 cajas el sub llega ≈ 46 ms después que el main en FOH → se retrasa el main.
    // Las torres se alinean con la llegada del main: si el main se retrasa y la torre no, la torre
    // llega ANTES que el main en su zona (precedencia invertida). Referencia independiente del auditor:
    // Delay 1 = 185.82 + 46.04 = 231.86 ms.
    const ef = { ...REFERENCE_STATE, subArrayMode: 'end-fire', frontFill: { ...REFERENCE_STATE.frontFill, enabled: true } } as AppState;
    const omni = { ...ef, subArrayMode: 'omni' } as AppState;
    const rEf = runSystemSimulation(ef);
    const rOmni = runSystemSimulation(omni);
    const mainDelay = rEf.subMainAlignment!.mainDelayMs;

    it('el main se retrasa ≈ 46 ms y la fila del Main PA lo muestra', () => {
        expect(mainDelay).toBeCloseTo(46.04, 1);
        expect(rEf.subAlignmentDelay).toBe(0);
        expect(rEf.towers[0].id).toContain('Main PA');
        expect(rEf.towers[0].delayTime).toBeCloseTo(mainDelay, 9);
        expect(rOmni.towers[0].delayTime).toBe(rOmni.subMainAlignment!.mainDelayMs);
    });

    it('cada torre y el front fill suman el retardo del main', () => {
        const byId = (r: typeof rEf, id: string) => r.towers.find(t => t.id === id)!;
        expect(byId(rEf, 'Delay 1').delayTime).toBeCloseTo(231.86, 1);
        for (const t of rOmni.towers.slice(1)) {
            expect(byId(rEf, t.id).delayTime - t.delayTime).toBeCloseTo(mainDelay - rOmni.subMainAlignment!.mainDelayMs, 9);
        }
        expect(rOmni.towers.some(t => t.id === 'Frontfill Zone')).toBe(true);
    });

    it('preset del procesador: main con su retardo, subs a 0 ms, torres con el total', () => {
        const base = { metrics: {}, warnings: [], recommendations: [], summary: { categoryScores: {}, oneLiner: '', paragraph: '' }, processorPreset: {} } as unknown as UnifiedAnalysisResult;
        const preset = enrichAnalysisWithExistingData(base, rEf, ef).processorPreset.sourceSettings;
        expect(preset.find(s => s.sourceId === 'main-pa')!.delay).toBeCloseTo(mainDelay, 9);
        expect(preset.find(s => s.sourceId === 'subwoofers')!.delay).toBe(0);
        expect(preset.find(s => s.sourceName === 'Delay 1')!.delay).toBeCloseTo(231.86, 1);
    });
});
