import { ElectricalDynamics } from '../../types';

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