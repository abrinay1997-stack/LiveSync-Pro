import { describe, it, expect } from 'vitest';
import {
    faddeeva,
    sphericalReflectionCoefficient,
    groundExcessAttenuationDb,
    delanyBazleyImpedance,
    GROUND_FLOW_RESISTIVITY
} from '../../../utils/physics/groundReflection';
import { calculateGroundEffect } from '../../../utils/physics/acoustics';
import { calculateGroundReflection, calculateComplexPressureAtPoint } from '../../../utils/physics/coupling';
import type { ArrayElement } from '../../../types';

/**
 * REFLEXIÓN DE SUELO CON ONDA ESFÉRICA (auditoría física 2026-10, MED acoustics.ts:311-343 y
 * coupling.ts:112-116, 652-663; ronda 4)
 *
 *   p/p_directo = 1 + Q·(R1/R2)·e^{ikΔr},  Q = R_p + (1 − R_p)·F(w)   (Chien & Soroka, JSV 43(1), 1975)
 *   F(w) = 1 + i√π·w·W(w),  w = ½(1+i)√(kR2)(cos θ + β),  β = 1/Z (Delany & Bazley 1970)
 *   (Attenborough, Li & Horoshenkov, "Predicting Outdoor Sound", 2007, cap. 2; convención e^{−iωt})
 *
 * Valores de referencia: scipy.special.wofz y la misma fórmula escrita en Python
 * (docs/auditorias/2026-10-fisica/scripts/ronda4_ground_ref.py).
 */

const C = 343;

describe('Función de Faddeeva (Humlíček W4, 1982) frente a scipy.special.wofz', () => {
    const cases: Array<[number, number, number, number]> = [
        [1, 0, 0.36787944117144233, 0.6071577058413937],
        [0, 1, 0.427583576155807, 0],
        [2, -1, -0.20532558064658757, 0.14685548503016754],
        [0.5, 3, 0.175105212623158, 0.02663616844623088]
    ];
    it.each(cases)('W(%f + %fi) con error relativo < 1e-4', (x, y, re, im) => {
        const w = faddeeva({ re: x, im: y });
        const err = Math.hypot(w.re - re, w.im - im) / Math.hypot(re, im);
        expect(err).toBeLessThan(1e-4);
    });
});

describe('Coeficiente de onda esférica Q (hs 6 m, hr 1.7 m)', () => {
    // [d, f, σ, Re Q, Im Q] de ronda4_ground_ref.py (scipy)
    const ref: Array<[number, number, number, number, number]> = [
        [10, 100, 200, 0.927923, 0.097517],
        [10, 500, 200, 0.737822, 0.229796],
        [30, 250, 200, 0.631911, 0.342414],
        [30, 1000, 200, 0.149667, 0.412868],
        [30, 500, 12.5, -0.412950, 0.209920],
        [10, 100, 200000, 0.999544, 0.000635]
    ];
    it.each(ref)('d %f m, %f Hz, σ %f kPa·s/m²', (d, f, sigma, re, im) => {
        const r2 = Math.hypot(d, 7.7);
        const q = sphericalReflectionCoefficient(f, r2, 7.7 / r2, sigma, C);
        expect(q.re).toBeCloseTo(re, 5);
        expect(q.im).toBeCloseTo(im, 5);
    });

    it('suelo rígido (σ = null): Q = +1 exacto, sin inversión de fase', () => {
        const q = sphericalReflectionCoefficient(250, 30, 0.25, null, C);
        expect(q).toEqual({ re: 1, im: 0 });
    });

    it('Delany–Bazley: Z(1 kHz, σ 200) = 1 + 9.08·5^−0.75 + i·11.9·5^−0.73', () => {
        const z = delanyBazleyImpedance(1000, 200);
        expect(z.re).toBeCloseTo(1 + 9.08 * Math.pow(5, -0.75), 10);
        expect(z.im).toBeCloseTo(11.9 * Math.pow(5, -0.73), 10);
    });

    it('tabla de suelos: hierba y hormigón con dato; público, moqueta, madera y arena marcados como estimación', () => {
        expect(GROUND_FLOW_RESISTIVITY.grass).toMatchObject({ flowResistivityKPa: 200, estimated: false });
        expect(GROUND_FLOW_RESISTIVITY.concrete).toMatchObject({ flowResistivityKPa: 200000, estimated: false });
        for (const t of ['crowd', 'carpet', 'wood', 'sand']) expect(GROUND_FLOW_RESISTIVITY[t].estimated).toBe(true);
    });
});

