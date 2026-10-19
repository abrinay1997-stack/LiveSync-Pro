import { describe, it, expect } from 'vitest';
import { calculateGroundEffect } from '../../../utils/physics/acoustics';
import {
    crowdEffectiveFlowResistivity,
    CROWD_TRANSITION_HZ,
    GROUND_FLOW_RESISTIVITY,
    resolveGroundImpedance,
    groundEffectRatio,
    groundPathGeometry,
    sphericalReflectionCoefficient,
    reflectionCoefficientForConvention
} from '../../../utils/physics/groundReflection';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

/**
 * PÚBLICO SOBRE SU SUELO, CÉSPED COMPACTADO Y CONVENCIÓN TEMPORAL (ronda 4B de la auditoría física, LOW-4/LOW-5)
 *
 * - Público: por debajo de ~250 Hz (λ ≥ 1.4 m, mayor que las personas) el sonido se difracta alrededor
 *   del público y refleja en el suelo de debajo (Sessler & West, JASA 36, 1964; Schultz & Watters,
 *   JASA 36, 1964); por encima, clase A de Nord2000 (estimación). Transición log σ en ±½ octava.
 * - Césped compactado / recinto de festival: clase E de Nord2000 (500 kPa·s/m²; Plovsing 2006).
 * - Q está en la convención e^{−iωt}; con la de splEngine (e^{+jωt}) se usa conj(Q).
 */

const C = 343;

describe('Público: σ del suelo de debajo por debajo de ~250 Hz', () => {
    it('σ(f): suelo hasta 177 Hz, clase A desde 354 Hz, interpolación log en medio (250 Hz = media geométrica)', () => {
        expect(CROWD_TRANSITION_HZ).toBe(250);
        expect(crowdEffectiveFlowResistivity(100, 200)).toBe(200);
        expect(crowdEffectiveFlowResistivity(500, 200)).toBe(12.5);
        expect(crowdEffectiveFlowResistivity(250, 200)).toBeCloseTo(Math.sqrt(200 * 12.5), 6); // 50
        expect(crowdEffectiveFlowResistivity(100, null)).toBeNull(); // suelo rígido bajo el público
    });

    it('público sobre hierba (6 m, 30 m): primer nulo 200 Hz −9.3 dB (antes, clase A en toda la banda, solo −5.4 dB a 553 Hz)', () => {
        const g = calculateGroundEffect(6, 1.7, 30, 'crowd', C)!;
        const first = g.notches.find(n => n.kind === 'null')!;
        expect(first.freq).toBeCloseTo(200, -1);
        expect(first.depthDb).toBeCloseTo(-9.3, 1);
        expect(g.ground?.underlyingFlowResistivityKPa).toBe(200);
        expect(g.ground?.transitionHz).toBe(250);
    });

    it('sobre hormigón (sala con suelo de hormigón) el nulo de LF es el del hormigón: −21.3 dB a 248 Hz', () => {
        const g = calculateGroundEffect(6, 1.7, 30, 'crowd', C, { underlyingGroundType: 'concrete' })!;
        const first = g.notches.find(n => n.kind === 'null')!;
        expect(first.freq).toBeCloseTo(248, -1);
        expect(first.depthDb).toBeCloseTo(-21.3, 1);
    });

    it('el motor pasa el suelo de la sala en interior (suelo de hormigón) y césped en exterior', () => {
        const out = runSystemSimulation({ ...REFERENCE_STATE, groundType: 'crowd' } as AppState).acousticAnalysis.groundEffect!;
        expect(out.ground?.underlyingFlowResistivityKPa).toBe(200);
        const indoor = runSystemSimulation({ ...REFERENCE_STATE, groundType: 'crowd', venueType: 'indoor' } as AppState).acousticAnalysis.groundEffect!;
        expect(indoor.ground?.underlyingFlowResistivityKPa).toBe(200000); // floorMaterial 'concrete' del fixture
    });
});

describe('Césped compactado (festival): clase E de Nord2000', () => {
    it('σ = 500 kPa·s/m², no es estimación; el primer nulo a 30 m es 4.2 dB más profundo que en hierba normal (−15.5 frente a −11.3 dB)', () => {
        expect(GROUND_FLOW_RESISTIVITY['grass-compacted']).toMatchObject({ flowResistivityKPa: 500, nord2000Class: 'E', estimated: false });
        expect(resolveGroundImpedance('grass-compacted').flowResistivityKPa).toBe(500);
        const d = calculateGroundEffect(6, 1.7, 30, 'grass', C)!.notches[0];
        const e = calculateGroundEffect(6, 1.7, 30, 'grass-compacted', C)!.notches[0];
        expect(d.depthDb).toBeCloseTo(-11.34, 2);
        expect(e.depthDb).toBeCloseTo(-15.49, 2);
        expect(e.freq).toBeCloseTo(236, -1);
    });
});

describe('Convención temporal de Q', () => {
    it('e^{+jωt} (splEngine) con conj(Q) da el mismo |p/p_directo| que e^{−iωt} con Q; mezclarlas no', () => {
        const hs = 6, hr = 1.7, d = 30, f = 200, sigma = 200;
        const g = groundPathGeometry(hs, hr, d);
        const k = 2 * Math.PI * f / C;
        const q = sphericalReflectionCoefficient(f, g.r2, g.cosTheta, sigma, C);
        const ref = groundEffectRatio(hs, hr, d, f, sigma, C); // e^{−iωt}: 1 + Q·(r1/r2)·e^{+ikΔr}
        const mag = (qq: { re: number; im: number }) => {
            // e^{+jωt}: 1 + Q'·(r1/r2)·e^{−jkΔr}
            const ph = -k * (g.r2 - g.r1), a = g.r1 / g.r2;
            const re = 1 + a * (qq.re * Math.cos(ph) - qq.im * Math.sin(ph));
            const im = a * (qq.re * Math.sin(ph) + qq.im * Math.cos(ph));
            return Math.hypot(re, im);
        };
        expect(mag(reflectionCoefficientForConvention(q, 'e^{+jωt}'))).toBeCloseTo(Math.hypot(ref.re, ref.im), 12);
        expect(Math.abs(mag(q) - Math.hypot(ref.re, ref.im))).toBeGreaterThan(0.01); // Q sin conjugar: error
        expect(reflectionCoefficientForConvention(q, 'e^{-iωt}')).toEqual(q);
    });
});
