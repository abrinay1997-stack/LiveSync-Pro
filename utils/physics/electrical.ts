import { ElectricalDynamics, AppState, PatchLine } from '../../types';

export interface BreakerSpec {
  id: string;
  zone: string;
  rating: number; // Amperes
  type: '1P' | '2P' | '3P' | '4P'; // Poles
  curve: 'B' | 'C' | 'D'; // MCB curve
  devices: string[];
  estimatedCurrent: number;
  utilization: number; // Percentage
  cableSize: string; // AWG or mm²
  protectionType: 'MCB' | 'RCD+MCB' | 'RCBO';
  phase: 'L1' | 'L2' | 'L3' | 'L1+L2+L3';
}

export interface ElectricalDistribution {
  mainBreaker: {
    rating: number;
    type: '3P' | '4P';
    busbarRating: number;
  };
  breakers: BreakerSpec[];
  inrushCurrent: {
    peak: number;
    duration: number; // ms
    generatorCanHandle: boolean;
  };
  protections: {
    hasRCD: boolean;
    hasSurgeProtection: boolean;
    hasIsolation: boolean;
  };
  cableSpecs: {
    mainFeeder: { size: string; length: number; type: string };
    subFeeders: { zone: string; size: string; length: number }[];
  };
  earthing: {
    system: 'TN-S' | 'TN-C-S' | 'TT' | 'IT';
    earthStakeRequired: boolean;
    earthCableSize: string;
  };
}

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

/**
 * Calculate breaker size based on load and cable protection
 * NEC/IEC rule: Breaker should be 125% of continuous load
 */
export const calculateBreakerSize = (loadCurrent: number): number => {
  const requiredRating = loadCurrent * 1.25; // 125% rule

  // Standard breaker sizes (Amperes)
  const standardSizes = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250];

  return standardSizes.find(size => size >= requiredRating) || 250;
};

/**
 * Calculate cable size based on current and length
 * Returns AWG for US, mm² for EU
 */
export const calculateCableSize = (
  current: number,
  lengthMeters: number,
  maxVoltageDrop: number = 3.0, // 3% max
  voltage: number = 230
): { awg: string; mm2: string } => {
  // Simplified calculation for copper cable
  // Resistance per meter varies by size
  const cableSizes = [
    { awg: '14', mm2: '2.5', resistance: 0.0072 }, // Ω/m @ 75°C
    { awg: '12', mm2: '4', resistance: 0.0045 },
    { awg: '10', mm2: '6', resistance: 0.0028 },
    { awg: '8', mm2: '10', resistance: 0.0018 },
    { awg: '6', mm2: '16', resistance: 0.0011 },
    { awg: '4', mm2: '25', resistance: 0.00070 },
    { awg: '2', mm2: '35', resistance: 0.00050 },
    { awg: '1/0', mm2: '50', resistance: 0.00035 },
    { awg: '2/0', mm2: '70', resistance: 0.00025 },
    { awg: '3/0', mm2: '95', resistance: 0.00018 },
  ];

  const maxVoltageDropVolts = (voltage * maxVoltageDrop) / 100;

  for (const cable of cableSizes) {
    // Round trip (2x length)
    const totalResistance = cable.resistance * lengthMeters * 2;
    const voltageDrop = current * totalResistance;

    if (voltageDrop <= maxVoltageDropVolts) {
      return { awg: cable.awg, mm2: cable.mm2 };
    }
  }

  return { awg: '4/0', mm2: '120' }; // Largest size if nothing fits
};

/**
 * Generate professional electrical distribution plan
 */
