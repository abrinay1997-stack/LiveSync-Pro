import { describe, it, expect } from 'vitest';
import { calculateSTI } from '../../../utils/physics/acoustics';
import { calculateEstimatedSTI } from '../../../utils/physics/advancedAnalysis';

/**
 * STI REAL IEC 60268-16 (F4.1 del plan)
 *
 * Antes: heurística 1/(1+0.5·RT60)·(SNR+15)/30 que subestimaba (RT60=1s → 0.22
 * donde el método MTF real da ~0.55-0.6). Ahora usa el método de la Función de
 * Transferencia de Modulación (7 bandas × 14 frecuencias de modulación).
 */

describe('calculateSTI: método MTF (valores de referencia)', () => {

    it('sala ideal (RT60=0.3s, SNR alto) → STI excelente (>0.75)', () => {
        expect(calculateSTI(0.3, 15)).toBeGreaterThan(0.75);
    });

    it('sala típica (RT60=1.0s, SNR=15) → STI ~0.55-0.62 (antes daba ~0.22)', () => {
        const sti = calculateSTI(1.0, 15);
        expect(sti).toBeGreaterThan(0.52);
        expect(sti).toBeLessThan(0.62);
    });

    it('sala reverberante (RT60=2.0s) → STI pobre (~0.4)', () => {
        const sti = calculateSTI(2.0, 15);
        expect(sti).toBeGreaterThan(0.35);
        expect(sti).toBeLessThan(0.48);
    });

    it('catedral (RT60=3.0s, SNR bajo) → STI malo (<0.4)', () => {
        expect(calculateSTI(3.0, 10)).toBeLessThan(0.4);
    });

    it('monótono: más RT60 → menos STI (a igual SNR)', () => {
        expect(calculateSTI(0.5, 15)).toBeGreaterThan(calculateSTI(1.5, 15));
        expect(calculateSTI(1.5, 15)).toBeGreaterThan(calculateSTI(3.0, 15));
    });

    it('monótono: más SNR → más STI (a igual RT60)', () => {
        expect(calculateSTI(1.0, 20)).toBeGreaterThan(calculateSTI(1.0, 5));
    });

    it('acepta RT60 por banda (graves más reverberantes)', () => {
        const byBand = { 125: 2.0, 250: 1.8, 500: 1.2, 1000: 1.0, 2000: 0.9, 4000: 0.8, 8000: 0.7 };
        const sti = calculateSTI(1.0, 15, byBand);
        expect(sti).toBeGreaterThan(0);
        expect(sti).toBeLessThan(1);
    });

    it('calculateEstimatedSTI delega en el método real (SNR = señal − ruido)', () => {
        // señal 85 dB, ruido 40 dB → SNR 45 (saturado), RT60 1s ≈ calculateSTI(1, 45)
        expect(calculateEstimatedSTI(85, 40, 1.0)).toBeCloseTo(calculateSTI(1.0, 45), 2);
    });
});
