/**
 * COUPLING.TS - Frequency-Dependent Array Coupling Analysis
 *
 * Implementa suma vectorial compleja para calcular coupling gain real
 * en función de frecuencia y ángulo off-axis.
 *
 * Basado en:
 * - Harry Olson - Acoustical Engineering (1957)
 * - Christian Heil - WST Theory (L-Acoustics, 1992)
 * - Suma vectorial compleja de presiones acústicas
 * - ISO 9613-1 (Atmospheric absorption)
 * - Schultz (1972) - Crowd attenuation model
 *
 * MEJORAS v2.0:
 * - A1: Directividad 3D dependiente de frecuencia
 * - A2: Atenuación por audiencia (crowd attenuation)
 * - A3: Reflexiones de primer orden (suelo)
 */

import { SpeakerModel } from '../../types';
import { elementDirectivityDb, ElementDirectivityParams, FALLBACK_HORIZONTAL_CONTROL_HZ, FALLBACK_HORIZONTAL_DEG, verticalElementCoverageDeg } from './elementDirectivity';
import { computeLineArrayChain } from './arrayGeometry';
import { thirdOctaveSubFrequencies, DEFAULT_SUBFREQUENCIES_PER_BAND } from './thirdOctave';
import { groundPathGeometry, sphericalReflectionCoefficient, cabs } from './groundReflection';
import { evaluateWay, resolveLineArrayWays, worstSeverity, LineArrayWay, WayGratingLobeResult, WST_MIN_ACTIVE_RADIATING_FACTOR, WST_RESIDUAL_LOBE_DB } from './lineArraySampling';

/** Altura de caja por defecto (m) cuando el elemento no la trae: la de helpers.getElementHeight sin tipo. */
const DEFAULT_ELEMENT_HEIGHT_M = 0.3;

/** Cobertura vertical nominal por defecto (°): la del modelo genérico del motor (arrayElements.GENERIC_PA_MODEL). */
const GENERIC_NOMINAL_VERTICAL_DEG = 10;

// ============================================================================
// A2: CROWD ATTENUATION MODEL (Schultz 1972 / ISO 9613-2)
// ============================================================================

/**
 * Calcula la atenuación por audiencia (crowd attenuation)
 * Basado en Schultz (1972) y refinado por ISO 9613-2 Annex A
 *
 * La audiencia actúa como un absorber distribuido, especialmente en HF
 *
 * @param distance - Distancia que atraviesa sobre la audiencia (m)
 * @param frequency - Frecuencia en Hz
 * @param crowdDensity - Densidad de personas (personas/m², típico 1-4)
 * @returns Atenuación en dB
 */
export const calculateCrowdAttenuation = (
    distance: number,
    frequency: number,
    crowdDensity: number = 2.0 // personas/m² (típico para concierto)
): number => {
    if (distance <= 0 || crowdDensity <= 0) return 0;

    // Coeficiente de atenuación base (dB/m) según Schultz
    // Aumenta con la frecuencia (HF se absorbe más)
    let attenuationCoeff: number;

    if (frequency < 500) {
        attenuationCoeff = 0.01 * crowdDensity; // ~0.02 dB/m @ 250Hz
    } else if (frequency < 1000) {
        attenuationCoeff = 0.02 * crowdDensity; // ~0.04 dB/m @ 500Hz
    } else if (frequency < 2000) {
        attenuationCoeff = 0.04 * crowdDensity; // ~0.08 dB/m @ 1kHz
    } else if (frequency < 4000) {
        attenuationCoeff = 0.06 * crowdDensity; // ~0.12 dB/m @ 2kHz
    } else if (frequency < 8000) {
        attenuationCoeff = 0.10 * crowdDensity; // ~0.20 dB/m @ 4kHz
    } else {
        attenuationCoeff = 0.15 * crowdDensity; // ~0.30 dB/m @ 8kHz+
    }

    // Atenuación total (limitada a 20dB máximo para evitar valores extremos)
    return Math.min(attenuationCoeff * distance, 20);
};

// ============================================================================
// A3: GROUND REFLECTION MODEL (Image Source Method)
// ============================================================================

/**
 * Reflexión de suelo de una fuente OMNIDIRECCIONAL, relativa al sonido directo
 * (método de la fuente imagen con coeficiente de reflexión de onda esférica).
 *
 *   p_reflejada/p_directa = Q·(r1/r2)·e^{i·k·(r2 − r1)}
 *
 * con Q de Chien–Soroka e impedancia de Delany–Bazley (groundReflection.ts;
 * Attenborough, Li & Horoshenkov, "Predicting Outdoor Sound", 2007, cap. 2).
 * Auditoría física 2026-10, MED coupling.ts:112-116 (ronda 4). Antes:
 * R = (1 − absorción)·0.9 real, más una inversión de fase de +π "para superficies
 * duras", que no existe: un suelo rígido refleja con Q = +1 (en fase), así que el
 * peine quedaba desplazado media longitud de onda (nulos donde hay refuerzos).
 *
 * Convención de fase: la del motor (calculateElementContribution, fase = +ω·τ,
 * equivalente a e^{+ikr}), la misma de la convención e^{−iωt} de Attenborough.
 *
 * @param sourceHeight        altura de la fuente sobre el suelo (m)
 * @param receiverHeight      altura del receptor (m), típica 1.7
 * @param horizontalDistance  distancia horizontal fuente–receptor (m)
 * @param frequency           Hz
 * @param flowResistivityKPa  resistividad al flujo efectiva σ (kPa·s/m²); null = suelo rígido.
 *                            Por defecto 200 (hierba, clase D de Nord2000).
 * @param speedOfSound        m/s
 * @returns { magnitude: |Q|·r1/r2, phase: k·(r2 − r1) + arg Q (rad, en [0, 2π)) }
 */
