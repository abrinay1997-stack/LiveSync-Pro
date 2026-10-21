import { MATERIAL_ABSORPTION, MATERIAL_ABSORPTION_BY_FREQ, EQ_BANDS, findSpeakerModel } from '../../constants';
import { resolveHorizontalDirectivity } from './elementDirectivity';
import { groundPathGeometry, groundExcessAttenuationDb, resolveGroundImpedance, sphericalReflectionCoefficient, cabs, crowdEffectiveFlowResistivity, CROWD_TRANSITION_HZ } from './groundReflection';
import { attenuationCoefficient } from './atmospheric';
import { toMeters } from './units';
import { computeLineArrayChain } from './arrayGeometry';
import { AppState, RoomMode, ImageSourceReflection, WSTAnalysis, RefractionAnalysis, ArrayCouplingResult } from '../../types';

// --- EXPERT MODULE: Room Eigenmodes (Modes) ---
//
// Auditoría física 2026-10 (MED): los índices se truncaban en p, q, r ≤ 4. En
// una sala de 30×20×10 m solo salían 124 de los 5566 modos ≤ 200 Hz (el más
// alto, 80 Hz), y no existía la frecuencia de Schroeder: el aviso de cruce con
// un modo se emitía también en el régimen estadístico, donde no significa nada.
//
// Modos de una sala rectangular de paredes rígidas (Rayleigh; Kuttruff, Room
// Acoustics, 5ª ed., ec. 3.13):
//   f(p,q,r) = (c/2)·√((p/L)² + (q/W)² + (r/H)²)     [Hz; c en m/s; L, W, H en m]
// Para no perder modos, cada índice recorre 0…⌊2·L_i·f_max/c⌋ (el mayor índice
// cuyo modo axial cabe por debajo de f_max).
// Control asintótico (Weyl–Bolt; Kuttruff ec. 3.15–3.16):
//   N(f) ≈ (4π/3)·V·(f/c)³ + (π/4)·S·(f/c)² + (L_t/8)·(f/c)
// con S = superficie total y L_t = 4·(L + W + H) la suma de aristas.

/** Velocidad del sonido de referencia para el análisis modal (m/s, aire a 20 °C). */
export const MODAL_SPEED_OF_SOUND = 343;

/**
 * Número EXACTO de modos con 0 < f ≤ fMax (sin almacenarlos): para cada (p, q)
 * el número de r válidos es ⌊H·√((2f/c)² − (p/L)² − (q/W)²)⌋ + 1.
 */
export const countRoomModes = (L: number, W: number, H: number, fMax: number, c: number = MODAL_SPEED_OF_SOUND): number => {
    if (L <= 0 || W <= 0 || H <= 0 || fMax <= 0) return 0;
    const k2 = Math.pow((2 * fMax) / c, 2);
    let n = 0;
    const pMax = Math.floor((2 * L * fMax) / c);
    const qMax = Math.floor((2 * W * fMax) / c);
    for (let p = 0; p <= pMax; p++) {
        for (let q = 0; q <= qMax; q++) {
            const rest = k2 - Math.pow(p / L, 2) - Math.pow(q / W, 2);
            if (rest < 0) continue;
            n += Math.floor(H * Math.sqrt(rest) + 1e-12) + 1;
        }
    }
    return n - 1; // sin el (0,0,0)
};

/** Estimación asintótica de Weyl–Bolt del número de modos ≤ f (ver arriba). */
export const weylModeCount = (L: number, W: number, H: number, f: number, c: number = MODAL_SPEED_OF_SOUND): number => {
    const V = L * W * H;
    const S = 2 * (L * W + L * H + W * H);
    const Lt = 4 * (L + W + H);
    const x = f / c;
    return (4 * Math.PI / 3) * V * x ** 3 + (Math.PI / 4) * S * x ** 2 + (Lt / 8) * x;
};

/**
 * Ancho de banda de media potencia de un modo, B = δ/π = 6.91/(π·T) ≈ 2.2/T
 * (Hz; T en s). Kuttruff, Room Acoustics, 5ª ed., §3.3. Un modo responde dentro
 * de 3 dB de su pico en f0 ± B/2.
 */
export const modalBandwidthHz = (rt60: number): number => (rt60 > 0 ? 6.91 / (Math.PI * rt60) : Infinity);

/**
 * Lista de modos 0 < f ≤ limitFreq, ordenada por frecuencia. Sin truncar índices.
 * Para el análisis del motor usar limitFreq = min(200 Hz, f_Schroeder)
 * (analyzeRoomModes): por encima de f_S los modos se solapan.
 */
export const calculateRoomModes = (
    L: number,
    W: number,
    H: number,
    limitFreq: number = 200,
    speedOfSound: number = MODAL_SPEED_OF_SOUND
): RoomMode[] => {
    const modes: RoomMode[] = [];
    const c = speedOfSound;
    if (L <= 0 || W <= 0 || H <= 0 || limitFreq <= 0) return modes;

    // Índice máximo por eje: el modo axial n·c/(2L) debe caber bajo limitFreq.
    const pMax = Math.floor((2 * L * limitFreq) / c);
    const qMax = Math.floor((2 * W * limitFreq) / c);
    const rMax = Math.floor((2 * H * limitFreq) / c);
    for (let p = 0; p <= pMax; p++) {
        for (let q = 0; q <= qMax; q++) {
            for (let r = 0; r <= rMax; r++) {
                if (p===0 && q===0 && r===0) continue;

                const f = (c / 2) * Math.sqrt(
                    Math.pow(p / L, 2) + Math.pow(q / W, 2) + Math.pow(r / H, 2)
                );

                if (f > limitFreq) continue;

                // Determine Type
                let zeros = 0;
                if (p === 0) zeros++;
                if (q === 0) zeros++;
                if (r === 0) zeros++;

                // Peso relativo de energía axial : tangencial : oblicuo = 4 : 2 : 1
                // (tangenciales −3 dB y oblicuos −6 dB respecto a los axiales;
                // Morse & Bolt, Rev. Mod. Phys. 16(2), 1944, según Everest &
                // Pohlmann, Master Handbook of Acoustics). Indicativo.
                let type: RoomMode['type'] = 'Oblique';
                let energy = 1;
                if (zeros === 2) { type = 'Axial'; energy = 4; }
                else if (zeros === 1) { type = 'Tangential'; energy = 2; }

                // Determine Axis label
                let axis = "";
                if (p > 0) axis += `L(${p}) `;
                if (q > 0) axis += `W(${q}) `;
                if (r > 0) axis += `H(${r})`;

                modes.push({ freq: f, type, axis, dangerLevel: energy });
            }
        }
    }
    return modes.sort((a, b) => a.freq - b.freq);
};

/** Límite superior del análisis modal del motor (Hz): zona de subgraves y cruce. */
export const MODAL_ANALYSIS_MAX_HZ = 200;

export interface RoomModeAnalysis {
    /** Modos con f ≤ analysisLimitHz (= min(200 Hz, f_S)), ordenados. */
    modes: RoomMode[];
    /** f_S = 2000·√(T/V) con T de la banda de 125 Hz (Hz). */
    schroederFrequencyHz: number;
    /** min(200 Hz, f_S): por encima no se listan modos ni se emiten avisos modales. */
    analysisLimitHz: number;
    /** T usado para f_S y para el ancho de banda modal (s). */
    rt60UsedS: number;
    /** Ancho de banda de media potencia de los modos, 2.2/T (Hz). */
    modalBandwidthHz: number;
    /** Conteo exacto de modos ≤ 200 Hz y su control de Weyl–Bolt. */
    modeCountTo200Hz: number;
    weylEstimateTo200Hz: number;
    /** Modo axial cuyo pico está a menos de B/2 del cruce (solo si f_c ≤ f_S). */
    crossoverCollision: RoomMode | null;
}

