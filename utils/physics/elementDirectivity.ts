/**
 * ELEMENTDIRECTIVITY.TS — Directividad de UNA caja (elemento) en función de la
 * frecuencia (auditoría física 2026-10, HIGH coupling.ts:149-198, 536).
 *
 * Antes: la dispersión vertical nominal de la guía de onda de HF (5–10°) se
 * aplicaba a TODAS las frecuencias, escalada por 1/√f (una caja de 0.35 m daba
 * 14° de cobertura a 1 kHz, cuando es ≥ 60°), y la horizontal era 80° fija para
 * todos los modelos y se estrechaba a 40° a 8 kHz (las bocinas de directividad
 * constante mantienen 70–110°).
 *
 * MODELO (aproximación separable D(az, el) = D_v(el)·D_h(az), con techo de
 * rechazo de −30 dB; no sustituye a los balloons medidos GLL/CLF del fabricante):
 *
 * 1) Vertical — línea/pistón de altura h (Olson, "Acoustical Engineering", 1957:
 *    directividad de una fuente lineal uniforme; Ureda, "Analysis of Loudspeaker
 *    Line Arrays", JAES 52(5), 2004: factor de directividad de la línea recta):
 *        D_v(θ) = sinc(x),  x = (k·h_ef/2)·sin θ,  k = 2πf/c.
 *    Por debajo de c/h la caja entera radia como un pistón (patrón ancho, casi
 *    omni a baja frecuencia). Por encima, la guía de onda de un elemento WST
 *    produce un frente plano sobre ≈ toda la altura (Urban, Heil & Bauman, JAES
 *    51(10), 2003: factor de llenado ≥ 80 %), así que el sinc de h sigue
 *    valiendo hasta que su cobertura se estrecha al valor de diseño de la guía
 *    (dispersión vertical nominal del catálogo, que es también el splay máximo).
 *    Desde ahí la cobertura se mantiene constante (directividad constante: Olson,
 *    op. cit., bocinas; Keele, AES preprint 1038, 1975): la apertura efectiva h_ef decrece ∝ 1/f.
 *        h_ef(f) = min(h, 4 / (k·sin(θ_nom/2)))
 *    Así la transición es continua: no hay salto en c/h.
 *
 * 2) Horizontal — bocina/guía de directividad constante con la cobertura
 *    publicada por el fabricante (−6 dB). Por debajo de la frecuencia de control
 *    de patrón f_pc la cobertura se ensancha ∝ 1/f (relación de Keele, 1975:
 *    θ·W·f = K, K = 25.4·10³ m·°·Hz):
 *        θ_h,ef(f) = min(360°, θ_h · max(1, f_pc/f)).
 *    f_pc = valor publicado; si no hay, K/(θ_h·W) con el ancho W publicado; si
 *    tampoco, la mediana de los valores publicados (estimación con aviso).
 *    Forma del lóbulo: x = 4·|az|/θ_h,ef (−6 dB exactos en ±θ_h,ef/2).
 *
 * 3) Forma común del lóbulo P(x): sinc(x) para |x| ≤ π/2 y su envolvente 1/|x|
 *    más allá. Las dos ramas coinciden en valor (2/π) y en pendiente en x = π/2,
 *    así que P es continua, derivable y monótona: representa el patrón promediado
 *    en banda (los nulos del sinc de una sola frecuencia no existen en una banda
 *    de 1/3 de octava ni en una caja real con varios transductores). P(2) = 0.5
 *    → −6.02 dB.
 *
 * Unidades: grados, Hz, metros, m/s; salida en dB (≤ 0).
 * Validez: campo lejano de la caja (r ≫ h y r ≫ W); elevación y azimut medidos
 * desde el eje de la caja. Detrás de la caja solo actúa el término horizontal
 * (con el techo de −30 dB): el rechazo trasero real depende del modelo
 * (cardioides de LF, etc.) y no se modela.
 */

import type { SpeakerModel } from '../../types';

/** Constante de Keele (m·°·Hz): θ·W·f_pc = K (Keele, AES preprint 1038, 1975; 1·10⁶ in·°·Hz). */
export const KEELE_PATTERN_CONTROL_K = 25.4e3;