export const calculateGroundReflection = (
    sourceHeight: number,
    receiverHeight: number,
    horizontalDistance: number,
    frequency: number,
    flowResistivityKPa: number | null = 200,
    speedOfSound: number = 343
): { magnitude: number; phase: number } => {
    const g = groundPathGeometry(sourceHeight, receiverHeight, horizontalDistance);
    const q = sphericalReflectionCoefficient(frequency, g.r2, g.cosTheta, flowResistivityKPa, speedOfSound);
    const k = (2 * Math.PI * frequency) / speedOfSound;
    const phase = k * (g.r2 - g.r1) + Math.atan2(q.im, q.re);
    const twoPi = 2 * Math.PI;
    return {
        magnitude: cabs(q) * (g.r1 / Math.max(g.r2, 1e-9)),
        phase: ((phase % twoPi) + twoPi) % twoPi
    };
};

// ============================================================================
// A1: FREQUENCY-DEPENDENT DIRECTIVITY MODEL
// ============================================================================

/**
 * Directividad de un elemento dependiente de la frecuencia (dB, 0 = eje, ≤ 0).
 *
 * Delegada en elementDirectivity.elementDirectivityDb (auditoría física
 * 2026-10, HIGH coupling.ts:149-198): vertical = línea de altura h, sinc(k·h/2·sin θ)
 * con transición continua a directividad constante al valor de la guía de onda
 * (Olson 1957; Ureda, JAES 52(5), 2004; Urban/Heil/Bauman, JAES 51(10), 2003);
 * horizontal = cobertura publicada por el fabricante, constante por encima de la
 * frecuencia de control de patrón y ensanchada ∝ 1/f por debajo (Keele 1975).
 * Antes: dispersión nominal de HF escalada por 1/√f a todas las frecuencias
 * (caja de 0.35 m a 1 kHz: 14° en vez de ≥ 60°) y horizontal 80° fija que se
 * estrechaba a 40° a 8 kHz.
 *
 * @param azimuth - Ángulo horizontal desde el eje (grados)
 * @param elevation - Ángulo vertical desde el eje de la caja (grados)
 * @param nominalVerticalDispersion - Cobertura vertical de la guía de onda (grados, catálogo)
 * @param nominalHorizontalDispersion - Cobertura horizontal publicada (grados, −6 dB)
 * @param frequency - Frecuencia en Hz
 * @param options - Altura de la caja h (m, por defecto 0.3 = getElementHeight sin tipo),
 *                  frecuencia de control horizontal (Hz) y velocidad del sonido (m/s)
 * @returns Atenuación en dB (0 = on-axis, negativo = off-axis; techo −30 dB)
 */
export const calculateFrequencyDependentDirectivity = (
    azimuth: number,
    elevation: number,
    nominalVerticalDispersion: number,
    nominalHorizontalDispersion: number,
    frequency: number,
    options: { elementHeight?: number; horizontalControlHz?: number; speedOfSound?: number } = {}
): number =>
    elementDirectivityDb(azimuth, elevation, frequency, {
        nominalVerticalDeg: nominalVerticalDispersion,
        nominalHorizontalDeg: nominalHorizontalDispersion,
        elementHeight: options.elementHeight ?? DEFAULT_ELEMENT_HEIGHT_M,
        horizontalControlHz: options.horizontalControlHz ?? FALLBACK_HORIZONTAL_CONTROL_HZ,
        speedOfSound: options.speedOfSound ?? 343
    });

/** Opciones de calculateFrequencyDependentCoupling. */
export interface FrequencyCouplingOptions {
    /**
     * Cobertura vertical nominal de la guía de onda de la caja (°, catálogo
     * `verticalDispersion`). Por defecto 10°, la del modelo genérico del motor.
     */
    nominalVerticalDeg?: number;
    /** Subfrecuencias por banda de 1/3 de octava (por defecto 5). */
    subFrequencies?: number;
}