/**
 * Análisis modal de la sala para el motor: modos solo por debajo de la
 * frecuencia de Schroeder f_S = 2000·√(T/V) (Schroeder & Kuttruff, JASA 34,
 * 1962; Kuttruff, Room Acoustics, 5ª ed., ec. 3.43), con T de la banda de
 * 125 Hz (donde viven los modos; misma convención que roomEQ.ts).
 * Aviso de cruce: solo si f_c ≤ f_S y un modo AXIAL (los de mayor energía)
 * tiene su pico a menos de B/2 = 1.1/T del cruce, es decir, si el modo responde
 * dentro de 3 dB de su máximo en f_c. Antes: cualquier modo a ±5 Hz, también
 * en el régimen estadístico.
 */
export const analyzeRoomModes = (state: AppState, crossoverFreq?: number): RoomModeAnalysis | null => {
    const room = state.roomDimensions;
    if (!room || room.length <= 0 || room.width <= 0 || room.height <= 0) return null;
    const { length: L, width: W, height: H } = room;
    const volume = L * W * H;
    const { rt60, rt60ByBand } = calculateRoomAcoustics(state);
    const measured125 = room.useFieldMeasuredRT60 ? room.fieldRT60Bands?.['125Hz'] : undefined;
    const t125 = measured125 && measured125 > 0 ? measured125 : (rt60ByBand?.[125] ?? rt60);
    const fS = volume > 0 && t125 > 0 && Number.isFinite(t125) ? 2000 * Math.sqrt(t125 / volume) : 0;
    const analysisLimitHz = Math.min(MODAL_ANALYSIS_MAX_HZ, fS);
    const modes = calculateRoomModes(L, W, H, analysisLimitHz);
    const bandwidth = modalBandwidthHz(t125);

    let crossoverCollision: RoomMode | null = null;
    if (crossoverFreq !== undefined && crossoverFreq > 0 && crossoverFreq <= fS) {
        crossoverCollision = modes
            .filter(m => m.type === 'Axial' && Math.abs(m.freq - crossoverFreq) <= bandwidth / 2)
            .sort((a, b) => Math.abs(a.freq - crossoverFreq) - Math.abs(b.freq - crossoverFreq))[0] ?? null;
    }

    return {
        modes,
        schroederFrequencyHz: fS,
        analysisLimitHz,
        rt60UsedS: t125,
        modalBandwidthHz: bandwidth,
        modeCountTo200Hz: countRoomModes(L, W, H, MODAL_ANALYSIS_MAX_HZ),
        weylEstimateTo200Hz: weylModeCount(L, W, H, MODAL_ANALYSIS_MAX_HZ),
        crossoverCollision
    };
};

// --- EXPERT MODULE: Image Source Method (Simplified 1st Order) ---
export const calculateImageSourceReflections = (
    L: number, W: number, H: number,
    sourceHeight: number,
    receiverDist: number, // Y axis from stage
    receiverHeight: number = 1.2
): ImageSourceReflection[] => {
    // Assume source is at center width (W/2), sourceHeight, depth 0
    // Receiver is at center width (W/2), receiverHeight, depth receiverDist
    // Coordinate system: X=Width, Y=Height, Z=Depth
    
    const Sx = W/2, Sy = sourceHeight, Sz = 0;
    const Rx = W/2, Ry = receiverHeight, Rz = receiverDist;
    const c = 343;

    const directDist = Math.sqrt(Math.pow(Sx-Rx, 2) + Math.pow(Sy-Ry, 2) + Math.pow(Sz-Rz, 2));
    const reflections: ImageSourceReflection[] = [];

    // Helper for reflection calculation
    const calcRef = (surface: string, Ix: number, Iy: number, Iz: number) => {
        const reflectDist = Math.sqrt(Math.pow(Ix-Rx, 2) + Math.pow(Iy-Ry, 2) + Math.pow(Iz-Rz, 2));
        const pathDiff = reflectDist - directDist;
        // Sin diferencia de camino (p. ej. el oyente está justo en la pared trasera) la reflexión llega junto al sonido
        // directo: no es un eco discreto ni hay filtro de peine (1/(2·0) = ∞). Se omite en vez de marcarla «High»
        // (auditoría del inventario, H-10: el proyecto por defecto en interior devolvía combFilterFreq = Infinity).
        if (pathDiff < 0.05) return;
        const delayMs = (pathDiff / c) * 1000;
        
        // Attenuation: Inverse Square Law + Absorption (fixed approx 3dB for surface)
        const distLoss = 20 * Math.log10(reflectDist / directDist);
        const absorptionLoss = 3; // Approx dB loss per bounce
        const totalAtten = distLoss + absorptionLoss;

        // Comb Filter Freq: f = 1 / t_delay (first cycle) or 1 / (2*t) for notch?
        // First Notch f = 1 / (2 * delta_t_sec)
        const notchFreq = 1 / (2 * (pathDiff / c));

        let impact: 'Low'|'Medium'|'High' = 'Low';
        if (totalAtten < 10 && delayMs < 20) impact = 'High'; // Very audible coloration
        else if (totalAtten < 15) impact = 'Medium';

        reflections.push({
            surface: surface as any,
            delayMs: parseFloat(delayMs.toFixed(2)),
            attenuationDb: parseFloat(totalAtten.toFixed(1)),
            combFilterFreq: parseFloat(notchFreq.toFixed(0)),
            intelligibilityImpact: impact
        });
    };

    // 1. Ceiling Reflection (Mirror Y across H)
    // Image Source Y = H + (H - Sy) = 2H - Sy
    calcRef('Ceiling', Sx, 2*H - Sy, Sz);

    // 2. Left Wall (Mirror X across 0) -> Ix = -Sx
    calcRef('Left Wall', -Sx, Sy, Sz);

    // 3. Right Wall (Mirror X across W) -> Ix = W + (W - Sx) = 2W - Sx
    calcRef('Right Wall', 2*W - Sx, Sy, Sz);

    // 4. Rear Wall (Mirror Z across L_room? No, assumed infinite for now or user pos)
    // Let's assume Room Length L. Mirror Z across L. Iz = L + (L - Sz) = 2L
    calcRef('Rear Wall', Sx, Sy, 2*L); // L is passed as length

    return reflections.sort((a,b) => a.attenuationDb - b.attenuationDb);
};

// --- EXPERT MODULE: WST Analysis ---
export const analyzeWSTCriteria = (
    boxCount: number,
    splayAnglesStr: string,
    modelElementHeight: number = 0.3, // Default 30cm (e.g. Kara)
    driverSizeInch: number = 8 // Default 8"
): WSTAnalysis => {
    // 1. Calculate Active Length
    const activeLength = boxCount * modelElementHeight;
    const c = 343;

    // 2. Near Field Limit (Fresnel) -> d = (L^2 * f) / 2c
    // Transition at 1kHz
    const nearFieldLimit = (Math.pow(activeLength, 2) * 1000) / (2 * c);

    // 3. Max Frequency for Coupling (Heil Criteria)
    // Distance between centers < lambda / 2
    // d = modelElementHeight
    // lambda_min = 2 * d
    // f_max = c / lambda_min = c / (2 * d)
    const maxCouplingFreq = c / (2 * modelElementHeight);

    // 4. Grating Lobes
    // Lobes appear when d > lambda.
    const gratingLobeFreq = c / modelElementHeight;

    // 5. Angular Check (Simplified)
    // If splay angle creates a gap > active element size, WST breaks.
    // Max Splay < arcsin(lambda / d) roughly
    // We check purely geometric gaps for now
    let isCompliant = true;
    if (splayAnglesStr) {
        const angles = splayAnglesStr.split(',').map(Number);
        if (angles.some(a => a > 10)) isCompliant = false; // 10 deg is usually limit for coherent 10" line arrays
    }

    return {
        maxCouplingFreq,
        gratingLobeFreq,
        isWSTCompliant: isCompliant,
        activeLengthMeters: activeLength,
        nearFieldLimit
    };
};

