import { AppState, RiggingVectorResult, SpeakerModel } from '../../types';
import { computeLineArrayChain } from './arrayGeometry';
import { RIGGING_CRITICAL_PCT, RIGGING_WARN_PCT } from '../../shared/schema/limits';

/**
 * Límites OPERATIVOS de viento para un PA colgado al aire libre (manual de LiveSync Pro, §5.2): por encima del primero
 * se avisa de peligro estructural; por encima del segundo hay que bajar el PA ("DETENER SHOW"). Son umbrales de
 * operación, distintos de la capacidad estructural por punto (que se calcula con EN 1991-1-4); el estado de rigging
 * los incorpora para no contradecir los avisos. Los límites reales los fija el fabricante y el rigger responsable.
 */
export const WIND_UNSAFE_MS = 10;
export const WIND_STOP_SHOW_MS = 15;

// --- PROFESSIONAL RIGGING MATERIAL DATABASE ---
// Based on industry standards: BGV-C1 (German), EN 13157 (European), ASME B30.22 (American)
// All values in kg. WLL = Working Load Limit (rated capacity with safety factor)

export interface RiggingComponent {
  name: string;
  type: 'sling' | 'chain' | 'shackle' | 'truss' | 'wire_rope';
  material: string;
  size: string;
  breakingStrength: number; // kg (MBS - Minimum Breaking Strength)
  safetyFactor: number; // Industry standard (typically 5:1 to 7:1)
  wll: number; // kg (Working Load Limit = MBS / SF)
  standard: string; // Certification standard
}

export const RIGGING_MATERIALS: RiggingComponent[] = [
  // --- SYNTHETIC SLINGS (Most common for audio rigging) ---
  {
    name: 'Polyester Round Sling 1T',
    type: 'sling',
    material: 'Polyester',
    size: '25mm',
    breakingStrength: 7000,
    safetyFactor: 7,
    wll: 1000,
    standard: 'EN 1492-2'
  },
  {
    name: 'Polyester Round Sling 2T',
    type: 'sling',
    material: 'Polyester',
    size: '50mm',
    breakingStrength: 14000,
    safetyFactor: 7,
    wll: 2000,
    standard: 'EN 1492-2'
  },
  {
    name: 'Polyester Round Sling 4T',
    type: 'sling',
    material: 'Polyester',
    size: '75mm',
    breakingStrength: 28000,
    safetyFactor: 7,
    wll: 4000,
    standard: 'EN 1492-2'
  },
  {
    name: 'Dyneema Sling 6T (High Performance)',
    type: 'sling',
    material: 'Dyneema/HMPE',
    size: '50mm',
    breakingStrength: 42000,
    safetyFactor: 7,
    wll: 6000,
    standard: 'EN 1492-2'
  },
  {
    name: 'Polyester Round Sling 8T',
    type: 'sling',
    material: 'Polyester',
    size: '100mm',
    breakingStrength: 56000,
    safetyFactor: 7,
    wll: 8000,
    standard: 'EN 1492-2'
  },
  {
    name: 'Dyneema Sling 10T (Heavy Duty)',
    type: 'sling',
    material: 'Dyneema/HMPE',
    size: '75mm',
    breakingStrength: 70000,
    safetyFactor: 7,
    wll: 10000,
    standard: 'EN 1492-2'
  },

  // --- STEEL WIRE ROPE ---
  {
    name: 'Steel Wire Rope 8mm',
    type: 'wire_rope',
    material: 'Steel 6x19',
    size: '8mm',
    breakingStrength: 3200,
    safetyFactor: 5,
    wll: 640,
    standard: 'EN 12385'
  },
  {
    name: 'Steel Wire Rope 12mm',
    type: 'wire_rope',
    material: 'Steel 6x19',
    size: '12mm',
    breakingStrength: 7200,
    safetyFactor: 5,
    wll: 1440,
    standard: 'EN 12385'
  },

  // --- SHACKLES ---
  {
    name: 'Shackle Bow M10',
    type: 'shackle',
    material: 'Galvanized Steel',
    size: 'M10',
    breakingStrength: 6000,
    safetyFactor: 6,
    wll: 1000,
    standard: 'EN 13889'
  },
  {
    name: 'Shackle Bow M16',
    type: 'shackle',
    material: 'Galvanized Steel',
    size: 'M16',
    breakingStrength: 19500,
    safetyFactor: 6,
    wll: 3250,
    standard: 'EN 13889'
  },
  {
    name: 'Shackle Bow M20',
    type: 'shackle',
    material: 'Galvanized Steel',
    size: 'M20',
    breakingStrength: 28500,
    safetyFactor: 6,
    wll: 4750,
    standard: 'EN 13889'
  },

  // --- ALUMINUM TRUSS ---
  {
    name: 'Global Truss F34 (4-point)',
    type: 'truss',
    material: 'Aluminum 6082-T6',
    size: '290mm x 290mm',
    breakingStrength: 2000,
    safetyFactor: 5,
    wll: 400,
    standard: 'TÜV Certified'
  },
  {
    name: 'Prolyte H30V (3-point)',
    type: 'truss',
    material: 'Aluminum 6082-T6',
    size: '290mm triangle',
    breakingStrength: 1500,
    safetyFactor: 5,
    wll: 300,
    standard: 'TÜV Certified'
  },

  // --- CHAIN ---
  {
    name: 'Chain Hoist 500kg',
    type: 'chain',
    material: 'Alloy Steel Grade 80',
    size: '6mm',
    breakingStrength: 2500,
    safetyFactor: 5,
    wll: 500,
    standard: 'BGV-C1 / EN 818'
  },
  {
    name: 'Chain Hoist 1000kg',
    type: 'chain',
    material: 'Alloy Steel Grade 80',
    size: '8mm',
    breakingStrength: 5000,
    safetyFactor: 5,
    wll: 1000,
    standard: 'BGV-C1 / EN 818'
  },
  {
    name: 'Chain Hoist 2000kg',
    type: 'chain',
    material: 'Alloy Steel Grade 80',
    size: '10mm',
    breakingStrength: 10000,
    safetyFactor: 5,
    wll: 2000,
    standard: 'BGV-C1 / EN 818'
  }
];