/**
 * Ganancia de acoplamiento de un line array en CAMPO LEJANO hacia el oyente
 * (dB re una caja en su propio eje), promediada en potencia en la banda de 1/3
 * de octava centrada en `frequency`:
 *
 *   G(θ, f_c) = 10·log10( (1/n)·Σ_j |Σ_i D_i(θ_off,i, f_c)·e^{j·k_j·(û·C_i)}|² )
 *
 *   C_i      centro de la cara frontal de la caja i: cadena con pivote frontal
 *            (arrayGeometry.computeLineArrayChain; Ureda, JAES 52(5), 2004).
 *   û        dirección hacia el oyente en el plano (y, z): (cos θ, −sin θ).
 *            θ > 0 = oyente POR DEBAJO de la horizontal de la caja superior
 *            (convención de index.ts: θ = atan((paHeight − 1.7)/d)).
 *   θ_off,i  ángulo del oyente respecto al eje de la caja i = −θ + θ_i, con θ_i
 *            la inclinación acumulada (splay positivo = hacia abajo), la misma
 *            convención que coupling.calculateAngles.
 *   D_i      directividad vertical del elemento (elementDirectivity.ts: línea de
 *            altura h con transición a la guía de onda; Olson 1957; Urban, Heil &
 *            Bauman, JAES 51(10), 2003), evaluada en f_c (envolvente de banda).
 *   k_j      2π·f_j/c en las n subfrecuencias de la banda (thirdOctave.ts).
 *
 * Con N cajas en fase y en eje, G = 20·log10(N) (techo coherente); G ≤ 20·log10 N
 * siempre, porque |D_i| ≤ 1.
 *
 * Auditoría 2026-10, ronda 4 (signo de θ señalado por la ronda 3C). La versión
 * anterior usaba û = (cos θ, +sin θ) (θ > 0 hacia ARRIBA) con la J curvada hacia
 * el público (y += h·sin a). Son dos inversiones que se compensan exactamente con
 * fuentes omnidireccionales (φ_antiguo = −φ_real, |Σe^{−jφ}| = |Σe^{jφ}|;
 * Δ < 1e-13 dB, script ronda4_theta_sign.ts), así que el signo NO estaba invertido
 * en módulo. Se sustituye igualmente porque (1) usaba las bisagras y no los
 * centros de cara, (2) no tenía directividad de elemento (cajas omnidireccionales:
 * a 8 kHz todas sumaban con el mismo peso aunque apuntasen 30° lejos del oyente),
 * (3) promediaba |AF| (amplitud) y no |AF|² (potencia) en 3 frecuencias y (4) a
 * λ > 4h devolvía 20·log10 N sin calcular (heurística).
 *
 * Unidades: grados, m, Hz, m/s → dB. Validez: campo lejano del ARRAY (r ≫ L²f/2c;
 * para 12 × 0.35 m a 8 kHz, ≫ 200 m): describe el patrón, no el nivel en un punto
 * cercano (para eso, la suma por bandas de splEngine/bandHeatmap). Plano vertical
 * del eje (sin la componente horizontal del elemento); cajas idénticas sin
 * respuesta en frecuencia ni filtros; sin site angle distinto de splays[0].
 *
 * @param boxCount         número de cajas N
 * @param splayAngles      ángulos separados por coma ("1,1,2,…"); splays[0] = sitio (bumper→caja 1)
 * @param elementHeight    altura de la cara frontal h (m)
 * @param observerAngleDeg ángulo del oyente BAJO la horizontal de la caja superior (°; > 0 abajo)
 * @param frequency        centro de la banda de 1/3 de octava (Hz)
 * @param speedOfSound     velocidad del sonido (m/s)
 * @param options          cobertura vertical nominal de la caja y subfrecuencias por banda
 * @returns G en dB re una caja en su eje (≤ 20·log10 N; suelo −60 dB)
 */
export const calculateFrequencyDependentCoupling = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    frequency: number,
    speedOfSound: number = 343,
    options: FrequencyCouplingOptions = {}
): number => {
    const n = Math.max(0, Math.floor(boxCount));
    if (n === 0 || !(frequency > 0)) return -60;
    const angles = splayAngles
        ? splayAngles.split(',').map(s => parseFloat(s.trim())).filter(v => !isNaN(v))
        : [];
    const chain = computeLineArrayChain(n, angles, elementHeight);
    const rad = Math.PI / 180;
    const uy = Math.cos(observerAngleDeg * rad);
    const uz = -Math.sin(observerAngleDeg * rad);

    // Directividad de cada caja en f_c (envolvente de banda) y proyección û·C_i (m).
    const dirParams: ElementDirectivityParams = {
        nominalVerticalDeg: options.nominalVerticalDeg ?? GENERIC_NOMINAL_VERTICAL_DEG,
        nominalHorizontalDeg: FALLBACK_HORIZONTAL_DEG, // irrelevante en el plano vertical (az = 0)
        elementHeight,
        speedOfSound
    };
    const amp: number[] = [];
    const proj: number[] = [];
    for (let i = 0; i < n; i++) {
        const offAxis = -observerAngleDeg + chain.tilts[i];
        amp.push(Math.pow(10, elementDirectivityDb(0, offAxis, frequency, dirParams) / 20));
        proj.push(uy * chain.centres[i].y + uz * chain.centres[i].z);
    }

    const subFreqs = thirdOctaveSubFrequencies(frequency, options.subFrequencies ?? DEFAULT_SUBFREQUENCIES_PER_BAND);
    let p2 = 0;
    for (const f of subFreqs) {
        const k = (2 * Math.PI * f) / speedOfSound;
        let re = 0, im = 0;
        for (let i = 0; i < n; i++) {
            const ph = k * proj[i];
            re += amp[i] * Math.cos(ph);
            im += amp[i] * Math.sin(ph);
        }
        p2 += re * re + im * im;
    }
    p2 /= subFreqs.length;
    return 10 * Math.log10(Math.max(p2, 1e-6));
};

/**
 * Calcula el coupling gain para múltiples frecuencias.
 * Útil para generar curvas de respuesta en frecuencia.
 *
 * @returns Array de { freq: Hz, coupling: dB }
 */
export const calculateCouplingCurve = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    speedOfSound: number = 343,
    options: FrequencyCouplingOptions = {}
): Array<{ freq: number; coupling: number }> => {
    // Frecuencias de análisis (octavas desde 125Hz hasta 16kHz)
    const frequencies = [125, 250, 500, 1000, 2000, 4000, 8000, 16000];

    return frequencies.map(freq => ({
        freq,
        coupling: calculateFrequencyDependentCoupling(
            boxCount,
            splayAngles,
            elementHeight,
            observerAngleDeg,
            freq,
            speedOfSound,
            options
        )
    }));
};