// --- EXPERT MODULE: Refraction ---
export const calculateRefraction = (
    tempDay: number,
    tempNight: number,
    dist: number
): RefractionAnalysis => {
    // Gradient K factor.
    // If Night (cold ground) < Day, Inversion. Sound bends DOWN.
    // If Day (hot ground) > Night, Lapse. Sound bends UP.
    
    // Delta T per meter height? Assume sensor is at 1.5m. Gradient usually measured over 10m.
    // Approximation: Radius R = c / (dc/dh * cos(theta))
    // dc/dh approx 0.6 * dT/dh.
    
    const deltaT = tempDay - tempNight; // Positive means Day is hotter (Lapse)
    let type: RefractionAnalysis['gradientType'] = 'Neutral';
    let desc = "Atmósfera estable.";
    
    if (deltaT > 5) {
        type = 'Normal';
        desc = "Lapse (Día): El suelo caliente curva el sonido hacia ARRIBA. Sombra acústica posible.";
    } else if (deltaT < -2) {
        type = 'Inversion';
        desc = "Inversión (Noche): El suelo frío curva el sonido hacia ABAJO. Alcance extendido y rebotes duros.";
    }

    // Radius of curvature approximation (very rough)
    // R = 1 / K. Typical K is 0 to 5e-5.
    const k = deltaT * 1e-5; 
    const radius = k !== 0 ? Math.abs(1/k) / 1000 : Infinity; // km

    return {
        gradientType: type,
        curvatureRadiusKm: radius,
        effectDescription: desc
    };
};

// --- EXPERT MODULE: STI (IEC 60268-16:2011, ed. 4, método indirecto) ---
//
// Auditoría física 2026-10 (MED): el STI era una MTF real pero SOLO de campo
// difuso (sin campo directo), sin la redundancia β entre bandas adyacentes, sin
// enmascaramiento ni umbral, y con SNR fijo de 20 dB en index.ts. Con T = 2 s y
// el oyente a r = Dc daba 0.43 donde el método con campo directo da 0.59.
//
// MTF por banda k y frecuencia de modulación F (Houtgast, Steeneken & Plomp,
// Acustica 46, 1980; Schroeder, JASA 69(3), 1981; IEC 60268-16:2011 Anexo A):
//
//   m_k(F) = |q_k + 1/(1 + j·2πF·T_k/13.8)| / (1 + q_k) · [1 + 10^(−SNR_k/10)]⁻¹
//
//   q_k = E_directo/E_reverberante = Q·A_k/(16π·r²) = (Dc_k/r)², con
//   A_k = 0.161·V/T_k (área de absorción equivalente de Sabine de la banda), de
//   modo que Dc_k = √(Q·A_k/16π) = 0.057·√(Q·V/T_k) (Kuttruff, Room Acoustics,
//   5ª ed., ec. 5.40). q = 0 → campo difuso puro; q = ∞ → campo libre.
//
// Enmascaramiento auditivo y umbral de recepción (IEC 60268-16:2011 A.2):
//   m'_k(F) = m_k(F) · I_k / (I_k + I_am,k + I_rt,k)
//   I_am,k = I_(k−1) · 10^(amdB(L_(k−1))/10)   (enmascaramiento de la banda inferior)
//   I_rt,k = 10^(L_rt,k/10)                     (umbral absoluto de recepción)
// donde I_k es la intensidad de la banda (voz + ruido). Solo se aplica cuando se
// conocen los niveles absolutos de voz y ruido.
//
// Índice de transmisión: SNR_ef = 10·log10(m'/(1−m')) recortado a ±15 dB,
// TI = (SNR_ef + 15)/30, MTI_k = media de TI en las 14 frecuencias F.
//   STI = Σ α_k·MTI_k − Σ β_k·√(MTI_k·MTI_(k+1))   (voz masculina; Σα − Σβ = 1)
//
// NOTA de procedencia (ronda 5B, 2026-10-20; detalle en
// docs/auditorias/2026-10-fisica/RONDA5B_STI_SUELO_RIGGING.md §1). El texto de la
// IEC es de pago y no se pudo leer; se cotejó con fuentes abiertas:
//  - CONFIRMADO con la implementación publicada pyrato 1.1.0 (pyfar, PyPI;
//    pyrato/parameters.py, `_sti_calc` y `_ambient_noise_correction`, que citan
//    IEC 60268-16:2020): α/β de voz masculina, las 14 F, TI con recorte ±15 dB,
//    STI = Σα·MTI − Σβ·√(MTI_k·MTI_k+1) recortado a 1, I_k = voz + ruido, umbral de
//    recepción [46, 27, 12, 6.5, 7.5, 8, 12] dB y los tramos de amdB (63/67/100 dB,
//    pendientes 0.5/1.8/0.5). Sin enmascaramiento, pyrato reproduce nuestros STI a
//    1e-6 (tests/unit/physics/stiReference.test.ts).
//  - amdB es función del nivel de la banda ENMASCARADORA k−1 (dispersión ascendente
//    del enmascaramiento: Steeneken & Houtgast, "Past, present and future of the
//    STI", TNO 2002; pendientes de Carter & Kryter, de −40 dB/oct a 46–55 dB a
//    −10 dB/oct a ≥ 96 dB). pyrato evalúa amdB con el nivel de la banda k y, por
//    encima de 100 dB, usa L − 10 en lugar de −10 dB: ambas cosas se apartan de esa
//    física y no se adoptan (diferencias en el informe).
//  - Espectro de voz masculina: es el de la ed. 4 (ruido rosa hasta 250 Hz y
//    −6 dB/oct desde 500 Hz; descrito así por NTi Audio y por Mapp, y reproducido
//    en la nota de aplicación de ODEON). La ed. 5 (2020) lo CAMBIÓ: rebaja las
//    bandas de 125 y 250 Hz (propuesta de Leembruggen et al.: −6 y −3 dB). Antes
//    este comentario decía "mismos valores en la ed. 5": era falso para el
//    espectro. VERIFICAR contra el texto oficial: el salto de 3.7 dB entre 250 y
//    500 Hz y la numeración de tablas (ed. 4: Tabla A.1 = enmascaramiento).

/** Bandas de octava del STI (Hz). */
export const STI_BANDS = [125, 250, 500, 1000, 2000, 4000, 8000];
/** Pesos α_k de voz masculina (IEC 60268-16:2011, Anexo A). */
export const STI_MALE_ALPHA = [0.085, 0.127, 0.230, 0.233, 0.309, 0.224, 0.173];
/** Redundancia β_k entre las bandas k y k+1, voz masculina (IEC 60268-16:2011, Anexo A). */
export const STI_MALE_BETA = [0.085, 0.078, 0.065, 0.011, 0.047, 0.095];
/** Frecuencias de modulación (1/3 de octava, 0.63–12.5 Hz), IEC 60268-16. */
export const STI_MOD_FREQS = [0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5];
/**
 * Espectro de la señal de voz masculina normalizada: nivel de cada banda de
 * octava (dB) relativo al nivel global ponderado A, IEC 60268-16:2011 (ED. 4).
 * La ed. 5 (2020) rebajó las bandas de 125 y 250 Hz: este espectro NO es el de
 * la ed. 5. Comprobación: la suma ponderada A de estas bandas es 0.05 dB(A).
 */
