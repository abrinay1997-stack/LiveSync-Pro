/**
 * GROUNDREFLECTION.TS — Reflexión de suelo con onda esférica e impedancia de superficie
 * (auditoría física 2026-10, MED acoustics.ts:311-343 y coupling.ts:112-116, 652-663; ronda 4).
 *
 * Antes: profundidad del nulo = 20·log10(1 − R) con un R real por tipo de suelo (hormigón
 * 0.95 → −26 dB a cualquier distancia), sin el cociente de distancias r1/r2, y en el motor
 * complejo una inversión de fase (+π) para suelo duro, que no existe (un suelo rígido
 * refleja con Q = +1), además de usar `y` como altura (convención de ejes anterior).
 *
 * MODELO (fuente imagen con coeficiente de reflexión de onda esférica; convención temporal
 * e^{−iωt}, la de Attenborough, Li & Horoshenkov, "Predicting Outdoor Sound", Taylor &
 * Francis 2007, cap. 2):
 *
 *   p/p_directo = 1 + Q·(R1/R2)·e^{i·k·(R2 − R1)}
 *   Q   = R_p + (1 − R_p)·F(w)                        (Chien & Soroka, JSV 43(1):9–20, 1975)
 *   R_p = (cos θ − β)/(cos θ + β),  cos θ = (h_s + h_r)/R2,  β = 1/Z   (onda plana, reacción local)
 *   F(w) = 1 + i·√π·w·W(w),  W(z) = e^{−z²}·erfc(−iz)   (función de Faddeeva)
 *   w   = ½·(1 + i)·√(k·R2)·(cos θ + β)             (distancia numérica)
 *   Z   = 1 + 9.08·(f/σ)^−0.75 + i·11.9·(f/σ)^−0.73  (Delany & Bazley, Appl. Acoust. 3:105–116,
 *         1970, impedancia característica normalizada; f en Hz, σ = resistividad al flujo
 *         EFECTIVA en kPa·s/m²; se usa como impedancia de superficie de un suelo poroso
 *         semiinfinito de reacción local)
 *
 * Suelo rígido (σ → ∞): β = 0 → R_p = 1 → Q = 1 exactamente (sin inversión de fase).
 *
 * CONVENCIÓN TEMPORAL (ronda 4B, LOW-5). Q está definido con e^{−iωt} (la onda que se aleja es
 * e^{+ikr}). coupling.calculateComplexPressureAtPoint usa la fase +ω·τ (e^{+ikr}) y aplica Q tal cual.
 * splEngine, en cambio, suma e^{−jkr} (convención e^{+jωt}); si algún día se añade el suelo a
 * splEngine hay que usar el conjugado: Q_(+jωt) = conj(Q) (reflectionCoefficientForConvention). El
 * módulo |p| no depende de la convención si se usa la pareja correcta; mezclarlas desplaza la fase de
 * la reflexión en −2·arg Q (test en groundSoftLayers.test.ts).
 *
 * Resistividades (NORD2000_CLASS_FLOW_RESISTIVITY_KPA y GROUND_FLOW_RESISTIVITY): clases de
 * impedancia de Nord2000 (Plovsing & Kragh, "Nord2000. Comprehensive Outdoor Sound Propagation
 * Model. Part 1", DELTA AV 1849/00, 2000, rev. 2006): A 12.5, B 31.5, C 80, D 200, E 500,
 * F 2000, G 20 000, H 200 000 kPa·s/m² (= kN·s/m⁴ = rayl cgs).
 * Cotejo (ronda 5B, RONDA5B_STI_SUELO_RIGGING.md §2): los 8 valores CONFIRMADOS en fuentes abiertas
 * que reproducen la tabla: CNOSSOS-EU, Directiva (UE) 2015/996, Anexo II, Tabla 2.5.a (mismas clases
 * A–H, con G = 1/1/1/1/0.7/0.3/0/0), y Nord2000 en estudios de propagación (p. ej. arXiv 2205.13695).
 * Contraste con medidas: Embleton, Piercy & Daigle, JASA 74(4):1239–1244, 1983 (resumen: nieve
 * recién caída 10–30 ≈ clase A; hierba 150–300 ≈ clase D; asfalto maduro 30 000, entre G y H;
 * superficies duras e impermeables 10⁵–10⁶ ≈ clase H). Hierba → clase D también en los casos de
 * prueba de Nord2000 para ferrocarril (Plovsing, DELTA / Agencia Danesa de Medio Ambiente, 2011).
 *
 * Validez y límites: Delany–Bazley se ajustó para 0.01 < ρ₀f/σ < 1; en exteriores se usa
 * fuera de ese rango con σ efectivo ajustado a medidas (práctica estándar, Attenborough
 * 2007 §5). Superficie plana, homogénea y de reacción local; sin rugosidad, sin turbulencia
 * (que rellena los nulos lejanos), sin refracción; público y moqueta NO son suelos porosos
 * semiinfinitos: sus valores son ESTIMACIONES declaradas (`estimated: true`).
 */

