import { ElectricalDynamics, AppState, PatchLine } from '../../types';

export interface BreakerSpec {
  id: string;
  zone: string;
  rating: number | null; // Amperes (null = no existe calibre normalizado → ver errors)
  type: '1P' | '2P' | '3P' | '4P'; // Poles
  curve: 'B' | 'C' | 'D'; // MCB curve
  devices: string[];
  estimatedCurrent: number;
  utilization: number; // Percentage
  cableSize: string; // AWG or mm²
  protectionType: 'MCB' | 'RCD+MCB' | 'RCBO';
  phase: 'L1' | 'L2' | 'L3' | 'L1+L2+L3';
}

export type InrushBreakerAdvice = 'ok' | 'curve_d_or_stagger' | 'stagger';

/** Riesgo de disparo del breaker por el pico de arranque (ver `ElectricalDistribution.inrushCurrent.breakerAdvice`). */
export const inrushBreakerAdvice = (peakOverBreaker: number | null): InrushBreakerAdvice => {
  if (peakOverBreaker === null || !Number.isFinite(peakOverBreaker)) return 'stagger';
  if (peakOverBreaker < 5) return 'ok';
  if (peakOverBreaker < 10) return 'curve_d_or_stagger';
  return 'stagger';
};

export interface ElectricalDistribution {
  /** Incumplimientos de dimensionamiento (sin breaker/conductor normalizado). Vacío = OK. */
  errors: string[];
  /** Potencia aparente total de la carga de amplificación, S = P/cos φ (kVA). */
  loadKVA: number;
  mainBreaker: {
    rating: number | null; // null = supera el mayor calibre normalizado (ver errors)
    type: '3P' | '4P';
    busbarRating: number | null;
  };
  breakers: BreakerSpec[];
  inrushCurrent: {
    peak: number;
    duration: number; // ms
    /** Pico de arranque ÷ calibre del breaker principal (múltiplos de In); null si no hay calibre normalizado. */
    peakOverBreaker: number | null;
    /**
     * Riesgo de disparo magnético del breaker principal por el arranque (IEC 60898-1, Tabla 7: curva B 3–5 × In, C 5–10 × In,
     * D 10–20 × In). El pico se compara directamente con esos umbrales (que son valores eficaces), lo que es CONSERVADOR en √2.
     * 'ok' < 5 × In; 'curve_d_or_stagger' 5–10 × In (con curva C puede disparar); 'stagger' ≥ 10 × In (puede disparar incluso con D).
     * Estimación: el multiplicador de arranque por topología es un valor típico, no un dato de fabricante.
     */
    breakerAdvice: InrushBreakerAdvice;
  };
  protections: {
    hasRCD: boolean;
    hasSurgeProtection: boolean;
    hasIsolation: boolean;
  };
  cableSpecs: {
    mainFeeder: {
      size: string;
      sizeMm2: number | null;   // null = ningún conductor único ≤ 240 mm² cumple
      ampacityA: number;        // I_z corregida (A)
      voltageDropPct: number;   // ΔU (%) Anexo G
      length: number;
      type: string;
      /** Sección del neutro (mm²); en cable multipolar, igual a la de fase. */
      neutralSizeMm2?: number | null;
      /** Selección por armónicos (IEC 60364-5-52 Anexo E); solo trifásico. */
      harmonics?: HarmonicCableSizing;
    };
    subFeeders: { zone: string; size: string; length: number }[];
  };
  earthing: {
    system: 'TN-S' | 'TN-C-S' | 'TT' | 'IT';
    earthStakeRequired: boolean;
    earthCableSize: string;
    earthCableSizeMm2: number | null; // IEC 60364-5-54 Tabla 54.2
  };
}

/**
 * Multiplicador de inrush por topología de amplificador — FUENTE ÚNICA (F3.2).
 * Antes convivían tres valores contradictorios: el switch de index.ts, el 4×
 * fijo de electrical.ts y los datos (invertidos) de constants.ts.
 * Física: Class-AB con toroidal grande → inrush alto; Class-D con SMPS → medio;
 * con PFC → bajo (el PFC limita la corriente de arranque).
 */
export const inrushMultiplierForTopology = (topology?: string): number => {
    switch (topology) {
        case 'modern_pfc': return 1.5;
        case 'modern_d': return 4;
        case 'legacy_ab': return 10;
        default: return 4;
    }
};

/**
 * Coeficiente de temperatura de la resistencia del cobre recocido a 20 °C:
 * α20 = 0.00393 K⁻¹ (IEC 60028:1925, patrón internacional de cobre recocido).
 * Las bobinas de aluminio o CCAW tienen α ≈ 0.0040 K⁻¹ (diferencia < 3 %).
 */
export const COPPER_TEMPERATURE_COEFFICIENT_PER_K = 0.00393;

/**
 * Compresión térmica por calentamiento de la bobina móvil (dB).
 *
 * Con el amplificador como fuente de TENSIÓN constante, la corriente es i = V/R_E y
 * la fuerza motriz Bl·i ∝ 1/R_E. En la banda controlada por masa la presión es
 * proporcional a la aceleración del diafragma, es decir, a la fuerza. Por tanto
 * p ∝ 1/R_E y la caída de SPL es
 *   ΔL = 20·log10(R_hot/R_cold),  con R_hot/R_cold = 1 + α20·ΔT.
 * La potencia acústica escala como el rendimiento de referencia η0 ∝ (Bl)²/R_E
 * (Small, "Direct-Radiator Loudspeaker System Analysis", JAES 20(5), 1972) por la
 * potencia eléctrica V²/R_E, es decir ∝ 1/R_E²: da los mismos 20·log10. Es la
 * definición de compresión de potencia por temperatura de Button ("Heat Dissipation
 * and Power Compression in Loudspeakers", JAES 40(1/2), 1992).
 * Antes se usaba 10·log10(R_hot/R_cold): solo la caída de la potencia ELÉCTRICA,
 * la mitad de los dB reales.
 *
 * Límites: solo la resistencia de la bobina, sin cambios de Bl ni de la
 * suspensión con la temperatura. Una línea con R_E dominante es la peor situación
 * (por debajo de la resonancia la caída es menor).
 */