// Helper function to get appropriate rigging component based on load
export const selectRiggingComponent = (
  requiredWLL: number,
  preferredType: 'sling' | 'chain' | 'shackle' | 'truss' | 'wire_rope' = 'sling'
): RiggingComponent | undefined => {
  // Filter by type and find smallest component that meets or exceeds required WLL
  const suitable = RIGGING_MATERIALS
    .filter(comp => comp.type === preferredType && comp.wll >= requiredWLL)
    .sort((a, b) => a.wll - b.wll);

  return suitable[0]; // Return smallest suitable component
};

// ============================================================================
// VIENTO SOBRE EL ARRAY Y ESTÁTICA DEL BRIDLE (auditoría física 2026-10, HIGH)
// ============================================================================
//
// Antes: área de viento fija de 0.15 m² por caja (index.ts), q = 0.613·v² con
// c_f = 1.4 sin fuente, y el viento se sumaba a la tensión de la pata en
// cuadratura (√(T_g² + (F/2)²)). 12 × K2 a 15 m/s: 35 kg de viento y 580 kg por
// pata, cuando la estática plana del bridle da bastante más. El `safetyFactor`
// del bridle no se usaba.

/** Aceleración normal de la gravedad g_n = 9.80665 m/s² (ISO 80000-3). Convierte N → kg-fuerza. */
export const STANDARD_GRAVITY = 9.80665;

/**
 * Densidad del aire para cargas de viento: 1.25 kg/m³, valor recomendado por
 * EN 1991-1-4:2005 §4.5(1), Nota 2. Es conservador frente a la densidad real a
 * 20 °C y nivel del mar (1.204 kg/m³, −3.7 %).
 */
export const EN1991_AIR_DENSITY_KG_M3 = 1.25;

/**
 * Coeficiente de fuerza por defecto c_f = 1.80. Fuente: EN 1991-1-4:2005 §7.4.3,
 * ec. (7.7), carteles separados del suelo una altura z_g > h/4. Un array volado es
 * un cuerpo de cara plana, elevado, con la cara frontal normal al viento, y se
 * trata como ese caso normativo.
 *
 * Alternativa más fina, no implementada: EN 1991-1-4 §7.6, ec. (7.9),
 * c_f = c_f,0 · ψ_r · ψ_λ para prismas rectangulares de aristas vivas.
 * Fig. 7.23 da c_f,0 = 2.1 para d/b = 1; ψ_λ < 1 por la esbeltez finita del array
 * (Fig. 7.36). Pendiente: leer las Fig. 7.23 y 7.36 en el original para el d/b
 * real de cada caja (0.3–0.6) y la esbeltez del array. Hasta entonces se usa el
 * valor único y normativo de 1.80. La auditoría usó c_f = 1.4, valor heredado sin
 * fuente: da un 22 % menos de fuerza.
 */
export const DEFAULT_ARRAY_FORCE_COEFFICIENT = 1.8;

export interface WindForceOptions {
    /** Coeficiente de fuerza c_f (adimensional). Por defecto 1.80 (EN 1991-1-4 ec. 7.7). */
    forceCoefficient?: number;
    /** Densidad del aire ρ (kg/m³). Por defecto 1.25 (EN 1991-1-4 §4.5). */
    airDensity?: number;
}

export interface WindForceResult {
    /** q = ½·ρ·v² (Pa) */
    pressurePa: number;
    forceN: number;
    /** Fuerza expresada en kg-fuerza (F / g_n) para compararla con los pesos. */
    forceKg: number;
    forceCoefficient: number;
    airDensity: number;
    areaM2: number;
}

