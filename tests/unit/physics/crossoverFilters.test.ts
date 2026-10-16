import { describe, it, expect } from 'vitest';
import {
    getFilterRelativePhaseDeg,
    getFilterTotalRotationDeg,
    getFilterGroupDelayMs,
    filterRequiresPolarityInversion
} from '../../../utils/physics/crossoverFilters';
import { calculateComplexAlignment } from '../../../utils/physics/alignment';
import { analyzeCrossoverRegion } from '../../../utils/physics/subwoofer/crossoverAnalysis';
import { calculateTotalPhase, calculateCoherenceIndex } from '../../../utils/physics/crossoverIntegration/coherenceCalculator';
import { SubwooferElement, BoundaryCoupling } from '../../../utils/physics/subwoofer/types';
import { ArrayElement } from '../../../types';

/**
 * FUENTE ÚNICA DE FASE DE FILTROS (F1.4 del plan de corrección)
 *
 * Antes existían tres tablas contradictorias. La fase relativa LP−HP en fc:
 * Butterworth/LR de orden n → n·90° (mod 360). Dos módulos usaban n·45°
 * (la fase de UNA rama), errando 90-180° para los Butterworth.
 */

describe('crossoverFilters: tabla única de fase relativa LP−HP', () => {

    it('valores correctos por orden del filtro (n·90° mod 360)', () => {
        expect(getFilterRelativePhaseDeg('LR12')).toBe(180); // 2º orden
        expect(getFilterRelativePhaseDeg('LR24')).toBe(0);   // 4º orden (360≡0)
        expect(getFilterRelativePhaseDeg('LR48')).toBe(0);   // 8º orden
        expect(getFilterRelativePhaseDeg('BW12')).toBe(180); // 2º orden
        expect(getFilterRelativePhaseDeg('BW18')).toBe(270); // 3º orden
        expect(getFilterRelativePhaseDeg('BW24')).toBe(0);   // 4º orden
        expect(getFilterRelativePhaseDeg('FIR')).toBe(0);
    });

    it('resuelve ids decorados y desconocidos', () => {
        expect(getFilterRelativePhaseDeg('LR24 (Linkwitz-Riley)')).toBe(0);
        expect(getFilterRelativePhaseDeg('bw12')).toBe(180);
        expect(getFilterRelativePhaseDeg('desconocido')).toBe(0);
    });

    it('rotación total para display (n·90° sin mod)', () => {
        expect(getFilterTotalRotationDeg('LR24')).toBe(360);
        expect(getFilterTotalRotationDeg('BW24')).toBe(360); // antes: 180 (mal)
        expect(getFilterTotalRotationDeg('BW12')).toBe(180); // antes: 90 (mal)
        expect(getFilterTotalRotationDeg('LR48')).toBe(720);
    });

    it('group delay escala con 1/fc', () => {
        expect(getFilterGroupDelayMs('LR24', 80)).toBeCloseTo((1000 / 80) * 0.5, 3);
        expect(getFilterGroupDelayMs('LR24', 160)).toBeCloseTo(getFilterGroupDelayMs('LR24', 80) / 2, 3);
    });

    it('BW12/LR12 requieren inversión de polaridad; LR24 no', () => {
        expect(filterRequiresPolarityInversion('BW12')).toBe(true);
        expect(filterRequiresPolarityInversion('LR12')).toBe(true);
        expect(filterRequiresPolarityInversion('LR24')).toBe(false);
    });
});

describe('consistencia entre los tres módulos consumidores', () => {

    it('alignment y coherenceCalculator dan la misma fase para el mismo caso', () => {
        // Sin offset físico (timeDelta 0), la fase total = fase del filtro
        for (const filter of ['LR24', 'BW12', 'BW18', 'LR48'] as const) {
            const viaCalculator = calculateTotalPhase(0, 80, filter, 'normal');
            const expected = getFilterRelativePhaseDeg(filter);
            const normalized = ((viaCalculator % 360) + 360) % 360;
            expect(normalized, filter).toBeCloseTo(expected % 360, 5);
        }
    });

    it('calculateComplexAlignment: BW12 sin corrección recomienda inversión de polaridad', () => {
        // Sub co-localizado con el main (distancia 0.001 m ≈ fase física 0):
        // BW12 deja 180° entre ramas → la inversión debe ganar
        const result = calculateComplexAlignment(0.001, 80, 343, 'BW12');
        expect(result.polarityInvert).toBe(true);
    });

    it('calculateComplexAlignment: LR24 co-localizado suma +6 dB sin inversión', () => {
        const result = calculateComplexAlignment(0.001, 80, 343, 'LR24');
        expect(result.polarityInvert).toBe(false);
        expect(result.summationDB).toBeGreaterThan(5.5);
    });
});

describe('crossoverAnalysis: métrica de coherencia corregida', () => {

    const NO_COUPLING: BoundaryCoupling = {
        groundDistance: 0, wallDistance: null, sideWallDistance: null,
        couplingGain: 0, couplingType: 'full-space', effectiveMaxFrequency: 500
    };

    // Sub y PA co-localizados: la fase depende solo del delay electrónico.
    const makeSub = (delay: number): SubwooferElement => ({
        id: 'sub', position: { x: 0, y: 0, z: 0 }, orientation: 0, model: 't',
        nominalSPL: 135, delay, polarity: 'normal', gain: 0,
        boundaryCoupling: NO_COUPLING, mutualCouplingFactor: 1, role: 'single', groupIndex: 0
    });
    const paElement: ArrayElement = {
        index: 0, position: { x: 0, y: 0, z: 0 }, splayAngle: 0, delay: 0,
        gain: 0, model: 't', verticalDispersion: 10, horizontalDispersion: 80, nominalSPL: 145
    };
    const listener = { x: 0, y: 20, z: 0 };
    const fc = 100; // período 10 ms

    it('contrafase (delay = T/2) → coherencia ≈ −1 y status critical', () => {
        // ANTES DEL FIX: min(|180|, |180−180|) = 0 → cos(0) = 1 → "optimal" (!)
        const result = analyzeCrossoverRegion([makeSub(5)], [paElement], fc, 'FIR', listener);
        expect(result.coherenceIndex).toBeLessThan(-0.95);
        expect(result.status).toBe('critical');
    });

    it('en fase (delay 0) → coherencia ≈ 1 y status optimal', () => {
        const result = analyzeCrossoverRegion([makeSub(0)], [paElement], fc, 'FIR', listener);
        expect(result.coherenceIndex).toBeGreaterThan(0.95);
        expect(result.status).toBe('optimal');
    });

    it('90° (delay = T/4) → coherencia ≈ 0, nunca "critical" ciego', () => {
        // ANTES DEL FIX: min(90, 90) = 90 → cos = 0 → "critical" para +3 dB de suma
        const result = analyzeCrossoverRegion([makeSub(2.5)], [paElement], fc, 'FIR', listener);
        expect(result.coherenceIndex).toBeCloseTo(0, 1);
        // Dos fuentes iguales a 90°: 10·log10(2 + 2cos 90°) = +3.01 dB
        // (antes se aceptaba ~0 dB, valor de la fórmula errónea 20·log10(1 + cos φ))
        expect(result.summedResponseAtXover).toBeCloseTo(3.01, 1);
    });
});
