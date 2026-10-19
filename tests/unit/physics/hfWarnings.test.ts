import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import {
    calculateCouplingEfficiency,
    calculateFrequencyDependentCoupling,
    effectiveElementCount,
    elementDirectivityDb,
    computeLineArrayChain
} from '../../../utils/physics';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

/**
 * AVISOS DE HF (ronda 4B de la auditoría física 2026-10, MED-4)
 *
 * Antes: "EFICIENCIA HF BAJA" si la ganancia de campo lejano a 8 kHz hacia el oyente no llegaba al 50 %
 * de 20·log10 N (techo de un array RECTO en su eje), y "ADVERTENCIA/ALERTA HF … grating lobes" si
 * lf − hf > 10/15 dB. En un J-array a 8 kHz solo 2–4 cajas apuntan a cada oyente (Urban, Heil & Bauman,
 * JAES 51(10), 2003): saltaban en todo arreglo realista, y con splays 0,1,…,8,8,8,8 aparecía un aviso de
 * grating lobes que es la curvatura de la J. Se retiran (la cobertura HF real la vigila el mapa por
 * bandas) y la eficiencia pasa a medirse frente a N_ef,D = Σ_i D_i (cajas que apuntan al oyente).
 */

const H = 0.35, C = 343.99, V = 10;
const THETA = Math.atan(4.3 / 30) * 180 / Math.PI; // oyente objetivo del proyecto de referencia (8.16° abajo)
const SPLAYS_REF = '1,1,2,2,3,3,4,4,5,5,6';
const hfWarnings = (w: string[]) => w.filter(x => /EFICIENCIA HF|ADVERTENCIA HF|ALERTA HF|Posibles grating lobes|Grating lobes severos/.test(x));

describe('N_ef y eficiencia frente a las cajas que apuntan al oyente', () => {
    it('array recto en su eje: N_ef,D = N y eficiencia 100 % (techo 20·log10 N)', () => {
        const s = new Array(12).fill(0).join(',');
        const n = effectiveElementCount(12, s, H, 0, 8000, C, { nominalVerticalDeg: V });
        expect(n.weighted).toBeCloseTo(12, 9);
        expect(n.withinCoverage).toBe(12);
        expect(calculateFrequencyDependentCoupling(12, s, H, 0, 8000, C, { nominalVerticalDeg: V })).toBeCloseTo(20 * Math.log10(12), 6);
        expect(calculateCouplingEfficiency(12, s, H, 0, 8000, C, { nominalVerticalDeg: V })).toBeCloseTo(100, 6);
    });

    it('proyecto de referencia a 8 kHz: 4 cajas dentro de ±5° del oyente, N_ef,D = 4.85 y eficiencia 40.5 % (antes 16.4 % frente a 20·log10 12)', () => {
        const n = effectiveElementCount(12, SPLAYS_REF, H, THETA, 8000, C, { nominalVerticalDeg: V });
        expect(n.elementCoverageDeg).toBeCloseTo(10, 6);
        expect(n.withinCoverage).toBe(4); // inclinaciones 4°, 6°, 9° y 12° frente a θ = 8.16°
        // Cálculo directo de Σ D_i con la directividad del elemento y la cadena real
        const tilts = computeLineArrayChain(12, SPLAYS_REF.split(',').map(Number), H).tilts;
        const p = { nominalVerticalDeg: V, nominalHorizontalDeg: 90, elementHeight: H, speedOfSound: C };
        const sumD = tilts.reduce((s, t) => s + 10 ** (elementDirectivityDb(0, -THETA + t, 8000, p) / 20), 0);
        expect(n.weighted).toBeCloseTo(sumD, 9);
        expect(20 * Math.log10(n.weighted)).toBeCloseTo(13.72, 2);
        const g = calculateFrequencyDependentCoupling(12, SPLAYS_REF, H, THETA, 8000, C, { nominalVerticalDeg: V });
        const eff = calculateCouplingEfficiency(12, SPLAYS_REF, H, THETA, 8000, C, { nominalVerticalDeg: V });
        expect(eff).toBeCloseTo(100 * 10 ** (g / 20) / sumD, 9);
        expect(eff).toBeCloseTo(40.5, 1);
        // El criterio anterior: 100·10^((G − 20·log10 12)/20) = 16 %
        expect(100 * 10 ** ((g - 20 * Math.log10(12)) / 20)).toBeCloseTo(16.4, 1);
    });
});

describe('Avisos estructurales de HF', () => {
    it('proyecto de referencia: sin "EFICIENCIA HF BAJA" (antes 16 %) ni avisos de HF por lf − hf', () => {
        const r = runSystemSimulation(REFERENCE_STATE);
        expect(hfWarnings(r.acousticAnalysis.structuralWarnings)).toEqual([]);
        expect(r.acousticAnalysis.hfCouplingEfficiency).toBeCloseTo(40.5, 1);
    });

    it('J de splays 0,1,…,8,8,8,8: sin el falso "ADVERTENCIA HF … Posibles grating lobes" (lf − hf = 13.9 dB era la curvatura)', () => {
        const st = { ...REFERENCE_STATE, splayAngles: '0,1,2,3,4,5,6,7,8,8,8,8' } as AppState;
        const r = runSystemSimulation(st);
        const a = r.acousticAnalysis;
        expect(a.lfCouplingGain - a.hfCouplingGain).toBeGreaterThan(10); // la condición que disparaba el aviso
        expect(hfWarnings(a.structuralWarnings)).toEqual([]);
    });

    it('la falta real de HF sigue avisada por el mapa por bandas: objetivo 120 dB(A) → "COBERTURA BAJA @ 8000Hz"', () => {
        const r = runSystemSimulation({ ...REFERENCE_STATE, targetSPL: 120 } as AppState);
        const bfw = r.acousticAnalysis.beamformingAnalysis!.warnings;
        expect(bfw.some(w => w.startsWith('COBERTURA BAJA @ 8000Hz'))).toBe(true);
    });
});
