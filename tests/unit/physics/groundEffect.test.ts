import { describe, it, expect } from 'vitest';
import { calculateGroundEffect } from '../../../utils/physics/acoustics';

/**
 * EFECTO SUELO (F1.3 del plan de corrección)
 *
 * Antes del fix, GROUND_ABSORPTION contenía valores de reflectividad pero el
 * código los invertía (R = 1 − valor): el concreto quedaba casi absorbente
 * (null de 0.45 dB) y la multitud reflectante (null de 8 dB). Al revés.
 */

const C = 343;

describe('Ground effect: física de la reflexión', () => {

    it('concreto (R=0.95): cancelaciones profundas > 20 dB', () => {
        const result = calculateGroundEffect(10, 1.7, 30, 'concrete', C);
        expect(result).not.toBeNull();
        const nulls = result!.notches.filter(n => n.kind === 'null');
        expect(nulls.length).toBeGreaterThan(0);
        nulls.forEach(n => expect(n.depthDb).toBeLessThan(-20));
    });

    it('multitud (R=0.20): cancelaciones suaves < 4 dB', () => {
        const result = calculateGroundEffect(10, 1.7, 30, 'crowd', C);
        expect(result).not.toBeNull();
        const nulls = result!.notches.filter(n => n.kind === 'null');
        nulls.forEach(n => expect(Math.abs(n.depthDb)).toBeLessThan(4));
    });

    it('el suelo duro refleja MÁS que el blando (relación corregida)', () => {
        const hard = calculateGroundEffect(10, 1.7, 30, 'concrete', C)!;
        const soft = calculateGroundEffect(10, 1.7, 30, 'grass', C)!;
        expect(hard.reflectionCoeff).toBeGreaterThan(soft.reflectionCoeff);
        // La cancelación del concreto es más profunda (más negativa)
        const hardNull = hard.notches.find(n => n.kind === 'null')!;
        const softNull = soft.notches.find(n => n.kind === 'null')!;
        expect(hardNull.depthDb).toBeLessThan(softNull.depthDb);
    });

    it('nulls en múltiplos impares, peaks en pares, de f1 = c/(2Δr)', () => {
        const hs = 10, hr = 1.7, d = 30;
        const r1 = Math.sqrt(d * d + (hs - hr) ** 2);
        const r2 = Math.sqrt(d * d + (hs + hr) ** 2);
        const f1 = C / (2 * (r2 - r1));

        const result = calculateGroundEffect(hs, hr, d, 'concrete', C)!;
        const firstNull = result.notches.find(n => n.kind === 'null')!;
        const firstPeak = result.notches.find(n => n.kind === 'peak')!;

        expect(firstNull.freq).toBeCloseTo(f1, 1);
        expect(firstPeak.freq).toBeCloseTo(2 * f1, 1);
        expect(firstNull.depthDb).toBeLessThan(0);
        expect(firstPeak.depthDb).toBeGreaterThan(0);
        // Peak de suelo duro: +20·log10(1+0.95) ≈ +5.8 dB
        expect(firstPeak.depthDb).toBeCloseTo(20 * Math.log10(1.95), 1);
    });

    it('misma altura fuente/receptor a gran distancia → sin efecto (null)', () => {
        // Δr = (2h)²/(2d) ≈ 5.8 mm a 1000 m, por debajo del umbral de 10 mm
        expect(calculateGroundEffect(1.7, 1.7, 1000, 'concrete', C)).toBeNull();
    });
});