export const generateElectricalDistribution = (
  state: AppState,
  patchList: PatchLine[],
  totalAmplifiers: number,
  avgWattsPerAmp: number,
  phaseLoads: { l1: number; l2: number; l3: number },
  powerFactor: number,
  inrushMultiplier: number
): ElectricalDistribution => {
  const voltage = state.powerVoltage || 230;
  const pf = powerFactor;
  const totalCurrent = (totalAmplifiers * avgWattsPerAmp) / (voltage * pf);

  // Calculate inrush using REAL multiplier from amplifier datasheet (CONSERVATIVE)
  const inrushAmps = totalAmplifiers * avgWattsPerAmp / (voltage * pf) * inrushMultiplier;

  // Main breaker sizing
  const mainBreakerRating = calculateBreakerSize(totalCurrent);
  const busbarRating = Math.ceil(mainBreakerRating * 1.25); // 125% of breaker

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
    // Each amplifier channel ≈ 3500W / 4 channels = 875W per channel
    const channelsInZone = patches.length;
    const wattsPerChannel = 875;
    const zoneWatts = channelsInZone * wattsPerChannel;
    const zoneCurrent = zoneWatts / (voltage * pf);

    const breakerRating = calculateBreakerSize(zoneCurrent);
    const utilization = (zoneCurrent / breakerRating) * 100;

    // Determine phase assignment (rotate for balance)
    const phases: ('L1' | 'L2' | 'L3')[] = ['L1', 'L2', 'L3'];
    const assignedPhase = phases[phaseRotation % 3];
    phaseRotation++;

    // Cable sizing (assume 30m average run)
    const cableLength = 30;
    const cableSize = calculateCableSize(zoneCurrent, cableLength, 3.0, voltage);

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
      cableSize: `${cableSize.awg}AWG (${cableSize.mm2}mm²)`,
      protectionType,
      phase: assignedPhase
    });
  });

  // FOH/Console breaker (if not already in zones)
  const hasFOHBreaker = breakers.some(b => b.zone.toLowerCase().includes('foh'));
  if (!hasFOHBreaker) {
    const fohCurrent = 10; // Conservative estimate for console + DSP + network
    const fohBreaker = calculateBreakerSize(fohCurrent);
    const fohCable = calculateCableSize(fohCurrent, 50, 3.0, voltage);

    breakers.push({
      id: `BRK-FOH`,
      zone: 'FOH Console & DSP',
      rating: fohBreaker,
      type: '2P',
      curve: 'B', // Type B for electronic loads
      devices: [`${state.fohConfig.consoleModel}`, `${state.fohConfig.driveProcessor}`, 'Network Switch'],
      estimatedCurrent: fohCurrent,
      utilization: (fohCurrent / fohBreaker) * 100,
      cableSize: `${fohCable.awg}AWG (${fohCable.mm2}mm²)`,
      protectionType: 'RCBO', // Combined RCD+MCB for personnel safety
      phase: 'L1'
    });
  }

  // Main feeder cable
  const mainCableLength = 10; // Typically short from generator to distro
  const mainCable = calculateCableSize(totalCurrent, mainCableLength, 2.0, voltage);

  // Sub-feeders per zone
  const subFeeders = breakers.map(b => ({
    zone: b.zone,
    size: b.cableSize,
    length: 30 // Average estimate
  }));

  // Earthing system (depends on region)
  const earthingSystem = state.venueType === 'outdoor' ? 'TT' : 'TN-S';
  const earthStakeRequired = earthingSystem === 'TT';
  const earthCableSize = calculateCableSize(totalCurrent / 2, 5, 5.0, voltage).mm2; // Earth is half size of phase

  // Generator can handle check
  const generatorRatedAmps = totalCurrent * 1.5; // 150% sizing
  const generatorCanHandle = inrushAmps <= generatorRatedAmps * 2;

  return {
    mainBreaker: {
      rating: mainBreakerRating,
      type: state.powerPhase === 'three' ? '4P' : '3P', // Changed from 2P to 3P for single phase distribution
      busbarRating
    },
    breakers,
    inrushCurrent: {
      peak: parseFloat(inrushAmps.toFixed(1)),
      duration: 30, // ms
      generatorCanHandle
    },
    protections: {
      hasRCD: breakers.some(b => b.protectionType.includes('RCD')),
      hasSurgeProtection: true, // Recommended for all PA systems
      hasIsolation: true // Main isolator required
    },
    cableSpecs: {
      mainFeeder: {
        size: `${mainCable.awg}AWG (${mainCable.mm2}mm²)`,
        length: mainCableLength,
        type: state.powerPhase === 'three' ? '4-Core (L1+L2+L3+N+PE)' : '3-Core (L+N+PE)'
      },
      subFeeders
    },
    earthing: {
      system: earthingSystem,
      earthStakeRequired,
      earthCableSize: `${earthCableSize}mm²`
    }
  };
};