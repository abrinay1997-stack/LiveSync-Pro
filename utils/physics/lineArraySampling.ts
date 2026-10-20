/**
 * LINEARRAYSAMPLING.TS — Lóbulos de rejilla de un line array por vía, con el factor de llenado de WST
 * (ronda 5A de la auditoría física 2026-10; lo usa coupling.analyzeGratingLobes).
 *
 * ANTES: f_GL = c/h con h la altura de la caja, y CRÍTICO si f_GL < 4 kHz. Toda caja de más de 8.6 cm
 * daba CRÍTICO (K2, h = 0.35 m: "CRÍTICO: grating lobes a 983 Hz" en todo proyecto con K2). El criterio
 * trataba cada caja como una fuente PUNTUAL a todas las frecuencias e ignoraba que un elemento WST
 * radia un frente plano casi continuo (guía de onda) y que cada vía solo trabaja en su banda.
 *
 * FÍSICA. N radiadores iguales con paso s (separación entre los centros de radiadores homólogos de
 * cajas contiguas): por el teorema del producto, presión = factor de elemento × factor de array
 * (Kinsler et al., Fundamentals of Acoustics, 4.ª ed., §7.4; Olson, Acoustical Engineering, 1957).
 *  - Factor de array de una línea recta sin apuntar: lóbulos de rejilla en sin θ_m = m·λ/s. El primero
 *    entra en el espacio visible (θ = 90°) cuando s = λ → f = c/s. Con apuntado o curvatura θ₀ entra
 *    antes, en s = λ/(1 + |sin θ₀|); con s ≤ λ/2 (f ≤ c/(2s)) no hay lóbulos de rejilla para ningún
 *    apuntado: la línea discreta equivale a una continua.
 *  - Factor de elemento de un frente plano isofásico de altura a = ARF·s (cinta/guía de onda):
 *    sinc(a·sin θ/λ), sinc(x) = sin(πx)/(πx). En el lóbulo m (sin θ_m = m·λ/s) vale sinc(m·ARF):
 *        L_GL,m = 20·log10|sinc(m·ARF)|   (dB respecto al lóbulo principal)
 *    ARF = 1 → nulos exactos (línea continua); ARF → 0 (fuentes puntuales) → 0 dB.
 *  - Primer criterio WST (Urban, Heil & Bauman, "Wavefront Sculpture Technology", JAES 51(10),
 *    912–932, 2003): la línea discreta se comporta como continua si s ≤ λ/2 o si los frentes planos de
 *    los elementos llenan ≥ 80 % de la superficie radiante (ARF = altura radiante / paso ≥ 0.8; Schultz,
 *    Straube & Spors, "Discussion of the Wavefront Sculpture Technology criteria for straight line
 *    arrays", AES Convention 2015, lo reformulan como ARF ≥ 0.82 para una línea recta uniforme). Con
 *    ARF = 0.8 el primer lóbulo queda en 20·log10|sinc(0.8)| = −12.62 dB (cálculo con la fórmula de
 *    arriba): ese es el residuo que se acepta como "sin lóbulos de rejilla relevantes".
 *
 * CRITERIO POR VÍA (banda [f_lo, f_hi], paso s, ARF):
 *  - f_hi ≤ c/(2s)                          → 'none' (s ≤ λ/2 en toda la banda).
 *  - L_GL ≤ −12.62 dB (ARF ≥ 0.8, WST)       → 'none' (residuo ≤ WST).
 *  - f_hi ≤ c/s                              → 'minor' (lóbulos solo con apuntado/curvatura).
 *  - L_GL > −6.02 dB (lóbulo dentro de −6 dB) → 'severe'; si no → 'moderate'.
 *  Con L_GL = máx_m 20·log10|sinc(m·ARF)| sobre los lóbulos m con m·c/s ≤ f_hi.
 *
 * DATOS POR MODELO. El catálogo no guarda las frecuencias de cruce ni la geometría de los radiadores
 * de cada vía (los fabricantes no siempre las publican). Por eso:
 *  - `ways` explícitas (dato medido o de hoja técnica): se usan tal cual.
 *  - Modelos con declaración del fabricante de cumplir WST con guía de onda (WST_DECLARED_MODELS,
 *    con la fuente): banda completa con ARF = 0.8 (el mínimo de WST).
 *  - Otras cajas de line array ('line_array_*'): el mismo supuesto, marcado como ESTIMACIÓN.
 *  - Cajas de fuente puntual apiladas ('point_source_single'): sin guía de onda WST; ARF desconocido,
 *    se toma 0 (cota conservadora: fuentes puntuales con paso = altura de la caja), ESTIMACIÓN.
 *  - Sin modelo de catálogo (sin id): no evaluable (sin aviso), ESTIMACIÓN.
 *
 * LÍMITES. Línea recta sin apuntar (la curvatura de un J adelanta la aparición, ver 'minor'); el
 * factor de elemento es el de una cinta plana uniforme; no se evalúa el criterio de curvatura de WST
 * (ángulo entre cajas frente al máximo del fabricante) ni la planitud del frente (λ/4); no sustituye
 * a los datos medidos (GLL/CLF) del fabricante.
 */