export const voiceCoilThermalCompressionDb = (deltaTK: number, alphaPerK: number = COPPER_TEMPERATURE_COEFFICIENT_PER_K): number =>
    20 * Math.log10(1 + alphaPerK * Math.max(0, deltaTK));

// --- EXPERT MODULE: Electrical Dynamics (Updated Exponential) ---
export const calculateElectricalDynamics = (
    totalAmps: number,
    runtimeHours: number = 1,
    inrushMultiplier: number = 4
): ElectricalDynamics => {
    // 1. Calentamiento de la bobina: modelo térmico de primer orden
    //    ΔT(t) = ΔT_max·(1 − e^(−t/τ)).
    //    ESTIMACIÓN GENÉRICA (declarada así en la UI): τ = 20 min y ΔT_max = 130 K
    //    a potencia máxima sostenida. No hay dato de fabricante por modelo
    //    (resistencia térmica y τ del motor). No depende del nivel de programa: es
    //    el peor caso "2 h a potencia máxima". PENDIENTE: R_th y τ por modelo, y
    //    ΔT = P_bobina·R_th con la potencia real (1/8 o 1/3).
    const TAU = 20/60; // hours (20 mins)
    const MAX_TEMP_RISE = 130;

    const timeFactor = 1 - Math.exp(-runtimeHours / TAU);
    const tempRise = MAX_TEMP_RISE * timeFactor;

    // 2. Compresión = 20·log10(R_hot/R_cold) a tensión constante (ver
    //    voiceCoilThermalCompressionDb). Antes 10·log10 → 1.8 dB en lugar de 3.6 dB
    //    a 2 h (auditoría física 2026-10, MED).
    const compression = voiceCoilThermalCompressionDb(tempRise);
    
    // 3. Inrush Current — multiplicador según topología (F3.2), antes fijo 4×
    const inrush = totalAmps * inrushMultiplier;

    return {
        powerCompressionDB: parseFloat(compression.toFixed(1)),
        voiceCoilTemp: Math.floor(25 + tempRise),
        inrushCurrentAmps: parseFloat(inrush.toFixed(1)),
        continuousCurrentAmps: parseFloat(totalAmps.toFixed(1))
    };
};

// ============================================================================
// CONSUMO DE RED DE LOS AMPLIFICADORES (auditoría física 2026-10, hallazgo HIGH)
// ============================================================================
//
// Antes: consumo = potencia nominal de SALIDA × 1.15, tratada como carga continua
// (16 × PLM 20000Q → 368 kW, 641 A/fase, 460 kVA). Un amplificador nunca entrega
// su potencia nominal de forma continua con programa musical: el factor de cresta
// de la música limita la potencia media de salida.
//
// Ahora (potencia ACTIVA de entrada por amplificador):
//   P_in = P_out,nom · d / η + P_idle          I = P_in / (U0 · cos φ)
//   S (kVA) = P (kW) / cos φ
// con:
//   d = 1/8 → "condición normal de funcionamiento" de amplificadores de audio:
//       1/8 de la potencia de salida no recortada con ruido rosa
//       (IEC 60065:2014 §4.2.4; IEC 62368-1:2018 Anexo E.1). Es la condición
//       a la que los fabricantes publican la "corriente a 1/8 de potencia".
//   d = 1/3 → programa pesado / EDM con fuerte compresión (condición de
//       "1/3 de potencia" que publican los fabricantes como peor caso térmico).
//   η → Class-D: 0.8 (orden de magnitud publicado para etapas Class-D de gira
//       a potencia media; el informe de auditoría usa η ≈ 0.8).
//       Class-AB (legado): eficiencia teórica de una etapa Class-B con señal
//       senoidal a una fracción x de la potencia máxima, η = (π/4)·√x
//       (Sedra & Smith, Microelectronic Circuits, §12.3 "Class B output stage";
//       D. Self, Audio Power Amplifier Design, cap. de eficiencia). A x = 1/8 da
//       ≈ 0.28: conservador frente a etapas Class-H reales (consumen menos).
//   P_idle → consumo en reposo. Valor genérico de 200 W por amplificador de gira
//       de 4 canales (las hojas de datos de fabricantes publican del orden de
//       100–300 W). PENDIENTE: dato por modelo en AMPLIFIER_MODELS.

export type AmpDutyProfile = 'music' | 'heavy';

/** Fracción de la potencia nominal de salida (IEC 60065 §4.2.4 / IEC 62368-1 Anexo E: 1/8). */
export const AMP_DUTY_CYCLE: Record<AmpDutyProfile, number> = {
  music: 1 / 8,
  heavy: 1 / 3
};

/** η para Class-D (ver cabecera de la sección). */
export const CLASS_D_EFFICIENCY = 0.8;

/** Consumo en reposo genérico por amplificador (W). Ver cabecera: pendiente dato por modelo. */
export const DEFAULT_AMP_IDLE_WATTS = 200;

