/**
 * THIRDOCTAVE.TS — Bandas de 1/3 de octava (IEC 61260-1:2014) y subfrecuencias
 * para promediar en potencia dentro de una banda.
 *
 * Módulo sin dependencias para que lo usen coupling.ts, bandHeatmap.ts y
 * splEngine.ts sin importaciones circulares.
 *
 * - Frecuencias centrales exactas en base 2 (IEC 61260-1:2014, §5.2, G = 2):
 *     f_m = 1000·2^(n/3) Hz, n entero. Bordes f_m·2^(±1/6).
 *   Ejemplos: n = −12 → 62.5 Hz (nominal 63), n = 0 → 1 kHz, n = 4 → 16 kHz.
 * - Subfrecuencias de una banda: puntos medios de n tramos logarítmicos iguales,
 *     f_j = f_c·2^((j + ½)/(3n) − 1/6), j = 0…n−1
 *   (con n impar la central es f_c). Promediar |p(f_j)|² con peso igual equivale
 *   a integrar en potencia con espectro rosa (energía igual por fracción de octava).
 */

/** Subfrecuencias por banda por defecto (mínimo exigido por la auditoría 2026-10: 5). */
export const DEFAULT_SUBFREQUENCIES_PER_BAND = 5;

/** Subfrecuencias de la banda de 1/3 de octava centrada en fc: puntos medios de n tramos logarítmicos iguales. */
export const thirdOctaveSubFrequencies = (fc: number, n: number = DEFAULT_SUBFREQUENCIES_PER_BAND): number[] => {
    const m = Math.max(1, Math.floor(n));
    return Array.from({ length: m }, (_, j) => fc * Math.pow(2, (j + 0.5) / (3 * m) - 1 / 6));
};

/** Centro exacto en base 2 de la banda n (Hz): 1000·2^(n/3). */
export const exactThirdOctaveCentre = (n: number): number => 1000 * Math.pow(2, n / 3);

/**
 * Centros exactos (base 2) de las bandas de 1/3 de octava cuyo centro NOMINAL
 * está entre fLoNominal y fHiNominal (incluidos). Se compara con una tolerancia
 * de ±1/12 de octava, de modo que 63 Hz nominal selecciona 62.5 Hz exacto.
 */
export const thirdOctaveBandCentres = (fLoNominal: number, fHiNominal: number): number[] => {
    const out: number[] = [];
    const tol = Math.pow(2, 1 / 12);
    for (let n = -20; n <= 13; n++) {
        const f = exactThirdOctaveCentre(n);
        if (f * tol >= fLoNominal && f / tol <= fHiNominal) out.push(f);
    }
    return out;
};