describe('Profundidad del primer nulo con r1/r2 (lo que pedía la auditoría: −10 a −15 dB dentro de 10 m)', () => {
    it('hormigón: −11.00 / −14.78 / −17.21 dB a 5 / 8 / 10 m (antes −26.02 dB a cualquier distancia)', () => {
        // Referencia: búsqueda fina + sección áurea en Python con scipy (ronda4_ground_ref.py)
        const expected: Array<[number, number, number]> = [[5, 66.30, -11.00], [8, 84.84, -14.78], [10, 98.79, -17.21]];
        for (const [d, f, depth] of expected) {
            const n = calculateGroundEffect(6, 1.7, d, 'concrete', C)!.notches.find(x => x.kind === 'null')!;
            expect(n.freq).toBeCloseTo(f, 0);
            expect(n.depthDb).toBeCloseTo(depth, 1);
            expect(n.depthDb).toBeGreaterThan(20 * Math.log10(1 - 0.95) + 8); // ≥ 8 dB menos profundo que antes
        }
    });

    it('hierba: −10.26 / −13.00 / −14.29 dB a 5 / 8 / 10 m, con el nulo desplazado por arg Q (65.1 / 82.6 / 95.5 Hz)', () => {
        const expected: Array<[number, number, number]> = [[5, 65.06, -10.26], [8, 82.59, -13.00], [10, 95.50, -14.29]];
        for (const [d, f, depth] of expected) {
            const n = calculateGroundEffect(6, 1.7, d, 'grass', C)!.notches.find(x => x.kind === 'null')!;
            expect(n.freq).toBeCloseTo(f, 0);
            expect(n.depthDb).toBeCloseTo(depth, 1);
        }
    });

    it('exceso de atenuación sobre hierba a 30 m en frecuencias fijas (Python): 63 Hz +4.59, 250 Hz −6.96, 1 kHz +2.43 dB', () => {
        expect(groundExcessAttenuationDb(6, 1.7, 30, 63, 200, C)).toBeCloseTo(4.5877, 3);
        expect(groundExcessAttenuationDb(6, 1.7, 30, 250, 200, C)).toBeCloseTo(-6.9607, 3);
        expect(groundExcessAttenuationDb(6, 1.7, 30, 1000, 200, C)).toBeCloseTo(2.4300, 3);
    });
});

describe('Motor complejo (coupling.ts): reflexión sin inversión de fase y con z como altura', () => {
    it('calculateGroundReflection en suelo rígido a f = c/Δr (kΔr = 2π): refuerzo, no cancelación', () => {
        // Antes se sumaba +π "por inversión": a esta frecuencia salía un nulo de 20·log10(1 − 0.81) dB.
        const hs = 6, hr = 1.7, d = 10;
        const r1 = Math.hypot(d, hs - hr), r2 = Math.hypot(d, hs + hr);
        const f = C / (r2 - r1);
        const refl = calculateGroundReflection(hs, hr, d, f, null, C);
        expect(refl.magnitude).toBeCloseTo(r1 / r2, 10);
        const total = Math.hypot(1 + refl.magnitude * Math.cos(refl.phase), refl.magnitude * Math.sin(refl.phase));
        expect(20 * Math.log10(total)).toBeCloseTo(20 * Math.log10(1 + r1 / r2), 6);
    });

    it('calculateComplexPressureAtPoint usa z como altura: una caja a 6 m en y = 0 (antes nunca reflejaba) da el peine de la fuente imagen', () => {
        // 63 Hz: la caja de 0.3 m es casi omnidireccional (D ≥ 0.995) y el aire es despreciable,
        // así que el cociente con/sin suelo debe ser |1 + Q·(r1/r2)·e^{ikΔr}| (groundExcessAttenuationDb).
        const el: ArrayElement = {
            index: 0, position: { x: 0, y: 0, z: 6 }, splayAngle: 0, delay: 0, gain: 0, model: 'test',
            verticalDispersion: 10, horizontalDispersion: 90, nominalSPL: 140, elementHeight: 0.3, horizontalControlHz: 250
        };
        for (const d of [5, 10, 30]) {
            const obs = { x: 0, y: d, z: 1.7 };
            const free = calculateComplexPressureAtPoint([el], obs, 63, 20, 50, 0, C, false).spl;
            const withGround = calculateComplexPressureAtPoint([el], obs, 63, 20, 50, 0, C, true, 200).spl;
            expect(withGround - free).toBeCloseTo(groundExcessAttenuationDb(6, 1.7, d, 63, 200, C), 1);
        }
    });
});
