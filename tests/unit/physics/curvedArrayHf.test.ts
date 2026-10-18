import { describe, it, expect } from 'vitest';
import { curvedArrayHfPenalty, calculateLineSourceDirectivity, sinc } from '../../../utils/physics/helpers';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

/**
 * AVISO DE COBERTURA HF EN ARREGLOS CURVOS (auditoría física 2026-10, MED, index.ts:845-853).
 *
 * Antes: sinc de Olson de una línea RECTA de longitud N·h a 8 kHz con el ángulo
 * del oyente respecto a la horizontal → "Pérdida HF 41.4 dB" en el J-array de
 * referencia (12 × K2, 36° de splay) para cualquier oyente entre 15 y 35 m.
 * Ahora: pérdida de la caja MEJOR apuntada, con la directividad de una línea
 * isofásica de altura h (Olson, Acoustical Engineering, 1957: R = sinc((πh/λ)·sin Δ))
 * y la geometría de cadena de un arreglo curvo (Ureda, JAES 52(5), 2004),
 * promediada en energía en 1/3 de octava. Es una cota superior de la pérdida.
 */

const C = 343;
const thirdOctaveLossDb = (h: number, f: number, offAimDeg: number, c = C) => {
    const s = Math.sin(offAimDeg * Math.PI / 180);
    const fs = [f / Math.pow(2, 1 / 6), f, f * Math.pow(2, 1 / 6)];
    const meanSq = fs.reduce((a, fi) => a + sinc(Math.PI * h * fi / c * s) ** 2, 0) / 3;
    return -10 * Math.log10(meanSq);
};

describe('Arreglo curvo: el proyecto de referencia ya no emite el falso aviso', () => {
    it('antes: sinc de línea recta de 4.2 m a 8 kHz con 8.15° → 41.4 dB (fórmula retirada del aviso)', () => {
        const angle = Math.atan((6 - 1.7) / 30) * 180 / Math.PI;
        expect(calculateLineSourceDirectivity(12 * 0.35, 8000, angle, 343.51)).toBeCloseTo(41.35, 1); // snapshot anterior: 41.4
    });

    it('referencia (12 × K2, splays 1…6°, oyente a 30 m): pérdida < 1 dB y sin "ALERTA DE COBERTURA"', () => {
        const aa = runSystemSimulation(REFERENCE_STATE).acousticAnalysis;
        expect(aa.verticalCoveragePenalty).toBeLessThan(1);
        expect(aa.offAxisColoration).toBe(false);
        expect(aa.structuralWarnings.some(w => w.startsWith('ALERTA DE COBERTURA'))).toBe(false);
    });

    it('ningún objetivo entre 15 y 35 m emite el aviso (antes: todos)', () => {
        for (const d of [15, 20, 25, 30, 35]) {
            const aa = runSystemSimulation({ ...REFERENCE_STATE, targetDistance: d }).acousticAnalysis;
            expect(aa.structuralWarnings.some(w => w.startsWith('ALERTA DE COBERTURA'))).toBe(false);
        }
    });
});

describe('curvedArrayHfPenalty: geometría y directividad de la caja', () => {
    it('una caja con el oyente en su eje → 0 dB', () => {
        const r = curvedArrayHfPenalty({ boxCount: 1, splayAnglesDeg: [], elementHeight: 0.35, arrayCenterHeight: 1.7, listenerDistance: 20, listenerHeight: 1.7, frequency: 8000, speedOfSound: C });
        expect(r.penaltyDb).toBeCloseTo(0, 10);
        expect(r.offAimDeg).toBeCloseTo(0, 10);
    });

    it('una caja con el oyente 5° por debajo de su eje: −10·log10(media de sinc²) en 1/3 de octava', () => {
        const dist = 20, below = dist * Math.tan(5 * Math.PI / 180);
        const r = curvedArrayHfPenalty({ boxCount: 1, splayAnglesDeg: [], elementHeight: 0.35, arrayCenterHeight: 1.7 + below, listenerDistance: dist, listenerHeight: 1.7, frequency: 8000, speedOfSound: C });
        expect(r.offAimDeg).toBeCloseTo(5, 6);
        expect(r.penaltyDb).toBeCloseTo(thirdOctaveLossDb(0.35, 8000, 5), 6);
        expect(r.penaltyDb).toBeGreaterThan(6); // fuera del haz −6 dB de una caja de 0.35 m a 8 kHz
    });

    it('arreglo RECTO (sin splay) a 30 m: la caja inferior queda a 4.53° de su eje → aviso (> 6 dB)', () => {
        // Caja inferior: z = 6 − 5.5·0.35 = 4.075 m → depresión atan(2.375/30) = 4.526°
        const r = curvedArrayHfPenalty({ boxCount: 12, splayAnglesDeg: new Array(11).fill(0), elementHeight: 0.35, arrayCenterHeight: 6, listenerDistance: 30, listenerHeight: 1.7, frequency: 8000, speedOfSound: C });
        expect(r.bestBoxIndex).toBe(11);
        expect(r.offAimDeg).toBeCloseTo(Math.atan(2.375 / 30) * 180 / Math.PI, 6);
        expect(r.penaltyDb).toBeCloseTo(thirdOctaveLossDb(0.35, 8000, r.offAimDeg), 6);
        expect(r.penaltyDb).toBeGreaterThan(6);
        const aa = runSystemSimulation({ ...REFERENCE_STATE, splayAngles: '0,0,0,0,0,0,0,0,0,0,0' }).acousticAnalysis;
        expect(aa.offAxisColoration).toBe(true);
        expect(aa.structuralWarnings.some(w => w.startsWith('ALERTA DE COBERTURA') && w.includes('caja 12'))).toBe(true);
    });

    it('el splay que apunta una caja al oyente elimina la pérdida', () => {
        // Misma geometría con 1° por caja: hay cajas apuntadas a ~4–8° de depresión
        const r = curvedArrayHfPenalty({ boxCount: 12, splayAnglesDeg: new Array(11).fill(1), elementHeight: 0.35, arrayCenterHeight: 6, listenerDistance: 30, listenerHeight: 1.7, frequency: 8000, speedOfSound: C });
        expect(r.penaltyDb).toBeLessThan(1);
    });
});
