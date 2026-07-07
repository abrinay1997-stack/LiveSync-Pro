import { AppState, RiggingVectorResult } from '../../types';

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

// --- EXPERT LEVEL: Rigging Vectors & Bridles (Updated for 3D & Wind) ---

export const calculateRiggingVectors = (
    weightKg: number,
    bridle: AppState['bridleConfig'],
    windSpeedMs: number = 0,
    areaM2: number = 0 // Approximate side area of the array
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
    const thetaRad = Math.acos(height / legLength);
    const thetaDeg = (thetaRad * 180) / Math.PI;
    const apexAngle = thetaDeg * 2;
    
    // Wind Load Calculation (Bernoulli)
    // Force = 0.5 * density * v^2 * Cd * Area
    // Density approx 1.225, Cd approx 1.2 (flat plate/box side)
    const windPressure = 0.613 * Math.pow(windSpeedMs, 2);
    const dragCoeff = 1.4; // Conservative for arrays
    const windForceN = windPressure * areaM2 * dragCoeff;
    const windForceKg = windForceN / 9.81;

    // Combined Vector Load (3D)
    // Vertical is Gravity + Dynamic Pulse
    const verticalForce = weightKg * dynamicFactor;
    
    // Total Resultant Load Magnitude (Pythagoras 3D, simplified to 2D Resultant + Wind)
    const totalLoad = Math.sqrt(Math.pow(verticalForce, 2) + Math.pow(windForceKg, 2));

    // Distribute to legs
    // Vertical Component per leg
    const verticalPerLeg = verticalForce / 2;
    // Tension adds geometric multiplier 1/cos(theta)
    const tensionGeometric = verticalPerLeg / Math.cos(thetaRad);
    
    // Add Wind Shear per leg (simplified linear distribution)
    const windShearPerLeg = windForceKg / 2;
    
    // Resultant Tension
    const legTension = Math.sqrt(Math.pow(tensionGeometric, 2) + Math.pow(windShearPerLeg, 2));
    
    const horizontalLoad = tensionGeometric * Math.sin(thetaRad);

    const alerts: string[] = [];
    let status: 'safe'|'warning'|'critical' = 'safe';

    if (apexAngle > 120) {
        status = 'critical';
        alerts.push(`ÁNGULO CRÍTICO: ${apexAngle.toFixed(1)}° (>120°). Bridle ineficiente.`);
    } else if (apexAngle > 90) {
        status = 'warning';
        alerts.push(`ÁNGULO ABIERTO: ${apexAngle.toFixed(1)}°.`);
    }

    // Seleccionar componente con MARGEN de trabajo: un rigger no corre una
    // eslinga por encima de ~80% de su WLL. Se pide WLL >= tensión/0.8 para que
    // el componente recomendado quede a ≤80%. Antes se pedía la más pequeña que
    // apenas superaba la tensión (podía quedar al 88-99% y aun así "safe").
    const recommendedComponent = selectRiggingComponent(legTension / 0.8, 'sling');

    if (!recommendedComponent) {
        // Load exceeds maximum available component
        status = 'critical';
        alerts.push(`SOBRECARGA COMPONENTE: ${Math.ceil(legTension)}kg excede el WLL de los componentes disponibles (máx 10000kg WLL).`);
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
        dynamicTotalLoad: parseFloat(totalLoad.toFixed(1))
    };
};