/** Rechazo máximo de una caja (dB): difracción y fugas del recinto lo limitan en la práctica. */
export const ELEMENT_DIRECTIVITY_FLOOR_DB = -30;

export interface HorizontalDirectivitySpec {
    /** Cobertura horizontal nominal −6 dB (°). */
    deg: number;
    /** Ancho frontal de la caja (m), si se publicó. */
    widthM?: number;
    /** Frecuencia hasta la que el fabricante declara el control de patrón (Hz), si se publicó. */
    controlHz?: number;
    /** Procedencia del dato. */
    source: string;
}

/**
 * Cobertura horizontal publicada por modelo (id estable del catálogo, constants.ts).
 * Solo se incluyen valores contrastados con la hoja de datos o la página del
 * fabricante (consultadas el 2026-10-17). Los modelos ausentes usan el respaldo
 * FALLBACK_HORIZONTAL_* y generan un aviso en los resultados.
 * Panflex (L-Acoustics K2/K3/Kara II): se toma 70°, el preset con el que el
 * catálogo da el SPL máximo (K2_70, KARA II_70); 110° y 90° asimétrico existen.
 */
export const HORIZONTAL_DIRECTIVITY_DATA: Record<string, HorizontalDirectivitySpec> = {
    'l-acoustics.k1': { deg: 90, widthM: 1.342, source: 'L-Acoustics, K1 spec sheet / K Series (H 90°, 1342 mm)' },
    'l-acoustics.k2': { deg: 70, widthM: 1.338, controlHz: 300, source: 'L-Acoustics, K2 spec sheet (Panflex 70°/110°, control hasta 300 Hz, 1338 mm)' },
    'l-acoustics.k3': { deg: 70, source: 'L-Acoustics, K3 spec sheet (Panflex 70°/110°)' },
    'l-acoustics.kara-ii': { deg: 70, source: 'L-Acoustics, Kara II (Panflex 70°/110°; SPL máx. con KARA II_70)' },
    'l-acoustics.kiva-ii': { deg: 100, widthM: 0.525, source: 'L-Acoustics, Kiva II spec sheet / K Series (H 100°, 525 mm)' },
    'meyer-sound.panther': { deg: 95, source: 'Meyer Sound, PANTHER datasheet (PANTHER-M 95°; -L 80°, -W 110°)' },
    'meyer-sound.leopard': { deg: 110, source: 'Meyer Sound, LEOPARD datasheet (110°; LEOPARD-M80 = 80°)' },
    'meyer-sound.lina': { deg: 100, source: 'Meyer Sound, LINA datasheet (H 100°)' },
    'db-audiotechnik.gsl8': { deg: 80, widthM: 1.30, source: 'd&b audiotechnik, GSL8 datasheet / architectural specs (80°, 1300 mm)' },
    'db-audiotechnik.ksl8': { deg: 80, widthM: 1.00, controlHz: 150, source: 'd&b audiotechnik, KSL8 architectural specs (80° hasta 150 Hz, 1000 mm)' },
    'db-audiotechnik.j8': { deg: 80, widthM: 1.10, controlHz: 250, source: 'd&b audiotechnik, J8 (80° CD hasta 250 Hz, 1100 mm)' },
    'db-audiotechnik.v8': { deg: 80, widthM: 0.70, controlHz: 250, source: 'd&b audiotechnik, V8 (80° CD hasta 250 Hz, 700 mm)' },
    'db-audiotechnik.y8': { deg: 80, widthM: 0.63, controlHz: 500, source: 'd&b audiotechnik, Y8 architectural specs (80° hasta 500 Hz, 630 mm)' },
    'jbl.vtx-a12': { deg: 90, widthM: 1.118, controlHz: 250, source: 'JBL, VTX A12 brochure (90° nominal 250 Hz–18 kHz, 1117.6 mm)' },
    'jbl.vtx-a8': { deg: 110, controlHz: 300, source: 'JBL, VTX A8 spec sheet (110° nominal 300 Hz–18 kHz)' },
    'jbl.vtx-v25': { deg: 90, widthM: 1.223, controlHz: 200, source: 'JBL, VTX V25-II-CS spec sheet (90° nominal 200 Hz–16 kHz, 1223 mm)' },
    'adamson.e15': { deg: 90, source: 'Adamson, E15 (90° × 6° nominal −6 dB)' },
    'adamson.s10': { deg: 110, source: 'Adamson, S10 spec sheet (110° × 10°)' },
    'adamson.cs10': { deg: 110, source: 'Adamson, CS10 tech specs (110° × 10°)' },
    'rcf.hdl-50-a-4k': { deg: 90, source: 'RCF, HDL 50-A (guía 4PATH 90° × 10°)' },
    'rcf.hdl-30-a': { deg: 100, source: 'RCF, HDL 30-A spec sheet (100° × 15°)' },
    'rcf.hdl-6-a': { deg: 100, source: 'RCF, HDL 6-A (100° horizontal)' },
    'electro-voice.x1-212-90': { deg: 90, source: 'Electro-Voice, X1-212/90 (90° nominal en la denominación del modelo)' },
    'electro-voice.x2-212-90': { deg: 90, source: 'Electro-Voice, X2-212/90 (90° nominal en la denominación del modelo)' }
};

