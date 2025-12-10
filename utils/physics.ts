
  // --- Libro de Ciencias. Aquí viven las fórmulas puras (ISO 9613 para absorción de aire, Ley de Ohm, velocidad del sonido, efecto Haas). ---

import { FREQUENCIES, GROUND_ABSORPTION, SAFETY_CONSTANTS, CABLE_RESISTANCE_OHMS_PER_M, AMP_DAMPING_FACTOR, MATERIAL_ABSORPTION, DIGITAL_AUDIO, DRIVE_PROCESSOR_CAPS, SNAKE_LIMITS, SPEAKER_MODELS, MONITOR_MODELS } from '../constants';
import { LogisticsReport, AppState, AcousticAnalysis, SpeakerModel, DriftAnalysis, ArrayCouplingResult, PatchLine, FrequencyPoint, ImpulsePoint, FohValidation, PhaseAlignmentResult, RiggingVectorResult, RoomMode, ImageSourceReflection, WSTAnalysis, RefractionAnalysis, ElectricalDynamics } from '../types';

const KELVIN_C = 273.15;
const GAMMA = 1.4;
const R_GAS = 287.05;

// --- MATH HELPERS ---
const sinc = (x: number): number => {
    if (Math.abs(x) < 0.0001) return 1.0;
    return Math.sin(x) / x;
};

// Bessel J1 Approximation (Polynomial)
// Sufficient for audio polar pattern calculation without heavy libraries
const besselJ1 = (x: number): number => {
    // Polynomial approximation for small x, could use standard expansion
    if (Math.abs(x) < 0.01) return x / 2;
    // Simple damped sine approximation for wave prop visualization
    // J1(x) ~ sqrt(2/pi*x) * cos(x - 3pi/4)
    return Math.sqrt(2 / (Math.PI * x)) * Math.cos(x - 2.35619);
};

// --- EXPERT RADIATORS: Harry Olson's Line Source ---
// Calculates attenuation at a specific angle for a line source of length L
export const calculateLineSourceDirectivity = (
    length: number, 
    freq: number, 
    angleDeg: number,
    speedOfSound: number
): number => {
    const lambda = speedOfSound / freq;
    const angleRad = (angleDeg * Math.PI) / 180;
    
    // R(alpha) = sin(x)/x, where x = (pi * L / lambda) * sin(alpha)
    const x = (Math.PI * length / lambda) * Math.sin(angleRad);
    const ratio = Math.abs(sinc(x));
    
    // Convert to dB
    const attenuation = -20 * Math.log10(Math.max(ratio, 0.0001));
    return attenuation;
};

// --- EXPERT RADIATORS: Circular Piston (Bessel) ---
export const calculatePistonDirectivity = (
    diameter: number,
    freq: number,
    angleDeg: number,
    speedOfSound: number
): number => {
    const k = (2 * Math.PI * freq) / speedOfSound;
    const radius = diameter / 2;
    const theta = (angleDeg * Math.PI) / 180;
    
    const x = k * radius * Math.sin(theta);
    
    // D(theta) = 2 * J1(x) / x
    // Note: We need a real J1 function or a better approximation for low X
    // For now, let's use a simpler heuristic for Subs since they are mostly omni
    // unless x is large.
    
    // If ka < 1, omni.
    if (Math.abs(x) < 0.1) return 0;
    
    // Simplified Bessel-like falloff
    const val = (2 * Math.sin(x)) / (x * x); // Rough shape substitute if J1 missing
    const db = -20 * Math.log10(Math.max(Math.abs(val), 0.001));
    return Math.min(db, 30);
};

// --- EXPERT DIFFRACTION: Maekawa ---
export const calculateDiffractionLoss = (
    pathDirect: number,
    pathObstructed: number,
    freq: number,
    speedOfSound: number
): number => {
    const delta = Math.abs(pathObstructed - pathDirect);
    const lambda = speedOfSound / freq;
    // Fresnel Number N
    const N = (2 * delta) / lambda;
    
    // Maekawa Formula: Loss = 10 * log10(3 + 20*N)
    const loss = 10 * Math.log10(3 + 20 * N);
    return Math.max(0, loss);
};

// --- Helper: Layout Multiplier ---
export const getLayoutMultiplier = (layout: string): number => {
  switch (layout) {
    case 'arena_360':
    case 'circular': return 4; // N, S, E, W
    case 'thrust': return 3; // L, C, R
    case 'traverse': return 2; // Side A, Side B
    default: return 1; // Proscenium
  }
};

const getZoneLabel = (layout: string, index: number): string => {
    if (layout === 'arena_360' || layout === 'circular') {
        const zones = ['North', 'South', 'East', 'West'];
        return zones[index] || `Zone ${index+1}`;
    }
    if (layout === 'thrust') {
        const zones = ['Left', 'Center', 'Right'];
        return zones[index] || `Zone ${index+1}`;
    }
    if (layout === 'traverse') {
        const zones = ['Side A', 'Side B'];
        return zones[index] || `Zone ${index+1}`;
    }
    return ''; // Proscenium usually handles itself
};

// --- Basic Physics ---

export const calculatePhysics = (
  tempC: number,
  humidity: number,
  altitudeM: number,
  windSpeed: number,
  windDir: number
) => {
  // CRITICAL FIX: We do NOT subtract Lapse Rate anymore.
  // We assume the engineer is measuring temperature AT the venue (On Site).
  const tempK = tempC + KELVIN_C;
  
  // Speed of Sound (c) depends primarily on Temperature.
  let c = Math.sqrt(GAMMA * R_GAS * tempK);
  c *= 1 + 0.0016 * (humidity / 100) * (tempK / 293.15);
  
  // Calculate Barometric Pressure based on Altitude (International Barometric Formula)
  const pressureKPa = 101.325 * Math.pow(1 - 2.25577e-5 * altitudeM, 5.25588);

  // Wind vector component
  const effectiveSpeed = c + (windSpeed * Math.cos(windDir * Math.PI / 180));
  
  return {
    speedOfSound: effectiveSpeed,
    localTemp: tempC, 
    tempK,
    pressure: pressureKPa
  };
};

// --- Atmospheric Loss ---

export function attenuationCoefficient(pressure: number, tempK: number, humidity: number, freq: number): number {
  const pr = 101.325; 
  const tr = 293.15; 
  const pressureRatio = pressure / pr; 
  const T_Tr = tempK / tr;
  
  const C = -6.8346 * Math.pow(tr / tempK, 1.261) + 4.6151;
  const psat = pr * Math.pow(10, C);
  const h = (humidity * Math.pow(psat / pressure, -1)) / 100; 
  const frO = pressureRatio * (24 + 4.04e4 * h * ((0.02 + h) / (0.391 + h)));
  const frN = pressureRatio * Math.pow(T_Tr, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T_Tr, -1/3) - 1)));
  
  const alpha = 8.686 * freq * freq * (
    1.84e-11 * Math.sqrt(T_Tr) / pressureRatio +
    Math.pow(T_Tr, -2.5) * (
      (0.01275 * Math.exp(-2239.1 / tempK)) / (frO + (freq*freq)/frO) +
      (0.1068 * Math.exp(-3352 / tempK)) / (frN + (freq*freq)/frN)
    )
  );
  
  return alpha;
}

