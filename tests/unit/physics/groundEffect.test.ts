import { describe, it, expect } from 'vitest';
import { calculateGroundEffect } from '../../../utils/physics/acoustics';

/**
 * EFECTO SUELO (F1.3 del plan de corrección; ronda 4 de la auditoría física 2026-10)
 *
 * F1.3: GROUND_ABSORPTION contenía reflectividades que el código invertía (R = 1 − valor).
 * Ronda 4 (MED acoustics.ts:311-343): el nulo ya no es 20·log10(1 − R) con un R real fijo
 * (hormigón −26 dB a cualquier distancia) sino el mínimo de |1 + Q·(r1/r2)·e^{ikΔr}|, con Q
 * de onda esférica (Chien–Soroka, JSV 43(1), 1975) e impedancia de Delany–Bazley (Appl.
 * Acoust. 3, 1970) por clase de suelo de Nord2000 (groundReflection.ts). Valores de
 * referencia: scripts/ronda4_ground_ref.py (scipy) y scripts/ronda4_ground.ts.
 */

const C = 343;

describe('Ground effect: física de la reflexión', () => {

    it('hormigón (clase H, casi rígido) a 30 m bajo un PA de 10 m: nulos profundos > 20 dB (r1/r2 = 0.967)', () => {
        const result = calculateGroundEffect(10, 1.7, 30, 'concrete', C);
        expect(result).not.toBeNull();
        const nulls = result!.notches.filter(n => n.kind === 'null');
        expect(nulls.length).toBeGreaterThan(0);
        nulls.forEach(n => expect(n.depthDb).toBeLessThan(-20));
        // Límite rígido: 20·log10(1 − r1/r2) = −29.7 dB; con σ = 200 000 kPa·s/m²: −29.26 dB
        expect(nulls[0].depthDb).toBeCloseTo(-29.26, 1);
    });

    it('público (ESTIMACIÓN): por encima de ~250 Hz cancelaciones suaves (clase A); por debajo refleja el suelo de debajo', () => {
        // Ronda 4 (clase A en TODA la banda): −5.14 / −3.25 / −3.50 dB a 98 / 370 / 671 Hz; antes (R = 0.20)
        // −1.9 dB. Ronda 4B (LOW-4): por debajo de ~250 Hz la longitud de onda supera el tamaño de las
        // personas y refleja el suelo de debajo (hierba por defecto en exterior): el primer nulo, a 148 Hz,
        // es el de la hierba (−15.0 dB); los nulos por encima de la transición siguen siendo suaves.
        const result = calculateGroundEffect(10, 1.7, 30, 'crowd', C);
        expect(result).not.toBeNull();
        expect(result!.ground?.estimated).toBe(true);
        const nulls = result!.notches.filter(n => n.kind === 'null');
        expect(nulls[0].freq).toBeCloseTo(148, -1);
        expect(nulls[0].depthDb).toBeCloseTo(-15.0, 1);
        nulls.filter(n => n.freq > 354).forEach(n => expect(Math.abs(n.depthDb)).toBeLessThan(6));
        expect(nulls[1].depthDb).toBeCloseTo(-3.25, 1); // 370 Hz, ya en la clase A
    });

    it('el suelo duro refleja MÁS que el blando (|Q| en el primer nulo y profundidad)', () => {
        const hard = calculateGroundEffect(10, 1.7, 30, 'concrete', C)!;
        const soft = calculateGroundEffect(10, 1.7, 30, 'grass', C)!;
        expect(hard.reflectionCoeff).toBeGreaterThan(soft.reflectionCoeff);
        expect(hard.reflectionCoeff).toBeCloseTo(0.999, 2);
        expect(soft.reflectionCoeff).toBeCloseTo(0.851, 2);
        // La cancelación del concreto es más profunda (más negativa)
        const hardNull = hard.notches.find(n => n.kind === 'null')!;
        const softNull = soft.notches.find(n => n.kind === 'null')!;
        expect(hardNull.depthDb).toBeLessThan(softNull.depthDb);
    });

    it('suelo duro: nulos en múltiplos impares y picos en pares de f1 = c/(2Δr), pico = 20·log10(1 + r1/r2)', () => {
        const hs = 10, hr = 1.7, d = 30;
        const r1 = Math.sqrt(d * d + (hs - hr) ** 2);
        const r2 = Math.sqrt(d * d + (hs + hr) ** 2);
        const f1 = C / (2 * (r2 - r1));

        const result = calculateGroundEffect(hs, hr, d, 'concrete', C)!;
        const firstNull = result.notches.find(n => n.kind === 'null')!;
        const firstPeak = result.notches.find(n => n.kind === 'peak')!;

        // Q ≈ 1 sin inversión de fase: el peine empieza en f1 (arg Q desplaza < 0.3 Hz)
        expect(firstNull.freq).toBeCloseTo(f1, 0);
        expect(firstPeak.freq).toBeCloseTo(2 * f1, 0);
        expect(firstNull.depthDb).toBeLessThan(0);
        expect(firstPeak.depthDb).toBeGreaterThan(0);
        // Antes: +20·log10(1 + 0.95) = 5.80 dB (R fijo, sin r1/r2). Ahora el límite rígido con el
        // cociente de distancias: 20·log10(1 + 0.9673) = 5.88 dB (5.87 con σ = 200 000).
        expect(firstPeak.depthDb).toBeCloseTo(20 * Math.log10(1 + r1 / r2), 1);
    });

    it('misma altura fuente/receptor a gran distancia → sin efecto (null)', () => {
        // Δr = (2h)²/(2d) ≈ 5.8 mm a 1000 m, por debajo del umbral de 10 mm
        expect(calculateGroundEffect(1.7, 1.7, 1000, 'concrete', C)).toBeNull();
    });
});