export const STI_MALE_SPEECH_SPECTRUM_DB: Record<number, number> = {
    125: 2.9, 250: 2.9, 500: -0.8, 1000: -6.8, 2000: -12.8, 4000: -18.8, 8000: -24.8
};
/** Umbral absoluto de recepción de voz por banda de octava, dB SPL (IEC 60268-16:2011, Anexo A). */
export const STI_RECEPTION_THRESHOLD_DB: Record<number, number> = {
    125: 46, 250: 27, 500: 12, 1000: 6.5, 2000: 7.5, 4000: 8, 8000: 12
};

/**
 * Factor de enmascaramiento auditivo amdB (dB) en función del nivel L (dB SPL)
 * de la banda de octava inferior k−1, la que enmascara (IEC 60268-16:2011,
 * Anexo A, enmascaramiento dependiente del nivel). Tramos continuos en 63 y
 * 67 dB; constante −10 dB desde 100 dB (no L − 10).
 */
export const auditoryMaskingDb = (bandLevelDb: number): number => {
    if (bandLevelDb < 63) return 0.5 * bandLevelDb - 65;
    if (bandLevelDb < 67) return 1.8 * bandLevelDb - 146.9;
    if (bandLevelDb < 100) return 0.5 * bandLevelDb - 59.8;
    return -10;
};

/**
 * Factor de reducción de modulación m(F) con campo directo + reverberante
 * exponencial y ruido estacionario (ver ecuación arriba).
 * @param modFreq  F (Hz)
 * @param rt60     T (s); 0 = sin reverberación
 * @param q        E_directo/E_reverberante (adimensional); Infinity = campo libre
 * @param snrDb    relación (directo + reverberante)/ruido de la banda (dB); Infinity = sin ruido
 */
export const modulationTransferFactor = (
    modFreq: number, rt60: number, q: number = 0, snrDb: number = Infinity
): number => {
    let mRev = 1;
    if (rt60 > 0 && Number.isFinite(q)) {
        const x = (2 * Math.PI * modFreq * rt60) / 13.8;
        const d = 1 + x * x;
        // q + 1/(1 + jx) = (q + 1/d) − j·x/d
        mRev = Math.hypot(q + 1 / d, x / d) / (1 + Math.max(0, q));
    }
    const mNoise = Number.isFinite(snrDb) ? 1 / (1 + Math.pow(10, -snrDb / 10)) : 1;
    return mRev * mNoise;
};

/** TI = (SNR_ef + 15)/30 con SNR_ef = 10·log10(m/(1−m)) recortado a ±15 dB. */
const transmissionIndex = (m: number): number => {
    if (m >= 1) return 1;
    if (m <= 0) return 0;
    const snrEff = Math.max(-15, Math.min(15, 10 * Math.log10(m / (1 - m))));
    return (snrEff + 15) / 30;
};

const perBand = (value: number | Record<number, number> | undefined, band: number, fallback: number): number => {
    if (value === undefined) return fallback;
    if (typeof value === 'number') return value;
    return value[band] ?? fallback;
};

export interface STIParams {
    /** T de banda ancha (s); se usa en las bandas sin dato en rt60ByBand. */
    rt60: number;
    rt60ByBand?: Record<number, number>;
    /** q_k = E_directo/E_reverberante por banda o único. 0 = campo difuso (por defecto); Infinity = campo libre. */
    directToReverberant?: number | Record<number, number>;
    /** SNR por banda (dB), si no se dan niveles absolutos. Sin enmascaramiento ni umbral. */
    snrDb?: number | Record<number, number>;
    /** Niveles absolutos de la VOZ en el oyente por banda (dB SPL, directo + reverberante). */
    speechLevelsDb?: Record<number, number>;
    /** Niveles absolutos del RUIDO de fondo en el oyente por banda (dB SPL). */
    noiseLevelsDb?: Record<number, number>;
}

export interface STIResult {
    /** STI sin redondear (0–1). */
    sti: number;
    /** MTI por banda de octava. */
    mtiByBand: Record<number, number>;
    /** SNR usada por banda (dB). */
    snrByBand: Record<number, number>;
    /** true si se aplicaron enmascaramiento y umbral (requiere niveles absolutos). */
    maskingApplied: boolean;
}

/**
 * STI completo de IEC 60268-16:2011 (método indirecto): campo directo +
 * reverberante, SNR por banda, enmascaramiento y umbral (si hay niveles
 * absolutos) y redundancia β entre bandas adyacentes.
 */
export const calculateSTIDetailed = (p: STIParams): STIResult => {
    const maskingApplied = p.speechLevelsDb !== undefined;
    const intensity = (k: number): number => {
        const band = STI_BANDS[k];
        const s = Math.pow(10, (p.speechLevelsDb?.[band] ?? -Infinity) / 10);
        const n = Math.pow(10, (p.noiseLevelsDb?.[band] ?? -Infinity) / 10);
        return s + n;
    };

    const mtiByBand: Record<number, number> = {};
    const snrByBand: Record<number, number> = {};
    const mti: number[] = [];

    STI_BANDS.forEach((band, k) => {
        const rt = perBand(p.rt60ByBand, band, p.rt60);
        const q = perBand(p.directToReverberant, band, 0);
        let snr: number;
        let levelCorrection = 1;
        if (maskingApplied) {
            const ls = p.speechLevelsDb![band];
            const ln = p.noiseLevelsDb?.[band];
            snr = ln === undefined ? Infinity : ls - ln;
            const ik = intensity(k);
            let iam = 0;
            if (k > 0) {
                const ikm1 = intensity(k - 1);
                if (ikm1 > 0) iam = ikm1 * Math.pow(10, auditoryMaskingDb(10 * Math.log10(ikm1)) / 10);
            }
            const irt = Math.pow(10, STI_RECEPTION_THRESHOLD_DB[band] / 10);
            levelCorrection = ik > 0 ? ik / (ik + iam + irt) : 0;
        } else {
            snr = perBand(p.snrDb, band, Infinity);
        }
        snrByBand[band] = snr;

        let tiSum = 0;
        for (const F of STI_MOD_FREQS) {
            tiSum += transmissionIndex(modulationTransferFactor(F, rt, q, snr) * levelCorrection);
        }
        const bandMti = tiSum / STI_MOD_FREQS.length;
        mti.push(bandMti);
        mtiByBand[band] = bandMti;
    });

    let sti = 0;
    for (let k = 0; k < STI_BANDS.length; k++) sti += STI_MALE_ALPHA[k] * mti[k];
    for (let k = 0; k < STI_BANDS.length - 1; k++) sti -= STI_MALE_BETA[k] * Math.sqrt(mti[k] * mti[k + 1]);

    return { sti: Math.min(1, Math.max(0, sti)), mtiByBand, snrByBand, maskingApplied };
};

/**
 * STI de campo DIFUSO con SNR uniforme (sin campo directo ni enmascaramiento).
 * Se conserva por compatibilidad (roomEQ, advancedAnalysis): es el caso
 * q = 0 de calculateSTIDetailed, ya con la redundancia β de la ed. 4. Para el
 * oyente real del sistema usar calculateSystemSTI.
 *
 * @param rt60 - RT60 de referencia (s)
 * @param snr  - Relación señal/ruido (dB)
 * @param rt60ByBand - RT60 por banda opcional (usa rt60 si falta)
 */
export const calculateSTI = (
    rt60: number,
    snr: number = 15,
    rt60ByBand?: Record<number, number>
): number => {
    const { sti } = calculateSTIDetailed({ rt60, rt60ByBand, snrDb: snr, directToReverberant: 0 });
    return parseFloat(sti.toFixed(2));
};