export const calculateAtmosphericLoss = (
  distance: number,
  tempK: number,
  humidity: number,
  pressure: number = 101.325
) => {
  const loss: Record<number, number> = {};
  FREQUENCIES.forEach(f => {
    const alpha = attenuationCoefficient(pressure, tempK, humidity, f);
    loss[f] = alpha * distance;
  });
  return loss;
};

// --- Temporal Drift Calculation ---
export const calculateTemporalDrift = (
  currentPhysics: { speedOfSound: number, tempK: number, pressure: number },
  state: AppState,
  towers: AppState['towers']
): DriftAnalysis | null => {
  if (state.showtimeTemperature === state.temperature) return null;

  const altM = state.altitudeUnit === 'ft' ? state.altitude * 0.3048 : state.altitude;
  const showPhysics = calculatePhysics(state.showtimeTemperature, state.humidity, altM, state.windSpeed, state.windDirection);

  const refDist = 100;
  const lossCheck = attenuationCoefficient(currentPhysics.pressure, currentPhysics.tempK, state.humidity, 12000) * refDist;
  const lossShow = attenuationCoefficient(showPhysics.pressure, showPhysics.tempK, state.humidity, 12000) * refDist;
  
  const tonalDrift = lossShow - lossCheck; 

  const driftData: DriftAnalysis = {
    soundSpeedCheck: currentPhysics.speedOfSound,
    soundSpeedShow: showPhysics.speedOfSound,
    deltaSpeed: showPhysics.speedOfSound - currentPhysics.speedOfSound,
    critical: false,
    tonalDrift,
    towers: []
  };

  let maxDrift = 0;

  towers.forEach(t => {
    const horizontalDistM = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
    const heightM = t.height || 0;
    const slantDistM = Math.sqrt(Math.pow(horizontalDistM, 2) + Math.pow(heightM, 2));

    const timeCheck = (slantDistM / currentPhysics.speedOfSound) * 1000;
    const timeShow = (slantDistM / showPhysics.speedOfSound) * 1000;
    const drift = timeShow - timeCheck; 
    
    if (Math.abs(drift) > maxDrift) maxDrift = Math.abs(drift);

    driftData.towers.push({
      id: t.id,
      originalDelay: timeCheck + (state.precedenceMs || 0),
      driftMs: drift,
      newDelayRequired: timeShow + (state.precedenceMs || 0)
    });
  });

  driftData.critical = maxDrift > 0.5;

  return driftData;
};

// --- EXPERT LEVEL: Complex Phase Alignment ---