/**
 * Lóbulos de rejilla (grating lobes) del line array, por vía y con el factor de llenado de WST
 * (ronda 5A de la auditoría física 2026-10; física, criterio y datos en lineArraySampling.ts).
 *
 * Antes: f = c/h con h la altura de la caja y CRÍTICO si f < 4 kHz, así que todo arreglo de K2
 * (h = 0.35 m) daba "CRÍTICO: Grating lobes aparecen a 983 Hz": trataba cada caja como una fuente
 * puntual a todas las frecuencias. Ahora cada vía se evalúa en su banda con su paso y su factor de
 * llenado (ARF): sin lóbulos si el paso es ≤ λ/2 en toda la banda o si ARF ≥ 0.8 (primer criterio
 * WST, Urban, Heil & Bauman, JAES 51(10), 2003: residuo ≤ 20·log10|sinc(0.8)| = −12.62 dB); severo
 * si el lóbulo queda a menos de 6 dB del principal.
 *
 * `firstGratingLobeFreq` conserva su definición GEOMÉTRICA, c/h (el paso entre cajas iguala λ: primer
 * lóbulo de una línea recta de fuentes PUNTUALES con ese paso); que haya o no lóbulo real lo deciden
 * `severity`/`hasGratingLobes` con el factor de llenado.
 *
 * @param options.model  modelo de caja del catálogo (id y tipo), para usar sus datos o su supuesto
 * @param options.ways   vías explícitas (dato del fabricante o medido); sustituyen al modelo
 */
export const analyzeGratingLobes = (
    boxCount: number,
    elementHeight: number,
    splayAngles: string,
    speedOfSound: number = 343,
    options: { model?: Pick<SpeakerModel, 'id' | 'type'> | null; ways?: LineArrayWay[] } = {}
): {
    hasGratingLobes: boolean;
    firstGratingLobeFreq: number;
    criticalFrequencies: number[];
    severity: 'none' | 'minor' | 'moderate' | 'severe';
    recommendation: string;
    /** Detalle por vía (paso, ARF, banda, nivel del lóbulo, procedencia). */
    ways: WayGratingLobeResult[];
    /** Origen del dato: vías explícitas, declaración WST del fabricante, supuesto por tipo, fuente puntual o sin modelo. */
    dataBasis: 'data' | 'declared' | 'assumed' | 'point-source' | 'unknown';
    /** true si el resultado descansa en un supuesto (se declara en el texto). */
    estimated: boolean;
} => {
    // Primer lóbulo GEOMÉTRICO de la línea recta de fuentes puntuales con paso h (λ = h).
    const firstGratingLobeFreq = speedOfSound / elementHeight;

    const resolved = options.ways && options.ways.length > 0
        ? { ways: options.ways, compliance: 'data' as const }
        : resolveLineArrayWays(options.model, elementHeight);
    const results = boxCount >= 2 ? resolved.ways.map(w => evaluateWay(w, speedOfSound)) : [];
    const severity = worstSeverity(results.map(r => r.severity));
    const estimated = resolved.compliance === 'unknown' || results.some(r => r.estimated);
    const hasGratingLobes = severity !== 'none';

    // Frecuencias críticas: m·c/s dentro de la banda de las vías con lóbulos (máx. 3).
    const criticalFrequencies: number[] = [];
    for (const r of results) {
        if (r.severity === 'none' || r.onsetHz === null) continue;
        if (r.severity === 'minor') { criticalFrequencies.push(r.onsetHz); continue; }
        for (let m = 1; m * r.fullWavelengthStepHz <= r.bandHz[1] && criticalFrequencies.length < 3; m++) {
            const f = m * r.fullWavelengthStepHz;
            if (f >= r.bandHz[0]) criticalFrequencies.push(f);
        }
    }
    criticalFrequencies.sort((a, b) => a - b);

    const tag = estimated ? ' (ESTIMACIÓN)' : '';
    const worst = results.find(r => r.severity === severity);
    let recommendation: string;
    if (boxCount < 2) {
        recommendation = 'Una sola caja: sin lóbulos de rejilla.';
    } else if (resolved.compliance === 'unknown') {
        recommendation = 'Lóbulos de rejilla no evaluables: modelo de caja sin datos en el catálogo (ESTIMACIÓN).';
    } else if (severity === 'none') {
        recommendation = resolved.compliance === 'declared'
            ? `Sin lóbulos de rejilla relevantes: elemento WST declarado por el fabricante (frente plano con ARF ≥ ${WST_MIN_ACTIVE_RADIATING_FACTOR}, residuo ≤ ${WST_RESIDUAL_LOBE_DB.toFixed(1)} dB). El paso de ${elementHeight.toFixed(2)} m solo crearía lóbulos con fuentes puntuales (c/h = ${firstGratingLobeFreq.toFixed(0)} Hz).`
            : `Sin lóbulos de rejilla relevantes${tag}: ${worst?.source ?? 'vías con paso ≤ λ/2 o ARF ≥ 0.8'}.`;
    } else if (severity === 'minor' && worst) {
        recommendation = `Lóbulos de rejilla solo con curvatura o apuntado${tag}: vía ${worst.name}, paso ${worst.stepM.toFixed(2)} m entre λ/2 y λ desde ${worst.onsetHz!.toFixed(0)} Hz (ARF ${worst.activeRadiatingFactor.toFixed(2)}, lóbulo hasta ${worst.lobeLevelDb!.toFixed(1)} dB).`;
    } else if (worst) {
        const head = severity === 'severe' ? 'CRÍTICO' : 'ADVERTENCIA';
        recommendation = `${head}${tag}: lóbulos de rejilla desde ${worst.onsetHz!.toFixed(0)} Hz en la vía ${worst.name} (paso ${worst.stepM.toFixed(2)} m > λ, ARF ${worst.activeRadiatingFactor.toFixed(2)}: lóbulo a ${worst.lobeLevelDb!.toFixed(1)} dB del principal; WST pide ARF ≥ ${WST_MIN_ACTIVE_RADIATING_FACTOR}). Usar cajas de line array con guía de onda o reducir el paso entre radiadores. Origen: ${worst.source}.`;
    } else {
        recommendation = 'Sin lóbulos de rejilla relevantes.';
    }

    return {
        hasGratingLobes,
        firstGratingLobeFreq,
        criticalFrequencies: criticalFrequencies.slice(0, 3),
        severity,
        recommendation,
        ways: results,
        dataBasis: resolved.compliance,
        estimated
    };
};