/**
 * Ruido de fondo por defecto, dB(A), cuando el usuario no lo indica
 * (AppState.backgroundNoiseDbA). SUPUESTO EDITABLE, no normativo:
 *  - interior: 35 dB(A), sala desocupada con ventilación (criterio de diseño
 *    del orden de NR 30; cf. ANSI/ASA S12.60-2010, 35 dB(A) en aulas);
 *  - exterior / carpa: 45 dB(A), ambiente urbano tranquilo de noche (cf. OMS,
 *    Guidelines for Community Noise, 1999, 45 dB LAeq nocturno en exteriores).
 * Con público conversando el ruido real es mucho mayor (60–75 dB(A)): el
 * usuario debe indicarlo. A niveles de concierto (≥ 95 dB(A)) el resultado lo
 * domina el enmascaramiento y apenas depende de este valor.
 */
export const DEFAULT_BACKGROUND_NOISE_DBA: Record<'indoor' | 'outdoor' | 'semi-outdoor', number> = {
    indoor: 35,
    'semi-outdoor': 45,
    outdoor: 45
};

export interface SystemSTIInput {
    venueType: 'indoor' | 'outdoor' | 'semi-outdoor';
    /** T de banda ancha (s); 0 en exterior (sin campo difuso). */
    rt60: number;
    rt60ByBand?: Record<number, number>;
    /** Volumen de la sala (m³), necesario para q en interior. */
    volume?: number;
    /** Factor de directividad Q de la fuente principal. */
    directivityQ?: number;
    /** Distancia de la fuente principal al oyente (m). */
    listenerDistanceM: number;
    /** Nivel de la voz en el oyente, dB(A) (directo + reverberante). */
    speechLevelDbA: number;
    /** Ruido de fondo en el oyente, dB(A). */
    backgroundNoiseDbA: number;
}

export interface SystemSTIResult extends STIResult {
    speechLevelDbA: number;
    backgroundNoiseDbA: number;
    /** q por banda usado (Infinity = campo libre). */
    directToReverberantByBand: Record<number, number>;
}

/**
 * STI en el oyente de referencia del sistema (IEC 60268-16:2011):
 *  - voz con el espectro masculino normalizado (Tabla 3) escalado a speechLevelDbA;
 *  - ruido de fondo con el MISMO espectro (ruido de conversación / "babble"),
 *    escalado a backgroundNoiseDbA → SNR igual en todas las bandas. Es un
 *    supuesto: un ruido de ventilación real tiene más graves;
 *  - q_k = Q·(0.161·V/T_k)/(16π·r²) en interior; campo libre (q = ∞) fuera;
 *  - enmascaramiento y umbral de recepción aplicados.
 * Límites: fuente única equivalente, sin ecos discretos (que reducen el STI) ni
 * directividad por banda; T por banda de calculateRT60ByBand (Eyring).
 */
export const calculateSystemSTI = (input: SystemSTIInput): SystemSTIResult => {
    const speechLevelsDb: Record<number, number> = {};
    const noiseLevelsDb: Record<number, number> = {};
    const q: Record<number, number> = {};
    const r = Math.max(0.1, input.listenerDistanceM);
    const indoor = input.venueType === 'indoor' && input.rt60 > 0 && (input.volume ?? 0) > 0;
    for (const band of STI_BANDS) {
        speechLevelsDb[band] = input.speechLevelDbA + STI_MALE_SPEECH_SPECTRUM_DB[band];
        noiseLevelsDb[band] = input.backgroundNoiseDbA + STI_MALE_SPEECH_SPECTRUM_DB[band];
        if (indoor) {
            const t = input.rt60ByBand?.[band] ?? input.rt60;
            const absorptionArea = (0.161 * input.volume!) / t; // m² Sabine equivalentes
            q[band] = ((input.directivityQ ?? 1) * absorptionArea) / (16 * Math.PI * r * r);
        } else {
            q[band] = Infinity;
        }
    }
    const res = calculateSTIDetailed({
        rt60: indoor ? input.rt60 : 0,
        rt60ByBand: indoor ? input.rt60ByBand : undefined,
        directToReverberant: q,
        speechLevelsDb,
        noiseLevelsDb
    });
    return {
        ...res,
        speechLevelDbA: input.speechLevelDbA,
        backgroundNoiseDbA: input.backgroundNoiseDbA,
        directToReverberantByBand: q
    };
};

// --- RT60 & Critical Distance ---
//
// Auditoría física 2026-10 (HIGH): antes el RT60 ignoraba la absorción del
// público y la del aire, y saltaba de Sabine a Eyring en ᾱ = 0.3 (salto del
// ~16–19 %). Sala de referencia indoor (30×20×10 m, hormigón/metal): 12.4 s
// llena de público. Ahora, por banda de octava:
//
//   T = 0.161·V / (−S·ln(1 − ᾱ) + 4·m·V)        (Eyring con aire; Kuttruff,
//        Room Acoustics, 5ª ed., ec. 5.27/5.29; 0.161 = 24·ln10/c, c = 343 m/s)
//   ᾱ = [Σ S_i·α_i − S_aud·α_suelo + S_aud·α_aud] / S
//   m = α_ISO9613 / (10·log10 e)  [1/m], con α_ISO9613 en dB/m (ISO 9613-1)
//
// Eyring siempre (sin conmutar): para ᾱ pequeño −ln(1−ᾱ) → ᾱ (límite de
// Sabine), así que no hay discontinuidad. El RT60 de banda ancha es T_mid =
// media de 500 Hz y 1 kHz (ISO 3382-1:2009, Anexo A).

/**
 * Área de absorción equivalente por ADULTO DE PIE (m² Sabine) por banda de
 * octava. Valores típicos de la literatura de acústica de salas para público
 * de pie, del orden de 0.15 m² a 125 Hz y ~0.5 m² en medios-agudos
 * (cf. Kuttruff, Room Acoustics, cap. 5, absorción del público; Adelman-Larsen,
 * Thompson & Gade, "Suitable reverberation times for halls for rock and pop
 * music", JASA 127(1):247–255, 2010, con mediciones de público de pie).
 * 63 Hz y 8 kHz no se tabulan habitualmente: se usan los valores de 125 Hz y
 * 4 kHz. PENDIENTE: contrastar con la fuente primaria y añadir público sentado.
 */
export const STANDING_PERSON_ABSORPTION_M2: Record<number, number> = {
    63: 0.15, 125: 0.15, 250: 0.30, 500: 0.45, 1000: 0.50, 2000: 0.55, 4000: 0.55, 8000: 0.55
};

/**
 * Densidad de público de pie al 100 % de ocupación (personas/m²). Misma
 * convención que calculateCrowdAttenuation (coupling.ts) y
 * calculateOccupancyCorrection: 2 p/m² (0.5 m² por persona).
 */
export const STANDING_AUDIENCE_DENSITY = 2;

/** Coeficiente de atenuación del aire en intensidad m (1/m) a partir de ISO 9613-1. */
export const airIntensityAttenuation = (
    freq: number, temperatureC: number = 20, humidity: number = 50, pressureKPa: number = 101.325
): number => attenuationCoefficient(pressureKPa, temperatureC + 273.15, humidity, freq) / (10 * Math.LOG10E);

/**
 * Eyring con absorción del aire: T = 0.161·V / (−S·ln(1−ᾱ) + 4mV).
 * ᾱ se limita a 0.99 solo como guarda numérica del logaritmo.
 */
export const eyringRT60 = (volume: number, surfaceArea: number, meanAlpha: number, airM: number = 0): number => {
    if (volume <= 0 || surfaceArea <= 0) return 0;
    const a = Math.min(0.99, Math.max(0, meanAlpha));
    const absorption = -surfaceArea * Math.log(1 - a) + 4 * airM * volume;
    return absorption > 0 ? (0.161 * volume) / absorption : Infinity;
};