export const calculateComplexAlignment = (
  subDistance: number, 
  crossoverFreq: number, 
  speedOfSound: number,
  filterType: string = 'LR24'
): PhaseAlignmentResult => {
  if (subDistance === 0 || crossoverFreq === 0) {
      return { phaseDelta: 0, timeOffset: 0, summationDB: 6, polarityInvert: false, filterGroupDelay: 0 };
  }
  
  const wavelength = speedOfSound / crossoverFreq;
  const timeFlight = (subDistance / speedOfSound) * 1000; // ms
  const physicalPhaseDeg = (subDistance / wavelength) * 360;
  
  let filterPhaseDeg = 0;
  let groupDelayMs = 0;
  
  switch(filterType) {
      case 'LR24': 
          filterPhaseDeg = 360; 
          groupDelayMs = (1000 / crossoverFreq) * 0.6; 
          break;
      case 'LR48': 
          filterPhaseDeg = 720; 
          groupDelayMs = (1000 / crossoverFreq) * 1.2; 
          break;
      case 'BW24': 
          filterPhaseDeg = 360; 
          groupDelayMs = (1000 / crossoverFreq) * 0.6;
          break;
      case 'BW18': 
          filterPhaseDeg = 270; 
          groupDelayMs = (1000 / crossoverFreq) * 0.45;
          break;
      case 'BW12': 
          filterPhaseDeg = 180; 
          groupDelayMs = (1000 / crossoverFreq) * 0.3;
          break;
      default: filterPhaseDeg = 360;
  }

  const totalRelativePhase = physicalPhaseDeg % 360; 
  
  const deltaRad = (totalRelativePhase * Math.PI) / 180;
  let magnitude = Math.sqrt(2 + 2 * Math.cos(deltaRad));
  let summationDB = 20 * Math.log10(magnitude);
  
  const deltaRadInv = ((totalRelativePhase + 180) * Math.PI) / 180;
  const magnitudeInv = Math.sqrt(2 + 2 * Math.cos(deltaRadInv));
  const summationDBInv = 20 * Math.log10(magnitudeInv);
  
  const recommendInvert = summationDBInv > summationDB;
  
  const finalSum = recommendInvert ? summationDBInv : summationDB;
  let warning = "";
  if (finalSum < 3) warning = "Poor Coupling (Comb Filtering)";
  if (finalSum < -3) warning = "Destructive Interference (Cancellation)";

  return {
      phaseDelta: parseFloat(totalRelativePhase.toFixed(1)),
      timeOffset: parseFloat(timeFlight.toFixed(2)),
      summationDB: parseFloat(finalSum.toFixed(1)),
      polarityInvert: recommendInvert,
      filterGroupDelay: parseFloat(groupDelayMs.toFixed(2)),
      warning: warning || undefined
  };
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

export const calculateGainShading = (
  mainMaxSPL: number,
  towerMaxSPL: number,
  distanceMeters: number
): number => {
  const mainFalloff = 20 * Math.log10(distanceMeters);
  const mainSPLAtTower = mainMaxSPL - mainFalloff;
  const targetTowerLevel = mainSPLAtTower + 3;
  const trim = targetTowerLevel - towerMaxSPL;
  return trim;
};

// --- EXPERT MODULE: Room Eigenmodes (Modes) ---
export const calculateRoomModes = (
    L: number, 
    W: number, 
    H: number, 
    limitFreq: number = 200
): RoomMode[] => {
    const modes: RoomMode[] = [];
    const c = 343; // Standard speed for modal calc

    // Loop through integers p, q, r
    // 0,0,0 is DC (ignore)
    // Limit indices to reasonable amount (~5) to save perf
    for (let p = 0; p <= 4; p++) {
        for (let q = 0; q <= 4; q++) {
            for (let r = 0; r <= 4; r++) {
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

                let type: RoomMode['type'] = 'Oblique';
                let energy = 1; // Arbitrary weight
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

// --- EXPERT MODULE: STI (Theoretical) ---
export const calculateSTI = (rt60: number, snr: number = 15): number => {
    // Simplified MTF method based on Houtgast & Steeneken
    // m(f) = 1 / sqrt(1 + (2*pi*F*RT60/13.8)^2)
    // We average modulation freqs. 
    
    // Very simplified correlation for coding efficiency:
    // Perfect = 1.0 (RT60=0, SNR>15)
    // Bad = 0.3 (RT60>2, SNR<0)
    
    // Factor 1: Reverb
    const m_reverb = 1 / (1 + 0.5 * rt60); // Heuristic curve
    
    // Factor 2: Noise (Signal to Noise Ratio)
    // SNR ranges 0 to 30 effectively for STI
    const effSNR = Math.min(30, Math.max(-15, snr));
    const m_noise = (effSNR + 15) / 30; // 0 to 1 scaling
    
    let sti = m_reverb * m_noise;
    
    // Corrections
    if (rt60 > 1.5) sti *= 0.8;
    
    return parseFloat(Math.min(1, Math.max(0, sti)).toFixed(2));
};

// --- EXPERT MODULE: Electrical Dynamics (Updated Exponential) ---
export const calculateElectricalDynamics = (
    totalAmps: number,
    runtimeHours: number = 1
): ElectricalDynamics => {
    // 1. Power Compression (Exponential Model)
    // Temp = Tamb + (P * Rth) * (1 - e^(-t/tau))
    // Assume Tau = 20 min (1200s) for big coil
    // Assume Max Temp Rise at full power = 150C
    const TAU = 20/60; // hours (20 mins)
    const MAX_TEMP_RISE = 130; 
    
    const timeFactor = 1 - Math.exp(-runtimeHours / TAU);
    const tempRise = MAX_TEMP_RISE * timeFactor;
    
    // Copper resistance rise: 0.393% per deg C
    // dB Loss = 20 * log10 (R_hot / R_cold) roughly, or power loss 10log(R_hot/R_cold)
    // R_hot = R_cold * (1 + 0.00393 * deltaT)
    const rRatio = 1 + (0.00393 * tempRise);
    const compression = 10 * Math.log10(rRatio); // Power Compression
    
    // 2. Inrush Current
    // Switch Mode Power Supplies (SMPS) have capacitor banks.
    // Inrush is typically 4x to 10x steady state for 5ms.
    // We use conservative 4x.
    const inrush = totalAmps * 4;

    return {
        powerCompressionDB: parseFloat(compression.toFixed(1)),
        voiceCoilTemp: Math.floor(25 + tempRise),
        inrushCurrentAmps: parseFloat(inrush.toFixed(1)),
        continuousCurrentAmps: parseFloat(totalAmps.toFixed(1))
    };
};

// --- RT60 & Critical Distance ---

export const calculateRoomAcoustics = (state: AppState, boxCount: number = 8, splayAngles: string = "") => {
    if (state.venueType !== 'indoor' || !state.roomDimensions) {
        return { rt60: 0, criticalDistance: 0 };
    }
    const { length, width, height, wallMaterial, ceilingMaterial, floorMaterial } = state.roomDimensions;
    
    const volume = length * width * height;
    const wallArea = (length * height * 2) + (width * height * 2);
    const ceilingArea = length * width;
    const floorArea = length * width;

    const avgAlpha = (
        (wallArea * MATERIAL_ABSORPTION[wallMaterial]) +
        (ceilingArea * MATERIAL_ABSORPTION[ceilingMaterial]) +
        (floorArea * MATERIAL_ABSORPTION[floorMaterial])
    ) / (wallArea + ceilingArea + floorArea);

    const totalSurfaceArea = wallArea + ceilingArea + floorArea;
    let rt60 = 0;

    // Use Eyring for high absorption (>0.3), Sabine for live rooms
    if (avgAlpha > 0.3) {
        // Eyring Formula
        rt60 = (0.161 * volume) / (-totalSurfaceArea * Math.log(1 - avgAlpha));
    } else {
        // Sabine Formula
        rt60 = (0.161 * volume) / (totalSurfaceArea * avgAlpha);
    }
    
    // Calculate Directivity Q Dynamically
    const horizontalDispersion = 90; // Typical line array
    
    // Estimate total vertical coverage
    let verticalDispersion = 10; // Default
    if (splayAngles) {
        const angles = splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        const totalSplay = angles.reduce((a, b) => a + b, 0);
        verticalDispersion += totalSplay;
    } else {
        // Estimate linear if splay not set
        verticalDispersion = boxCount * 1.5;
    }
    
    const Q = 36000 / (horizontalDispersion * verticalDispersion); // Approx Sphere area / Coverage area

    // Critical Distance (Dc)
    const criticalDistance = 0.057 * Math.sqrt(volume / rt60) * Math.sqrt(Q);

    return { rt60, criticalDistance };
};

// --- Improved Ground Effect (Comb Filtering) ---
export const calculateGroundEffect = (
    hs: number, // Source Height
    hr: number, // Receiver Height (typ 1.7m)
    d: number,  // Distance
    groundType: string,
    speedOfSound: number
) => {
    const r1 = Math.sqrt(d*d + Math.pow(hs - hr, 2)); // Direct Path
    const r2 = Math.sqrt(d*d + Math.pow(hs + hr, 2)); // Reflected Path
    const pathDiff = r2 - r1;

    if (pathDiff <= 0.01) return null; // Too far or same height

    const firstNotchFreq = speedOfSound / (2 * pathDiff);
    const R = 1 - (GROUND_ABSORPTION[groundType] || 0.5); // Reflection Coefficient

    const notches = [];
    // Calculate first 3 odd harmonics (1st, 3rd, 5th)
    for (let n = 1; n <= 5; n += 2) {
        const freq = firstNotchFreq * n;
        if (freq > 20000) break;

        const k = (2 * Math.PI * freq) / speedOfSound;
        const phaseDiff = k * pathDiff;
        // Interference Magnitude: sqrt(1 + R^2 + 2R*cos(delta))
        // Since we want the NOTCH (destructive), cos(delta) is -1.
        // Simplified depth calculation based on ideal cancellation offset by R
        const magnitude = Math.sqrt(1 + R*R + 2*R*Math.cos(Math.PI)); // Max cancellation
        const depth = -20 * Math.log10(magnitude); // dB drop

        notches.push({ freq, depth: Math.min(depth, 30) }); // Cap at 30dB for realism
    }

    return { notches, reflectionCoeff: R };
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

// --- Automated Patch Generator ---
export const generatePatchList = (state: AppState, towers: AppState['towers']): PatchLine[] => {
    const patch: PatchLine[] = [];
    let ampCounter = 1;
    
    // Helper to distribute boxes to channels
    const addAmpLoad = (zoneName: string, boxType: string, totalBoxes: number, boxesPerChannel: number) => {
        let boxCursor = 1;
        let channelCursor = 0; // 0=A, 1=B, 2=C, 3=D
        const channels = ['A', 'B', 'C', 'D'];
        let currentAmp = ampCounter;
        
        if (totalBoxes <= 0) return;

        while (boxCursor <= totalBoxes) {
            const boxesInThisChannel = Math.min(boxesPerChannel, (totalBoxes - boxCursor) + 1);
            const endBox = boxCursor + boxesInThisChannel - 1;
            const deviceLabel = boxesInThisChannel > 1 ? `${boxType} #${boxCursor}-${endBox}` : `${boxType} #${boxCursor}`;
            
            patch.push({
                id: `patch-${patch.length}`,
                zone: zoneName,
                ampId: `AMP ${currentAmp}`,
                channel: channels[channelCursor],
                device: deviceLabel
            });
            
            boxCursor += boxesInThisChannel;
            channelCursor++;
            
            if (channelCursor > 3) {
                channelCursor = 0;
                currentAmp++;
                ampCounter++;
            }
        }
        if (channelCursor !== 0) ampCounter++; 
    };

    const multiplier = getLayoutMultiplier(state.stageLayout);

    // 1. Main PA
    if (state.stageLayout === 'proscenium') {
        if (state.mainPASetup === 'stereo') {
            addAmpLoad('Main PA (Left)', state.paModel, state.paBoxCount, 2); 
            addAmpLoad('Main PA (Right)', state.paModel, state.paBoxCount, 2);
        } else {
            addAmpLoad('Main PA (Mono)', state.paModel, state.paBoxCount, 2);
        }
    } else {
        // Multi-zone layouts
        for(let i=0; i<multiplier; i++) {
             const zoneName = `Main PA (${getZoneLabel(state.stageLayout, i)})`;
             addAmpLoad(zoneName, state.paModel, state.paBoxCount, 2);
        }
    }

    // 2. Subs
    addAmpLoad('Sub Array', state.subModel, state.subBoxCount, 2); 

    // 3. Fills (New)
    if (state.frontFill && state.frontFill.enabled) {
        addAmpLoad('Frontfill Zone', state.frontFill.model, state.frontFill.count, 4); // usually passive or small
    }
    if (state.outFill && state.outFill.enabled) {
        addAmpLoad('Outfill (Left)', state.outFill.model, state.outFill.count, 2);
        addAmpLoad('Outfill (Right)', state.outFill.model, state.outFill.count, 2);
    }

    // 4. Monitors (New)
    if (state.monitorConfig) {
        if (state.monitorConfig.wedges?.enabled) {
            // Treat wedges as individual mixes or pairs
            const count = state.monitorConfig.wedges.count;
            // Simplified patch: e.g. 2 wedges per channel or 1 per channel depending on mixes
            addAmpLoad('Stage Wedges', state.monitorConfig.wedges.model, count, 2);
        }
        if (state.monitorConfig.sidefills?.enabled) {
            addAmpLoad('Sidefill L', state.monitorConfig.sidefills.model, state.monitorConfig.sidefills.count/2, 2);
            addAmpLoad('Sidefill R', state.monitorConfig.sidefills.model, state.monitorConfig.sidefills.count/2, 2);
        }
        // IEMs are usually self-powered/transmitters, so no amp patch needed here, but could list as outputs
    }

    // 5. Delays
    towers.forEach((t, i) => {
        const totalDelayBoxes = t.boxCount; 
        
        if (state.stageLayout === 'proscenium') {
             // In Proscenium, t.count is explicit number of towers (e.g., L/R = 2)
             if (t.count > 1) {
                  addAmpLoad(`Delay ${t.id} (Left)`, t.model, totalDelayBoxes, 3);
                  addAmpLoad(`Delay ${t.id} (Right)`, t.model, totalDelayBoxes, 3);
             } else {
                  addAmpLoad(`Delay ${t.id} (Mono)`, t.model, totalDelayBoxes, 3);
             }
        } else {
             // For Arena/Thrust/Traverse, we use multiplier * towersPerZone
             for (let z=0; z < multiplier; z++) {
                 const zoneLabel = getZoneLabel(state.stageLayout, z);
                 // We apply t.count per zone
                 for(let c=0; c < t.count; c++) {
                     addAmpLoad(`Delay ${t.id} ${zoneLabel} #${c+1}`, t.model, totalDelayBoxes, 3);
                 }
             }
        }
    });

    return patch;
};

// --- SIMULATION HELPERS ---

const calculateFrequencyResponse = (
    dist: number,
    tempK: number,
    humidity: number,
    pressure: number
): FrequencyPoint[] => {
    const points: FrequencyPoint[] = [];
    const freqs = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 10000, 12000, 16000];
    const distanceLoss = 20 * Math.log10(dist);

    freqs.forEach(f => {
        const alpha = attenuationCoefficient(pressure, tempK, humidity, f);
        const airLoss = alpha * dist;
        const totalLoss = distanceLoss + airLoss;
        points.push({
            freq: f,
            mainMag: -totalLoss, 
            airLoss: -airLoss,
            distanceLoss: -distanceLoss
        });
    });
    return points;
};

const calculateImpulseResponse = (
    mainDist: number,
    subDist: number, 
    delayTowerDist: number,
    speedOfSound: number
): ImpulsePoint[] => {
    const mainTimeMs = (mainDist / speedOfSound) * 1000;
    const subTimeMs = (subDist / speedOfSound) * 1000;
    const delayTimeMs = (delayTowerDist / speedOfSound) * 1000;

    const points: ImpulsePoint[] = [];
    const windowStart = Math.min(mainTimeMs, subTimeMs) - 10;
    const windowEnd = Math.max(mainTimeMs, subTimeMs, delayTimeMs) + 20;
    
    const gaussian = (t: number, peakTime: number, width: number) => {
        return Math.exp(-Math.pow(t - peakTime, 2) / (2 * Math.pow(width, 2)));
    };

    for (let t = windowStart; t <= windowEnd; t += 0.5) {
        const mainE = gaussian(t, mainTimeMs, 0.5);
        const subE = gaussian(t, subTimeMs, 1.5);
        const delayE = delayTowerDist > 0 ? gaussian(t, delayTimeMs, 0.5) : 0;

        points.push({
            timeMs: parseFloat(t.toFixed(1)),
            mainEnergy: parseFloat(mainE.toFixed(3)),
            subEnergy: parseFloat(subE.toFixed(3)),
            delayEnergy: parseFloat(delayE.toFixed(3))
        });
    }
    return points;
};


// --- Advanced Acoustic Analysis ---

export const calculateAcousticAnalysis = (
  state: AppState,
  speedOfSound: number,
  totalPABoxes: number, 
  paModelData: SpeakerModel,
  subModelData: SpeakerModel
): AcousticAnalysis => {
  
  const lfCouplingGain = totalPABoxes > 1 ? 20 * Math.log10(totalPABoxes) : 0; 
  const maxTheoreticalSPL = paModelData.spl + lfCouplingGain;

  const subCouplingGain = state.subBoxCount > 1 ? 20 * Math.log10(state.subBoxCount) : 0;
  const maxSubSPL = subModelData.spl + subCouplingGain;

  // Power Alley Logic
  let powerAlleySPL = maxTheoreticalSPL;
  if (state.mainPASetup === 'stereo' && state.stageLayout === 'proscenium') {
      powerAlleySPL = (maxTheoreticalSPL - 3) + 6; // +6dB summation on center axis
  } else if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
      // In 360, center summation is massive (4 coherent sources at center)
      // Theoretical +12dB, but practically limited by phase. We warn about it.
      powerAlleySPL = maxTheoreticalSPL + 12; 
  }

  const distLoss = 20 * Math.log10(state.targetDistance);
  const paRequiredSPLAt1m = state.targetSPL + distLoss;

  // HEADROOM CALCULATION (NEW)
  const systemHeadroom = maxTheoreticalSPL - paRequiredSPLAt1m;
  const crestFactor = 18; // Standard Live Music Crest Factor dB (Pink Noise is 6, Live is 12-18)

  const arrayHeight = state.paBoxCount * 0.35; 
  const freqRef = 1000; 
  const lineArrayTransitionDist = (Math.pow(arrayHeight, 2) * freqRef) / (2 * speedOfSound);

  const hs = state.paHeight; 
  const hr = 1.7; 
  
  // New Ground Effect Calculation (Array of Notches)
  const groundEffect = calculateGroundEffect(hs, hr, state.targetDistance, state.groundType, speedOfSound);

  let splayTotalCoverage = 0;
  if (state.splayAngles && state.splayAngles.trim().length > 0) {
      const angles = state.splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
      const sumAngles = angles.reduce((a, b) => a + b, 0);
      splayTotalCoverage = sumAngles + paModelData.verticalDispersion;
  } else {
      splayTotalCoverage = paModelData.verticalDispersion;
  }

  const structuralWarnings: string[] = [];
  
  // --- EXPERT ACOUSTIC ANALYSES ---
  const roomModes: RoomMode[] = [];
  const reflections: ImageSourceReflection[] = [];
  let sti = 0.5; // Default

  if (state.venueType === 'indoor' && state.roomDimensions) {
      state.towers.forEach(t => {
          const tDist = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
          if (tDist > state.roomDimensions!.length) {
              structuralWarnings.push(`ERROR GEOMÉTRICO: Torre "${t.id}" a ${tDist.toFixed(1)}m excede la longitud del recinto (${state.roomDimensions!.length}m).`);
          }
      });
      // SMART ALERT: OMNI SUBS INDOOR
      if (state.subArrayMode === 'omni') {
          structuralWarnings.push("ALERTA ACÚSTICA: Subs OMNIDIRECCIONALES en recinto cerrado causarán acumulación masiva de graves en el escenario y rebotes en pared trasera. Considere CARDIOIDE (CSA).");
      }

      // Calculate Modes
      const modes = calculateRoomModes(state.roomDimensions.length, state.roomDimensions.width, state.roomDimensions.height);
      roomModes.push(...modes);
      
      // Check XOver collision
      const problemMode = modes.find(m => Math.abs(m.freq - state.crossoverFreq) < 5);
      if (problemMode) {
          structuralWarnings.push(`RESONANCIA CRÍTICA: Frecuencia de Crossover (${state.crossoverFreq}Hz) coincide con Modo ${problemMode.type} en ${problemMode.freq.toFixed(1)}Hz. Cambie el Xover.`);
      }

      // Calculate Reflections
      const refs = calculateImageSourceReflections(state.roomDimensions.length, state.roomDimensions.width, state.roomDimensions.height, state.paHeight, state.targetDistance);
      reflections.push(...refs);
      
      const highImpactRef = refs.filter(r => r.intelligibilityImpact === 'High');
      if (highImpactRef.length > 0) {
          structuralWarnings.push(`${highImpactRef.length} Reflexiones tempranas fuertes detectadas. Inteligibilidad (STI) degradada.`);
      }
  }

  // --- SAFETY WARNINGS (WIND & FOH) ---
  if (state.venueType === 'outdoor') {
      if (state.windSpeed > 10) structuralWarnings.push(`PELIGRO ESTRUCTURAL: Viento de ${(state.windSpeed * 3.6).toFixed(0)} km/h excede límites de operación segura.`);
      if (state.windSpeed > 15) structuralWarnings.push(`CRÍTICO: DETENER SHOW. Viento de ${(state.windSpeed * 3.6).toFixed(0)} km/h requiere bajar el PA inmediatamente.`);
      
      const isHeadwind = state.windDirection > 135 && state.windDirection < 225;
      const isCrosswind = (state.windDirection > 45 && state.windDirection < 135) || (state.windDirection > 225 && state.windDirection < 315);
      const acousticThreshold = 5.5; 

      if (state.windSpeed > acousticThreshold) {
          if (isHeadwind) structuralWarnings.push("CRÍTICO: REFRACCIÓN ASCENDENTE (Headwind). El viento está curvando el sonido hacia arriba. Se crearán zonas de sombra acústica que los delays no pueden corregir.");
          else if (isCrosswind) structuralWarnings.push("VIENTO CRUZADO CRÍTICO: La alineación de fase en HF será imposible/inestable. Se recomienda suma de potencia (Power Sum) en lugar de fase perfecta.");
      }
  }

  // --- FOH POSITION & TARGET SPL WARNINGS ---
  // Min Safe Distance for Line Array Coherence (~1.5x Array Height usually, simplified here)
  const minSafeFoh = Math.max(15, state.paHeight * 1.2);
  const maxSafeFoh = 50; // After this HF loss is too high for mixing

  if (state.fohDistance < minSafeFoh) {
      structuralWarnings.push(`FOH DEMASIADO CERCA: A ${state.fohDistance}m estás debajo del PA. Estás mezclando con demasiado "overhead" y poco sonido directo. Mínimo recomendado: ${minSafeFoh.toFixed(0)}m.`);
  } else if (state.fohDistance > maxSafeFoh) {
      structuralWarnings.push(`FOH DEMASIADO LEJOS: A ${state.fohDistance}m la absorción de HF es crítica. Mezclarás excesivamente brillante. Usa Nearfields.`);
  }
  
  if (state.targetSPL > 108) {
      structuralWarnings.push(`OBJETIVO SPL PELIGROSO: ${state.targetSPL}dB LEQ sostenido causará daño auditivo permanente y fatiga rápida. Estándar seguro: 98-102dB.`);
  }

  if (state.paBoxCount > 16) structuralWarnings.push(`Warning: Longitud de arreglo (${state.paBoxCount} cajas) extrema. Verifique rigging y zonas de compresión.`);
  if (maxTheoreticalSPL < paRequiredSPLAt1m) structuralWarnings.push(`ALERTA HEADROOM: El PA Principal no alcanza el objetivo de ${state.targetSPL}dB a ${state.targetDistance}m.`);
  
  // Power Alley Warning for Arena
  if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
      structuralWarnings.push("ALERTA ACÚSTICA: 'Power Flower' central. La suma de 4 arreglos en el centro creará un exceso masivo de graves (+12dB) y cancelaciones profundas en las diagonales.");
  }

  const criticalDistanceOutdoor = 25; 
  const distanceRatio = Math.min(1, criticalDistanceOutdoor / state.targetDistance);
  const windFactor = Math.max(0, 1 - (state.windSpeed / 20)); 
  const predictedCoherence = parseFloat((distanceRatio * windFactor).toFixed(2));

  let subArrayStats = null;
  const subFreq = 63; 
  const lambda = speedOfSound / subFreq;

  if (state.subArrayMode === 'cardioid') {
      const spacing = lambda / 4;
      const delayMs = (spacing / speedOfSound) * 1000;
      subArrayStats = {
          rearRejectionDB: 15, 
          requiredSpacing: spacing,
          requiredDelay: delayMs,
          description: "Configuración CSA (Cardioid Subwoofer Array). 1 caja invertida por cada 2 frontales. Delay aplicado a la caja trasera invertida."
      };
  } else if (state.subArrayMode === 'end-fire') {
      const spacing = lambda / 4;
      const delayMs = (spacing / speedOfSound) * 1000;
      subArrayStats = {
          rearRejectionDB: 12,
          requiredSpacing: spacing,
          requiredDelay: delayMs,
          description: "Configuración End-Fire. Línea de subs espaciados λ/4. Delay acumulativo hacia atrás para sumar al frente."
      };
  }

  const { rt60, criticalDistance } = calculateRoomAcoustics(state, state.paBoxCount, state.splayAngles);
  
  // STI Calculation (Approx)
  sti = calculateSTI(rt60, 105 - 85); // Assuming 105dB signal, 85dB noise floor

  let phaseShiftAtXover = 0;
  if (state.crossoverFilterType.includes('LR24')) phaseShiftAtXover = 360; 
  else if (state.crossoverFilterType.includes('BW24')) phaseShiftAtXover = 180; 
  else if (state.crossoverFilterType.includes('BW12')) phaseShiftAtXover = 90;
  else if (state.crossoverFilterType.includes('LR48')) phaseShiftAtXover = 720;

  const arrayCoupling = analyzeArrayCoupling(state.splayAngles, state.paBoxCount, paModelData.verticalDispersion);
  
  const tempK = state.temperature + KELVIN_C;
  const pressureKPa = 101.325 * Math.pow(1 - 2.25577e-5 * state.altitude, 5.25588);
  const frequencyResponse = calculateFrequencyResponse(state.targetDistance, tempK, state.humidity, pressureKPa);

  const mainSlant = Math.sqrt(Math.pow(state.targetDistance, 2) + Math.pow(hs - hr, 2));
  const subSlant = Math.sqrt(Math.pow(state.targetDistance + state.subDistance, 2) + Math.pow(0.5 - hr, 2));

  let delaySlant = 0;
  if (state.towers.length > 0) {
      const t = state.towers[0];
      const hM = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
      delaySlant = Math.sqrt(Math.pow(hM, 2) + Math.pow(t.height || 0, 2));
  }

  const impulseResponse = calculateImpulseResponse(mainSlant, subSlant, delaySlant, speedOfSound);

  // ESTIMATED CAPACITY & COVERAGE
  const coverageArea = state.stageWidth * state.targetDistance * (state.stageLayout === 'arena_360' ? 4 : 1);
  const density = state.groundType === 'crowd' || state.venueType === 'outdoor' ? 2.5 : 1.0;
  const estimatedCapacity = Math.floor(coverageArea * density);
  const coverageDepth = state.targetDistance; 
  
  // NEW: Complex Phase Alignment Calculation
  const phaseAlignment = calculateComplexAlignment(state.subDistance, state.crossoverFreq, speedOfSound, state.crossoverFilterType);

  // NEW: WST Analysis
  const wstAnalysis = analyzeWSTCriteria(state.paBoxCount, state.splayAngles);
  if (!wstAnalysis.isWSTCompliant) {
      structuralWarnings.push("FALLO WST: Splay angles excesivos rompen el acoplamiento de línea en HF.");
  }

  // NEW: Refraction
  const refraction = calculateRefraction(state.temperature, state.showtimeTemperature, state.targetDistance);

  // --- NEW: Calculate Harry Olson Line Directivity Penalty ---
  // Assume Target listener is at Ear Height (1.7m)
  // PA is at paHeight.
  // Angle off-axis = arctan((PA_H - Listener_H) / Dist)
  const dy = state.paHeight - 1.7;
  const offAxisAngleRad = Math.atan(dy / state.targetDistance);
  const offAxisAngleDeg = offAxisAngleRad * (180 / Math.PI);
  
  // Calculate loss at 8kHz (High Frequency critical zone)
  const length = state.paBoxCount * (paModelData.elementHeight || 0.3);
  const verticalCoveragePenalty = calculateLineSourceDirectivity(length, 8000, offAxisAngleDeg, speedOfSound);
  const offAxisColoration = verticalCoveragePenalty > 6;

  if (offAxisColoration) {
      structuralWarnings.push(`ALERTA DE COBERTURA: El punto objetivo está fuera del eje vertical del arreglo (${offAxisAngleDeg.toFixed(1)}°). Pérdida estimada en HF: ${verticalCoveragePenalty.toFixed(1)}dB.`);
  }

  return {
    maxTheoreticalSPL,
    maxSubSPL,
    powerAlleySPL,
    paRequiredSPLAt1m,
    lineArrayTransitionDist,
    groundEffect,
    splayTotalCoverage,
    structuralWarnings,
    predictedCoherence,
    subArrayStats,
    rt60,
    criticalDistance,
    phaseShiftAtXover,
    systemHeadroom,
    crestFactor,
    arrayCoupling,
    frequencyResponse,
    impulseResponse,
    estimatedCapacity, 
    coverageDepth,
    phaseAlignment, 
    roomModes,
    reflections,
    wstAnalysis,
    sti,
    refraction,
    verticalCoveragePenalty,
    offAxisColoration
  };
};

// --- Logistics Generator ---

export const generateLogisticsReport = (
  state: AppState,
  towers: AppState['towers'],
  rawWeightOfBoxes: number, 
  totalBoxes: number,
  mainArraySingleWeight: number 
): LogisticsReport => {
  
  // Calculate resources based on Multiplier
  const multiplier = getLayoutMultiplier(state.stageLayout);

  const mainChannels = state.stageLayout === 'proscenium' ? (state.mainPASetup === 'stereo' ? 2 : 1) : multiplier;
  const subChannels = 1; 
  
  // Fills Calculation
  let fillChannels = 0;
  let fillAmps = 0;
  let fillWeight = 0;
  let fillBoxes = 0;

  if (state.frontFill && state.frontFill.enabled) {
      const ffModel = Object.values(SPEAKER_MODELS).flat().find(m => m.name === state.frontFill.model);
      fillBoxes += state.frontFill.count;
      fillWeight += (ffModel?.weight || 20) * state.frontFill.count;
      fillChannels += 1; // Usually 1 mix
      fillAmps += Math.ceil(state.frontFill.count / 4);
  }

  if (state.outFill && state.outFill.enabled) {
      const ofModel = Object.values(SPEAKER_MODELS).flat().find(m => m.name === state.outFill.model);
      const totalOutfills = state.outFill.count * 2; // L+R
      fillBoxes += totalOutfills;
      fillWeight += (ofModel?.weight || 30) * totalOutfills;
      fillChannels += 2; // Stereo
      fillAmps += Math.ceil(totalOutfills / 4);
  }

  // Monitors Calculation
  let monAmps = 0;
  let monWeight = 0;
  if (state.monitorConfig) {
      if (state.monitorConfig.wedges?.enabled) {
          const wModel = Object.values(MONITOR_MODELS).flat().find(m => m.name === state.monitorConfig.wedges.model);
          const wCount = state.monitorConfig.wedges.count;
          monWeight += (wModel?.weight || 25) * wCount;
          monAmps += Math.ceil(wCount / 4); // Approx
      }
      if (state.monitorConfig.sidefills?.enabled) {
          const sModel = Object.values(MONITOR_MODELS).flat().find(m => m.name === state.monitorConfig.sidefills.model);
          const sCount = state.monitorConfig.sidefills.count;
          monWeight += (sModel?.weight || 30) * sCount;
          monAmps += Math.ceil(sCount / 2); // 2 per amp usually
      }
  }

  // Delay Channels
  const delayChannels = towers.reduce((acc, t) => acc + (t.count * multiplier * 2), 0); 
  const dspChannels = mainChannels + subChannels + fillChannels + delayChannels;

  // Main Amps
  const mainAmps = Math.ceil((state.paBoxCount * mainChannels) / 4);
  const subAmps = Math.ceil(state.subBoxCount / 2); 
  
  // Delay Amps
  const delayAmps = towers.reduce((acc, t) => acc + Math.ceil((t.boxCount * t.count * multiplier) / 4), 0);
  
  const amplifiers = mainAmps + subAmps + fillAmps + delayAmps + monAmps;
  const finalTotalBoxes = totalBoxes + fillBoxes;
  const finalTotalWeight = rawWeightOfBoxes + fillWeight + monWeight;

  // DISTRIBUTED SIGNAL LOGIC
  const isDistributed = ['arena_360', 'circular', 'thrust', 'traverse'].includes(state.stageLayout);
  const fohRunLength = Math.ceil((state.fohDistance + state.stageWidth/2) * 1.2); 
  
  const xlrMainRuns = [];
  if (isDistributed) {
       xlrMainRuns.push({ count: 2, length: fohRunLength, type: "Fiber Backbone / Redundant Ring" });
       xlrMainRuns.push({ count: multiplier, length: 50, type: "Zone Interconnects (CAT6/AES)" });
  } else {
       xlrMainRuns.push({ count: mainChannels + subChannels + fillChannels, length: fohRunLength, type: "Main Snake / Drive Lines" });
  }
  
  const xlrInterconnects: any[] = [];
  towers.forEach((t, i) => {
      const cableSlack = t.height ? t.height * 1.5 : 0;
      const baseRun = isDistributed ? 30 : t.distance * 1.1 + 20; 
      const run = Math.ceil(baseRun + cableSlack); 
      xlrInterconnects.push({ count: t.count * multiplier, length: run, type: `Delay Zone ${i+1} (${t.id})` });
  });

  const isLargeFormat = state.paModel.toLowerCase().includes('k1') || state.paModel.toLowerCase().includes('k2') || state.paModel.toLowerCase().includes('leo') || state.paModel.toLowerCase().includes('gsl');
  const bumperWeight = isLargeFormat ? SAFETY_CONSTANTS.BUMPER_WEIGHT_LARGE : SAFETY_CONSTANTS.BUMPER_WEIGHT_MEDIUM;
  
  const numMainArrays = mainChannels;
  const numDelayArrays = towers.reduce((acc, t) => acc + (t.count * multiplier), 0);
  const totalArrays = numMainArrays + numDelayArrays + (state.outFill?.enabled ? 2 : 0); // Outfills also have bumpers usually
  
  const totalBumperWeight = totalArrays * bumperWeight;
  const verticalRuns = (state.paBoxCount * 0.4 * numMainArrays) + towers.reduce((acc, t) => acc + (t.boxCount * 0.3 * t.count * multiplier), 0); 
  const totalCableWeight = (verticalRuns + (finalTotalBoxes * 2)) * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M; 
  
  const safeTotalWeight = finalTotalWeight + totalBumperWeight + totalCableWeight;

  // --- RIGGING ANALYSIS (Basic + Expert) ---
  const DYNAMIC_LOAD_FACTOR = 1.25; 
  const mainCableWeight = (state.paBoxCount * 0.4) * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M;
  const singleArrayTotalWeight = mainArraySingleWeight + bumperWeight + mainCableWeight;
  const loadPerPoint = (singleArrayTotalWeight * DYNAMIC_LOAD_FACTOR) / state.riggingPointsPerArray;
  
  const capacity = state.riggingCapPerPoint || 1000; 
  const usagePercent = (loadPerPoint / capacity) * 100;
  
  let safetyStatus: 'safe' | 'warning' | 'critical' = 'safe';
  if (usagePercent > 90) safetyStatus = 'critical';
  else if (usagePercent > 75) safetyStatus = 'warning';

  // Expert Vector Analysis
  // Need to estimate array side area for wind. 
  // Box side approx 0.5m x 0.3m = 0.15m2. Total area = count * 0.15.
  const arrayArea = state.paBoxCount * 0.15; 
  
  let bridleResult: RiggingVectorResult | undefined = undefined;
  if (state.bridleConfig && state.bridleConfig.enabled) {
      bridleResult = calculateRiggingVectors(singleArrayTotalWeight, state.bridleConfig, state.windSpeed, arrayArea);
      // Override basic status if bridle is critical
      if (bridleResult?.safetyStatus === 'critical') safetyStatus = 'critical';
  }

  // --- POWER ANALYSIS ---
  const avgWattsPerAmp = 3500;
  const totalWatts = amplifiers * avgWattsPerAmp;
  const pf = state.ampTopology === 'legacy_ab' ? 0.7 : 0.95;
  const volts = state.powerVoltage || 230;
  
  let requiredAmps = 0;
  let generatorRecommend = "";
  
  let l1 = 0, l2 = 0, l3 = 0;
  const ampsPerPhase = Math.floor(amplifiers / 3);
  const remainder = amplifiers % 3;
  l1 = ampsPerPhase + (remainder > 0 ? 1 : 0);
  l2 = ampsPerPhase + (remainder > 1 ? 1 : 0);
  l3 = ampsPerPhase;
  
  const currentL1 = (l1 * avgWattsPerAmp) / (volts * pf);
  const currentL2 = (l2 * avgWattsPerAmp) / (volts * pf);
  const currentL3 = (l3 * avgWattsPerAmp) / (volts * pf);
  
  const maxImbalance = Math.max(Math.abs(currentL1 - currentL2), Math.abs(currentL2 - currentL3), Math.abs(currentL3 - currentL1));
  const neutralCurrent = maxImbalance; 

  if (state.powerPhase === 'three') {
      requiredAmps = Math.max(currentL1, currentL2, currentL3); 
      generatorRecommend = `${Math.ceil(totalWatts/1000 * 1.25)} kVA Generator (3-Phase)`;
  } else {
      requiredAmps = totalWatts / (volts * pf);
      generatorRecommend = `${Math.ceil(totalWatts/1000 * 1.25)} kVA Generator (Single Phase)`;
      l1 = requiredAmps; l2 = 0; l3 = 0;
  }

  // New Dynamics using Exponential Model
  const electricalDynamics = calculateElectricalDynamics(requiredAmps, 2); // Assume 2h show

  // --- ELECTRICAL CABLE ---
  const speakerImpedance = 4;
  const cableLength = state.cableLengthMeters || 25; 
  const resistancePerM = CABLE_RESISTANCE_OHMS_PER_M[state.speakerCableGauge];
  const totalCableResistance = resistancePerM * cableLength * 2; 
  const voltageDropPct = (totalCableResistance / (totalCableResistance + speakerImpedance)) * 100;
  const ampOutputZ = speakerImpedance / AMP_DAMPING_FACTOR;
  const totalSourceZ = ampOutputZ + totalCableResistance;
  const effectiveDampingFactor = speakerImpedance / totalSourceZ;

  let electricalStatus: 'excellent' | 'good' | 'poor' | 'critical' = 'excellent';
  let electricalAdvice = "Sistema eléctrico optimizado.";

  if (effectiveDampingFactor < 20) {
      electricalStatus = 'critical';
      electricalAdvice = "CRÍTICO: Damping Factor < 20. Los graves sonarán sin control ('bofos'). Sube a cable 8AWG o acerca los amplificadores a menos de 10-15m.";
  }
  else if (effectiveDampingFactor < 50) {
      electricalStatus = 'poor';
      electricalAdvice = "PRECAUCIÓN: Damping Factor bajo (<50). Pérdida de definición en transientes. Se recomienda aumentar el calibre a 10AWG.";
  }
  else if (effectiveDampingFactor < 100) electricalStatus = 'good';

  // --- NETWORK ANALYSIS ---
  const { sampleRate, bitDepth, channelCount, protocol } = state.networkConfig || { sampleRate: 48000, bitDepth: 24, channelCount: 64, protocol: 'dante' };
  const protocolMultiplier = protocol === 'dante' ? DIGITAL_AUDIO.DANTE_OVERHEAD : DIGITAL_AUDIO.AVB_OVERHEAD;
  
  const rawMbps = (sampleRate * bitDepth * channelCount) / 1000000;
  const totalMbps = rawMbps * protocolMultiplier;
  
  let linkStatus: '100Mbps OK' | '1Gbps Required' | 'Critical' = '100Mbps OK';
  if (totalMbps > 90) linkStatus = '1Gbps Required';
  if (totalMbps > 900) linkStatus = 'Critical';

  // --- FOH AUDIT ---
  const fohMessages: string[] = [];
  let fohStatus: 'safe' | 'warning' | 'critical' = 'safe';

  // 1. Matrix Outputs Calculation
  let matrixOutputsNeeded = 0;
  if (state.stageLayout === 'proscenium') {
      matrixOutputsNeeded += state.mainPASetup === 'stereo' ? 2 : 1; 
  } else {
      matrixOutputsNeeded += multiplier; 
  }
  matrixOutputsNeeded += 1; // Subs
  matrixOutputsNeeded += towers.length; 
  if (state.frontFill?.enabled) matrixOutputsNeeded += 1;
  if (state.outFill?.enabled) matrixOutputsNeeded += 2;

  // 2. Hardware Comparison
  const processorName = state.fohConfig.driveProcessor || 'Lake LM44';
  const processorCaps = DRIVE_PROCESSOR_CAPS[processorName] || { inputs: 4, outputs: 4 };

  if (matrixOutputsNeeded > processorCaps.outputs) {
      fohStatus = 'critical';
      fohMessages.push(`FOH ALERT: El diseño requiere ${matrixOutputsNeeded} salidas de matriz, pero el ${processorName} solo tiene ${processorCaps.outputs}. Añada unidades o cambie procesador.`);
  }

  // 3. Snake Length Validation
  const snakeType = state.fohConfig.snakeType;
  if (snakeType === 'analog_copper' && state.fohDistance > SNAKE_LIMITS.ANALOG_COPPER_MAX_M) {
      fohStatus = 'warning';
      fohMessages.push(`SNAKE ALERT: Manguera analógica de ${state.fohDistance}m causará pérdida severa de HF (filtro paso bajo capacitivo). Use digital o buffer activo.`);
  } else if (snakeType === 'digital_cat6' && state.fohDistance > SNAKE_LIMITS.DIGITAL_CAT6_MAX_M) {
      fohStatus = 'critical';
      fohMessages.push(`DATA ALERT: Manguera CAT6 de ${state.fohDistance}m excede el límite Ethernet (90-100m). Riesgo de pérdida de reloj/audio. Use Fibra.`);
  }

  const crew: string[] = ["1x FOH Engineer", "1x System Engineer (SE)"];
  if (finalTotalBoxes > 16) crew.push("1x Monitor Engineer");
  if (finalTotalBoxes > 24 || towers.length > 2) crew.push("1x RF/Comms Tech");
  const totalMotors = totalArrays * 2;
  crew.push("1x Head Rigger");
  if (totalMotors > 4) {
      const upRiggers = Math.ceil(totalMotors / 6); 
      const downRiggers = Math.ceil(upRiggers * 1.5);
      crew.push(`${upRiggers}x Up Riggers`);
      crew.push(`${downRiggers}x Down Riggers`);
  } else {
      crew.push("2x General Riggers");
  }
  const paTechs = Math.ceil(totalArrays / 2);
  crew.push(`${Math.max(2, paTechs)}x PA Fly Techs`);
  const hands = Math.ceil(finalTotalBoxes / 6) + 4; 
  crew.push(`${hands}x Stagehands (Load/Unload)`);
  
  const patchList = generatePatchList(state, towers);

  return {
    totalWeight: Math.ceil(safeTotalWeight),
    totalBoxes: finalTotalBoxes,
    dspChannels,
    amplifiers,
    cabling: {
      xlrMainRuns,
      xlrInterconnects,
      speakerRuns: finalTotalBoxes
    },
    crew,
    powerAnalysis: {
        totalWatts,
        totalAmps: Math.ceil(requiredAmps),
        voltage: volts,
        phase: state.powerPhase,
        generatorRecommend,
        groundWarning: !state.powerGroundCheck,
        phaseLoad: { l1: Math.ceil(currentL1), l2: Math.ceil(currentL2), l3: Math.ceil(currentL3), neutral: Math.ceil(neutralCurrent) },
        phaseBalanced: neutralCurrent < (requiredAmps * 0.2),
        powerFactorUsed: pf
    },
    riggingAnalysis: {
        weightPerMainArray: Math.ceil(singleArrayTotalWeight),
        loadPerPoint: Math.ceil(loadPerPoint), // Now includes dynamic factor
        capacityPerPoint: capacity,
        safetyStatus,
        safetyMargin: parseFloat(usagePercent.toFixed(1)),
        bridleDetails: bridleResult // New Expert Result
    },
    electricalAnalysis: {
        cableResistance: totalCableResistance,
        voltageDropPct,
        effectiveDampingFactor,
        status: electricalStatus,
        advice: electricalAdvice 
    },
    powerDynamics: electricalDynamics, // Uses updated physics
    networkAnalysis: {
        bandwidthMbps: parseFloat(totalMbps.toFixed(2)),
        linkStatus,
        description: `Using ${protocol.toUpperCase()} @ ${sampleRate/1000}kHz/${bitDepth}bit. ${totalMbps > 90 ? 'Requires Gigabit Switches.' : 'Standard 100Mbps OK.'}`
    },
    fohValidation: {
        status: fohStatus,
        matrixOutputsNeeded,
        matrixOutputsAvailable: processorCaps.outputs,
        messages: fohMessages
    },
    powerRequirements: `${(totalWatts / 1000).toFixed(1)}kW @ ${volts}V (${state.powerPhase === 'three' ? '3-Phase' : '1-Phase'})`,
    patchList
  };
};