/**
 * Fuerza de viento sobre un cuerpo: F_w = c_s·c_d · c_f · q · A_ref.
 * Fuentes: EN 1991-1-4:2005 ec. (5.3), con q = ½·ρ·v² (ec. 4.10).
 * c_s·c_d = 1: el array es pequeño y rígido frente a la escala de las ráfagas
 * (§6.2(1)a admite 1 para construcciones de menos de 15 m).
 *
 * Unidades: v en m/s, A en m², ρ en kg/m³ → q en Pa y F en N.
 * Límites de validez:
 *  - `v` debe ser la velocidad de RÁFAGA de diseño a la altura del array. Si se
 *    introduce la media de 10 min a 10 m, la presión pico q_p = [1 + 7·I_v]·q_m
 *    (ec. 4.8) es del orden de 1.7–2.4 veces mayor y este cálculo la subestima.
 *    «Detectar Clima» importa la ráfaga máxima de la última hora a 10 m
 *    (`wind_gusts_10m`, lib/weather.ts), no la media; sigue siendo a 10 m.
 *  - Viento normal a la cara frontal: es el caso más desfavorable porque la cara
 *    frontal es la mayor área proyectada. Se ignora la reducción por la curvatura
 *    del array (es conservador) y la superficie del bumper y del cableado.
 */
export const calculateWindForce = (
    windSpeedMs: number,
    areaM2: number,
    opts: WindForceOptions = {}
): WindForceResult => {
    const forceCoefficient = opts.forceCoefficient ?? DEFAULT_ARRAY_FORCE_COEFFICIENT;
    const airDensity = opts.airDensity ?? EN1991_AIR_DENSITY_KG_M3;
    const v = Math.max(0, windSpeedMs || 0);
    const A = Math.max(0, areaM2 || 0);
    const pressurePa = 0.5 * airDensity * v * v;
    const forceN = forceCoefficient * pressurePa * A;
    return { pressurePa, forceN, forceKg: forceN / STANDARD_GRAVITY, forceCoefficient, airDensity, areaM2: A };
};

/**
 * Área frontal de respaldo POR CAJA (m²) cuando el modelo no tiene dimensiones
 * publicadas en el catálogo. Son estimaciones conservadoras, siempre por encima de
 * la mayor cara documentada del mismo tipo:
 *  - line_array_large: 0.60 ≥ K1, 1.342 × 0.438 = 0.588 m² (la mayor del catálogo).
 *  - line_array_medium / compact: 0.40 ≥ K3, 0.950 × 0.357 = 0.339 m².
 *  - point_source_single: 0.50 y subwoofer: 0.80. No hay datos de fabricante en el
 *    catálogo para estos tipos; son estimaciones holgadas.
 * Usar el respaldo siempre genera un aviso. Nunca se usa en silencio.
 */
export const FALLBACK_FRONT_AREA_M2: Record<SpeakerModel['type'], number> = {
    line_array_large: 0.60,
    line_array_medium: 0.40,
    line_array_compact: 0.40,
    point_source_single: 0.50,
    subwoofer: 0.80
};

export interface FrontAreaResult {
    /** Área frontal de una caja (m²). */
    areaM2: number;
    source: 'datasheet' | 'fallback';
    /** Explicación legible (fuente de la hoja técnica o motivo del respaldo). */
    note: string;
}

/**
 * Área frontal de viento de UNA caja: A = ancho × alto de la cara frontal (hoja
 * técnica del fabricante; `SpeakerModel.dimensionsMm`). Si faltan las
 * dimensiones, se usa el respaldo conservador del tipo (FALLBACK_FRONT_AREA_M2).
 * Si el modelo no se resolvió, se usa el de line array grande.
 */
export const speakerFrontAreaM2 = (model: SpeakerModel | null | undefined): FrontAreaResult => {
    const dims = model?.dimensionsMm;
    if (dims && dims.width > 0 && dims.heightFront > 0) {
        const areaM2 = (dims.width / 1000) * (dims.heightFront / 1000);
        return { areaM2, source: 'datasheet', note: dims.source };
    }
    const type = model?.type ?? 'line_array_large';
    const areaM2 = FALLBACK_FRONT_AREA_M2[type];
    const who = model ? `"${model.name}"` : 'el modelo (no resuelto)';
    return {
        areaM2,
        source: 'fallback',
        note: `Sin dimensiones de fabricante para ${who}: se usa ${areaM2.toFixed(2)} m²/caja (estimación conservadora para ${type})`
    };
};

