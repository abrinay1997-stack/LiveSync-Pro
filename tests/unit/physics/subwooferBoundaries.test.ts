import { describe, it, expect } from 'vitest';
import {
    calculateBoundaryCoupling, calculateSubwooferPressureContribution, calculateTotalSubwooferPressure,
    calculateMutualCoupling, calculateArrayMutualCoupling, boundaryImageSources, resolveSplReferenceSpace,
    HALF_SPACE_GAIN_DB
} from '../../../utils/physics/subwoofer/subwooferPhysics';
import { calculateSubwooferAnalysis } from '../../../utils/physics/subwoofer';
import type { SubwooferElement, BoundaryCoupling } from '../../../utils/physics/subwoofer/types';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { findSpeakerModel } from '../../../constants';
import { SpeakerModel } from '../../../types';

/**
 * SUBGRAVES: CONTORNOS COMO FUENTES IMAGEN, SIN DOBLE CONTEO (auditoría física 2026-10, MED).
 *
 * Antes (subwooferPhysics.ts:66-124, 192-242):
 *  - "acoplamiento mutuo" heurístico de hasta +3.5 dB además de la suma compleja;
 *  - pared a < λ/4 → +6 dB (pared trasera a 1.07 m a 80 Hz: +10 dB);
 *  - +6 dB de suelo sobre un SPL de datasheet que suele ser de semiespacio.
 * Ahora: imágenes rígidas (Allen & Berkley, JASA 65(4), 1979); una pared a λ/4
 * produce el nulo SBIR (Allison, JAES 22(5), 1974); la superposición ya contiene
 * el acoplamiento mutuo (Beranek & Mellow 2012, cap. 13); el dato de semiespacio
 * se convierte a campo libre restando 20·log10(2) = 6.02 dB.
 */

const C = 343;
const coupling = (wall: number | null = null, ground = 0, side: number | null = null): BoundaryCoupling =>
    calculateBoundaryCoupling(ground, wall, side, 80, C);

const sub = (over: Partial<SubwooferElement> = {}): SubwooferElement => ({
    id: 's', position: { x: 0, y: 0, z: 0 }, orientation: 0, model: 't', nominalSPL: 145,
    delay: 0, polarity: 'normal', gain: 0, boundaryCoupling: coupling(), mutualCouplingFactor: 1,
    role: 'single', groupIndex: 0, splReferenceSpace: 'half-space', ...over
});

describe('Pared trasera: nulo SBIR a λ/4 (antes +10 dB)', () => {
    it('ganancia frontal informativa: suelo + pared a 1.07 m a 80 Hz = 20·log10(4·|cos(k·d)|) = −39.2 dB', () => {
        const k = 2 * Math.PI * 80 / C;
        const expected = 20 * Math.log10(4 * Math.abs(Math.cos(k * 1.07)));
        expect(expected).toBeCloseTo(-39.18, 1);
        expect(calculateBoundaryCoupling(0, 1.07, null, 80, C).couplingGain).toBeCloseTo(expected, 6);
        // exactamente a λ/4 → suelo de −40 dB
        expect(calculateBoundaryCoupling(0, C / 80 / 4, null, 80, C).couplingGain).toBe(-40);
    });

    it('pared a λ/2 (2.144 m a 80 Hz): imagen en fase → +12.04 dB con el suelo', () => {
        expect(calculateBoundaryCoupling(0, C / 80 / 2, null, 80, C).couplingGain).toBeCloseTo(12.04, 2);
    });

    it('solo suelo: +6.02 dB a cualquier frecuencia (imagen coincidente)', () => {
        for (const f of [30, 80, 150]) expect(calculateBoundaryCoupling(0, null, null, f, C).couplingGain).toBeCloseTo(6.02, 2);
    });

    it('presión real a 30 m en el eje (z = 1.2 m): la pared a 1.07 m resta 23.5 dB a 80 Hz', () => {
        const obs = { x: 0, y: 30, z: 1.2 };
        const free = calculateSubwooferPressureContribution(sub(), obs, 80, C).spl;
        const walled = calculateSubwooferPressureContribution(sub({ boundaryCoupling: coupling(1.07) }), obs, 80, C).spl;
        // Imágenes: (0,0,0)×2 y (0,−2.14,0)×2; r = √(30² + 1.2²) y √(32.14² + 1.2²)
        const r1 = Math.hypot(30, 1.2), r2 = Math.hypot(32.14, 1.2), k = 2 * Math.PI * 80 / C;
        const ratio = Math.hypot(1 / r1 + Math.cos(k * (r2 - r1)) / r2, Math.sin(k * (r2 - r1)) / r2) / (1 / r1);
        expect(walled - free).toBeCloseTo(20 * Math.log10(ratio), 6);
        expect(walled - free).toBeLessThan(-20);
    });

    it('observador detrás de la pared (fuera del recinto): la pared se ignora', () => {
        const imgs = boundaryImageSources({ x: 0, y: 0, z: 0 }, coupling(1.07), { x: 0, y: -5, z: 1.2 });
        expect(imgs.length).toBe(2); // fuente + imagen de suelo
    });
});