/**
 * Eficiencia de la etapa de potencia a la fracción de potencia d.
 * Class-D (modern_d / modern_pfc): 0.8. Class-AB (legacy_ab): η = (π/4)·√d (Class-B teórico).
 */
export const amplifierEfficiency = (topology: string | undefined, duty: number): number => {
  if (topology === 'legacy_ab') return (Math.PI / 4) * Math.sqrt(Math.min(1, Math.max(duty, 1e-6)));
  return CLASS_D_EFFICIENCY;
};

export interface AmplifierMainsDraw {
  /** Potencia activa de entrada por amplificador (W). */
  inputWatts: number;
  /** Fracción de potencia usada (1/8 o 1/3). */
  dutyCycle: number;
  /** Eficiencia usada. */
  efficiency: number;
}

/**
 * Potencia activa de red de UN amplificador: P_in = P_out,nom·d/η + P_idle.
 * @param ratedOutputW potencia nominal de salida total (todos los canales), W
 */
export const amplifierMainsPower = (
  ratedOutputW: number,
  options: { profile?: AmpDutyProfile; topology?: string; idleWatts?: number } = {}
): AmplifierMainsDraw => {
  const dutyCycle = AMP_DUTY_CYCLE[options.profile ?? 'music'];
  const efficiency = amplifierEfficiency(options.topology, dutyCycle);
  const idle = options.idleWatts ?? DEFAULT_AMP_IDLE_WATTS;
  return {
    inputWatts: (ratedOutputW * dutyCycle) / efficiency + idle,
    dutyCycle,
    efficiency
  };
};

// ============================================================================
// PROTECCIONES Y CONDUCTORES (auditoría física 2026-10, hallazgo CRÍTICO)
// ============================================================================
//
// Antes: el cable se elegía SOLO por caída de tensión (125 A sobre 5 m → 6 mm²,
// cuya ampacidad es ~41 A), el PE se calculaba también por caída de tensión y el
// breaker se recortaba en silencio a 250 A (una carga de 641 A/fase recibía un
// breaker de 250 A). Ahora:
//   1. Breaker: I_n = siguiente valor normalizado ≥ 1.25·I_B (regla de carga
//      continua); si no existe valor normalizado se devuelve null + error.
//   2. Conductor: el menor tamaño que cumple A LA VEZ
//        - ampacidad (IEC 60364-5-52 Tabla B.52.4/B.52.5, método C) con
//          corrección por temperatura ambiente (Tabla B.52.14), y la
//          coordinación I_B ≤ I_n ≤ I_z (IEC 60364-4-43 §433.1), y
//        - caída de tensión (IEC 60364-5-52 Anexo G, ec. G.1).
//      Si ningún tamaño ≤ 240 mm² cumple → error explícito (conductores en
//      paralelo / Powerlock), nunca un valor por defecto.
//   3. PE: IEC 60364-5-54 Tabla 54.2 a partir de la sección de fase.

/**
 * Valores normalizados de corriente asignada de interruptores (A).
 * ≤ 125 A: IEC 60898-1 (MCB). > 125 A: calibres habituales de MCCB/ACB
 * (IEC 60947-2), serie R10 de IEC 60059.
 */
export const STANDARD_BREAKER_RATINGS_A = [
  6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125,
  160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600
] as const;

/**
 * Calcula el breaker para una corriente de diseño I_B.
 * NEC 210.20(A)/215.3 e IEC 60364-4-43 §433.1: I_n ≥ 1.25·I_B para cargas continuas.
 * @returns el calibre normalizado, o null si 1.25·I_B supera el mayor calibre
 *          normalizado (NUNCA se recorta en silencio).
 */
export const calculateBreakerSize = (loadCurrent: number): number | null => {
  const requiredRating = loadCurrent * 1.25; // 125 % rule
  const rating = STANDARD_BREAKER_RATINGS_A.find(size => size >= requiredRating);
  return rating ?? null;
};

export type CableInsulation = 'PVC' | 'XLPE';

interface ConductorSpec {
  mm2: number;
  awg: string;      // equivalente comercial aproximado (solo informativo)
  izPVC: number;    // A — IEC 60364-5-52 Tabla B.52.4, método C, 3 conductores cargados, Cu, 70 °C
  izXLPE: number;   // A — IEC 60364-5-52 Tabla B.52.5, método C, 3 conductores cargados, Cu, 90 °C
  r20: number;      // Ω/km — IEC 60228 Tabla 3, clase 5 (flexible), Cu desnudo, 20 °C
}

/**
 * Tabla de conductores de cobre normalizados 1.5…240 mm².
 *
 * Ampacidad I_z (θ_amb = 30 °C):
 *   IEC 60364-5-52:2009, Tabla B.52.4 (PVC, θ_max 70 °C) y Tabla B.52.5
 *   (XLPE/EPR, θ_max 90 °C), columna "método de referencia C" (cable multipolar
 *   sobre superficie — el caso de un cable de gira tendido en el suelo),
 *   tres conductores cargados. Para circuitos monofásicos (2 cargados) la
 *   norma (B.52.2/B.52.3) da ~10 % más: usar la columna de 3 es conservador.
 * Resistencia:
 *   IEC 60228:2004, Tabla 3 (conductores flexibles clase 5, Cu) a 20 °C.
 */