/**
 * Respaldo para modelos sin dato publicado en la tabla (ESTIMACIÓN, se avisa):
 * mediana de las coberturas horizontales de los 24 modelos verificados (90°).
 */
export const FALLBACK_HORIZONTAL_DEG = 90;
/**
 * Respaldo de la frecuencia de control de patrón (ESTIMACIÓN): mediana de los
 * valores publicados de la tabla (150, 200, 250, 250, 250, 300, 300, 500 Hz → 250 Hz).
 */
export const FALLBACK_HORIZONTAL_CONTROL_HZ = 250;

export interface ResolvedHorizontalDirectivity {
    deg: number;
    controlHz: number;
    /** true si la cobertura NO procede de un dato publicado (se usa el respaldo). */
    estimated: boolean;
    /** Cómo se obtuvo f_pc. */
    controlSource: 'published' | 'keele' | 'fallback';
    source: string;
}

/** f_pc por la relación de Keele: K/(θ·W) (Hz). */
export const keelePatternControlHz = (coverageDeg: number, widthM: number): number =>
    KEELE_PATTERN_CONTROL_K / (coverageDeg * widthM);

/** Directividad horizontal de un modelo: dato publicado o respaldo declarado como estimación. */
export const resolveHorizontalDirectivity = (model?: Pick<SpeakerModel, 'id' | 'name'> | null): ResolvedHorizontalDirectivity => {
    const spec = model?.id ? HORIZONTAL_DIRECTIVITY_DATA[model.id] : undefined;
    if (!spec) {
        return {
            deg: FALLBACK_HORIZONTAL_DEG,
            controlHz: FALLBACK_HORIZONTAL_CONTROL_HZ,
            estimated: true,
            controlSource: 'fallback',
            source: 'Sin dato publicado en el catálogo: mediana de los modelos verificados (estimación)'
        };
    }
    if (spec.controlHz) return { deg: spec.deg, controlHz: spec.controlHz, estimated: false, controlSource: 'published', source: spec.source };
    if (spec.widthM) return { deg: spec.deg, controlHz: keelePatternControlHz(spec.deg, spec.widthM), estimated: false, controlSource: 'keele', source: spec.source };
    return { deg: spec.deg, controlHz: FALLBACK_HORIZONTAL_CONTROL_HZ, estimated: false, controlSource: 'fallback', source: spec.source };
};

/**
 * Lóbulo común P(x): sinc(x) para |x| ≤ π/2 y envolvente 1/|x| fuera (continua y
 * derivable en π/2, monótona). P(2) = 0.5 (−6.02 dB).
 */
export const lineApertureEnvelope = (x: number): number => {
    const ax = Math.abs(x);
    if (ax < 1e-6) return 1;
    return ax <= Math.PI / 2 ? Math.sin(ax) / ax : 1 / ax;
};