describe('Espacio de referencia del datasheet: sin +6 dB de suelo duplicado', () => {
    const obs = { x: 0, y: 20, z: 1.2 };
    const r = Math.hypot(20, 1.2);

    it('sub en el suelo con dato de semiespacio → SPL_datasheet − 20·log10(r) (antes +6 dB más)', () => {
        const spl = calculateSubwooferPressureContribution(sub(), obs, 80, C).spl;
        expect(spl).toBeCloseTo(145 - 20 * Math.log10(r), 6); // 118.96 dB (antes 124.96)
    });

    it('dato de campo libre → el suelo suma +6.02 dB', () => {
        const spl = calculateSubwooferPressureContribution(sub({ splReferenceSpace: 'full-space' }), obs, 80, C).spl;
        expect(spl).toBeCloseTo(145 - 20 * Math.log10(r) + HALF_SPACE_GAIN_DB, 6);
    });

    it('sub volado a 4 m (dato de semiespacio): peine de suelo con la geometría real', () => {
        const flown = sub({ position: { x: 0, y: 0, z: 4 }, boundaryCoupling: coupling(null, 4) });
        const r1 = Math.hypot(20, 2.8), r2 = Math.hypot(20, 5.2), k = 2 * Math.PI * 63 / C;
        const p = Math.hypot(Math.cos(k * r1) / r1 + Math.cos(k * r2) / r2, Math.sin(k * r1) / r1 + Math.sin(k * r2) / r2);
        const expected = 145 - HALF_SPACE_GAIN_DB + 20 * Math.log10(p);
        expect(calculateSubwooferPressureContribution(flown, obs, 63, C).spl).toBeCloseTo(expected, 6);
    });

    it('supuesto por defecto: subgraves en semiespacio, cajas full-range en campo libre; el catálogo manda', () => {
        expect(resolveSplReferenceSpace({ category: 'sub' })).toBe('half-space');
        expect(resolveSplReferenceSpace({ category: 'top' })).toBe('full-space');
        expect(resolveSplReferenceSpace({ category: 'sub', splReferenceSpace: 'full-space' })).toBe('full-space');
    });
});

describe('Acoplamiento mutuo: ya contenido en la superposición (antes hasta +3.5 dB extra)', () => {
    it('el factor es 1 aunque las cajas estén pegadas', () => {
        const pos = [{ x: 0, y: 0, z: 0 }, { x: 0.5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }];
        expect(calculateMutualCoupling(pos, 1, 80, C)).toBe(1);
        expect(calculateArrayMutualCoupling(pos.map((p, i) => sub({ id: `s${i}`, position: p })), 80, C)).toEqual([1, 1, 1]);
    });

    it('dos subs a 0.5 m: en campo lejano suman exactamente +6.02 dB (antes +6.02 + 0.76 dB)', () => {
        const a = sub({ position: { x: -0.25, y: 0, z: 0 } });
        const b = sub({ position: { x: 0.25, y: 0, z: 0 } });
        const obs = { x: 0, y: 40, z: 1.2 };
        const gain = calculateTotalSubwooferPressure([a, b], obs, 80, C).spl - calculateTotalSubwooferPressure([a], obs, 80, C).spl;
        expect(gain).toBeCloseTo(6.02, 2);
    });
});

describe('Motor de subgraves: espacio de referencia y nivel', () => {
    const ks28 = findSpeakerModel(REFERENCE_STATE.subModel)!.model;
    const run = (model: SpeakerModel) => calculateSubwooferAnalysis({ ...REFERENCE_STATE, subArrayMode: 'omni' }, model, [], {
        speedOfSound: C, includeCrossoverAnalysis: false
    });

    it('KS28 sin dato en el catálogo → semiespacio; el aviso lo declara', () => {
        const r = run(ks28);
        expect(r.configuration.elements.every(e => e.splReferenceSpace === 'half-space')).toBe(true);
        expect(r.configuration.elements.every(e => e.mutualCouplingFactor === 1)).toBe(true);
        const info = r.warnings.find(w => w.code === 'GROUND_COUPLING');
        expect(info?.message).toContain('semiespacio');
        expect(info?.message).not.toContain('+6dB). SPL calculado incluye este boost');
    });

    it('el mismo modelo declarado en campo libre da +6.02 dB en todas las bandas (métricas redondeadas a 0.1 dB)', () => {
        const half = run(ks28);
        const full = run({ ...ks28, splReferenceSpace: 'full-space' });
        half.metrics.forEach((m, i) => expect(Math.abs(full.metrics[i].frontSPL - m.frontSPL - HALF_SPACE_GAIN_DB)).toBeLessThanOrEqual(0.1 + 1e-9));
    });
});