/**
 * Bridle de dos patas con carga de viento EN EL PLANO del bridle.
 *
 * Estática plana del nudo (apex). Datos: carga vertical W (peso × factor dinámico)
 * y horizontal H (viento); patas a θ de la vertical. Equilibrio:
 *   (T₁ + T₂)·cos θ = W,   (T₁ − T₂)·sin θ = H
 *   → T₁ = W/(2·cos θ) + H/(2·sin θ)   (pata de barlovento)
 *     T₂ = W/(2·cos θ) − H/(2·sin θ)   (pata de sotavento; ≤ 0 → pata floja)
 * Referencia: equilibrio de fuerzas concurrentes en el plano (p. ej. Beer &
 * Johnston, Vector Mechanics for Engineers: Statics, cap. 2). El array cuelga de
 * la cadena y oscila hasta que esta se alinea con la resultante (W, H). Esa
 * resultante es la que llega al nudo.
 *
 * Antes la tensión era √(T_g² + (H/2)²): no es la estática del nudo y queda del
 * lado inseguro (p. ej. 1000 kg, θ = 30°, H = 111 kg: 580 kg frente a 688 kg).
 * El viento normal al plano del bridle da √(W² + H²)/(2·cos θ), siempre menor que
 * T₁: se informa T₁, que es el caso más desfavorable.
 *
 * Factor de seguridad (`bridle.safetyFactor`, 5/7/10): cada pata debe tener una
 * carga de rotura mínima MBS ≥ T₁ × SF. Además se mantiene el margen de trabajo de
 * WLL ≥ T₁/0.8 (la eslinga trabaja a ≤ 80 % de su WLL). Si ningún componente
 * cumple las dos condiciones, el estado es crítico.
 *
 * Unidades: pesos y tensiones en kg-fuerza, viento en m/s, área en m².
 * Límites: dos patas simétricas, nudo puntual y barras rígidas; la oscilación
 * dinámica por ráfagas no se modela. El centro de gravedad del array, el reparto
 * entre motores delantero y trasero y la carga por eslabón están en
 * calculateArrayMechanics (abajo, ronda 5B).
 */
