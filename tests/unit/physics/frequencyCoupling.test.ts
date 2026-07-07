import { describe, it, expect } from 'vitest';
import { calculateFrequencyDependentCoupling } from '../../../utils/physics/coupling';

/**
 * COUPLING FRECUENCIA-DEPENDIENTE CON SPLAY REAL (F4.4)
 *
 * Antes: el sinc de línea RECTA ignoraba splayAngles (parámetro aceptado y
 * nunca usado) y tenía nulos profundos → el "SPL máximo" saltaba decenas de dB
 * con 0.5° de cambio. Ahora usa un factor de array curvado por el splay,
 * promediado en 1/3 de octava (estable).
 */

const C = 343;

describe('calculateFrequencyDependentCoupling', () => {

    it('LF (λ >> espaciado) → suma coherente pura 20·log10(N)', () => {
        // 63 Hz, elementHeight 0.35 → λ=5.4m > 4·0.35=1.4 → coherente
        expect(calculateFrequencyDependentCoupling(12, '', 0.35, 8, 63, C)).toBeCloseTo(20 * Math.log10(12), 2);
    });

    it('on-axis de un array RECTO → ~20·log10(N) (coherente)', () => {
        const straight = '0,0,0,0,0,0,0,0,0,0,0';
        const g = calculateFrequencyDependentCoupling(12, straight, 0.35, 0, 8000, C);
        expect(g).toBeCloseTo(20 * Math.log10(12), 0);
    });

    it('CRITERIO: el splay CAMBIA el resultado (antes se ignoraba)', () => {
        const straight = calculateFrequencyDependentCoupling(12, '0,0,0,0,0,0,0,0,0,0,0', 0.35, 8, 8000, C);
        const splayed = calculateFrequencyDependentCoupling(12, '1,1,2,2,3,3,4,4,5,5,6', 0.35, 8, 8000, C);
        expect(straight).not.toBeCloseTo(splayed, 1);
    });

    it('ESTABILIDAD: sin nulos de −∞; el barrido de ángulo se mantiene acotado', () => {
        const splay = '1,1,2,2,3,3,4,4,5,5,6';
        let min = Infinity, max = -Infinity;
        for (let d = 0; d <= 30; d += 0.5) {
            const g = calculateFrequencyDependentCoupling(12, splay, 0.35, d, 8000, C);
            expect(g).toBeGreaterThan(-20); // nunca el −∞ del sinc puro
            min = Math.min(min, g);
            max = Math.max(max, g);
        }
        // Rango acotado (antes el sinc caía a valores enormes en los nulos)
        expect(max - min).toBeLessThan(25);
    });

    it('el coupling nunca supera el techo coherente 20·log10(N)', () => {
        const splay = '2,2,3,3,4,4';
        for (let d = 0; d <= 20; d += 2) {
            const g = calculateFrequencyDependentCoupling(8, splay, 0.3, d, 4000, C);
            expect(g).toBeLessThanOrEqual(20 * Math.log10(8) + 0.01);
        }
    });
});
