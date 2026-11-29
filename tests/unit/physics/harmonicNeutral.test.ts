import { describe, it, expect } from 'vitest';
import {
    calculateCableSize,
    estimateThirdHarmonicFraction,
    harmonicCableSizing,
    neutralCurrentWithHarmonics
} from '../../../utils/physics';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * NEUTRO CON ARMÓNICOS TRIPLEN (auditoría física 2026-10, MED)
 *
 * Antes: neutro = suma vectorial de las fundamentales (≈ 0 A con fases equilibradas) y el
 * feeder trifásico se elegía sin tener en cuenta el 3.er armónico de las fuentes
 * conmutadas.
 *
 * Referencia: IEC 60364-5-52:2009 Anexo E, Tabla E.52.1 y su ejemplo resuelto
 * (cable de 4 conductores PVC, método C, I_B = 39 A; Tabla B.52.4: 6 mm² → 41 A,
 * 10 mm² → 57 A, 16 mm² → 76 A):
 *   sin armónicos → 6 mm²
 *   20 % → 39/0.86 = 45 A → 10 mm²
 *   40 % → neutro 39 × 0.4 × 3 = 46.8 A; 46.8/0.86 = 54.4 A → 10 mm²
 *   50 % → neutro 39 × 0.5 × 3 = 58.5 A, factor 1 → 16 mm²
 */

const sizeFor = (iB: number, h3: number) => {
    const h = harmonicCableSizing(iB, h3);
    // 1 m: la caída de tensión no limita; se aísla el criterio de ampacidad
    return {
        h,
        cable: calculateCableSize(iB, 1, 3, 230, {
            phases: 3,
            harmonics: { reductionFactor: h.reductionFactor, neutralCurrentA: h.neutralCurrentA }
        })
    };
};

describe('IEC 60364-5-52 Anexo E, Tabla E.52.1: bandas de 3.er armónico', () => {
    it('0–15 %: sección por la fase, factor 1.0 → 6 mm² para 39 A', () => {
        const { h, cable } = sizeFor(39, 0.10);
        expect(h.band).toBe('0-15');
        expect(h.reductionFactor).toBe(1.0);
        expect(h.basis).toBe('phase');
        expect(h.designCurrentA).toBeCloseTo(39, 6);
        expect(cable.sizeMm2).toBe(6);
    });

    it('15–33 %: sección por la fase, factor 0.86 → 45.3 A → 10 mm² (ejemplo del Anexo E, 20 %)', () => {
        const { h, cable } = sizeFor(39, 0.20);
        expect(h.band).toBe('15-33');
        expect(h.reductionFactor).toBe(0.86);
        expect(h.basis).toBe('phase');
        expect(h.designCurrentA).toBeCloseTo(45.35, 2);
        expect(cable.sizeMm2).toBe(10);
    });

    it('33–45 %: sección por el neutro (3·h3·I_B = 46.8 A), factor 0.86 → 54.4 A → 10 mm² (ejemplo, 40 %)', () => {
        const { h, cable } = sizeFor(39, 0.40);
        expect(h.band).toBe('33-45');
        expect(h.basis).toBe('neutral');
        expect(h.neutralCurrentA).toBeCloseTo(46.8, 6);
        expect(h.designCurrentA).toBeCloseTo(54.42, 2);
        expect(cable.sizeMm2).toBe(10);
    });

    it('> 45 %: sección por el neutro (58.5 A), factor 1.0 → 16 mm² (ejemplo, 50 %)', () => {
        const { h, cable } = sizeFor(39, 0.50);
        expect(h.band).toBe('>45');
        expect(h.reductionFactor).toBe(1.0);
        expect(h.basis).toBe('neutral');
        expect(h.neutralCurrentA).toBeCloseTo(58.5, 6);
        expect(cable.sizeMm2).toBe(16);
    });

    it('bordes de banda: 15 % y 33 % pertenecen a la banda inferior; 45 % a la de 33–45 %', () => {
        expect(harmonicCableSizing(100, 0.15).band).toBe('0-15');
        expect(harmonicCableSizing(100, 0.33).band).toBe('15-33');
        expect(harmonicCableSizing(100, 0.45).band).toBe('33-45');
    });
});