export const CONDUCTOR_TABLE: readonly ConductorSpec[] = [
  { mm2: 1.5, awg: '16',       izPVC: 17.5, izXLPE: 22,  r20: 13.3 },
  { mm2: 2.5, awg: '14',       izPVC: 24,   izXLPE: 30,  r20: 7.98 },
  { mm2: 4,   awg: '12',       izPVC: 32,   izXLPE: 40,  r20: 4.95 },
  { mm2: 6,   awg: '10',       izPVC: 41,   izXLPE: 52,  r20: 3.30 },
  { mm2: 10,  awg: '8',        izPVC: 57,   izXLPE: 71,  r20: 1.91 },
  { mm2: 16,  awg: '6',        izPVC: 76,   izXLPE: 96,  r20: 1.21 },
  { mm2: 25,  awg: '4',        izPVC: 96,   izXLPE: 119, r20: 0.780 },
  { mm2: 35,  awg: '2',        izPVC: 119,  izXLPE: 147, r20: 0.554 },
  { mm2: 50,  awg: '1/0',      izPVC: 144,  izXLPE: 179, r20: 0.386 },
  { mm2: 70,  awg: '2/0',      izPVC: 184,  izXLPE: 229, r20: 0.272 },
  { mm2: 95,  awg: '3/0',      izPVC: 223,  izXLPE: 278, r20: 0.206 },
  { mm2: 120, awg: '4/0',      izPVC: 259,  izXLPE: 322, r20: 0.161 },
  { mm2: 150, awg: '300kcmil', izPVC: 299,  izXLPE: 371, r20: 0.129 },
  { mm2: 185, awg: '350kcmil', izPVC: 341,  izXLPE: 424, r20: 0.106 },
  { mm2: 240, awg: '500kcmil', izPVC: 403,  izXLPE: 500, r20: 0.0801 },
];

/**
 * Factor de corrección por temperatura ambiente, IEC 60364-5-52 Tabla B.52.14:
 *   k_θ = √((θ_max − θ_amb)/(θ_max − 30))  (reproduce la tabla: PVC 40 °C → 0.87,
 *   XLPE 40 °C → 0.91). Se limita a ≤ 1: no se sobre-dimensiona por ambiente frío
 *   (cables al sol / bajo rampas en eventos).
 */
export const ambientTemperatureFactor = (ambientC: number, insulation: CableInsulation = 'PVC'): number => {
  const thetaMax = insulation === 'XLPE' ? 90 : 70;
  if (ambientC >= thetaMax) return 0;
  return Math.min(1, Math.sqrt((thetaMax - ambientC) / (thetaMax - 30)));
};

/**
 * Sección mínima del conductor de protección (PE), IEC 60364-5-54 Tabla 54.2
 * (mismo material que el de fase): S ≤ 16 → S; 16 < S ≤ 35 → 16; S > 35 → S/2,
 * redondeado al siguiente tamaño normalizado.
 */
export const protectiveConductorSize = (phaseMm2: number): number => {
  if (phaseMm2 <= 16) return phaseMm2;
  if (phaseMm2 <= 35) return 16;
  const half = phaseMm2 / 2;
  return CONDUCTOR_TABLE.find(c => c.mm2 >= half)?.mm2 ?? half;
};

// ============================================================================
// ARMÓNICOS TRIPLEN EN EL NEUTRO (auditoría física 2026-10, MED)
// ============================================================================
//
// Antes el neutro era solo la suma vectorial de las fundamentales (≈ 0 A con fases
// equilibradas). Las fuentes conmutadas y los rectificadores con condensador de los
// amplificadores inyectan 3.er armónico. Los triplen (3, 9, 15…) de las tres fases
// están EN FASE y se suman aritméticamente en el neutro: con carga equilibrada,
// I_N = 3·I_3. El feeder de 4/5 conductores lleva entonces cuatro conductores
// cargados y se calienta más.

/**
 * Cota superior del contenido de 3.er armónico (fracción de la corriente de fase
 * RMS) a partir del factor de potencia, con tensión senoidal:
 *   PF = (I_1/I)·cos φ_1 ≤ I_1/I   (IEEE Std 1459-2010, factor de distorsión)
 *   ⇒ I_H/I = √(1 − (I_1/I)²) ≤ √(1 − PF²),  y además I_3 ≤ I_H.
 * Atribuir toda la distorsión al 3.er armónico es CONSERVADOR para el neutro, pero con PF bajo la cota
 * √(1 − PF²) deja de ser alcanzable: en una corriente de tipo rectificador (pulsos estrechos por semiciclo) los armónicos
 * impares tienen amplitudes comparables y los de secuencia cero (3, 9, 15…) son 1 de cada 3, así que I_triplen/I ≤ 1/√3 ≈ 0.577;
 * es el límite práctico conocido «la corriente de neutro no supera √3 × la de fase» (I_N = 3·I_3). Se aplica ese tope
 * (auditoría independiente 29-nov, F5: sin él PF 0.70 daba 71 %, 24–29 % por encima de lo que un modelo de pulsos reproduce).
 * Ejemplos: PF 0.99 → ≤ 14 %; PF 0.95 → ≤ 31 %; PF 0.816 → 57.7 %; PF 0.70 → 57.7 % (tope). Límite de validez: es una cota de
 * diseño, NO una medida; no es una cifra normativa (la Tabla E.52.1 de IEC 60364-5-52 usa el contenido de 3.er armónico que se le dé).
 * Si hay una medida (analizador de red) o el dato del fabricante, úsese en su lugar (`AppState.thirdHarmonicPct`).
 */
export const estimateThirdHarmonicFraction = (powerFactor: number): number => {
  const pf = Math.min(1, Math.max(0, powerFactor));
  return Math.min(Math.sqrt(1 - pf * pf), 1 / Math.sqrt(3));
};

