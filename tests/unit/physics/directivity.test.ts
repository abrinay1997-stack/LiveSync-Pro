import { describe, it, expect } from 'vitest';
import { calculateFrequencyDependentDirectivity } from '../../../utils/physics/coupling';

/**
 * PROPERTY TESTS de directividad (F1.2 del plan de corrección)
 *
 * Antes del fix, la rama fuera del lóbulo usaba log10(1/norm) con signo
 * invertido: un oyente a 90° del eje recibía +12..+20 dB MÁS que en eje.
 * Estas propiedades deben cumplirse para cualquier patrón físico pasivo:
 * 1) La atenuación nunca es positiva (no hay ganancia fuera de eje).
 * 2) Alejarse del eje nunca aumenta el nivel (monotonía).
 * 3) No hay discontinuidad en el borde del lóbulo.
 * 4) El rechazo satura en un piso finito (−30 dB).
 */

const DISPERSIONS = [5, 7, 10, 15, 90];
const FREQS = [125, 500, 1000, 2000, 4000, 8000, 16000];

describe('Directividad frecuencia-dependiente: propiedades físicas', () => {

    it('1. nunca devuelve ganancia (loss ≤ 0) en 0-180° × todas las frecuencias', () => {
        for (const disp of DISPERSIONS) {
            for (const freq of FREQS) {
                for (let angle = 0; angle <= 180; angle += 1) {
                    const loss = calculateFrequencyDependentDirectivity(0, angle, disp, 90, freq);
                    expect(loss, `disp=${disp}° f=${freq} elev=${angle}°`).toBeLessThanOrEqual(0);
                }
            }
        }
    });

    it('2. monotonía vertical: más ángulo nunca da más nivel', () => {
        for (const disp of DISPERSIONS) {
            for (const freq of FREQS) {
                let prev = 0;
                for (let angle = 0; angle <= 180; angle += 0.5) {
                    const loss = calculateFrequencyDependentDirectivity(0, angle, disp, 90, freq);
                    expect(loss, `disp=${disp}° f=${freq} elev=${angle}°`).toBeLessThanOrEqual(prev + 1e-9);
                    prev = loss;
                }
            }
        }
    });

    it('3. monotonía horizontal: más azimut nunca da más nivel', () => {
        for (const freq of FREQS) {
            let prev = 0;
            for (let angle = 0; angle <= 180; angle += 0.5) {
                const loss = calculateFrequencyDependentDirectivity(angle, 0, 10, 80, freq);
                expect(loss, `f=${freq} az=${angle}°`).toBeLessThanOrEqual(prev + 1e-9);
                prev = loss;
            }
        }
    });

    it('4. continuidad en el borde del lóbulo (salto < 0.5 dB)', () => {
        for (const disp of DISPERSIONS) {
            for (const freq of FREQS) {
                // El borde efectivo depende del escalado por frecuencia; barremos
                // alrededor de todos los ángulos y exigimos saltos pequeños.
                let prev = calculateFrequencyDependentDirectivity(0, 0, disp, 90, freq);
                for (let angle = 0.1; angle <= 60; angle += 0.1) {
                    const loss = calculateFrequencyDependentDirectivity(0, angle, disp, 90, freq);
                    expect(Math.abs(loss - prev), `disp=${disp}° f=${freq} elev=${angle.toFixed(1)}°`).toBeLessThan(0.5);
                    prev = loss;
                }
            }
        }
    });

    it('5. en eje = 0 dB; piso de rechazo = −30 dB', () => {
        expect(calculateFrequencyDependentDirectivity(0, 0, 10, 80, 2000)).toBeCloseTo(0, 10);
        const farOff = calculateFrequencyDependentDirectivity(180, 180, 5, 10, 16000);
        expect(farOff).toBe(-30);
    });

    it('6. beaming: a mayor frecuencia, más atenuación al mismo ángulo off-axis', () => {
        // 20° fuera de eje con dispersión nominal 10°: 8 kHz debe atenuar
        // al menos tanto como 500 Hz (el patrón se estrecha con la frecuencia)
        const lowFreq = calculateFrequencyDependentDirectivity(0, 20, 10, 90, 500);
        const highFreq = calculateFrequencyDependentDirectivity(0, 20, 10, 90, 8000);
        expect(highFreq).toBeLessThanOrEqual(lowFreq);
    });
});