describe('Cota del 3.er armónico por factor de potencia: h3 ≤ min(√(1 − PF²), 1/√3) (IEEE 1459 + tope de pulsos)', () => {
    it('PF 0.95 → 31.2 %; PF 0.99 → 14.1 %; PF 1 → 0 (sin tope: √(1 − PF²) < 1/√3)', () => {
        expect(estimateThirdHarmonicFraction(0.95)).toBeCloseTo(0.31225, 5);
        expect(estimateThirdHarmonicFraction(0.99)).toBeCloseTo(0.14107, 5);
        expect(estimateThirdHarmonicFraction(1)).toBe(0);
    });

    it('con PF bajo actúa el tope 1/√3 = 57.7 % (neutro ≤ √3 × fase): PF 0.70 y PF 0.50 dan 57.7 %, no 71.4 % ni 86.6 %', () => {
        // Auditoría independiente 29-nov, F5: un modelo de pulsos de rectificador da I_triplen/I_rms ≈ 0.55–0.58 con PF 0.70.
        expect(estimateThirdHarmonicFraction(0.70)).toBeCloseTo(1 / Math.sqrt(3), 12);
        expect(estimateThirdHarmonicFraction(0.50)).toBeCloseTo(1 / Math.sqrt(3), 12);
        expect(Math.sqrt(1 - 0.7 ** 2)).toBeCloseTo(0.71414, 5); // la cota de IEEE 1459 sola SÍ llegaba a 71.4 %
    });

    it('el tope empieza exactamente donde √(1 − PF²) = 1/√3, es decir PF = √(2/3) ≈ 0.8165: por encima rige IEEE 1459', () => {
        const pfStar = Math.sqrt(2 / 3);
        expect(estimateThirdHarmonicFraction(pfStar - 1e-3)).toBeCloseTo(1 / Math.sqrt(3), 12);
        expect(estimateThirdHarmonicFraction(pfStar + 1e-3)).toBeLessThan(1 / Math.sqrt(3));
        expect(estimateThirdHarmonicFraction(0.85)).toBeCloseTo(Math.sqrt(1 - 0.85 ** 2), 12);
    });
});

describe('Corriente de neutro: fundamental vectorial + triplen aritmético', () => {
    it('equilibrado 100 A con h3 = 40 % → I_N = 3 × 0.4 × 100 = 120 A (fundamental ≈ 0)', () => {
        const n = neutralCurrentWithHarmonics({ l1: 100, l2: 100, l3: 100 }, 0.4);
        expect(n.fundamentalA).toBeCloseTo(0, 9);
        expect(n.triplenA).toBeCloseTo(120, 9);
        expect(n.totalA).toBeCloseTo(120, 9);
    });

    it('sin armónicos se recupera la suma vectorial: (100, 50, 50) A → 50 A', () => {
        expect(neutralCurrentWithHarmonics({ l1: 100, l2: 50, l3: 50 }, 0).totalA).toBeCloseTo(50, 9);
    });

    it('desequilibrio + armónicos: (100, 50, 50) A, h3 = 30 % → √(47.70² + 60²) = 76.65 A', () => {
        const n = neutralCurrentWithHarmonics({ l1: 100, l2: 50, l3: 50 }, 0.3);
        expect(n.fundamentalA).toBeCloseTo(50 * Math.sqrt(1 - 0.09), 6); // 47.70
        expect(n.triplenA).toBeCloseTo(60, 9);
        expect(n.totalA).toBeCloseTo(76.65, 2);
    });
});

