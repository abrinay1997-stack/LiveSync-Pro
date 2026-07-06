/**
 * CROSSOVER FILTERS — FUENTE ÚNICA DE VERDAD (F1.4 del plan de corrección)
 *
 * Antes de este módulo existían TRES tablas de fase de filtro con valores
 * contradictorios (alignment.ts, subwoofer/crossoverAnalysis.ts,
 * crossoverIntegration/coherenceCalculator.ts). Dos usaban la fase de un
 * solo filtro (n·45°) donde se necesitaba la fase RELATIVA entre ramas.
 *
 * Convenciones:
 *
 * 1. FASE RELATIVA LP−HP en fc (lo que importa para la SUMA sub/main):
 *    - Butterworth de orden n: LP = −n·45°, HP = +n·45° → relativa = n·90°
 *    - Linkwitz-Riley de orden n (dos BW n/2 en cascada): relativa = n·90°
 *    Normalizada a [0, 360). 0 = las ramas suman en fase en fc.
 *
 * 2. ROTACIÓN TOTAL asintótica del filtro (solo display/UI):
 *    n · 90° para orden n.
 */

/** Fase relativa LP−HP en fc, normalizada a [0, 360). 0 = suma en fase. */
const FILTER_RELATIVE_PHASE_DEG: Record<string, number> = {
    LR12: 180,  // 2º orden → requiere inversión de polaridad (clásico)
    LR24: 0,    // 4º orden → en fase (360 ≡ 0)
    LR48: 0,    // 8º orden → en fase (720 ≡ 0)
    BW12: 180,  // 2º orden
    BW18: 270,  // 3º orden
    BW24: 0,    // 4º orden (360 ≡ 0)
    BW48: 0,    // 8º orden (720 ≡ 0)
    BESSEL: 0,  // aprox. 4º orden: fase en fc ≈ ±n·45° como BW → relativa ≈ 0
    FIR: 0      // fase lineal
};

/** Rotación de fase total asintótica (para display, no para sumas). */
const FILTER_TOTAL_ROTATION_DEG: Record<string, number> = {
    LR12: 180,
    LR24: 360,
    LR48: 720,
    BW12: 180,
    BW18: 270,
    BW24: 360,
    BW48: 720,
    BESSEL: 360,
    FIR: 0
};

/**
 * Group delay aproximado del filtro en fc, en fracciones de período.
 * Valor informativo (display); NO debe sumarse a la alineación física
 * porque LP y HP comparten group delay similar en fc (ver F1.6).
 */
const FILTER_GROUP_DELAY_PERIODS: Record<string, number> = {
    LR12: 0.25,
    LR24: 0.5,
    LR48: 1.0,
    BW12: 0.25,
    BW18: 0.375,
    BW24: 0.5,
    BW48: 1.0,
    BESSEL: 0.4,
    FIR: 0
};

/** Resuelve el id de filtro aunque venga con decoraciones (ej. "LR24 (Linkwitz)"). */
const resolveFilterKey = (filterType: string): string | null => {
    if (!filterType) return null;
    const upper = filterType.toUpperCase();
    // Orden: ids más largos primero para no confundir LR24 con LR2, etc.
    const keys = Object.keys(FILTER_RELATIVE_PHASE_DEG).sort((a, b) => b.length - a.length);
    return keys.find(k => upper.includes(k)) ?? null;
};

/** Fase relativa LP−HP en fc en grados [0, 360). Default 0 (en fase). */
export const getFilterRelativePhaseDeg = (filterType: string): number => {
    const key = resolveFilterKey(filterType);
    return key !== null ? FILTER_RELATIVE_PHASE_DEG[key] : 0;
};

/** Rotación total del filtro en grados (display). Default 360. */
export const getFilterTotalRotationDeg = (filterType: string): number => {
    const key = resolveFilterKey(filterType);
    return key !== null ? FILTER_TOTAL_ROTATION_DEG[key] : 360;
};

/** Group delay aproximado en ms a la frecuencia de crossover (display). */
export const getFilterGroupDelayMs = (filterType: string, crossoverFreq: number): number => {
    if (!crossoverFreq || crossoverFreq <= 0) return 0;
    const key = resolveFilterKey(filterType);
    const periods = key !== null ? FILTER_GROUP_DELAY_PERIODS[key] : 0.5;
    return (1000 / crossoverFreq) * periods;
};

/** ¿El filtro requiere inversión de polaridad del sub para sumar en fase? */
export const filterRequiresPolarityInversion = (filterType: string): boolean => {
    return getFilterRelativePhaseDeg(filterType) === 180;
};