/** x del lóbulo P(x) en el que se alcanza −6.02 dB. */
const X_MINUS_6DB = 2;

const DEG = Math.PI / 180;

/**
 * Apertura vertical efectiva (m): h por debajo de la frecuencia de directividad
 * constante, 4/(k·sin(θ_nom/2)) por encima (cobertura fija al valor de la guía).
 */
export const verticalEffectiveAperture = (
    frequency: number,
    elementHeight: number,
    nominalVerticalDeg: number,
    speedOfSound = 343
): number => {
    const k = (2 * Math.PI * frequency) / speedOfSound;
    if (!(nominalVerticalDeg > 0) || k <= 0) return elementHeight;
    const hCd = (2 * X_MINUS_6DB) / (k * Math.sin((Math.min(nominalVerticalDeg, 180) / 2) * DEG));
    return Math.min(elementHeight, hCd);
};

/** Cobertura vertical −6 dB del elemento (°): max(θ_nom, 2·asin(4/(k·h))). */
export const verticalElementCoverageDeg = (
    frequency: number,
    elementHeight: number,
    nominalVerticalDeg: number,
    speedOfSound = 343
): number => {
    const k = (2 * Math.PI * frequency) / speedOfSound;
    const a = verticalEffectiveAperture(frequency, elementHeight, nominalVerticalDeg, speedOfSound);
    const s = (2 * X_MINUS_6DB) / (k * a);
    return s >= 1 ? 180 : 2 * Math.asin(s) / DEG;
};

/** Cobertura horizontal −6 dB efectiva (°): θ_h·max(1, f_pc/f), tope 360°. */
export const horizontalElementCoverageDeg = (
    frequency: number,
    nominalHorizontalDeg: number,
    controlHz: number = FALLBACK_HORIZONTAL_CONTROL_HZ
): number => {
    const widen = frequency > 0 ? Math.max(1, controlHz / frequency) : Infinity;
    return Math.min(360, nominalHorizontalDeg * widen);
};

export interface ElementDirectivityParams {
    /** Cobertura vertical nominal de la guía de onda (°), del catálogo. */
    nominalVerticalDeg: number;
    /** Cobertura horizontal nominal (°), publicada o de respaldo. */
    nominalHorizontalDeg: number;
    /** Altura de la cara de la caja h (m). */
    elementHeight: number;
    /** Frecuencia de control de patrón horizontal (Hz). */
    horizontalControlHz?: number;
    speedOfSound?: number;
}

/**
 * Directividad de un elemento (dB, ≤ 0): 20·log10(P(x_v)·P(x_h)), techo −30 dB.
 * @param azimuthDeg   ángulo horizontal desde el eje de la caja (°, −180…180)
 * @param elevationDeg ángulo vertical desde el eje de la caja (°), ya corregido por su inclinación
 */
export const elementDirectivityDb = (
    azimuthDeg: number,
    elevationDeg: number,
    frequency: number,
    p: ElementDirectivityParams
): number => {
    const c = p.speedOfSound ?? 343;
    const k = (2 * Math.PI * frequency) / c;

    // Vertical: línea de altura h_ef (sin θ, θ limitado a 90° para que el patrón sea monótono)
    const hEff = verticalEffectiveAperture(frequency, p.elementHeight, p.nominalVerticalDeg, c);
    const el = Math.min(90, Math.abs(elevationDeg));
    const xv = (k * hEff / 2) * Math.sin(el * DEG);

    // Horizontal: directividad constante con ensanchamiento de Keele bajo f_pc
    let az = Math.abs(azimuthDeg) % 360;
    if (az > 180) az = 360 - az;
    const thetaH = horizontalElementCoverageDeg(frequency, p.nominalHorizontalDeg, p.horizontalControlHz);
    const xh = (2 * X_MINUS_6DB * az) / thetaH;

    const g = lineApertureEnvelope(xv) * lineApertureEnvelope(xh);
    const db = 20 * Math.log10(Math.max(g, 1e-12));
    return Math.max(ELEMENT_DIRECTIVITY_FLOOR_DB, Math.min(0, db));
};
