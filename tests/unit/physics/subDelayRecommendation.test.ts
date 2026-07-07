import { describe, it, expect } from 'vitest';
import { calculateComplexAlignment } from '../../../utils/physics/alignment';

/**
 * RECOMENDACIÓN DE DELAY DE SUB (F1.6 del plan de corrección)
 *
 * Antes: recommendedSubDelay = timeFlight + groupDelay(LP). El group delay
 * extra (medio período en LR24) dejaba al sub 180° respecto al main en fc:
 * seguir la recomendación producía CANCELACIÓN en el crossover.
 * Ahora: recommendedSubDelay = timeFlight (el offset físico), y la polaridad
 * recomendada sale de la fase del filtro (BW12/LR12 → invertir).
 */

const C = 343;

describe('Recomendación de delay de sub coherente con la física', () => {

    it('LR24 @80Hz, sub 10 m adelantado: delay = tiempo de vuelo (29.15 ms)', () => {
        const r = calculateComplexAlignment(10, 80, C, 'LR24');
        expect(r.recommendedSubDelay).toBeCloseTo((10 / C) * 1000, 1);
        expect(r.recommendedPolarity).toBe('normal');
    });

    it('CRITERIO DE ACEPTACIÓN: aplicar la recomendación produce +6 dB, no cancelación', () => {
        // Estado inicial: sub 10 m adelantado, LR24 @ 80 Hz
        const rec = calculateComplexAlignment(10, 80, C, 'LR24');

        // "Aplicar el delay" equivale a anular el offset físico: la distancia
        // efectiva restante es (10 − delay·c/1000)
        const residualDistance = 10 - (rec.recommendedSubDelay / 1000) * C;
        const after = calculateComplexAlignment(Math.abs(residualDistance) < 1e-9 ? 0 : residualDistance, 80, C, 'LR24');

        expect(after.summationDB).toBeGreaterThan(5.5);

        // Con la fórmula antigua (timeFlight + 6.25 ms de group delay) el
        // residuo era medio período → summationDB ≈ −∞
        const oldRecommendation = (10 / C) * 1000 + (1000 / 80) * 0.5;
        const oldResidual = 10 - (oldRecommendation / 1000) * C; // negativo: sub retrasado de más
        const phaseOld = (Math.abs(oldResidual) / (C / 80)) * 360 % 360;
        expect(Math.abs(phaseOld - 180)).toBeLessThan(1); // demostración del bug antiguo
    });

    it('BW12: la recomendación incluye inversión de polaridad (filtro 180°)', () => {
        const r = calculateComplexAlignment(5, 80, C, 'BW12');
        expect(r.recommendedPolarity).toBe('inverted');
        expect(r.recommendedSubDelay).toBeCloseTo((5 / C) * 1000, 1);
    });

    it('distancia cero: delay recomendado 0 (nunca el group delay del filtro)', () => {
        const r = calculateComplexAlignment(0, 80, C, 'LR24');
        expect(r.recommendedSubDelay).toBe(0);
        expect(r.summationDB).toBe(6);
    });

    it('el group delay sigue disponible como dato informativo', () => {
        const r = calculateComplexAlignment(10, 80, C, 'LR24');
        expect(r.filterGroupDelay).toBeCloseTo(6.25, 2);
    });
});
