import { describe, it, expect } from 'vitest';
import { calculateSTI } from '../../../utils/physics/acoustics';
import { calculateEstimatedSTI } from '../../../utils/physics/advancedAnalysis';
import {
    calculateSTIDetailed, calculateSystemSTI, modulationTransferFactor, auditoryMaskingDb,
    STI_MALE_ALPHA, STI_MALE_BETA, STI_MALE_SPEECH_SPECTRUM_DB, STI_BANDS, DEFAULT_BACKGROUND_NOISE_DBA
} from '../../../utils/physics/acoustics';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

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

/**
 * STI CON CAMPO DIRECTO, SNR POR BANDA, ENMASCARAMIENTO Y REDUNDANCIA β
 * (auditoría física 2026-10, MED; ronda 3C).
 *
 * Referencia: IEC 60268-16:2011 (ed. 4), método indirecto (Anexo A):
 *   m = |q + 1/(1 + j·2πF·T/13.8)|/(1 + q) · [1 + 10^(−SNR/10)]⁻¹,  q = (Dc/r)²
 *   m' = m · I_k/(I_k + I_am,k + I_rt,k)
 *   STI = Σα·MTI − Σβ·√(MTI_k·MTI_k+1)
 * Los valores esperados salen de una implementación independiente en Python
 * (misma norma, código distinto): docs/auditorias/2026-10-fisica/scripts/ronda3c_sti_ref.py
 * (`python3 ronda3c_sti_ref.py`); detalle en RONDA3C_SALA_ATMOSFERA_SUBS.md §1.
 */

describe('STI IEC 60268-16 ed. 4: consistencia interna de las tablas', () => {
    it('Σα − Σβ = 1 (STI = 1 con MTI = 1 en todas las bandas)', () => {
        const s = STI_MALE_ALPHA.reduce((a, b) => a + b, 0) - STI_MALE_BETA.reduce((a, b) => a + b, 0);
        expect(s).toBeCloseTo(1, 10);
        expect(calculateSTIDetailed({ rt60: 0, directToReverberant: Infinity }).sti).toBeCloseTo(1, 10);
    });

    it('enmascaramiento amdB continuo en 63 y 67 dB (y ≈ en 100 dB)', () => {
        expect(auditoryMaskingDb(62.9999)).toBeCloseTo(auditoryMaskingDb(63), 3); // −33.5 dB
        expect(auditoryMaskingDb(63)).toBeCloseTo(-33.5, 6);
        expect(auditoryMaskingDb(66.9999)).toBeCloseTo(auditoryMaskingDb(67), 3); // −26.3 dB
        expect(auditoryMaskingDb(67)).toBeCloseTo(-26.3, 6);
        expect(Math.abs(auditoryMaskingDb(99.9999) - auditoryMaskingDb(100))).toBeLessThan(0.25);
    });

    it('el espectro de voz suma 0 dB(A) (ponderación A de IEC 61672-1 por octavas)', () => {
        const aWeight: Record<number, number> = { 125: -16.1, 250: -8.6, 500: -3.2, 1000: 0, 2000: 1.2, 4000: 1.0, 8000: -1.1 };
        const sum = 10 * Math.log10(STI_BANDS.reduce((acc, b) => acc + Math.pow(10, (STI_MALE_SPEECH_SPECTRUM_DB[b] + aWeight[b]) / 10), 0));
        expect(sum).toBeCloseTo(0.054, 2);
    });
});