export const calculateRiggingVectors = (
    weightKg: number,
    bridle: AppState['bridleConfig'],
    windSpeedMs: number = 0,
    areaM2: number = 0, // Área frontal de viento del array (m²): N × ancho × alto frontal
    windOpts: WindForceOptions = {}
): RiggingVectorResult | undefined => {
    if (!bridle || !bridle.enabled) return undefined;

    const { beamSpan, legLength, safetyFactor, dynamicFactor } = bridle;

    const halfSpan = beamSpan / 2;

    if (legLength <= halfSpan) {
        return {
            bridleAngle: 180,
            legTension: Infinity,
            verticalLoad: weightKg,
            horizontalLoad: Infinity,
            apexHeight: 0,
            safetyStatus: 'critical',
            alerts: ["GEOMETRÍA IMPOSIBLE: La eslinga es más corta que la mitad del span."],
            windLoadKg: 0,
            dynamicTotalLoad: 0
        };
    }

    const height = Math.sqrt(Math.pow(legLength, 2) - Math.pow(halfSpan, 2));
    const cosTheta = height / legLength;
    const sinTheta = halfSpan / legLength;
    const thetaDeg = (Math.acos(cosTheta) * 180) / Math.PI;
    const apexAngle = thetaDeg * 2;

    // Viento: EN 1991-1-4 ec. (5.3), F = c_f · q · A_ref, con q = ½ρv².
    const wind = calculateWindForce(windSpeedMs, areaM2, windOpts);
    const windForceKg = wind.forceKg;

    // Carga vertical: gravedad × factor dinámico (izado o arranque del motor).
    const verticalForce = weightKg * (dynamicFactor || 1);

    // Resultante en el nudo (la cadena se alinea con ella)
    const totalLoad = Math.hypot(verticalForce, windForceKg);

    const alerts: string[] = [];
    let status: 'safe' | 'warning' | 'critical' = 'safe';

    // Estática plana del nudo: T₁ = W/(2cosθ) + H/(2sinθ), T₂ = W/(2cosθ) − H/(2sinθ)
    let legTension: number;
    let leewardLegTension: number;
    if (sinTheta < 1e-6) {
        // Patas verticales: el bridle no resiste el empuje horizontal; el conjunto
        // se inclina hasta alinearse con la resultante y cada pata lleva la mitad.
        legTension = totalLoad / 2;
        leewardLegTension = totalLoad / 2;
    } else {
        const gravityPart = verticalForce / (2 * cosTheta);
        const windPart = windForceKg / (2 * sinTheta);
        legTension = gravityPart + windPart;
        leewardLegTension = gravityPart - windPart;
        if (leewardLegTension < 0) {
            // La pata de sotavento queda floja: el bridle deja de ser un triángulo
            // estable y la pata de barlovento acaba llevando toda la resultante.
            legTension = Math.max(legTension, totalLoad);
            status = 'critical';
            alerts.push(`PATA FLOJA: con ${Math.ceil(windForceKg)} kg de viento la pata de sotavento pierde tensión (${leewardLegTension.toFixed(0)} kg). Bridle inestable: bajar el array o cerrar el ángulo.`);
        }
    }

    const horizontalLoad = legTension * sinTheta;

    if (apexAngle > 120) {
        status = 'critical';
        alerts.push(`ÁNGULO CRÍTICO: ${apexAngle.toFixed(1)}° (>120°). Bridle ineficiente.`);
    } else if (apexAngle > 90) {
        if (status !== 'critical') status = 'warning';
        alerts.push(`ÁNGULO ABIERTO: ${apexAngle.toFixed(1)}°.`);
    }

    // Factor de seguridad del bridle: MBS ≥ T × SF. El margen de trabajo usa los MISMOS umbrales que la capacidad por punto
    // (shared/schema/limits.ts, H-05): se recomienda la eslinga más pequeña que quede en el verde (WLL ≥ T/0.60); si ninguna
    // llega, la más pequeña dentro del límite crítico (WLL ≥ T/0.80) con aviso de «ALTA CARGA». Antes: 0.8 y 80 fijos en este
    // archivo, de modo que el aviso `utilization > 80` era inalcanzable (la eslinga elegida ya cumplía ≤ 80 %).
    const sf = safetyFactor || 5;
    const requiredBreakingStrength = legTension * sf;
    const strongEnough = RIGGING_MATERIALS
        .filter(c => c.type === 'sling' && c.breakingStrength >= requiredBreakingStrength)
        .sort((a, b) => a.wll - b.wll);
    const usePct = (c: RiggingComponent) => (legTension / c.wll) * 100;
    const recommendedComponent = strongEnough.find(c => usePct(c) <= RIGGING_WARN_PCT)
        ?? strongEnough.find(c => usePct(c) <= RIGGING_CRITICAL_PCT);

    if (!recommendedComponent) {
        status = 'critical';
        const maxWll = Math.max(...RIGGING_MATERIALS.filter(c => c.type === 'sling').map(c => c.wll));
        alerts.push(`SOBRECARGA COMPONENTE: ${Math.ceil(legTension)}kg por pata con factor de seguridad ${sf}:1 exige MBS ≥ ${Math.ceil(requiredBreakingStrength)} kg y un uso ≤ ${RIGGING_CRITICAL_PCT} % del WLL; ninguna eslinga disponible cumple (máx ${maxWll}kg WLL).`);
        alerts.push(`RECOMENDACIÓN: Usar múltiples puntos de rigging o reducir peso del array.`);
    } else {
        const utilization = usePct(recommendedComponent);
        // No degradar un 'critical' ya establecido (p.ej. por ángulo de bridle)
        if (utilization > RIGGING_WARN_PCT && status !== 'critical') {
            status = 'warning';
            alerts.push(`ALTA CARGA: ${utilization.toFixed(0)}% WLL en ${recommendedComponent.name} (${recommendedComponent.wll}kg rated); no hay una eslinga disponible con un uso ≤ ${RIGGING_WARN_PCT} %.`);
        }
        // Don't push an "OK" message for safe loads to keep alerts array clean
    }

    if (windForceKg > weightKg * 0.2) {
        alerts.push(`VIENTO PELIGROSO: Carga lateral de ${Math.ceil(windForceKg)}kg.`);
    }

    return {
        bridleAngle: parseFloat(apexAngle.toFixed(1)),
        legTension: parseFloat(legTension.toFixed(1)),
        verticalLoad: parseFloat(verticalForce.toFixed(1)),
        horizontalLoad: parseFloat(horizontalLoad.toFixed(1)),
        apexHeight: parseFloat(height.toFixed(2)),
        safetyStatus: status,
        alerts,
        windLoadKg: parseFloat(windForceKg.toFixed(1)),
        dynamicTotalLoad: parseFloat(totalLoad.toFixed(1)),
        leewardLegTension: parseFloat(leewardLegTension.toFixed(1)),
        windPressurePa: parseFloat(wind.pressurePa.toFixed(2)),
        windForceCoefficient: wind.forceCoefficient,
        windAreaM2: parseFloat(wind.areaM2.toFixed(3)),
        requiredBreakingStrength: parseFloat(requiredBreakingStrength.toFixed(1)),
        achievedSafetyFactor: recommendedComponent ? parseFloat((recommendedComponent.breakingStrength / legTension).toFixed(2)) : undefined,
        recommendedComponent: recommendedComponent?.name
    };
};