export type HarmonicBand = '0-15' | '15-33' | '33-45' | '>45';

export interface HarmonicCableSizing {
  /** Contenido de 3.er armónico usado (fracción de la corriente de fase). */
  thirdHarmonicFraction: number;
  band: HarmonicBand;
  /** Factor de reducción de la Tabla E.52.1 (aplica a la ampacidad del cable). */
  reductionFactor: number;
  /** Corriente que fija la sección: la de fase o la de neutro. */
  basis: 'phase' | 'neutral';
  /** Corriente de neutro por triplen con carga equilibrada: I_N = 3·h3·I_B (A). */
  neutralCurrentA: number;
  /** Corriente de diseño para elegir la sección: (I_B o I_N) / factor (A). */
  designCurrentA: number;
}

/**
 * Selección de cables de 4 y 5 conductores con armónicos, IEC 60364-5-52:2009
 * Anexo E, Tabla E.52.1 (h3 = 3.er armónico en % de la corriente de fase):
 *   0–15 %  → sección por corriente de FASE, factor 1.0
 *   15–33 % → sección por corriente de FASE, factor 0.86
 *   33–45 % → sección por corriente de NEUTRO (I_N = 3·h3·I_B), factor 0.86
 *   > 45 %  → sección por corriente de NEUTRO, factor 1.0
 * Corriente de diseño = I_base / factor. Con más del 33 % el neutro conduce más
 * que las fases y fija la sección. En un cable multipolar las cuatro secciones son
 * iguales: el neutro queda dimensionado por su propia corriente.
 * Ejemplo del Anexo E (I_B = 39 A): 20 % → 45 A; 40 % → 46.8/0.86 = 54.4 A;
 * 50 % → 58.5 A.
 * Límites: carga trifásica equilibrada (I_N = 3·I_3) y triplen dominado por el 3.º.
 * No aplica a circuitos monofásicos (el neutro lleva la corriente de fase).
 */
export const harmonicCableSizing = (phaseCurrentA: number, thirdHarmonicFraction: number): HarmonicCableSizing => {
  const h3 = Math.max(0, thirdHarmonicFraction);
  const neutralCurrentA = 3 * h3 * phaseCurrentA;
  let band: HarmonicBand;
  let reductionFactor: number;
  let basis: 'phase' | 'neutral';
  if (h3 <= 0.15) { band = '0-15'; reductionFactor = 1.0; basis = 'phase'; }
  else if (h3 <= 0.33) { band = '15-33'; reductionFactor = 0.86; basis = 'phase'; }
  else if (h3 <= 0.45) { band = '33-45'; reductionFactor = 0.86; basis = 'neutral'; }
  else { band = '>45'; reductionFactor = 1.0; basis = 'neutral'; }
  const base = basis === 'phase' ? phaseCurrentA : neutralCurrentA;
  return { thirdHarmonicFraction: h3, band, reductionFactor, basis, neutralCurrentA, designCurrentA: base / reductionFactor };
};

export interface NeutralCurrentResult {
  /** Suma vectorial de las fundamentales de las tres fases (A). */
  fundamentalA: number;
  /** Suma aritmética de los 3.os armónicos de las tres fases (A). */
  triplenA: number;
  /** RMS total del neutro: √(I_N1² + I_N3²) (frecuencias distintas → suma cuadrática). */
  totalA: number;
}

/**
 * Corriente de neutro con desequilibrio y 3.er armónico:
 *   I_1,k = I_k·√(1 − h3²)   (fundamental de cada fase, si toda la distorsión es 3.º)
 *   I_N1 = |I_1,1 + I_1,2·e^{j120°} + I_1,3·e^{j240°}|
 *   I_N3 = h3·(I_1 + I_2 + I_3)   (los triplen están en fase en las tres fases)
 *   I_N = √(I_N1² + I_N3²)
 * Con fases equilibradas, I_N = 3·h3·I (IEC 60364-5-52 Anexo E). Sin armónicos se
 * recupera la suma vectorial de siempre.
 */
export const neutralCurrentWithHarmonics = (
  phaseCurrents: { l1: number; l2: number; l3: number },
  thirdHarmonicFraction: number
): NeutralCurrentResult => {
  const h3 = Math.min(1, Math.max(0, thirdHarmonicFraction));
  const k1 = Math.sqrt(1 - h3 * h3);
  const a = (2 * Math.PI) / 3;
  const i1 = phaseCurrents.l1 * k1, i2 = phaseCurrents.l2 * k1, i3 = phaseCurrents.l3 * k1;
  const x = i1 + i2 * Math.cos(a) + i3 * Math.cos(2 * a);
  const y = i2 * Math.sin(a) + i3 * Math.sin(2 * a);
  const fundamentalA = Math.hypot(x, y);
  const triplenA = h3 * (phaseCurrents.l1 + phaseCurrents.l2 + phaseCurrents.l3);
  return { fundamentalA, triplenA, totalA: Math.hypot(fundamentalA, triplenA) };
};

export interface CableSizingOptions {
  /** I_n del dispositivo de protección aguas arriba: I_z debe ser ≥ I_n (IEC 60364-4-43 §433.1). */
  protectiveDeviceRating?: number | null;
  /**
   * Armónicos en cables de 4/5 conductores (IEC 60364-5-52 Anexo E): la ampacidad
   * efectiva es I_z·factor y debe cubrir max(I_B, I_n, I_N). Sin este campo: factor 1
   * e I_N = 0.
   */
  harmonics?: { reductionFactor: number; neutralCurrentA: number };
  insulation?: CableInsulation;   // por defecto PVC (conservador)
  ambientTempC?: number;          // por defecto 30 °C (referencia de las tablas)
  /** 1 = monofásico (b = 2), 3 = trifásico equilibrado (b = 1), IEC 60364-5-52 Anexo G. */
  phases?: 1 | 3;
  /** cos φ de la carga para el Anexo G; sin dato la norma indica 0.8. */
  powerFactor?: number;
}