export interface Complex {
    re: number;
    im: number;
}

const c = (re: number, im = 0): Complex => ({ re, im });
const add = (a: Complex, b: Complex): Complex => c(a.re + b.re, a.im + b.im);
const sub = (a: Complex, b: Complex): Complex => c(a.re - b.re, a.im - b.im);
const mul = (a: Complex, b: Complex): Complex => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: Complex, b: Complex): Complex => {
    const d = b.re * b.re + b.im * b.im;
    return c((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
const cexp = (a: Complex): Complex => {
    const m = Math.exp(a.re);
    return c(m * Math.cos(a.im), m * Math.sin(a.im));
};
export const cabs = (a: Complex): number => Math.hypot(a.re, a.im);

/**
 * Función de Faddeeva W(z) = e^{−z²}·erfc(−iz) en todo el plano complejo.
 * Semiplano superior (Im z ≥ 0): algoritmo W4 de Humlíček, J. Quant. Spectrosc. Radiat.
 * Transfer 27(4):437–444 (1982), error relativo < 1e-4. Semiplano inferior: W(z) = 2·e^{−z²} − W(−z).
 */
export const faddeeva = (z: Complex): Complex => {
    if (z.im < 0) {
        const neg = faddeevaUpper(c(-z.re, -z.im));
        const e = cexp(c(-(z.re * z.re - z.im * z.im), -2 * z.re * z.im));
        return sub(mul(c(2), e), neg);
    }
    return faddeevaUpper(z);
};

const faddeevaUpper = (z: Complex): Complex => {
    const x = z.re, y = z.im;
    const t = c(y, -x); // t = y − i·x = −i·z
    const s = Math.abs(x) + y;
    if (s >= 15) {
        // Región I
        return div(mul(t, c(0.5641896)), add(c(0.5), mul(t, t)));
    }
    if (s >= 5.5) {
        // Región II
        const u = mul(t, t);
        return div(mul(t, add(c(1.410474), mul(u, c(0.5641896)))), add(c(0.75), mul(u, add(c(3), u))));
    }
    if (y >= 0.195 * Math.abs(x) - 0.176) {
        // Región III: cociente de polinomios en t (coeficientes de mayor a menor grado)
        const num = horner([0.5642236, 3.778987, 11.96482, 20.20933, 16.4955], t);
        const den = horner([1, 6.699398, 21.69274, 39.27121, 38.82363, 16.4955], t);
        return div(num, den);
    }
    // Región IV: W = e^{u} − t·P(u)/Q(u), u = t², con los signos alternos de Humlíček
    // P(u) = 36183.31 − u·(3321.9905 − u·(1540.787 − u·(219.0313 − u·(35.76683 − u·(1.320522 − u·0.56419)))))
    // Q(u) = 32066.6 − u·(24322.84 − u·(9022.228 − u·(2186.181 − u·(364.2191 − u·(61.57037 − u·(1.841439 − u))))))
    const u = mul(t, t);
    const P = horner([-0.56419, 1.320522, -35.76683, 219.0313, -1540.787, 3321.9905, -36183.31].map(v => -v), u);
    const Q = horner([1, -1.841439, 61.57037, -364.2191, 2186.181, -9022.228, 24322.84, -32066.6].map(v => -v), u);
    return sub(cexp(u), div(mul(t, P), Q));
};

/** Polinomio con coeficientes reales (mayor grado primero) evaluado en z por Horner. */
const horner = (coeffs: number[], z: Complex): Complex => {
    let acc = c(coeffs[0]);
    for (let i = 1; i < coeffs.length; i++) acc = add(mul(acc, z), c(coeffs[i]));
    return acc;
};

export interface GroundImpedanceSpec {
    /** Resistividad al flujo efectiva σ (kPa·s/m²); null = rígido (Q = 1). */
    flowResistivityKPa: number | null;
    /** Clase de impedancia de Nord2000 usada. */
    nord2000Class: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'rígido';
    /** Procedencia y justificación. */
    source: string;
    /** true si el tipo de suelo no es un suelo poroso cubierto por la tabla (valor supuesto). */
    estimated: boolean;
}

/**
 * Resistividad representativa de cada clase de impedancia de Nord2000, kPa·s/m² (Plovsing &
 * Kragh, DELTA AV 1849/00; los mismos valores en CNOSSOS-EU, Directiva (UE) 2015/996, Anexo II,
 * Tabla 2.5.a). Confirmados en la ronda 5B (ver cabecera). Rango de uso: impedancia de
 * Delany–Bazley de un suelo poroso semiinfinito de reacción local.
 */
export const NORD2000_CLASS_FLOW_RESISTIVITY_KPA = {
    A: 12.5, B: 31.5, C: 80, D: 200, E: 500, F: 2000, G: 20000, H: 200000
} as const;

const nord = (cls: keyof typeof NORD2000_CLASS_FLOW_RESISTIVITY_KPA, source: string, estimated: boolean): GroundImpedanceSpec =>
    ({ flowResistivityKPa: NORD2000_CLASS_FLOW_RESISTIVITY_KPA[cls], nord2000Class: cls, source, estimated });

/**
 * Suelo por tipo de AppState.groundType (σ en kPa·s/m², clases de Nord2000).
 * Con clase y medida publicadas: hierba (D), césped compactado (E) y hormigón/asfalto (H).
 * Estimaciones declaradas: arena, madera, moqueta y público.
 * Sensibilidad (ronda 5B, fuente a 6 m, oyente a 1.7 m, 30 m): primer nulo H −32.4 dB / G −29.6 dB;
 * D −11.3 dB a 218 Hz / C −8.0 dB a 189 Hz (scripts/ronda5b_ground_classes.ts).
 */
export const GROUND_FLOW_RESISTIVITY: Record<string, GroundImpedanceSpec> = {
    grass: nord('D', 'Nord2000 clase D (suelo normal no compactado, pradera); medido: hierba 150–300 kPa·s/m² (Embleton, Piercy & Daigle 1983); hierba = clase D en los casos de prueba de Nord2000 (Plovsing 2011)', false),
    // Ronda 4B (LOW-5): césped pisado o compactado (parque, recinto de festival tras el montaje).
    'grass-compacted': nord('E', 'Nord2000 / CNOSSOS-EU clase E (campo compactado, césped de parque; recinto de festival pisado)', false),
    // "Concreto / Asfalto": H para hormigón y asfalto denso (Embleton: superficies duras 10⁵–10⁶).
    // El asfalto envejecido y poroso mide ~30 000 (Embleton), más cerca de la clase G: con G el primer
    // nulo a 30 m sale 2.8 dB menos profundo. Diferencia despreciable por debajo de ~10 m.
    concrete: nord('H', 'Nord2000 / CNOSSOS-EU clase H (asfalto denso, hormigón, agua); Embleton et al. 1983: superficies duras e impermeables 10⁵–10⁶ kPa·s/m². El asfalto poroso o envejecido (~30 000) está entre G y H', false),
    sand: nord('D', 'Estimación: arena suelta seca de grano 0.3 mm, Kozeny–Carman σ = 180·μ·(1−φ)²/(φ³·d²) ≈ 204 kPa·s/m² con φ = 0.4 → clase D (Nord2000 no tabula la arena)', true),
    wood: nord('G', 'Estimación: tarima o escenario de madera no porosa → clase G (superficie dura)', true),
    carpet: nord('G', 'Estimación: moqueta fina sobre soporte rígido; por debajo de ~1 kHz domina el soporte → clase G (sin modelo de capa)', true),
    crowd: nord('A', 'Estimación: el público no es un suelo poroso; por encima de ~250 Hz se toma la clase más blanda de Nord2000 (A) para representar el bloqueo y la dispersión de la reflexión especular; por debajo, el suelo de debajo (crowdEffectiveFlowResistivity)', true)
};

/**
 * Frecuencia de transición del público (Hz): por debajo, la longitud de onda (≥ 1.4 m) supera el
 * tamaño de las personas, el sonido se difracta alrededor de ellas y refleja en el SUELO de debajo;
 * por encima, el público dispersa y absorbe la reflexión rasante (atenuación por público y "seat dip":
 * Sessler & West, JASA 36(9):1725, 1964; Schultz & Watters, JASA 36(5):885, 1964). Ronda 4B, LOW-4.
 * La transición se reparte en ±½ octava alrededor de 250 Hz (interpolación lineal de log σ) para que
 * Q sea continuo en frecuencia. ESTIMACIÓN declarada: el valor exacto depende de la densidad y del
 * tipo de público.
 */
export const CROWD_TRANSITION_HZ = 250;

/** σ efectiva (kPa·s/m²) del público a la frecuencia f sobre un suelo de σ_suelo (null = rígido). */
export const crowdEffectiveFlowResistivity = (frequency: number, floorFlowResistivityKPa: number | null): number | null => {
    const crowd = GROUND_FLOW_RESISTIVITY.crowd.flowResistivityKPa as number;
    const lo = CROWD_TRANSITION_HZ / Math.SQRT2, hi = CROWD_TRANSITION_HZ * Math.SQRT2;
    if (frequency >= hi) return crowd;
    // Suelo rígido: se representa con σ = 2·10^7 (Q = 1 a 1e-4) para poder interpolar en log σ.
    const floor = floorFlowResistivityKPa === null ? 2e7 : floorFlowResistivityKPa;
    if (frequency <= lo) return floorFlowResistivityKPa;
    const t = Math.log(frequency / lo) / Math.log(hi / lo);
    return Math.exp((1 - t) * Math.log(floor) + t * Math.log(crowd));
};

/** Q en la convención temporal pedida: Q tal cual en e^{−iωt}; conj(Q) en e^{+jωt} (splEngine). */
export const reflectionCoefficientForConvention = (q: Complex, convention: 'e^{-iωt}' | 'e^{+jωt}'): Complex =>
    convention === 'e^{-iωt}' ? q : c(q.re, -q.im);

/** Suelo de respaldo si el tipo no está en la tabla: hierba (clase D), marcado como estimación. */
export const resolveGroundImpedance = (groundType: string | undefined): GroundImpedanceSpec => {
    const spec = groundType ? GROUND_FLOW_RESISTIVITY[groundType] : undefined;
    return spec ?? { ...GROUND_FLOW_RESISTIVITY.grass, estimated: true, source: `Tipo de suelo desconocido (${groundType ?? '—'}): se usa hierba (clase D)` };
};

/** Impedancia de superficie normalizada de Delany–Bazley (convención e^{−iωt}). σ en kPa·s/m². */
export const delanyBazleyImpedance = (frequency: number, flowResistivityKPa: number): Complex => {
    const x = frequency / flowResistivityKPa;
    return c(1 + 9.08 * Math.pow(x, -0.75), 11.9 * Math.pow(x, -0.73));
};

/**
 * Coeficiente de reflexión de onda esférica Q (Chien–Soroka) para la imagen a distancia R2
 * con incidencia cos θ = (h_s + h_r)/R2. σ = null → suelo rígido, Q = 1.
 */
export const sphericalReflectionCoefficient = (
    frequency: number,
    r2: number,
    cosTheta: number,
    flowResistivityKPa: number | null,
    speedOfSound = 343
): Complex => {
    if (flowResistivityKPa === null || !(flowResistivityKPa > 0) || !(frequency > 0)) return c(1);
    const beta = div(c(1), delanyBazleyImpedance(frequency, flowResistivityKPa));
    const ct = c(Math.max(0, cosTheta));
    const rp = div(sub(ct, beta), add(ct, beta));
    const k = (2 * Math.PI * frequency) / speedOfSound;
    const w = mul(c(0.5 * Math.sqrt(k * r2), 0.5 * Math.sqrt(k * r2)), add(ct, beta));
    // F = 1 + i·√π·w·W(w)
    const F = add(c(1), mul(c(0, Math.sqrt(Math.PI)), mul(w, faddeeva(w))));
    return add(rp, mul(sub(c(1), rp), F));
};

export interface GroundPathGeometry {
    r1: number;
    r2: number;
    cosTheta: number;
}

/** Trayectos directo y reflejado (fuente imagen bajo el plano z = 0). Alturas y distancia en m. */
export const groundPathGeometry = (sourceHeight: number, receiverHeight: number, horizontalDistance: number): GroundPathGeometry => {
    const r1 = Math.hypot(horizontalDistance, sourceHeight - receiverHeight);
    const r2 = Math.hypot(horizontalDistance, sourceHeight + receiverHeight);
    return { r1, r2, cosTheta: r2 > 0 ? (sourceHeight + receiverHeight) / r2 : 0 };
};

/**
 * Cociente complejo p_total/p_directo = 1 + Q·(R1/R2)·e^{i·k·(R2 − R1)} de una fuente
 * omnidireccional sobre el suelo (exceso de atenuación por suelo, dB = 20·log10|·|).
 */
export const groundEffectRatio = (
    sourceHeight: number,
    receiverHeight: number,
    horizontalDistance: number,
    frequency: number,
    flowResistivityKPa: number | null,
    speedOfSound = 343
): Complex => {
    const g = groundPathGeometry(sourceHeight, receiverHeight, horizontalDistance);
    const k = (2 * Math.PI * frequency) / speedOfSound;
    const q = sphericalReflectionCoefficient(frequency, g.r2, g.cosTheta, flowResistivityKPa, speedOfSound);
    const refl = mul(mul(q, c(g.r1 / g.r2)), c(Math.cos(k * (g.r2 - g.r1)), Math.sin(k * (g.r2 - g.r1))));
    return add(c(1), refl);
};

/** Exceso de atenuación por suelo (dB): 20·log10|1 + Q·(R1/R2)·e^{ikΔr}|. */
export const groundExcessAttenuationDb = (
    sourceHeight: number,
    receiverHeight: number,
    horizontalDistance: number,
    frequency: number,
    flowResistivityKPa: number | null,
    speedOfSound = 343
): number => 20 * Math.log10(Math.max(cabs(groundEffectRatio(sourceHeight, receiverHeight, horizontalDistance, frequency, flowResistivityKPa, speedOfSound)), 1e-6));