// ============================================================================
// CENTRO DE GRAVEDAD, REPARTO ENTRE MOTORES Y CARGA POR ESLABÓN (ronda 5B)
// ============================================================================
//
// Antes: el peso del array se repartía a partes iguales entre los puntos
// (`loadPerPoint = |R|/n`), sin centro de gravedad (CdG), sin el efecto del ángulo
// de sitio ni de la curvatura en J, y sin la carga de los eslabones entre cajas.
//
// MODELO: cuerpo rígido plano (plano vertical y–z del array). Con los ángulos
// fijados por los herrajes, bumper + cajas forman un sólido rígido. Geometría de
// la cadena: computeLineArrayChain (arrayGeometry.ts), con la bisagra frontal
// superior de la caja 1 en el origen, y = + hacia el público, z = + arriba.
//   u(θ) = (−sin θ, −cos θ)  dirección de la cara frontal (de arriba abajo)
//   n(θ) = ( cos θ, −sin θ)  normal frontal (hacia donde apunta la caja)
//   CdG de la caja i: G_i = H_i + (h/2)·u(θ_i) − (d/2)·n(θ_i)
//     (centro del rectángulo lateral h × d: ESTIMACIÓN; la ficha no publica el
//      CdG real, que suele estar algo más adelante por los motores y la guía)
//   Puntos del bumper a una distancia x detrás de la bisagra frontal, sobre el
//   plano superior de la caja 1: P(x) = x·(−n(θ_0)) → Y(x) = −x·cos θ_0.
//
// Estática (Beer & Johnston, Vector Mechanics for Engineers: Statics, cap. 4,
// equilibrio del sólido rígido en el plano: ΣF = 0, ΣM = 0):
//  - Un punto (pickpoint): el sólido gira hasta que el CdG queda en la vertical
//    del punto. Para el ángulo de sitio deseado θ_0 el punto debe estar en
//    x* = −Y_G / cos θ_0 detrás de la bisagra frontal.
//  - Dos motores verticales en x_f < x_r: F_r = W·(Y_G − Y_f)/(Y_r − Y_f),
//    F_f = W − F_r. F < 0 = ese motor tendría que empujar: el array no mantiene el
//    sitio con cadenas verticales (hace falta pull-back o mover los puntos).
//  - Eslabón k (encima de la caja k; k = 0 es bumper–caja 1) con el conjunto de
//    las cajas k…N−1 de peso W_b y CdG Y_b, pasador frontal en H_k y eslabón
//    trasero a d_r detrás, paralelo a la cara. Momentos respecto de H_k:
//      T = W_b·(H_k,y − Y_b)/d_r      (+ = tracción, − = compresión)
//      F_pasador = (0, W_b) + T·u(θ_k)   (sobre el conjunto inferior)
//    El eslabón superior lleva todas las cajas de debajo y la componente del
//    ángulo aparece como el momento W_b·(H_k,y − Y_b).
//
// Factores de seguridad: si se conoce la carga de trabajo (WLL) del eslabón por
// lado y el factor de la ficha, se informa la utilización y el factor logrado;
// el catálogo no trae esos datos, así que el resultado se marca como estimación
// y debe compararse con la tabla de carga del fabricante (las guías de L-Acoustics
// y d&b la publican por configuración). Normas de referencia para el factor:
// EN 17206 (maquinaria escénica) y DGUV V17/V18 (antes BGV C1); no se pudieron
// leer: el factor exigido no se fija aquí.
//
// Límites: 2D rígido (sin torsión lateral ni cajas desalineadas), sin dinámica ni
// oscilación, sin elongación ni holgura de los eslabones (el ángulo real puede
// abrirse algo bajo carga), sin viento en el reparto (el viento va aparte en la
// carga por punto), puntos de colgado y CdG del bumper sobre el plano superior de
// la caja 1 (altura del bumper despreciada), eslabón trasero paralelo a la cara.

export interface ArrayMechanicsInput {
    boxCount: number;
    /** Masa de una caja (kg). */
    boxMassKg: number;
    /** s_0…s_{N−1} (°): s_0 = sitio (bumper→caja 1), como en computeLineArrayChain. */
    splays: number[];
    /** Alto frontal h de la caja (m): paso entre bisagras frontales. */
    boxHeightM: number;
    /** Fondo d de la caja (m). */
    boxDepthM: number;
    /** Masa del bumper (kg); su CdG a `bumperCogM` detrás de la bisagra frontal (por defecto d/2). */
    bumperMassKg?: number;
    bumperCogM?: number;
    /** Otras masas colgadas del bumper (cableado, kg), en el CdG del bumper. */
    extraMassKg?: number;
    /** Puntos de colgado del bumper (m detrás de la bisagra frontal, a lo largo del bumper). */
    pickPointsM?: { front: number; rear: number };
    /** Factor dinámico de izado aplicado a motores y eslabones (por defecto 1). */
    dynamicFactor?: number;
    /** Distancia del eslabón trasero detrás del pasador frontal (m). Por defecto d. */
    rearLinkOffsetM?: number;
    /** WLL del eslabón POR LADO (kg) y factor de seguridad de la ficha (MBS/WLL), si se conocen. */
    linkWllKgPerSide?: number;
    linkWllSafetyFactor?: number;
}

