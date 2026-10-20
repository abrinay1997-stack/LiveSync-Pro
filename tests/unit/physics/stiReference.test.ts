import { describe, it, expect } from 'vitest';
import {
    calculateSTIDetailed, calculateSystemSTI, modulationTransferFactor, auditoryMaskingDb,
    STI_BANDS, STI_MALE_ALPHA, STI_MALE_BETA, STI_MOD_FREQS, STI_MALE_SPEECH_SPECTRUM_DB,
    STI_RECEPTION_THRESHOLD_DB
} from '../../../utils/physics/acoustics';

/**
 * RONDA 5B (2026-10-20): STI frente a fuentes abiertas de IEC 60268-16.
 * Detalle: docs/auditorias/2026-10-fisica/RONDA5B_STI_SUELO_RIGGING.md §1.
 *
 * Referencia publicada e independiente: pyrato 1.1.0 (pyfar, PyPI),
 * pyrato/parameters.py → `_sti_calc` y `_ambient_noise_correction`
 * (citan IEC 60268-16:2020). Los valores esperados de abajo salen de ejecutar
 * ESAS funciones (no de código de LiveSync) sobre la misma matriz de MTF:
 *   python3 -I docs/auditorias/2026-10-fisica/scripts/ronda5b_sti_pyrato.py <pyrato>/parameters.py
 */

describe('Tablas del STI = las de la implementación publicada (pyrato 1.1.0, IEC 60268-16)', () => {
    it('α/β de voz masculina, 14 frecuencias de modulación y umbral de recepción', () => {
        // pyrato `_sti_calc`: alpha = [0.085, 0.127, 0.230, 0.233, 0.309, 0.224, 0.173],
        // beta = [0.085, 0.078, 0.065, 0.011, 0.047, 0.095]
        expect(STI_MALE_ALPHA).toEqual([0.085, 0.127, 0.230, 0.233, 0.309, 0.224, 0.173]);
        expect(STI_MALE_BETA).toEqual([0.085, 0.078, 0.065, 0.011, 0.047, 0.095]);
        // pyrato `modulation_transfer_function` (IEC 60268-16:2020, A.1.4)
        expect(STI_MOD_FREQS).toEqual([0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5]);
        // pyrato `_ambient_noise_correction`: A_k = [46, 27, 12, 6.5, 7.5, 8, 12] dB
        expect(STI_BANDS.map(b => STI_RECEPTION_THRESHOLD_DB[b])).toEqual([46, 27, 12, 6.5, 7.5, 8, 12]);
    });

    it('amdB: tramos 0.5L−65 / 1.8L−146.9 / 0.5L−59.8 y −10 dB desde 100 dB (no L − 10)', () => {
        expect(auditoryMaskingDb(50)).toBeCloseTo(-40, 10);
        expect(auditoryMaskingDb(65)).toBeCloseTo(-29.9, 10);
        expect(auditoryMaskingDb(80)).toBeCloseTo(-19.8, 10);
        // pyrato 1.1.0 escribe `amdb[100 <= amdb] - 10` (L − 10 = +95 dB a 105 dB):
        // un enmascaramiento 10^9.5 veces la banda inferior, físicamente imposible
        // (la pendiente de Carter & Kryter no baja de −10 dB/oct). Se mantiene −10 dB.
        expect(auditoryMaskingDb(105)).toBe(-10);
        expect(auditoryMaskingDb(130)).toBe(-10);
    });

    it('el espectro de voz es el de la ed. 4: plano hasta 250 Hz y −6 dB/oct desde 500 Hz', () => {
        // Descripción de la señal de prueba masculina de las ed. ≤ 4: ruido rosa con caída
        // de 6 dB/oct desde 500 Hz (NTi Audio, nota de aplicación STIPA; Mapp). La ed. 5
        // rebajó 125 y 250 Hz: este espectro NO es el de la ed. 5 (el código decía que sí).
        const s = STI_BANDS.map(b => STI_MALE_SPEECH_SPECTRUM_DB[b]);
        expect(s[0]).toBe(s[1]);
        for (let k = 2; k < 6; k++) expect(s[k + 1] - s[k]).toBeCloseTo(-6, 10);
    });
});