describe('STI con campo directo (antes solo campo difuso)', () => {
    it('m(F = 1 Hz, T = 2 s, q = 1) = |1 + 1/(1 + j·0.9106)|/2 = 0.81241', () => {
        expect(modulationTransferFactor(1, 2, 1)).toBeCloseTo(0.812413, 5);
        // q = 0 recupera la forma de campo difuso 1/√(1 + x²)
        const x = 2 * Math.PI * 1 * 2 / 13.8;
        expect(modulationTransferFactor(1, 2, 0)).toBeCloseTo(1 / Math.sqrt(1 + x * x), 10);
    });

    it('T = 2 s, SNR 20 dB, oyente en r = Dc (q = 1): STI 0.592 (campo difuso daba 0.434)', () => {
        const atDc = calculateSTIDetailed({ rt60: 2, snrDb: 20, directToReverberant: 1 }).sti;
        const diffuse = calculateSTIDetailed({ rt60: 2, snrDb: 20, directToReverberant: 0 }).sti;
        expect(atDc).toBeCloseTo(0.5922, 3);
        expect(diffuse).toBeCloseTo(0.4337, 3);
        // r < Dc mejora aún más: r = Dc/2 → q = 4 → 0.753
        expect(calculateSTIDetailed({ rt60: 2, snrDb: 20, directToReverberant: 4 }).sti).toBeCloseTo(0.7532, 3);
    });

    it('calculateSTI (campo difuso, compatibilidad) no cambia con T uniforme: T = 2 s, SNR 20 → 0.43', () => {
        expect(calculateSTI(2, 20)).toBe(0.43);
    });

    it('sala: V = 6000 m³, Q = 10, T por banda, voz 75 dB(A), ruido 45 dB(A), r = 20 m → STI 0.572', () => {
        const rt60ByBand = { 125: 2, 250: 1.8, 500: 1.5, 1000: 1.4, 2000: 1.3, 4000: 1.1, 8000: 0.9 };
        const base = { venueType: 'indoor' as const, rt60: 1.45, rt60ByBand, volume: 6000, directivityQ: 10, speechLevelDbA: 75, backgroundNoiseDbA: 45 };
        const r20 = calculateSystemSTI({ ...base, listenerDistanceM: 20 });
        expect(r20.directToReverberantByBand[1000]).toBeCloseTo(0.34318, 4); // Q·(0.161V/T)/(16πr²)
        expect(r20.sti).toBeCloseTo(0.5724, 3);
        expect(r20.maskingApplied).toBe(true);
        // Más cerca de la fuente → más campo directo → más STI (Python: 0.830 / 0.681 / 0.531)
        expect(calculateSystemSTI({ ...base, listenerDistanceM: 5 }).sti).toBeCloseTo(0.8299, 3);
        expect(calculateSystemSTI({ ...base, listenerDistanceM: 10 }).sti).toBeCloseTo(0.6810, 3);
        expect(calculateSystemSTI({ ...base, listenerDistanceM: 40 }).sti).toBeCloseTo(0.5307, 3);
    });
});

describe('STI en campo libre: ruido de fondo y enmascaramiento', () => {
    const free = (speech: number, noise: number) => calculateSystemSTI({
        venueType: 'outdoor', rt60: 0, listenerDistanceM: 30, speechLevelDbA: speech, backgroundNoiseDbA: noise
    });

    it('voz 70 dB(A) con ruido de público 60 dB(A): STI 0.825, no 1.00', () => {
        expect(free(70, 60).sti).toBeCloseTo(0.8251, 3);
    });

    it('voz a 105 dB(A) (nivel de concierto): el enmascaramiento ascendente limita el STI a 0.724', () => {
        const r = free(105, 45);
        expect(r.sti).toBeCloseTo(0.7244, 3);
        expect(r.mtiByBand[125]).toBeCloseTo(1, 6);     // sin banda inferior que enmascare
        expect(r.mtiByBand[1000]).toBeCloseTo(0.633, 3); // la más enmascarada
    });

    it('voz 65 dB(A) con ruido 45 dB(A) (SNR 20 dB, sin enmascaramiento relevante) → 1.00', () => {
        expect(free(65, 45).sti).toBeCloseTo(1, 6);
    });
});

describe('STI del motor (index.ts): ya no es SNR fijo de 20 dB', () => {
    it('proyecto de referencia (exterior, voz 105 dB(A), ruido por defecto 45 dB(A)): 1.00 → 0.72', () => {
        const aa = runSystemSimulation(REFERENCE_STATE).acousticAnalysis;
        expect(aa.sti).toBe(0.72);
        expect(aa.stiDetails?.noiseIsDefault).toBe(true);
        expect(aa.stiDetails?.backgroundNoiseDbA).toBe(DEFAULT_BACKGROUND_NOISE_DBA.outdoor);
        expect(aa.stiDetails?.directToReverberant1k).toBeNull(); // campo libre
    });

    it('el ruido de fondo del usuario se usa: 100 dB(A) de ruido con voz a 105 dB(A) baja el STI', () => {
        const noisy = runSystemSimulation({ ...REFERENCE_STATE, backgroundNoiseDbA: 100 }).acousticAnalysis;
        expect(noisy.stiDetails?.noiseIsDefault).toBe(false);
        expect(noisy.stiDetails?.backgroundNoiseDbA).toBe(100);
        expect(noisy.sti).toBeLessThan(0.6);
    });
});