export interface ArrayLinkLoad {
    /** 0 = bumper–caja 1; k = entre la caja k y la k+1 (numeración desde 1 para la UI). */
    index: number;
    label: string;
    /** Peso de las cajas que cuelgan del eslabón (kg, con factor dinámico). */
    loadBelowKg: number;
    /** Eslabón trasero, total de los dos lados (kg): + tracción, − compresión. */
    rearLinkKg: number;
    /** Pasador frontal, módulo total de los dos lados (kg). */
    frontPinKg: number;
    /**
     * Componente vertical del pasador frontal (kg): + = la caja de arriba sostiene (tracción),
     * − = empuja hacia abajo (compresión; ocurre cuando el CdG de debajo queda detrás del eslabón
     * trasero y este lleva más que todo el peso, típico de un J muy curvado).
     */
    frontPinVerticalKg: number;
    /** Lo mismo por lado (2 lados). */
    rearLinkKgPerSide: number;
    frontPinKgPerSide: number;
    /** max(|trasero|, frontal) por lado / WLL por lado, si se conoce. */
    utilization?: number;
    /** WLL·SF_ficha / carga por lado, si se conocen WLL y SF de la ficha. */
    achievedSafetyFactor?: number;
}

export interface ArrayMechanicsResult {
    /** Masa total colgada (kg, sin factor dinámico): cajas + bumper + extra. */
    totalMassKg: number;
    /** CdG respecto de la bisagra frontal superior de la caja 1 (m): y < 0 = detrás, z < 0 = debajo. */
    cog: { y: number; z: number };
    /** Distancia horizontal del CdG detrás de la bisagra frontal (m). */
    cogBehindFrontHingeM: number;
    /** Posición del pickpoint único (m detrás de la bisagra frontal, sobre el bumper) para el sitio pedido. */
    singlePickPointM: number | null;
    /** Reparto entre motor delantero y trasero (kg, con factor dinámico), si se dan los puntos. */
    motors?: {
        frontPointM: number;
        rearPointM: number;
        frontKg: number;
        rearKg: number;
        /** 'front-slack' = el delantero tendría que empujar (CdG detrás del trasero); 'rear-slack' al revés. */
        status: 'ok' | 'front-slack' | 'rear-slack';
    };
    /** Eslabones de arriba abajo: links[0] = bumper–caja 1 (lleva todas las cajas). */
    links: ArrayLinkLoad[];
    dynamicFactor: number;
    /** true: CdG de caja supuesto y sin WLL de eslabón en la ficha. */
    estimated: boolean;
    warnings: string[];
    assumptions: string[];
}

/**
 * CdG del array colgado, pickpoint para el sitio pedido, reparto entre motores y
 * carga de cada eslabón (modelo y referencias en el bloque de arriba).
 * Unidades: m, kg (kg-fuerza para cargas), grados.
 */