/**
 * Número EFECTIVO de cajas que radian hacia el oyente (campo lejano, plano vertical):
 *
 *   N_ef,D(θ, f) = Σ_i D_i(−θ + θ_i, f)         (amplitudes de directividad, 0 < D_i ≤ 1)
 *   N_ef(θ, f)   = #{ i : |θ_i − θ| ≤ V_el(f)/2 }  (cajas cuyo eje cae dentro de su propia cobertura)
 *
 * con θ_i la inclinación de la caja i (cadena de computeLineArrayChain), θ el ángulo del oyente bajo
 * la horizontal y V_el(f) la cobertura vertical −6 dB del elemento a f (elementDirectivity). En un
 * arreglo curvo, a alta frecuencia cada caja cubre su propio sector (Urban, Heil & Bauman, "Wavefront
 * Sculpture Technology", JAES 51(10), 2003): hacia un oyente solo suman las cajas que lo apuntan, así
 * que el techo coherente es 20·log10 N_ef y no 20·log10 N. N_ef,D es la versión continua (pondera cada
 * caja por su directividad hacia el oyente); para N cajas en eje vale N.
 */
export const effectiveElementCount = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    frequency: number,
    speedOfSound: number = 343,
    options: FrequencyCouplingOptions = {}
): { weighted: number; withinCoverage: number; elementCoverageDeg: number } => {
    const n = Math.max(0, Math.floor(boxCount));
    const angles = splayAngles
        ? splayAngles.split(',').map(s => parseFloat(s.trim())).filter(v => !isNaN(v))
        : [];
    const chain = computeLineArrayChain(n, angles, elementHeight);
    const nominal = options.nominalVerticalDeg ?? GENERIC_NOMINAL_VERTICAL_DEG;
    const dirParams: ElementDirectivityParams = {
        nominalVerticalDeg: nominal,
        nominalHorizontalDeg: FALLBACK_HORIZONTAL_DEG,
        elementHeight,
        speedOfSound
    };
    const cov = verticalElementCoverageDeg(frequency, elementHeight, nominal, speedOfSound);
    let weighted = 0, within = 0;
    for (let i = 0; i < n; i++) {
        weighted += Math.pow(10, elementDirectivityDb(0, -observerAngleDeg + chain.tilts[i], frequency, dirParams) / 20);
        if (Math.abs(chain.tilts[i] - observerAngleDeg) <= cov / 2) within++;
    }
    return { weighted, withinCoverage: within, elementCoverageDeg: cov };
};

/**
 * "Eficiencia de acoplamiento" hacia el oyente (%, campo lejano): |Σ_i D_i·e^{jφ_i}| / Σ_i D_i, es decir,
 * la ganancia de calculateFrequencyDependentCoupling frente al techo coherente de las cajas que
 * realmente apuntan al oyente, 20·log10 N_ef,D (effectiveElementCount). 100 % = las cajas que lo cubren
 * llegan en fase; la suma de fases aleatorias da en promedio √(Σ D_i²)/Σ D_i.
 *
 * Ronda 4B de la auditoría física (MED-4). Antes se comparaba con 20·log10 N (techo de un array RECTO
 * en su eje): en un J-array a 8 kHz es normal que solo 2–4 cajas apunten a cada oyente, así que el aviso
 * "EFICIENCIA HF BAJA" saltaba en todo arreglo realista (proyecto de referencia: 16 %). Con N_ef,D da
 * 40 %. Es una magnitud de CAMPO LEJANO (r ≫ L²f/2c, > 200 m para 4.2 m a 8 kHz): informativa; la
 * cobertura real en la audiencia la da el mapa por bandas.
 *
 * @returns porcentaje 0–100
 */
export const calculateCouplingEfficiency = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    frequency: number,
    speedOfSound: number = 343,
    options: FrequencyCouplingOptions = {}
): number => {
    const actualCoupling = calculateFrequencyDependentCoupling(
        boxCount,
        splayAngles,
        elementHeight,
        observerAngleDeg,
        frequency,
        speedOfSound,
        options
    );
    const { weighted } = effectiveElementCount(boxCount, splayAngles, elementHeight, observerAngleDeg, frequency, speedOfSound, options);
    if (!(weighted > 0)) return 0;
    const efficiency = (Math.pow(10, actualCoupling / 20) / weighted) * 100;
    return Math.max(0, Math.min(100, efficiency));
};

// ========================================================================
// BEAMFORMING 2D - MOTOR COMPLETO (Fase 1+2)
// ========================================================================

import type {
    ArrayElement,
    BeamformingPoint,
    BeamformingGrid,
    BeamformingPointResult,
    HeatmapData
} from '../../types';
import { calculateAtmosphericLossAtFrequency } from './atmospheric';

/**
 * Calcula la distancia euclidiana 3D entre dos puntos
 */
const calculateDistance3D = (p1: BeamformingPoint, p2: BeamformingPoint): number => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dz = p2.z - p1.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