export interface RoomRT60Input {
    length: number;
    width: number;
    height: number;
    wallMaterial: string;
    ceilingMaterial: string;
    floorMaterial: string;
    /** Ocupación 0–100 % (público de pie sobre el suelo). */
    occupancyPercent?: number;
    temperatureC?: number;
    humidity?: number;
    pressureKPa?: number;
}

const materialAlpha = (material: string, freq: number): number =>
    MATERIAL_ABSORPTION_BY_FREQ[material]?.[freq] ?? MATERIAL_ABSORPTION[material] ?? 0.05;

/**
 * RT60 por banda de octava (EQ_BANDS, 63 Hz–8 kHz) con superficies, público
 * de pie (según ocupación) y aire. Fuente única para acoustics.ts y roomEQ.ts.
 */
export const calculateRT60ByBand = (input: RoomRT60Input): Record<number, number> => {
    const { length, width, height } = input;
    const volume = length * width * height;
    const wallArea = (length * height * 2) + (width * height * 2);
    const ceilingArea = length * width;
    const floorArea = length * width;
    const totalSurfaceArea = wallArea + ceilingArea + floorArea;

    const occupancy = Math.max(0, Math.min(100, input.occupancyPercent ?? 0)) / 100;
    // El público ocupa una fracción del suelo a densidad nominal y sustituye
    // la absorción del suelo en esa área.
    const audienceArea = floorArea * occupancy;

    const rt60: Record<number, number> = {};
    for (const freq of EQ_BANDS) {
        const alphaAudience = Math.min(0.99, STANDING_AUDIENCE_DENSITY * (STANDING_PERSON_ABSORPTION_M2[freq] ?? 0.5));
        const sumSa =
            wallArea * materialAlpha(input.wallMaterial, freq) +
            ceilingArea * materialAlpha(input.ceilingMaterial, freq) +
            (floorArea - audienceArea) * materialAlpha(input.floorMaterial, freq) +
            audienceArea * alphaAudience;
        const meanAlpha = totalSurfaceArea > 0 ? sumSa / totalSurfaceArea : 0;
        const m = airIntensityAttenuation(freq, input.temperatureC ?? 20, input.humidity ?? 50, input.pressureKPa ?? 101.325);
        rt60[freq] = eyringRT60(volume, totalSurfaceArea, meanAlpha, m);
    }
    return rt60;
};

/** T_mid = (T500 + T1000)/2 (ISO 3382-1:2009, Anexo A). */
export const midFrequencyRT60 = (rt60ByBand: Record<number, number>): number =>
    (rt60ByBand[500] + rt60ByBand[1000]) / 2;

/**
 * Factor de directividad Q de una fuente con coberturas −6 dB θ (horizontal) y φ (vertical),
 * fórmula de Molloy (C. T. Molloy, "Calculation of the directivity index for various types
 * of radiators", JASA 20(4):387–405, 1948; citada en Davis & Patronis, "Sound System
 * Engineering", 3.ª ed., 2006):
 *     Q = 180° / arcsin( sin(θ/2) · sin(φ/2) )        (arcsin en grados)
 * Supone radiación uniforme dentro de las coberturas y nula fuera (fuente de bocina
 * idealizada). Validez: 0 < θ, φ ≤ 180° (se recortan a ese rango; con 180° × 180° da Q = 2,
 * semiespacio). Ejemplo de control: 90° × 50° → 10.35 (36000/(H·V) daba 8.0).
 */
export const molloyDirectivityFactor = (horizontalDeg: number, verticalDeg: number): number => {
    const clamp = (a: number) => Math.min(180, Math.max(1e-3, a));
    const rad = Math.PI / 180;
    const x = Math.sin((clamp(horizontalDeg) / 2) * rad) * Math.sin((clamp(verticalDeg) / 2) * rad);
    return 180 / (Math.asin(x) / rad);
};

export const calculateRoomAcoustics = (state: AppState, boxCount: number = 8, splayAngles: string = "") => {
    if (state.venueType !== 'indoor' || !state.roomDimensions) {
        return { rt60: 0, criticalDistance: 0, rt60ByBand: undefined, directivityQ: undefined, volume: undefined };
    }
    const { length, width, height, wallMaterial, ceilingMaterial, floorMaterial, useFieldMeasuredRT60, fieldRT60 } = state.roomDimensions;

    const volume = length * width * height;
    let rt60 = 0;
    let rt60ByBand: Record<number, number> | undefined;

    // CHECK IF USER PROVIDED FIELD-MEASURED RT60
    if (useFieldMeasuredRT60 && fieldRT60 && fieldRT60 > 0) {
        // USE MEASURED VALUE INSTEAD OF CALCULATION
        rt60 = fieldRT60;
    } else {
        // Eyring + público (ocupación) + aire (ISO 9613-1), T_mid (ISO 3382-1).
        // Temperatura/humedad corregidas por ocupación (mismo modelo que C1).
        const occ = calculateOccupancyCorrection(
            state.temperature ?? 20, state.humidity ?? 50, state.venueOccupancy || 0, state.venueType, 0
        );
        const altitudeM = toMeters(state.altitude || 0, state.altitudeUnit);
        rt60ByBand = calculateRT60ByBand({
            length, width, height, wallMaterial, ceilingMaterial, floorMaterial,
            occupancyPercent: state.venueOccupancy || 0,
            temperatureC: occ.correctedTemperature,
            humidity: occ.correctedHumidity,
            // Fórmula barométrica (misma que calculateAtmosphericLossAtFrequency)
            pressureKPa: 101.325 * Math.pow(1 - (0.0065 * altitudeM) / 288.15, 5.255)
        });
        rt60 = midFrequencyRT60(rt60ByBand);
    }
    
    // Factor de directividad Q de la fuente equivalente (auditoría física 2026-10, LOW
    // acoustics.ts:297; ronda 4). Antes: Q = 36000/(H·V) (área de la esfera en grados² sobre
    // un rectángulo de cobertura), que subestima Q en coberturas estrechas (90° × 50°: 8.0
    // frente a 10.35), con H = 90° fijo para cualquier modelo. Ahora: Molloy con la cobertura
    // horizontal PUBLICADA del modelo del PA (elementDirectivity.resolveHorizontalDirectivity;
    // 90° de respaldo, la mediana de la tabla) y la vertical = guía de la caja (catálogo) +
    // Σ splays (cobertura del arreglo curvo).
    const paModel = findSpeakerModel(state.paModel, { category: 'top' })?.model;
    const horizontalDispersion = resolveHorizontalDirectivity(paModel).deg;
    const elementVertical = paModel?.verticalDispersion || 10;

    // Cobertura vertical del arreglo curvo: φ = V_el + Σ_{i≥1} s_i (ángulo entre los ejes de la caja
    // superior y la inferior más la guía de una caja), con φ ≥ V_el. splays[0] es el ángulo de SITIO
    // (bumper → caja 1, convención de arrayGeometry/calculateAngles): gira todo el arreglo y no lo
    // abre, así que no entra (ronda 4B de la auditoría física, LOW-2; antes φ = V_el + Σ_{i≥0} s_i:
    // 46° en lugar de 45° en el proyecto de referencia, y un sitio de −3° cerraba la cobertura 3°).
    // Solo cuentan los N − 1 ángulos entre cajas del arreglo.
    let verticalDispersion = elementVertical;
    if (splayAngles) {
        const angles = splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        const interBox = angles.slice(1, Math.max(1, boxCount));
        const totalSplay = interBox.reduce((a, b) => a + b, 0);
        verticalDispersion = Math.max(elementVertical, elementVertical + totalSplay);
    } else {
        // Sin splays: estimación lineal heredada (1.5° por caja), sin fuente; se conserva
        verticalDispersion = boxCount * 1.5;
    }

    const Q = molloyDirectivityFactor(horizontalDispersion, verticalDispersion);

    // Critical Distance (Dc)
    const criticalDistance = 0.057 * Math.sqrt(volume / rt60) * Math.sqrt(Q);

    return { rt60, criticalDistance, rt60ByBand, directivityQ: Q, volume };
};