describe('Integración en la logística (proyecto de referencia, amplificador genérico: FP conservador 0.70)', () => {
    // Sin modelo de amplificador el motor usa el FP CONSERVADOR 0.70 (manual §11.1.3; hallazgo H-06, 2026-11-29).
    // Cuenta del proyecto: 56 kW de red repartidos en L1/L2/L3 = 137/114/114 A a 220 V con FP 0.70.
    it('sin medida: h3 estimado = min(√(1 − 0.70²), 1/√3) = 57.7 % → neutro √(23² + 0.577·365²) ≈ 211 A (cota superior)', () => {
        const pa = runSystemSimulation(REFERENCE_STATE as AppState).logistics.powerAnalysis;
        expect(pa.powerFactorUsed).toBe(0.7);
        expect(pa.usingGenericAmp).toBe(true);
        expect(pa.thirdHarmonicSource).toBe('estimated');
        expect(pa.thirdHarmonicPct).toBeCloseTo(100 / Math.sqrt(3), 1);
        expect(pa.phaseLoad).toMatchObject({ l1: 137, l2: 114, l3: 114 });
        const fundamental = Math.sqrt(137 ** 2 + 114 ** 2 + 114 ** 2 - 137 * 114 - 137 * 114 - 114 * 114);
        const triplen = (1 / Math.sqrt(3)) * (137 + 114 + 114);
        // Las corrientes de fase del cuadro se redondean hacia arriba y el neutro se calcula con las exactas: ± 1 A.
        expect(Math.abs(pa.phaseLoad.neutral - Math.hypot(fundamental, triplen))).toBeLessThanOrEqual(1.5);
        expect(pa.phaseLoad.neutral).toBeLessThan(261); // antes del tope (71.4 %) daba 261 A
    });

    it('el FP del amplificador genérico es 0.70 con CUALQUIER topología guardada (no depende de ampTopology)', () => {
        for (const ampTopology of ['modern_d', 'modern_pfc', 'legacy_ab'] as const) {
            const pa = runSystemSimulation({ ...REFERENCE_STATE, ampTopology } as AppState).logistics.powerAnalysis;
            expect(pa.usingGenericAmp, ampTopology).toBe(true);
            expect(pa.powerFactorUsed, ampTopology).toBe(0.7);
        }
    });

    it('con 3.er armónico medido = 0 % se recupera el neutro solo por desequilibrio (23 A)', () => {
        const pa = runSystemSimulation({ ...REFERENCE_STATE, thirdHarmonicPct: 0 } as AppState).logistics.powerAnalysis;
        expect(pa.thirdHarmonicSource).toBe('measured');
        expect(pa.neutralTriplenA).toBe(0);
        expect(pa.phaseLoad.neutral).toBe(23);
    });

    it('monofásico: el neutro lleva toda la corriente de fase', () => {
        const pa = runSystemSimulation({ ...REFERENCE_STATE, powerPhase: 'single' } as AppState).logistics.powerAnalysis;
        expect(pa.phaseLoad.neutral).toBe(pa.totalAmps);
    });

    it('kVA del generador = kW / cos φ (ya corregido en la corrección 3; se verifica aquí)', () => {
        const pa = runSystemSimulation(REFERENCE_STATE as AppState).logistics.powerAnalysis;
        expect(pa.apparentPowerKVA!).toBeCloseTo(pa.totalWatts / 0.7 / 1000, 2);
        const kva = Math.ceil(pa.apparentPowerKVA! * 1.25);
        expect(pa.generatorRecommend).toContain(`${kva} kVA`);
    });

    it('un modelo de amplificador elegido usa su propio FP (no el genérico)', () => {
        const pa = runSystemSimulation({ ...REFERENCE_STATE, amplifierBrand: 'Lab.gruppen', amplifierModel: 'PLM 20000Q' } as AppState).logistics.powerAnalysis;
        expect(pa.usingGenericAmp).toBe(false);
        expect(pa.powerFactorUsed).toBeGreaterThan(0.9);
    });
});