/**
 * Calcula el ángulo (azimuth, elevation) desde el elemento hacia el punto observador
 *
 * @returns { azimuth: grados horizontal, elevation: grados vertical }
 */
const calculateAngles = (
    elementPos: BeamformingPoint,
    observerPos: BeamformingPoint,
    elementSplayAngle: number
): { azimuth: number; elevation: number } => {
    // Convención de ejes: x = ancho, y = profundidad, z = altura
    const dx = observerPos.x - elementPos.x;
    const dy = observerPos.y - elementPos.y;
    const dz = observerPos.z - elementPos.z;

    // Ángulo horizontal (azimuth) en el plano ancho-profundidad
    const azimuth = Math.atan2(dx, dy) * (180 / Math.PI);

    // Ángulo vertical (elevation) relativo al EJE del elemento.
    //
    // Convención del motor (index.ts buildArrayElements, coupling.ts
    // calculateFrequencyDependentCoupling y Visualizer3D): splay POSITIVO =
    // caja inclinada HACIA ABAJO (la J del array se curva hacia el público).
    // elevationRaw es positiva cuando el oyente está POR ENCIMA de la caja, así
    // que el eje de una caja con splay s (grados hacia abajo) está en
    // elevationRaw = −s. El ángulo fuera de eje es, por tanto:
    //     θ_off = elevationRaw − (−s) = elevationRaw + s
    // (geometría de rotación de eje; ver p. ej. Ureda, "Analysis of Loudspeaker
    // Line Arrays", JAES 52(5), 2004, §2 — el eje de cada elemento está girado
    // por su ángulo acumulado). Antes se restaba el splay (auditoría 2026-10,
    // CRÍTICO coupling.ts:457): una caja apuntada 10° abajo daba −13.4 dB a un
    // oyente sobre su propio eje y 0 dB a uno 10° por encima.
    //
    // Ángulo de sitio: el modelo de datos (AppState.splayAngles) guarda N
    // ángulos para N cajas; splays[0] es el ángulo bumper→caja 1 (ver
    // SplayEditor/App.tsx, que exigen N valores), es decir, actúa como ángulo
    // de sitio del array. No existe un campo de sitio separado.
    const horizontalDist = Math.sqrt(dx * dx + dy * dy);
    const elevationRaw = Math.atan2(dz, horizontalDist) * (180 / Math.PI);
    const elevation = elevationRaw + elementSplayAngle;

    return { azimuth, elevation };
};

/**
 * Calcula la presión acústica compleja de UN elemento en un punto observador
 *
 * P = (P₀/r) × D(θ,φ,f) × A(d,f) × C(d,f) × G × e^(jωt + φ)
 * donde:
 *   - P₀ es la presión de referencia escalada por nominalSPL
 *   - D(θ,φ,f) es la directividad DEPENDIENTE DE FRECUENCIA (A1)
 *   - A(d,f) es la atenuación atmosférica (ISO 9613-1)
 *   - C(d,f) es la atenuación por audiencia (A2 - crowd attenuation)
 *   - G es la ganancia del elemento
 *
 * MEJORAS v2.0: A1 (directividad por frecuencia), A2 (crowd attenuation)
 *
 * @returns { real, imag, magnitude, phase }
 */
export const calculateElementContribution = (
    element: ArrayElement,
    observerPoint: BeamformingPoint,
    frequency: number,
    temperature: number,      // Temperatura en °C
    humidity: number,         // Humedad relativa 0-100%
    altitude: number,         // Altitud en metros
    speedOfSound: number = 343,
    crowdDensity: number = 2.0 // A2: Densidad de audiencia (personas/m²)
): { real: number; imag: number; magnitude: number; phase: number; distance: number } => {
    // 1. Distancia al observador
    const distance = calculateDistance3D(element.position, observerPoint);

    // 2. Ángulos hacia el observador
    const { azimuth, elevation } = calculateAngles(
        element.position,
        observerPoint,
        element.splayAngle
    );

    // 3. [A1] Directividad DEPENDIENTE DE FRECUENCIA
    const directivityLoss = calculateFrequencyDependentDirectivity(
        azimuth,
        elevation,
        element.verticalDispersion,
        element.horizontalDispersion,
        frequency,
        {
            elementHeight: element.elementHeight,
            horizontalControlHz: element.horizontalControlHz,
            speedOfSound
        }
    );
    const directivityGain = Math.pow(10, directivityLoss / 20); // dB -> lineal

    // 4. Presión base escalada por SPL nominal del elemento @ 1m
    // P_1m = 10^(nominalSPL / 20) (presión relativa a P_ref)
    const nominalPressure = Math.pow(10, element.nominalSPL / 20);

    // 5. Presión a distancia (inverse square law)
    const pressureBase = nominalPressure / Math.max(distance, 0.1);

    // 6. Atenuación atmosférica (ISO 9613-1)
    const airLoss = calculateAtmosphericLossAtFrequency(
        distance,
        temperature,
        humidity,
        altitude,
        frequency
    );
    const airAttenuation = Math.pow(10, -airLoss / 20); // dB -> lineal

    // 7. [A2] Atenuación por audiencia (crowd attenuation) - CONSERVADOR
    // Solo aplicar atenuación muy conservadora para evitar penalizar excesivamente al PA
    // La audiencia solo atenúa el sonido que pasa SOBRE ella (no el sonido directo elevado)
    let crowdAttenuation = 1.0;

    // Solo aplicar si:
    // - El observador está a nivel de audiencia (altura z < 2m)
    // - La fuente está relativamente baja (torres de delay) O muy lejos
    // - Hay suficiente distancia horizontal
    const horizontalDist = Math.sqrt(
        Math.pow(observerPoint.x - element.position.x, 2) +
        Math.pow(observerPoint.y - element.position.y, 2)
    );

    // Solo aplicar para torres de delay (element.delay > 0) que están a nivel del público
    // El PA principal está elevado y su sonido pasa por encima de la audiencia
    if (observerPoint.z < 2.0 && element.delay > 0 && element.position.z < 5 && horizontalDist > 10 && crowdDensity > 0) {
        // Atenuación muy conservadora (50% de lo calculado)
        const crowdDistance = Math.max(0, horizontalDist - 10);
        const crowdLoss = calculateCrowdAttenuation(crowdDistance, frequency, crowdDensity) * 0.5;
        crowdAttenuation = Math.pow(10, -crowdLoss / 20);
    }

    // 8. Ganancia del elemento (si existe)
    const gainFactor = Math.pow(10, element.gain / 20); // dB -> lineal

    // 9. Presión total con todas las atenuaciones
    const pressure = pressureBase * directivityGain * airAttenuation * crowdAttenuation * gainFactor;

    // 10. Fase (distancia + delay electrónico)
    const timeDelay = (distance / speedOfSound) + (element.delay / 1000);
    const phaseShift = (2 * Math.PI * frequency * timeDelay) % (2 * Math.PI);

    // 11. Componentes complejas
    const real = pressure * Math.cos(phaseShift);
    const imag = pressure * Math.sin(phaseShift);

    return {
        real,
        imag,
        magnitude: pressure,
        phase: phaseShift * (180 / Math.PI), // Convertir a grados
        distance
    };
};