// --- Ground Effect (Comb Filtering) ---
// Auditoría física 2026-10, MED acoustics.ts:311-343 (ronda 4). Antes: nulo =
// 20·log10(1 − R) con un R real por tipo de suelo (hormigón 0.95 → −26 dB a
// cualquier distancia) y pico 20·log10(1 + R), sin el cociente de distancias
// r1/r2 ni la fase de la reflexión. Ahora: fuente imagen con coeficiente de
// onda esférica Q (Chien–Soroka) e impedancia de Delany–Bazley por tipo de suelo
// (groundReflection.ts):
//     p/p_directo = 1 + Q(f)·(r1/r2)·e^{i·k·(r2 − r1)}
// Los nulos y picos son los mínimos y máximos locales de |p/p_directo| en
// 20 Hz–20 kHz (barrido de 1/48 de octava refinado por sección áurea), así que
// incluyen el desplazamiento de frecuencia que introduce arg Q en suelos blandos.
// depthDb va con signo: negativo = null, positivo = peak (contrato de roomEQ.ts).
// Límites: fuente omnidireccional, suelo plano y homogéneo, sin turbulencia ni
// refracción (que rellenan los nulos lejanos); público y moqueta son estimaciones.

/**
 * Altura (m) del centro acústico de un line array para el peine de suelo de un oyente: la de la caja
 * cuyo eje apunta más cerca del oyente (|θ_i − elevación_i| mínimo, con θ_i la inclinación de la caja i
 * de computeLineArrayChain y elevación_i = atan((z_i − h_r)/(d − y_i)) hacia el oyente).
 *
 * Ronda 4B de la auditoría física (LOW-3). Antes la tarjeta "Efecto Suelo" ponía la fuente puntual a la
 * altura de la caja SUPERIOR (paHeight). En un arreglo curvo cada oyente lo cubren sobre todo las cajas
 * que lo apuntan (Urban, Heil & Bauman, JAES 51(10), 2003): es el punto de fase estacionaria del frente
 * curvo. Comprobado frente al exceso por suelo del arreglo real por bandas de 1/3 oct (fuentes imagen
 * caja a caja, calculateComplexPressureAtPoint con σ = 200, 63 Hz–2 kHz, 21 subfrecuencias): error RMS
 * de la fuente puntual 0.3–1.3 dB con esta altura (2.1 dB a 15 m, dentro de la zona de Fresnel de la J)
 * frente a 1.4–4.6 dB con la caja superior, en seis geometrías (RONDA4B, LOW-3).
 * Validez: fuente puntual equivalente; cerca del arreglo y en arreglos casi rectos (splays ≤ 1°) el
 * centro real se acerca al punto medio de la línea.
 *
 * @param splays ángulos s_0…s_{N−1} (°), s_0 = sitio; @param topHeight altura del centro de la caja superior
 */
export const lineArrayGroundSourceHeight = (
    boxCount: number,
    splays: number[],
    elementHeight: number,
    topHeight: number,
    listenerDistance: number,
    listenerHeight: number = 1.7
): number => {
    const chain = computeLineArrayChain(boxCount, splays, elementHeight, { y: 0, z: topHeight });
    if (chain.centres.length === 0) return topHeight;
    let best = 0, bestErr = Infinity;
    chain.centres.forEach((c, i) => {
        const elev = Math.atan2(c.z - listenerHeight, Math.max(listenerDistance - c.y, 1e-6)) * 180 / Math.PI;
        const err = Math.abs(chain.tilts[i] - elev);
        if (err < bestErr) { bestErr = err; best = i; }
    });
    return chain.centres[best].z;
};

/** Barrido del efecto suelo: resolución inicial (puntos por octava) y rango (Hz). */
const GROUND_SWEEP_POINTS_PER_OCTAVE = 48;
const GROUND_SWEEP_RANGE_HZ: [number, number] = [20, 20000];
/** Número máximo de extremos (nulos + picos) que se informan. */
const GROUND_MAX_EXTREMA = 6;

export const calculateGroundEffect = (
    hs: number, // Source Height (m)
    hr: number, // Receiver Height (typ 1.7m)
    d: number,  // Horizontal distance (m)
    groundType: string,
    speedOfSound: number,
    options: {
        /**
         * Suelo bajo el público (solo con groundType 'crowd'; ronda 4B, LOW-4): por debajo de ~250 Hz
         * refleja el suelo, no el público. Por defecto 'grass' (estimación para exteriores).
         */
        underlyingGroundType?: string;
    } = {}
) => {
    const { r1, r2 } = groundPathGeometry(hs, hr, d);
    const pathDiff = r2 - r1;

    if (pathDiff <= 0.01) return null; // Too far or same height

    const ground = resolveGroundImpedance(groundType);
    const isCrowd = groundType === 'crowd';
    const underlying = isCrowd ? resolveGroundImpedance(options.underlyingGroundType ?? 'grass') : null;
    // σ(f): constante, salvo el público, que pasa del suelo de debajo (LF) a la clase A (> ~250 Hz).
    const sigmaAt = (f: number): number | null => underlying
        ? crowdEffectiveFlowResistivity(f, underlying.flowResistivityKPa)
        : ground.flowResistivityKPa;
    const sigma = ground.flowResistivityKPa;
    const ea = (f: number) => groundExcessAttenuationDb(hs, hr, d, f, sigmaAt(f), speedOfSound);

    // Barrido logarítmico
    const [fLo, fHi] = GROUND_SWEEP_RANGE_HZ;
    const nPts = Math.ceil(Math.log2(fHi / fLo) * GROUND_SWEEP_POINTS_PER_OCTAVE) + 1;
    const freqs: number[] = [];
    const vals: number[] = [];
    for (let i = 0; i < nPts; i++) {
        const f = fLo * Math.pow(2, i / GROUND_SWEEP_POINTS_PER_OCTAVE);
        freqs.push(f);
        vals.push(ea(f));
    }

    // Refinado de un extremo en [a, b] por sección áurea (mínimo de sign·EA)
    const refine = (a: number, b: number, sign: 1 | -1): number => {
        const g = (Math.sqrt(5) - 1) / 2;
        let lo = a, hi = b;
        for (let it = 0; it < 60; it++) {
            const x1 = hi - g * (hi - lo), x2 = lo + g * (hi - lo);
            if (sign * ea(x1) < sign * ea(x2)) hi = x2; else lo = x1;
        }
        return (lo + hi) / 2;
    };

    const notches: { freq: number; depthDb: number; kind: 'null' | 'peak' }[] = [];
    for (let i = 1; i < nPts - 1 && notches.length < GROUND_MAX_EXTREMA; i++) {
        const isMin = vals[i] < vals[i - 1] && vals[i] <= vals[i + 1];
        const isMax = vals[i] > vals[i - 1] && vals[i] >= vals[i + 1];
        if (!isMin && !isMax) continue;
        // El primer extremo informado es el primer nulo (el peine empieza en f1 ≈ c/(2Δr))
        if (notches.length === 0 && isMax) continue;
        const f = refine(freqs[i - 1], freqs[i + 1], isMin ? 1 : -1);
        notches.push({ freq: f, depthDb: ea(f), kind: isMin ? 'null' : 'peak' });
    }

    // |Q| en el primer nulo (informativo: 1 = suelo rígido). null si no hay nulo en 20 Hz–20 kHz
    // (ronda 4B, LOW-6: antes devolvía 1, que se leía como "suelo rígido" sin haberse calculado).
    const firstNull = notches.find(n => n.kind === 'null');
    const g = groundPathGeometry(hs, hr, d);
    const reflectionCoeff: number | null = firstNull
        ? cabs(sphericalReflectionCoefficient(firstNull.freq, g.r2, g.cosTheta, sigmaAt(firstNull.freq), speedOfSound))
        : null;

    return {
        notches,
        reflectionCoeff,
        ground: {
            type: groundType,
            flowResistivityKPa: sigma,
            nord2000Class: ground.nord2000Class,
            estimated: ground.estimated,
            source: underlying
                ? `${ground.source}. Suelo de debajo: ${options.underlyingGroundType ?? 'grass'} (σ = ${underlying.flowResistivityKPa ?? '∞'} kPa·s/m², clase ${underlying.nord2000Class}) por debajo de ${CROWD_TRANSITION_HZ} Hz`
                : ground.source,
            ...(underlying ? { underlyingFlowResistivityKPa: underlying.flowResistivityKPa, transitionHz: CROWD_TRANSITION_HZ } : {})
        }
    };
};