export interface CableSizeResult {
  awg: string;
  mm2: string;
  /** Sección elegida en mm², o null si ningún conductor único ≤ 240 mm² cumple. */
  sizeMm2: number | null;
  /** I_z corregida por temperatura (A) del conductor elegido (0 si no hay). */
  ampacityA: number;
  /** Caída de tensión (%) del conductor elegido (Anexo G). */
  voltageDropPct: number;
  /** Criterio que fijó la sección. */
  governedBy: 'ampacity' | 'voltageDrop' | 'none';
  error?: string;
}

/**
 * Caída de tensión relativa, IEC 60364-5-52 Anexo G, ec. G.1:
 *   u = b·(ρ1·L/S·cos φ + λ·L·sin φ)·I_B ;  Δu % = 100·u / U0
 * con b = 2 (monofásico) / 1 (trifásico), ρ1·L/S = 1.25·R20 (ρ en servicio
 * normal = 1.25 × ρ a 20 °C), λ = 0.08 mΩ/m.
 */
const voltageDropPercent = (
  conductor: ConductorSpec, current: number, lengthMeters: number,
  voltage: number, phases: 1 | 3, powerFactor: number
): number => {
  const b = phases === 3 ? 1 : 2;
  const rPerM = 1.25 * conductor.r20 / 1000;  // Ω/m en servicio
  const lambda = 0.08e-3;                      // Ω/m
  const cosPhi = Math.min(1, Math.max(0, powerFactor));
  const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
  const u = b * (rPerM * lengthMeters * cosPhi + lambda * lengthMeters * sinPhi) * current;
  return (100 * u) / voltage;
};

/**
 * Dimensiona un conductor de cobre por AMPACIDAD y por CAÍDA DE TENSIÓN.
 *
 * @param current        Corriente de diseño I_B (A)
 * @param lengthMeters   Longitud del circuito (un sentido, m)
 * @param maxVoltageDrop Caída máxima admisible (%)
 * @param voltage        U0 (tensión fase-neutro, V)
 */
export const calculateCableSize = (
  current: number,
  lengthMeters: number,
  maxVoltageDrop: number = 3.0,
  voltage: number = 230,
  options: CableSizingOptions = {}
): CableSizeResult => {
  const insulation = options.insulation ?? 'PVC';
  const kTheta = ambientTemperatureFactor(options.ambientTempC ?? 30, insulation);
  const phases = options.phases ?? 1;
  const pf = options.powerFactor ?? 0.8;
  // Corriente que debe soportar el conductor: max(I_B, I_n) (IEC 60364-4-43 §433.1)
  // y, con armónicos, también la del neutro, todo dividido por el factor de la
  // Tabla E.52.1 (IEC 60364-5-52 Anexo E).
  const kH = options.harmonics?.reductionFactor ?? 1;
  const requiredIz = Math.max(current, options.protectiveDeviceRating ?? 0, options.harmonics?.neutralCurrentA ?? 0) / kH;

  let ampacityOk: ConductorSpec | undefined;
  for (const conductor of CONDUCTOR_TABLE) {
    const iz = (insulation === 'XLPE' ? conductor.izXLPE : conductor.izPVC) * kTheta;
    if (iz < requiredIz) continue;
    if (!ampacityOk) ampacityOk = conductor;
    const dU = voltageDropPercent(conductor, current, lengthMeters, voltage, phases, pf);
    if (dU <= maxVoltageDrop) {
      return {
        awg: conductor.awg,
        mm2: String(conductor.mm2),
        sizeMm2: conductor.mm2,
        ampacityA: parseFloat(iz.toFixed(1)),
        voltageDropPct: parseFloat(dU.toFixed(2)),
        governedBy: conductor === ampacityOk ? 'ampacity' : 'voltageDrop'
      };
    }
  }

  const largest = CONDUCTOR_TABLE[CONDUCTOR_TABLE.length - 1];
  const reason = ampacityOk
    ? `la caída de tensión supera ${maxVoltageDrop}% incluso con ${largest.mm2} mm² en ${lengthMeters} m`
    : `se requiere I_z ≥ ${requiredIz.toFixed(0)} A y el mayor conductor normalizado (${largest.mm2} mm², ${insulation}) admite ${((insulation === 'XLPE' ? largest.izXLPE : largest.izPVC) * kTheta).toFixed(0)} A`;
  return {
    awg: `>${largest.awg}`,
    mm2: `>${largest.mm2}`,
    sizeMm2: null,
    ampacityA: 0,
    voltageDropPct: NaN,
    governedBy: 'none',
    error: `Sin conductor único válido: ${reason}. Usar conductores en paralelo (IEC 60364-5-52 §523.7, con factor de agrupamiento Tabla B.52.17) o distribución con conectores de alta corriente.`
  };
};

/**
 * Generate professional electrical distribution plan
 */