/**
 * Nivel de PROGRAMA de un conjunto de elementos en un punto (dB SPL): suma de
 * ENERGÍA Σ|p_i|² (fuentes decorrelacionadas en banda ancha), con p_i de
 * calculateElementContribution, es decir, con la directividad del elemento
 * (elementDirectivity.ts), divergencia 1/r desde 1 m y aire ISO 9613-1 a
 * `frequency`. Con N elementos iguales en eje se reduce a
 * L_1m + 10·log10 N − 20·log10 r − α(f)·r (el modo 'program' de splEngine).
 */
export const elementsEnergyLevelAtPoint = (
    elements: ArrayElement[],
    observerPoint: BeamformingPoint,
    frequency: number,
    env: { temperature: number; humidity: number; altitude: number; speedOfSound: number }
): number => {
    let power = 0;
    for (const el of elements) {
        const c = calculateElementContribution(
            el, observerPoint, frequency, env.temperature, env.humidity, env.altitude, env.speedOfSound
        );
        power += c.magnitude * c.magnitude;
    }
    return power > 0 ? 10 * Math.log10(power) : -Infinity;
};

/**
 * Calcula la presión acústica total en un punto (suma vectorial compleja)
 *
 * P_total = Σ P_i × e^(jφ_i) + Σ Q_i·P_imagen_i × e^(jφ_imagen_i)
 *
 * A3 (reflexión de suelo, desactivada por defecto para no cambiar el mapa): cada
 * elemento se refleja con el método de la fuente imagen. La contribución reflejada
 * es la del elemento evaluada en el RECEPTOR IMAGEN (x, y, −z) —distancia r2,
 * directividad en la dirección del rayo que baja hacia el punto de reflexión, aire
 * sobre r2, fase k·r2— multiplicada por el coeficiente de onda esférica Q
 * (groundReflection.ts, Chien–Soroka + Delany–Bazley). Ronda 4 de la auditoría
 * 2026-10 (MED coupling.ts:652-663): antes se usaba `position.y` como altura y la
 * distancia horizontal salía de (x, z), restos de la convención de ejes anterior,
 * y la reflexión llevaba una inversión de fase de +π que no existe.
 *
 * @param groundFlowResistivityKPa σ efectiva del suelo (kPa·s/m²; null = rígido; 200 = hierba)
 * @returns Resultado completo con magnitud, fase y contribuciones individuales
 */
export const calculateComplexPressureAtPoint = (
    elements: ArrayElement[],
    observerPoint: BeamformingPoint,
    frequency: number,
    temperature: number,
    humidity: number,
    altitude: number,
    speedOfSound: number = 343,
    includeGroundReflection: boolean = false, // A3: desactivado por defecto (el mapa no lo usa)
    groundFlowResistivityKPa: number | null = 200 // σ efectiva (kPa·s/m²), hierba = clase D de Nord2000
): BeamformingPointResult => {
    let realSum = 0;
    let imagSum = 0;

    const contributors = elements.map((element) => {
        // Contribución directa
        const contrib = calculateElementContribution(
            element,
            observerPoint,
            frequency,
            temperature,
            humidity,
            altitude,
            speedOfSound
        );

        realSum += contrib.real;
        imagSum += contrib.imag;

        // [A3] Contribución de reflexión del suelo (fuente imagen; z = altura)
        if (includeGroundReflection && element.position.z > 0 && observerPoint.z >= 0) {
            const imageObserver: BeamformingPoint = { x: observerPoint.x, y: observerPoint.y, z: -observerPoint.z };
            const img = calculateElementContribution(
                element,
                imageObserver,
                frequency,
                temperature,
                humidity,
                altitude,
                speedOfSound
            );
            const cosTheta = (element.position.z + observerPoint.z) / Math.max(img.distance, 1e-9);
            const q = sphericalReflectionCoefficient(frequency, img.distance, cosTheta, groundFlowResistivityKPa, speedOfSound);
            // (img.real + i·img.imag)·Q
            realSum += img.real * q.re - img.imag * q.im;
            imagSum += img.real * q.im + img.imag * q.re;
        }

        return {
            elementIndex: element.index,
            pressure: contrib.magnitude,
            phase: contrib.phase,
            distance: contrib.distance
        };
    });

    // Magnitud total (coherente con reflexiones)
    const magnitude = Math.sqrt(realSum * realSum + imagSum * imagSum);

    // Fase resultante
    const phase = Math.atan2(imagSum, realSum) * (180 / Math.PI);

    // Convertir magnitud a SPL
    // SPL = 20 * log10(P_total)
    const spl = 20 * Math.log10(Math.max(magnitude, 1e-10));

    return {
        position: observerPoint,
        spl,
        phase,
        magnitude,
        contributors
    };
};

