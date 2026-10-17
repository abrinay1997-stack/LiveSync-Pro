import { AppState, RiggingVectorResult, SpeakerModel } from '../../types';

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
 *    introduce la media de 10 min a 10 m (p. ej. la de una API meteorológica),
 *    la presión pico q_p = [1 + 7·I_v]·q_m (ec. 4.8) es del orden de 1.7–2.4 veces
 *    mayor y este cálculo la subestima.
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
 * Límites: dos patas simétricas, nudo puntual y barras rígidas. No se resuelven
 * el centro de gravedad del array ni las cargas de los motores delantero y trasero
 * (pull-back), y la oscilación dinámica por ráfagas no se modela.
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

    // Factor de seguridad del bridle: MBS ≥ T × SF; margen de trabajo WLL ≥ T/0.8.
    const sf = safetyFactor || 5;
    const requiredBreakingStrength = legTension * sf;
    const recommendedComponent = RIGGING_MATERIALS
        .filter(c => c.type === 'sling' && c.wll >= legTension / 0.8 && c.breakingStrength >= requiredBreakingStrength)
        .sort((a, b) => a.wll - b.wll)[0];

    if (!recommendedComponent) {
        status = 'critical';
        alerts.push(`SOBRECARGA COMPONENTE: ${Math.ceil(legTension)}kg por pata con factor de seguridad ${sf}:1 exige MBS ≥ ${Math.ceil(requiredBreakingStrength)} kg; ninguna eslinga disponible cumple (máx 10000kg WLL).`);
        alerts.push(`RECOMENDACIÓN: Usar múltiples puntos de rigging o reducir peso del array.`);
    } else {
        // Check utilization percentage
        const utilization = (legTension / recommendedComponent.wll) * 100;

        // No degradar un 'critical' ya establecido (p.ej. por ángulo de bridle)
        if (utilization > 100) {
            status = 'critical';
            alerts.push(`SOBRECARGA COMPONENTE: ${Math.ceil(legTension)}kg > ${recommendedComponent.wll}kg WLL (${recommendedComponent.name})`);
        } else if (utilization > 80 && status !== 'critical') {
            status = 'warning';
            alerts.push(`ALTA CARGA: ${utilization.toFixed(0)}% WLL en ${recommendedComponent.name} (${recommendedComponent.wll}kg rated)`);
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