import type { SpeakerModel } from '../../types';

/** ARF mínimo del primer criterio WST (Urban, Heil & Bauman, JAES 51(10), 2003). */
export const WST_MIN_ACTIVE_RADIATING_FACTOR = 0.8;

/** sinc normalizado: sin(πx)/(πx). */
export const normalizedSinc = (x: number): number => (Math.abs(x) < 1e-12 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

/** Nivel (dB, respecto al lóbulo principal) del lóbulo de rejilla m de cintas planas con ese ARF: 20·log10|sinc(m·ARF)|, suelo −60 dB. */
export const gratingLobeLevelDb = (activeRadiatingFactor: number, order = 1): number =>
    Math.max(-60, 20 * Math.log10(Math.max(1e-6, Math.abs(normalizedSinc(order * Math.max(0, Math.min(1, activeRadiatingFactor)))))));

/** Residuo máximo aceptado por WST: 20·log10|sinc(0.8)| = −12.62 dB. */
export const WST_RESIDUAL_LOBE_DB = gratingLobeLevelDb(WST_MIN_ACTIVE_RADIATING_FACTOR);

/** Un lóbulo dentro de −6.02 dB del principal cae dentro del propio criterio de cobertura: severo. */
export const SEVERE_GRATING_LOBE_DB = -6.02;

export type GratingLobeSeverity = 'none' | 'minor' | 'moderate' | 'severe';

/** Una vía (sección de transductores) del elemento de line array. */
export interface LineArrayWay {
    /** Nombre ('LF', 'MF', 'HF' o 'banda completa'). */
    name: string;
    /** Banda de trabajo de la vía (Hz): sus frecuencias de cruce. */
    bandHz: [number, number];
    /** Paso vertical entre los centros de radiadores homólogos de cajas contiguas (m). */
    stepM: number;
    /** Fracción del paso cubierta por un frente plano isofásico (0…1). */
    activeRadiatingFactor: number;
    /** Procedencia del dato. */
    source: string;
    /** true si es un supuesto y no un dato del fabricante. */
    estimated: boolean;
}

export interface WayGratingLobeResult extends LineArrayWay {
    /** c/(2s): por debajo, sin lóbulos de rejilla con ningún apuntado (Hz). */
    halfWavelengthStepHz: number;
    /** c/s: primer lóbulo de rejilla de la línea recta sin apuntar (Hz). */
    fullWavelengthStepHz: number;
    /** Primera frecuencia de la banda con lóbulos por encima del residuo WST (Hz), o null. */
    onsetHz: number | null;
    /** Nivel del lóbulo de rejilla más alto dentro de la banda (dB respecto al principal), o null si no hay. */
    lobeLevelDb: number | null;
    severity: GratingLobeSeverity;
}

/**
 * Modelos cuyo fabricante los declara elementos WST con guía de onda (línea continua en su banda
 * dentro de su rango de ángulos). Solo con fuente contrastada.
 */
export const WST_DECLARED_MODELS: Record<string, string> = {
    'l-acoustics.k2': 'L-Acoustics, K2: "3-way full-range active WST enclosure"; 2×12" LF, 4×6.5" MF, 2×3" HF en guías DOSC (hoja técnica / ficha de distribuidor)',
    'l-acoustics.kiva-ii': 'L-Acoustics, Kiva II: "ultra-compact WST modular line source"; 2×6.5" LF y 1×1.75" HF en guía DOSC (ficha de producto)'
};

const AUDIO_BAND_HZ: [number, number] = [20, 20000];

/** Vías del elemento para el análisis (ver el encabezado: datos, declaración WST o supuestos). */
export const resolveLineArrayWays = (
    model: Pick<SpeakerModel, 'id' | 'type'> | null | undefined,
    stepM: number
): { ways: LineArrayWay[]; compliance: 'data' | 'declared' | 'assumed' | 'point-source' | 'unknown' } => {
    const declared = model?.id ? WST_DECLARED_MODELS[model.id] : undefined;
    if (declared) {
        return {
            compliance: 'declared',
            ways: [{ name: 'banda completa', bandHz: AUDIO_BAND_HZ, stepM, activeRadiatingFactor: WST_MIN_ACTIVE_RADIATING_FACTOR, source: declared, estimated: false }]
        };
    }
    if (model?.id && typeof model.type === 'string' && model.type.startsWith('line_array')) {
        return {
            compliance: 'assumed',
            ways: [{
                name: 'banda completa', bandHz: AUDIO_BAND_HZ, stepM, activeRadiatingFactor: WST_MIN_ACTIVE_RADIATING_FACTOR,
                source: 'Supuesto: caja de line array con guía de onda que cumple WST (ARF ≥ 0.8); el catálogo no tiene la declaración del fabricante', estimated: true
            }]
        };
    }
    if (model?.id && model.type === 'point_source_single') {
        return {
            compliance: 'point-source',
            ways: [{
                name: 'banda completa', bandHz: AUDIO_BAND_HZ, stepM, activeRadiatingFactor: 0,
                source: 'Caja de fuente puntual apilada: sin guía de onda WST; ARF desconocido, se toma 0 (cota conservadora)', estimated: true
            }]
        };
    }
    return { compliance: 'unknown', ways: [] };
};

/** Evalúa una vía con el criterio del encabezado. */
export const evaluateWay = (way: LineArrayWay, speedOfSound: number): WayGratingLobeResult => {
    const s = Math.max(1e-6, way.stepM);
    const half = speedOfSound / (2 * s);
    const full = speedOfSound / s;
    const [fLo, fHi] = way.bandHz;
    const base = { ...way, halfWavelengthStepHz: half, fullWavelengthStepHz: full };
    if (fHi <= half) return { ...base, onsetHz: null, lobeLevelDb: null, severity: 'none' };
    // Lóbulos m con m·c/s ≤ f_hi (al menos el primero, que con apuntado aparece desde c/(2s))
    const mMax = Math.max(1, Math.floor(fHi / full));
    let level = -Infinity;
    for (let m = 1; m <= Math.min(mMax, 8); m++) level = Math.max(level, gratingLobeLevelDb(way.activeRadiatingFactor, m));
    if (level <= WST_RESIDUAL_LOBE_DB + 1e-9) return { ...base, onsetHz: null, lobeLevelDb: level, severity: 'none' };
    if (fHi <= full) return { ...base, onsetHz: Math.max(fLo, half), lobeLevelDb: level, severity: 'minor' };
    return {
        ...base,
        onsetHz: Math.max(fLo, full),
        lobeLevelDb: level,
        severity: level > SEVERE_GRATING_LOBE_DB ? 'severe' : 'moderate'
    };
};

const RANK: Record<GratingLobeSeverity, number> = { none: 0, minor: 1, moderate: 2, severe: 3 };
export const worstSeverity = (list: GratingLobeSeverity[]): GratingLobeSeverity =>
    list.reduce<GratingLobeSeverity>((w, s) => (RANK[s] > RANK[w] ? s : w), 'none');