/**
 * Genera un grid de puntos para análisis de cobertura
 *
 * @param resolution - 'low' (25x25), 'medium' (50x50), 'high' (75x75), 'ultra' (100x100)
 */
export const generateBeamformingGrid = (
    zMin: number,      // Distancia mínima (ej: 5m desde el escenario)
    zMax: number,      // Distancia máxima (ej: 100m)
    xMin: number,      // Izquierda (ej: -20m)
    xMax: number,      // Derecha (ej: +20m)
    yMin: number,      // Altura mínima (ej: 0m suelo)
    yMax: number,      // Altura máxima (ej: 10m)
    resolution: 'low' | 'medium' | 'high' | 'ultra' = 'medium'
): BeamformingGrid => {
    const resolutionMap = {
        low: 25,
        medium: 50,
        high: 75,
        ultra: 100
    };

    const res = resolutionMap[resolution];

    return {
        xMin,
        xMax,
        yMin,
        yMax,
        zMin,
        zMax,
        xResolution: res,
        yResolution: res,
        zResolution: 1 // 2D (solo un plano Z)
    };
};

/**
 * Heatmap a UNA sola frecuencia: suma coherente del SPL de PICO de catálogo.
 *
 * Ya NO es el mapa del análisis (auditoría 2026-10, HIGH): calculateBeamformingAnalysis
 * usa bandHeatmap.calculateBandHeatmaps (1/3 de octava, promedio en potencia de 5
 * subfrecuencias, LEQ por banda con factor de cresta). Se conserva para diagnóstico
 * de interferencias a frecuencia pura y para comparar con el modelo anterior; sus
 * niveles son de pico y NO deben compararse con un objetivo LEQ.
 *
 * @returns HeatmapData con matriz SPL completa
 */
export const calculateHeatmap = (
    elements: ArrayElement[],
    grid: BeamformingGrid,
    frequency: number,
    targetSPL: number,
    temperature: number,
    humidity: number,
    altitude: number,
    speedOfSound: number = 343
): HeatmapData => {
    const startTime = performance.now();

    const points: BeamformingPointResult[] = [];
    const splMatrix: number[][] = [];

    // Generar puntos del grid (HORIZONTAL PLANE - vista de arriba)
    // grid.zMin/zMax almacenan el rango de PROFUNDIDAD del plano analizado;
    // grid.xMin/xMax el ancho. La altura del plano es fija (oído: 1.7 m).
    // Convención de posiciones: {x: ancho, y: profundidad, z: altura}.
    const zStep = (grid.zMax - grid.zMin) / (grid.xResolution - 1);
    const xStep = (grid.xMax - grid.xMin) / (grid.yResolution - 1);
    const earHeight = 1.7; // Altura fija a nivel de oído

    let minSPL = Infinity;
    let maxSPL = -Infinity;
    let sumSPL = 0;
    let pointsAboveTarget = 0;

    // Iterar sobre Z (distancia) y X (ancho)
    for (let iz = 0; iz < grid.xResolution; iz++) {
        const xRow: number[] = [];

        for (let ix = 0; ix < grid.yResolution; ix++) {
            const depth = grid.zMin + iz * zStep;  // Distancia desde el escenario
            const x = grid.xMin + ix * xStep;      // Ancho

            const observerPoint: BeamformingPoint = { x, y: depth, z: earHeight };

            // Calcular presión compleja en este punto (con absorción atmosférica)
            // El SPL resultante es absoluto (ya incluye nominalSPL de cada elemento)
            const result = calculateComplexPressureAtPoint(
                elements,
                observerPoint,
                frequency,
                temperature,
                humidity,
                altitude,
                speedOfSound
            );

            const spl = result.spl;
            points.push(result);
            xRow.push(spl);

            // Estadísticas
            minSPL = Math.min(minSPL, spl);
            maxSPL = Math.max(maxSPL, spl);
            // Acumular POTENCIA para el promedio energético (C4), no dB aritmético
            sumSPL += Math.pow(10, spl / 10);

            if (spl >= targetSPL - 6) {
                pointsAboveTarget++;
            }
        }

        splMatrix.push(xRow);
    }

    const totalPoints = grid.xResolution * grid.yResolution;
    // Promedio ENERGÉTICO: 10·log10(mean(10^(spl/10))). La media aritmética de
    // dB sesgaba −3.8 a −12 dB (auditoría C4).
    const avgSPL = 10 * Math.log10(sumSPL / totalPoints);
    const coverage6dB = (pointsAboveTarget / totalPoints) * 100;

    const computeTime = performance.now() - startTime;

    return {
        frequency,
        grid,
        points,
        splMatrix,
        minSPL,
        maxSPL,
        avgSPL,
        coverage6dB
    };
};