export const calculateArrayMechanics = (p: ArrayMechanicsInput): ArrayMechanicsResult | null => {
    const n = Math.max(0, Math.floor(p.boxCount));
    const h = p.boxHeightM, d = p.boxDepthM;
    if (n === 0 || !(h > 0) || !(d > 0) || !(p.boxMassKg > 0)) return null;
    const rad = Math.PI / 180;
    const fd = p.dynamicFactor ?? 1;
    const dr = p.rearLinkOffsetM ?? d;
    const s0 = Number.isFinite(p.splays[0]) ? p.splays[0] : 0;
    // Bisagra frontal superior de la caja 1 en el origen: C_0 = (h/2)·u(θ_0).
    const chain = computeLineArrayChain(n, p.splays, h, { y: -(h / 2) * Math.sin(s0 * rad), z: -(h / 2) * Math.cos(s0 * rad) });
    const u = (t: number) => ({ y: -Math.sin(t * rad), z: -Math.cos(t * rad) });
    const nrm = (t: number) => ({ y: Math.cos(t * rad), z: -Math.sin(t * rad) });

    const boxCog = chain.centres.map((c, i) => {
        const nn = nrm(chain.tilts[i]);
        return { y: c.y - (d / 2) * nn.y, z: c.z - (d / 2) * nn.z };
    });
    const theta0 = chain.tilts[0];
    const bumperMass = (p.bumperMassKg ?? 0) + (p.extraMassKg ?? 0);
    const xb = p.bumperCogM ?? d / 2;
    const bumperPt = { y: -xb * Math.cos(theta0 * rad), z: xb * Math.sin(theta0 * rad) };

    const m = p.boxMassKg;
    const totalMass = n * m + bumperMass;
    let sy = bumperMass * bumperPt.y, sz = bumperMass * bumperPt.z;
    for (const g of boxCog) { sy += m * g.y; sz += m * g.z; }
    const cog = { y: sy / totalMass, z: sz / totalMass };

    const cos0 = Math.cos(theta0 * rad);
    const singlePickPointM = Math.abs(cos0) > 1e-6 ? -cog.y / cos0 : null;

    const warnings: string[] = [];
    const W = totalMass * fd;
    let motors: ArrayMechanicsResult['motors'];
    if (p.pickPointsM && p.pickPointsM.rear > p.pickPointsM.front) {
        const yf = -p.pickPointsM.front * cos0, yr = -p.pickPointsM.rear * cos0;
        const rearKg = (W * (cog.y - yf)) / (yr - yf);
        const frontKg = W - rearKg;
        const status = frontKg < 0 ? 'front-slack' : rearKg < 0 ? 'rear-slack' : 'ok';
        motors = { frontPointM: p.pickPointsM.front, rearPointM: p.pickPointsM.rear, frontKg, rearKg, status };
        if (status === 'front-slack') warnings.push(`MOTOR DELANTERO SIN CARGA: el CdG queda ${(singlePickPointM ?? 0).toFixed(2)} m detrás de la bisagra frontal, más atrás que el punto trasero (${p.pickPointsM.rear.toFixed(2)} m). Con dos cadenas verticales el array no mantiene el sitio: retrasar el punto trasero o usar pull-back.`);
        if (status === 'rear-slack') warnings.push(`MOTOR TRASERO SIN CARGA: el CdG queda delante del punto delantero (${p.pickPointsM.front.toFixed(2)} m). Adelantar el punto delantero o usar pull-back.`);
    }

    // Eslabones: conjunto de las cajas k…N−1 colgando del eslabón k.
    const suffix: Array<{ mass: number; y: number }> = new Array(n);
    let wy = 0, wmass = 0;
    for (let k = n - 1; k >= 0; k--) {
        wmass += m; wy += m * boxCog[k].y;
        suffix[k] = { mass: wmass, y: wy / wmass };
    }
    const wll = p.linkWllKgPerSide;
    const sfData = p.linkWllSafetyFactor;
    const links: ArrayLinkLoad[] = [];
    for (let k = 0; k < n; k++) {
        const Wb = suffix[k].mass * fd;
        const H = chain.hinges[k];
        const T = (Wb * (H.y - suffix[k].y)) / dr;
        const uk = u(chain.tilts[k]);
        const pin = Math.hypot(T * uk.y, Wb + T * uk.z);
        const perSideMax = Math.max(Math.abs(T), pin) / 2;
        const link: ArrayLinkLoad = {
            index: k,
            label: k === 0 ? 'bumper–caja 1' : `caja ${k}–caja ${k + 1}`,
            loadBelowKg: Wb,
            rearLinkKg: T,
            frontPinKg: pin,
            frontPinVerticalKg: Wb + T * uk.z,
            rearLinkKgPerSide: T / 2,
            frontPinKgPerSide: pin / 2
        };
        if (wll && wll > 0) {
            link.utilization = perSideMax / wll;
            if (sfData && sfData > 0) link.achievedSafetyFactor = (wll * sfData) / perSideMax;
        }
        links.push(link);
    }
    if (wll && wll > 0) {
        const worst = links.reduce((a, b) => ((b.utilization ?? 0) > (a.utilization ?? 0) ? b : a));
        if ((worst.utilization ?? 0) > 1) warnings.push(`ESLABÓN SOBRECARGADO: ${worst.label} a ${((worst.utilization ?? 0) * 100).toFixed(0)} % de su WLL por lado.`);
    }
    const firstCompressed = links.find(l => l.rearLinkKg < 0);
    if (firstCompressed) {
        warnings.push(`ESLABÓN TRASERO EN COMPRESIÓN desde ${firstCompressed.label}: el CdG de las cajas de debajo queda delante del pasador frontal; verifique que el herraje admite compresión.`);
    }

    const assumptions = [
        'Modelo plano de sólido rígido: sin torsión, dinámica, elongación ni holgura de los eslabones.',
        'CdG de cada caja en el centro de su sección lateral h × d (la ficha no publica el CdG real).',
        `CdG del bumper${(p.extraMassKg ?? 0) > 0 ? ' y del cableado' : ''} a ${xb.toFixed(2)} m detrás de la bisagra frontal; puntos de colgado sobre el plano superior de la caja 1.`,
        `Eslabón trasero a ${dr.toFixed(2)} m detrás del pasador frontal, paralelo a la cara.`,
        wll && wll > 0 ? `WLL del eslabón: ${wll} kg por lado.` : 'Sin WLL de eslabón en el catálogo: compare las cargas con la tabla del fabricante.'
    ];

    return {
        totalMassKg: totalMass,
        cog,
        cogBehindFrontHingeM: -cog.y,
        singlePickPointM,
        motors,
        links,
        dynamicFactor: fd,
        estimated: true,
        warnings,
        assumptions
    };
};