// --- Array Fingerprint Analysis ---
export const analyzeArrayCoupling = (
    splayAnglesStr: string, 
    boxCount: number, 
    modelDispersion: number
): ArrayCouplingResult | null => {
    if (!splayAnglesStr || boxCount <= 0) return null;
    
    const angles = splayAnglesStr.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
    
    if (angles.length === 0) return null;

    const segments = [];
    let score = 100;
    const issues: string[] = [];

    for (let i = 0; i < Math.min(angles.length, boxCount - 1); i++) {
        const angle = angles[i];
        let status: 'optimal' | 'gap' | 'overlap' = 'optimal';
        
        // Check for Broken Line Source (Gap > Dispersion)
        // Most line arrays allow splays up to their dispersion, but best coupling is < dispersion/2
        if (angle > modelDispersion) {
            status = 'gap';
            score -= 15;
            if (!issues.includes("Broken Line Source (Gap > Nominal Dispersion)")) {
                issues.push("Broken Line Source (Gap > Nominal Dispersion)");
            }
        }
        
        // Check for abrupt progression change (> 5 deg)
        if (i > 0) {
            const prev = angles[i-1];
            if (Math.abs(angle - prev) > 5) {
                 score -= 10;
                 if (!issues.includes("Progresión de splay inconsistente (Cambio > 5°)")) {
                    issues.push("Progresión de splay inconsistente (Cambio > 5°)");
                 }
            }
        }

        segments.push({ index: i, angle, status });
    }

    if (angles.length < boxCount - 1) {
        issues.push(`Faltan ángulos: ${boxCount-1} requeridos, ${angles.length} definidos.`);
        score -= 20;
    }

    let recommendation = "Acoplamiento geométrico óptimo.";
    if (score < 60) recommendation = "CRÍTICO: El arreglo tiene 'roturas' (Broken Line). Revise los ángulos mayores a la dispersión nominal.";
    else if (score < 90) recommendation = "Aceptable, pero verifique la progresión suave de ángulos (J-Shape).";

    return {
        score: Math.max(0, score),
        issues,
        segmentMap: segments,
        recommendation
    };
};

export const calculateOccupancyCorrection = (
    baseTemperature: number,
    baseHumidity: number,
    occupancyPercent: number,
    venueType: 'outdoor' | 'indoor' | 'semi-outdoor',
    estimatedCapacity: number
) => {
    // Clamp occupancy to 0-100%
    const occupancy = Math.max(0, Math.min(100, occupancyPercent));
    const occupancyFraction = occupancy / 100;

    // TEMPERATURE CORRECTION
    // Human metabolic heat: ~150W/person (dancing/concert activity)
    // Volume dissipation factors based on venue type
    const ventilationFactors = {
        'outdoor': 0.2,      // Very good air circulation, minimal temp rise
        'semi-outdoor': 0.5,  // Moderate ventilation (tents, covered venues)
        'indoor': 1.0        // Poor ventilation, maximum heat accumulation
    };

    const ventFactor = ventilationFactors[venueType];

    // Temperature rise: ΔT ≈ 0.05°C per 1% occupancy (indoor, worst case)
    // Scaled by ventilation factor
    const tempRise = occupancyFraction * 5 * ventFactor; // 5°C max rise at 100% indoor
    const correctedTemperature = baseTemperature + tempRise;

    // HUMIDITY CORRECTION
    // Human respiration: ~40g H₂O/hour/person
    // Indoor venues accumulate humidity, outdoor venues dissipate it rapidly
    const humidityFactors = {
        'outdoor': 0.02,     // Minimal impact
        'semi-outdoor': 0.10, // Moderate accumulation
        'indoor': 0.15       // Maximum accumulation
    };

    const humFactor = humidityFactors[venueType];

    // Humidity rise: ΔRH ≈ 0.15% per 1% occupancy (indoor worst case)
    const humidityRise = occupancyFraction * 100 * humFactor; // 15% max rise at 100% indoor
    const correctedHumidity = Math.min(100, baseHumidity + humidityRise);

    // ATENUACIÓN POR AUDIENCIA (F4.3) — en dB/m, con los MISMOS coeficientes
    // que calculateCrowdAttenuation (coupling.ts), la fuente canónica. Antes
    // este bloque usaba dB/100m (~200× menor), inconsistente con aquel modelo.
    // Densidad efectiva ≈ 2 personas/m² al 100% de ocupación.
    const effectiveDensity = occupancyFraction * 2;
    const crowdAbsorption = {
        '1000Hz': 0.04 * effectiveDensity,  // dB/m (grazing sobre la audiencia)
        '2000Hz': 0.06 * effectiveDensity,
        '4000Hz': 0.10 * effectiveDensity,
        '8000Hz': 0.15 * effectiveDensity
    };

    // SPATIAL COHERENCE REDUCTION
    // People create scattering and reduce phase coherence
    // Affects line array coupling and directivity control
    const coherenceReduction = occupancyFraction * 0.30; // Max 30% reduction at full capacity
    const coherenceFactor = 1.0 - coherenceReduction;

    // GROUND REFLECTION MODIFICATION
    // Crowd standing reduces ground bounce significantly
    // Changes from hard surface (concrete) to absorptive (crowd)
    const groundReflectionFactor = venueType === 'outdoor'
        ? 1.0 - (occupancyFraction * 0.70) // Outdoor: crowd blocks 70% of ground bounce
        : 1.0 - (occupancyFraction * 0.50); // Indoor: less impact due to walls/ceiling

    return {
        correctedTemperature,
        correctedHumidity,
        tempRise,
        humidityRise,
        crowdAbsorption,
        coherenceFactor,
        groundReflectionFactor,
        // Impact summary
        acousticImpact: {
            temperatureImpact: tempRise > 2 ? 'significant' : tempRise > 0.5 ? 'moderate' : 'minimal',
            humidityImpact: humidityRise > 5 ? 'significant' : humidityRise > 2 ? 'moderate' : 'minimal',
            // Umbrales en dB/m (F4.3): >0.15 significativo (~0.75+ ocupación),
            // >0.06 moderado. Antes en la escala dB/100m (0.08/0.03).
            hfAbsorptionImpact: crowdAbsorption['4000Hz'] > 0.15 ? 'significant' : crowdAbsorption['4000Hz'] > 0.06 ? 'moderate' : 'minimal'
        }
    };
};