export const generateElectricalDistribution = (
  state: AppState,
  patchList: PatchLine[],
  totalAmplifiers: number,
  /** Potencia ACTIVA de red por amplificador (W), p. ej. de amplifierMainsPower(). */
  avgWattsPerAmp: number,
  phaseLoads: { l1: number; l2: number; l3: number },
  powerFactor: number,
  inrushMultiplier: number,
  /** 3.er armónico (fracción de la corriente de fase). Por defecto, cota por PF (estimateThirdHarmonicFraction). */
  thirdHarmonicFraction?: number
): ElectricalDistribution => {
  const voltage = state.powerVoltage || 230;
  const pf = powerFactor;
  const totalCurrent = (totalAmplifiers * avgWattsPerAmp) / (voltage * pf);

  // F3.1: el breaker principal y el feeder se dimensionan por la corriente
  // POR FASE, no por la corriente total monofásica-equivalente. En trifásico
  // la carga se reparte en 3 fases (index.ts ya calcula currentL1/L2/L3).
  // Antes se dimensionaba con totalCurrent → breaker ~3× sobredimensionado.
  const perPhaseCurrent = state.powerPhase === 'three'
    ? Math.max(phaseLoads.l1, phaseLoads.l2, phaseLoads.l3)
    : totalCurrent;

  // Inrush por fase (coherente con el dimensionamiento por fase)
  const inrushAmps = perPhaseCurrent * inrushMultiplier;

  // Errores de dimensionamiento: se informan SIEMPRE, nunca se recortan valores.
  const errors: string[] = [];

  // Temperatura ambiente para la corrección de ampacidad (Tabla B.52.14):
  // la peor entre la de montaje y la de show.
  const ambientTempC = Math.max(state.temperature ?? 30, state.showtimeTemperature ?? 30);
  const cableLabel = (c: CableSizeResult) =>
    c.sizeMm2 === null ? 'N/D (>240mm², ver errores)' : `${/kcmil$/i.test(c.awg) ? c.awg : `${c.awg}AWG`} (${c.mm2}mm²)`;

  // Main breaker sizing (por fase)
  const mainBreakerRating = calculateBreakerSize(perPhaseCurrent);
  if (mainBreakerRating === null) {
    errors.push(
      `Breaker principal: 1.25 × ${perPhaseCurrent.toFixed(0)} A = ${(perPhaseCurrent * 1.25).toFixed(0)} A supera el mayor calibre normalizado (${STANDARD_BREAKER_RATINGS_A[STANDARD_BREAKER_RATINGS_A.length - 1]} A). Dividir la carga en varias acometidas.`
    );
  }
  const busbarRating = mainBreakerRating === null ? null : Math.ceil(mainBreakerRating * 1.25); // 125% of breaker

  // Group patchList by zone
  const zoneGroups = new Map<string, PatchLine[]>();
  patchList.forEach(patch => {
    if (!zoneGroups.has(patch.zone)) {
      zoneGroups.set(patch.zone, []);
    }
    zoneGroups.get(patch.zone)!.push(patch);
  });

  // Generate breaker specs per zone
  const breakers: BreakerSpec[] = [];
  let phaseRotation = 0; // For balancing

  zoneGroups.forEach((patches, zoneName) => {
    // Estimate current per zone
    // Consumo de red por canal = consumo del amplificador / 4 canales (el patch
    // asigna 4 canales A–D por amplificador). Antes era un 875 W fijo
    // (3500 W / 4), independiente del modelo y del perfil de carga.
    const channelsInZone = patches.length;
    const wattsPerChannel = avgWattsPerAmp / 4;
    const zoneWatts = channelsInZone * wattsPerChannel;
    const zoneCurrent = zoneWatts / (voltage * pf);

    const breakerRating = calculateBreakerSize(zoneCurrent);
    const utilization = breakerRating === null ? NaN : (zoneCurrent / breakerRating) * 100;
    if (breakerRating === null) {
      errors.push(`Zona "${zoneName}": ${zoneCurrent.toFixed(0)} A no admite un breaker normalizado.`);
    }

    // Determine phase assignment (rotate for balance)
    const phases: ('L1' | 'L2' | 'L3')[] = ['L1', 'L2', 'L3'];
    const assignedPhase = phases[phaseRotation % 3];
    phaseRotation++;

    // Cable sizing (assume 30m average run): circuito monofásico desde el distro,
    // I_z ≥ I_n del breaker que lo protege y ΔU ≤ 3 %.
    const cableLength = 30;
    const cableSize = calculateCableSize(zoneCurrent, cableLength, 3.0, voltage, {
      protectiveDeviceRating: breakerRating, ambientTempC, phases: 1, powerFactor: pf
    });
    if (cableSize.error) errors.push(`Zona "${zoneName}": ${cableSize.error}`);

    // Determine protection type
    let protectionType: 'MCB' | 'RCD+MCB' | 'RCBO' = 'MCB';
    if (zoneName.toLowerCase().includes('monitor') || zoneName.toLowerCase().includes('foh')) {
      protectionType = 'RCD+MCB'; // Personnel protection for accessible equipment
    }

    breakers.push({
      id: `BRK-${breakers.length + 1}`,
      zone: zoneName,
      rating: breakerRating,
      type: '2P', // 2-pole for single phase from 3-phase
      curve: 'C', // Type C for motor/amp loads
      devices: patches.map(p => p.device),
      estimatedCurrent: parseFloat(zoneCurrent.toFixed(1)),
      utilization: parseFloat(utilization.toFixed(1)),
      cableSize: cableLabel(cableSize),
      protectionType,
      phase: assignedPhase
    });
  });

  // FOH/Console breaker (if not already in zones)
  const hasFOHBreaker = breakers.some(b => b.zone.toLowerCase().includes('foh'));
  if (!hasFOHBreaker) {
    const fohCurrent = 10; // Conservative estimate for console + DSP + network
    const fohBreaker = calculateBreakerSize(fohCurrent);
    const fohCable = calculateCableSize(fohCurrent, 50, 3.0, voltage, {
      protectiveDeviceRating: fohBreaker, ambientTempC, phases: 1, powerFactor: 0.95
    });
    if (fohCable.error) errors.push(`FOH: ${fohCable.error}`);

    breakers.push({
      id: `BRK-FOH`,
      zone: 'FOH Console & DSP',
      rating: fohBreaker,
      type: '2P',
      curve: 'B', // Type B for electronic loads
      devices: [`${state.fohConfig.consoleModel}`, `${state.fohConfig.driveProcessor}`, 'Network Switch'],
      estimatedCurrent: fohCurrent,
      utilization: fohBreaker === null ? NaN : (fohCurrent / fohBreaker) * 100,
      cableSize: cableLabel(fohCable),
      protectionType: 'RCBO', // Combined RCD+MCB for personnel safety
      phase: 'L1'
    });
  }

  // Main feeder cable (por conductor de fase): I_z ≥ I_n del breaker principal
  // (IEC 60364-4-43 §433.1) y ΔU ≤ 2 % (Anexo G; b = 1 en trifásico equilibrado).
  const mainCableLength = 10; // Typically short from generator to distro
  // Armónicos en el feeder trifásico de 4/5 conductores (IEC 60364-5-52 Anexo E,
  // Tabla E.52.1). En monofásico el neutro lleva la corriente de fase y no aplica.
  const h3 = thirdHarmonicFraction ?? estimateThirdHarmonicFraction(pf);
  const harmonic = state.powerPhase === 'three' ? harmonicCableSizing(perPhaseCurrent, h3) : null;
  const mainCable = calculateCableSize(perPhaseCurrent, mainCableLength, 2.0, voltage, {
    protectiveDeviceRating: mainBreakerRating,
    ambientTempC,
    phases: state.powerPhase === 'three' ? 3 : 1,
    powerFactor: pf,
    harmonics: harmonic ? { reductionFactor: harmonic.reductionFactor, neutralCurrentA: harmonic.neutralCurrentA } : undefined
  });
  if (mainCable.error) errors.push(`Feeder principal: ${mainCable.error}`);

  // Sub-feeders per zone
  const subFeeders = breakers.map(b => ({
    zone: b.zone,
    size: b.cableSize,
    length: 30 // Average estimate
  }));

  // Earthing system (depends on region)
  const earthingSystem = state.venueType === 'outdoor' ? 'TT' : 'TN-S';
  const earthStakeRequired = earthingSystem === 'TT';
  // PE del feeder principal: IEC 60364-5-54 Tabla 54.2 a partir de la sección
  // de fase (antes se dimensionaba por caída de tensión con I/2 — sin base normativa).
  const earthCableSizeMm2 = mainCable.sizeMm2 === null ? null : protectiveConductorSize(mainCable.sizeMm2);

  // Arranque frente al breaker principal (IEC 60898-1, Tabla 7). Antes había un veredicto «generador» que comparaba el pico con 3 × la
  // corriente de fase —un criterio sin fuente que daba «CRÍTICO» con cualquier multiplicador > 3, es decir, casi siempre—. La capacidad de
  // un generador ante un arranque depende de su reactancia subtransitoria y de su regulador (ISO 8528), datos que la app no tiene: lo
  // honesto es avisar del arranque escalonado y no emitir un veredicto sobre el generador.
  const peakOverBreaker = mainBreakerRating === null ? null : inrushAmps / mainBreakerRating;

  return {
    errors,
    loadKVA: parseFloat(((totalAmplifiers * avgWattsPerAmp) / pf / 1000).toFixed(2)),
    mainBreaker: {
      rating: mainBreakerRating,
      type: state.powerPhase === 'three' ? '4P' : '3P', // Changed from 2P to 3P for single phase distribution
      busbarRating
    },
    breakers,
    inrushCurrent: {
      peak: parseFloat(inrushAmps.toFixed(1)),
      duration: 30, // ms
      peakOverBreaker: peakOverBreaker === null ? null : parseFloat(peakOverBreaker.toFixed(2)),
      breakerAdvice: inrushBreakerAdvice(peakOverBreaker)
    },
    protections: {
      hasRCD: breakers.some(b => b.protectionType.includes('RCD')),
      hasSurgeProtection: true, // Recommended for all PA systems
      hasIsolation: true // Main isolator required
    },
    cableSpecs: {
      mainFeeder: {
        size: cableLabel(mainCable),
        sizeMm2: mainCable.sizeMm2,
        ampacityA: mainCable.ampacityA,
        voltageDropPct: mainCable.voltageDropPct,
        length: mainCableLength,
        type: state.powerPhase === 'three' ? '4-Core (L1+L2+L3+N+PE)' : '3-Core (L+N+PE)',
        // Neutro: misma sección que las fases en cable multipolar; con h3 > 33 % la
        // sección ya está fijada por la corriente de neutro (Anexo E).
        neutralSizeMm2: mainCable.sizeMm2,
        harmonics: harmonic ?? undefined
      },
      subFeeders
    },
    earthing: {
      system: earthingSystem,
      earthStakeRequired,
      earthCableSize: earthCableSizeMm2 === null ? 'N/D (ver errores)' : `${earthCableSizeMm2}mm²`,
      earthCableSizeMm2
    }
  };
};