import { MATERIAL_ABSORPTION, GROUND_ABSORPTION } from '../../constants';
import { AppState, RoomMode, ImageSourceReflection, WSTAnalysis, RefractionAnalysis, ArrayCouplingResult } from '../../types';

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

// --- OCCUPANCY ACOUSTIC CORRECTION ---
/**
 * Calculates the acoustic impact of venue occupancy on temperature, humidity, and absorption
 * Based on ISO 9613-1, Beranek "Concert Halls and Opera Houses", and Long "Architectural Acoustics"
 *
 * @param baseTemperature - Measured on-site temperature (°C)
 * @param baseHumidity - Measured on-site humidity (%)
 * @param occupancyPercent - Percentage of venue filled (0-100)
 * @param venueType - Type of venue (affects ventilation)
 * @param estimatedCapacity - Calculated maximum capacity
 * @returns Corrected environmental parameters
 */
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

    // ABSORPTION COEFFICIENT CORRECTION
    // ISO 9613-1: Human bodies act as absorbers
    // Sabine absorption: α ≈ 0.50-0.60 m² per person @ HF (2-8kHz)
    // This increases atmospheric attenuation

    // Additional attenuation in dB/100m for different frequencies
    // Based on crowd density blocking direct sound paths
    const crowdAbsorption = {
        '1000Hz': occupancyFraction * 0.05,  // +0.05 dB/100m at 100% occupancy
        '2000Hz': occupancyFraction * 0.08,
        '4000Hz': occupancyFraction * 0.12,  // HF most affected
        '8000Hz': occupancyFraction * 0.15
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
            hfAbsorptionImpact: crowdAbsorption['4000Hz'] > 0.08 ? 'significant' : crowdAbsorption['4000Hz'] > 0.03 ? 'moderate' : 'minimal'
        }
    };
};