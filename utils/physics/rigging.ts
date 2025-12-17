import { AppState, RiggingVectorResult } from '../../types';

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

    const wllLimit = 2000 / (safetyFactor / 5); 
    if (legTension > wllLimit) {
        status = 'critical';
        alerts.push(`SOBRECARGA COMPONENTE: ${Math.ceil(legTension)}kg > WLL.`);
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