describe('MTF de campo puramente reverberante: m(F) = 1/√(1 + (2πF·T/13.8)²)', () => {
    // Definición de Schroeder (Acustica 49, 1981): m(F) = |∫h²(t)e^(−j2πFt)dt| / ∫h²(t)dt.
    // Con h²(t) = e^(−13.8t/T) (decaimiento exponencial de Sabine/Eyring) la integral da la
    // forma cerrada de Houtgast & Steeneken (JASA 77(3), 1985). Aquí se integra numéricamente
    // (regla del punto medio, dt = 0.1 ms, 30 s) de forma independiente al código.
    const schroeder = (F: number, T: number): number => {
        const dt = 1e-4;
        let re = 0, im = 0, den = 0;
        for (let t = dt / 2; t < 30; t += dt) {
            const e = Math.exp(-13.8 * t / T);
            re += e * Math.cos(2 * Math.PI * F * t);
            im -= e * Math.sin(2 * Math.PI * F * t);
            den += e;
        }
        return Math.hypot(re, im) / den;
    };

    it.each([
        [1, 1, 0.910106], [4, 1, 0.481303], [12.5, 1, 0.173056],
        [0.63, 2, 0.867400], [12.5, 2, 0.087516], [4, 0.5, 0.739382]
    ])('F = %s Hz, T = %s s → m = %s (integral de Schroeder)', (F, T, expected) => {
        expect(schroeder(F, T)).toBeCloseTo(expected, 4);
        expect(modulationTransferFactor(F, T, 0)).toBeCloseTo(expected, 6);
    });
});

describe('STI sin enmascaramiento: idéntico a pyrato `_sti_calc` (1e-6)', () => {
    it.each([
        [0.3, 0.827338], [0.5, 0.736085], [1.0, 0.588219], [1.5, 0.497665],
        [2.0, 0.437127], [3.0, 0.356889], [4.0, 0.303309]
    ])('campo difuso puro, sin ruido, T = %s s → STI %s', (T, expected) => {
        const { sti } = calculateSTIDetailed({ rt60: T, directToReverberant: 0 });
        expect(sti).toBeCloseTo(expected, 6);
    });

    it.each([
        [2, 1, 0.592212], [2, 0, 0.433661], [2, 4, 0.753231],
        [0.5, 1, 0.784482], [1, 1, 0.680635], [4, 1, 0.537018]
    ])('T = %s s, q = %s, SNR 20 dB → STI %s (casos de la ronda 3C)', (T, q, expected) => {
        const { sti } = calculateSTIDetailed({ rt60: T, directToReverberant: q, snrDb: 20 });
        expect(sti).toBeCloseTo(expected, 6);
    });
});

describe('Enmascaramiento: amdB con el nivel de la banda enmascaradora k−1', () => {
    const free = (speech: number, noise: number) => calculateSystemSTI({
        venueType: 'outdoor', rt60: 0, listenerDistanceM: 30, speechLevelDbA: speech, backgroundNoiseDbA: noise
    }).sti;

    it('voz 70 / ruido 60 dB(A): 0.825057 (k−1); pyrato, que usa el nivel de la banda k, da 0.829903', () => {
        // La dispersión ascendente del enmascaramiento depende del nivel del enmascarador
        // (banda k−1): Steeneken & Houtgast, "Past, present and future of the STI" (TNO, 2002).
        expect(free(70, 60)).toBeCloseTo(0.825057, 5);
    });

    it('subir solo la banda inferior aumenta el enmascaramiento de la superior', () => {
        const levels = (l125: number) => {
            const speech: Record<number, number> = {};
            for (const b of STI_BANDS) speech[b] = 70 + STI_MALE_SPEECH_SPECTRUM_DB[b];
            speech[125] = l125;
            return calculateSTIDetailed({ rt60: 0, directToReverberant: Infinity, speechLevelsDb: speech }).mtiByBand[250];
        };
        // 125 Hz a 60 dB → amdB −35 dB; a 95 dB → amdB −12.3 dB: la banda de 250 Hz (72.9 dB) pierde MTI
        expect(levels(95)).toBeLessThan(levels(60) - 0.05);
    });
});
