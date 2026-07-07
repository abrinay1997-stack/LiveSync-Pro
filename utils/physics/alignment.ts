import { AppState, DriftAnalysis, PhaseAlignmentResult } from '../../types';
import { calculatePhysics, attenuationCoefficient } from '../physics';
import { getFilterRelativePhaseDeg, getFilterGroupDelayMs, filterRequiresPolarityInversion } from './crossoverFilters';

// --- Temporal Drift Calculation (Time Alignment Stability) ---
export const calculateTemporalDrift = (
  currentPhysics: { speedOfSound: number, tempK: number, pressure: number },
  state: AppState,
  towers: AppState['towers']
): DriftAnalysis | null => {
  if (state.showtimeTemperature === state.temperature) return null;

  const altM = state.altitudeUnit === 'ft' ? state.altitude * 0.3048 : state.altitude;
  // Uses calculatePhysics from parent to simulate showtime conditions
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

// --- EXPERT LEVEL: Complex Phase Alignment (Crossover) ---
export const calculateComplexAlignment = (
  subDistance: number,
  crossoverFreq: number,
  speedOfSound: number,
  filterType: string = 'LR24'
): PhaseAlignmentResult => {
  // Early return only if crossover frequency is invalid
  if (crossoverFreq === 0) {
      return {
        phaseDelta: 0,
        timeOffset: 0,
        summationDB: 6,
        polarityInvert: false,
        filterGroupDelay: 0,
        recommendedSubDelay: 0,
        recommendedPolarity: 'normal'
      };
  }

  const wavelength = speedOfSound / crossoverFreq;
  const timeFlight = (subDistance / speedOfSound) * 1000; // ms
  const physicalPhaseDeg = (subDistance / wavelength) * 360;

  // Fase relativa LP−HP en fc desde la fuente única de verdad (crossoverFilters.ts)
  const filterPhaseDeg = getFilterRelativePhaseDeg(filterType);
  // Group delay informativo (NO se suma a la alineación: LP y HP comparten
  // group delay similar en fc, no hay nada que compensar entre ramas)
  const groupDelayMs = getFilterGroupDelayMs(filterType, crossoverFreq);

  // Handle perfect alignment case (zero distance)
  if (subDistance === 0) {
      const needsInversion = filterRequiresPolarityInversion(filterType);
      return {
        phaseDelta: filterPhaseDeg % 360,
        timeOffset: 0,
        summationDB: 6, // Perfect coherent summation (physical), filter phase may affect at crossover
        polarityInvert: needsInversion,
        filterGroupDelay: parseFloat(groupDelayMs.toFixed(2)),
        // Sin offset físico no hay delay que compensar. El group delay del LP
        // NO se suma: la rama HP del main tiene un group delay similar en fc.
        recommendedSubDelay: 0,
        recommendedPolarity: needsInversion ? 'inverted' : 'normal'
      };
  }

  // Include BOTH physical phase AND filter phase in coherent summation
  // This is critical for accurate sub/main alignment predictions
  const totalRelativePhase = (physicalPhaseDeg + filterPhaseDeg) % 360; 
  
  const deltaRad = (totalRelativePhase * Math.PI) / 180;
  let magnitude = Math.sqrt(2 + 2 * Math.cos(deltaRad));
  let summationDB = 20 * Math.log10(magnitude);
  
  const deltaRadInv = ((totalRelativePhase + 180) * Math.PI) / 180;
  const magnitudeInv = Math.sqrt(2 + 2 * Math.cos(deltaRadInv));
  const summationDBInv = 20 * Math.log10(magnitudeInv);
  
  const recommendInvert = summationDBInv > summationDB;

  const finalSum = recommendInvert ? summationDBInv : summationDB;

  // Generate warnings based on ORIGINAL coupling (before polarity correction)
  // This alerts the user even if polarity inversion improves the result
  let warning = "";
  if (summationDB < -3) {
    warning = "Destructive Interference (Cancellation)";
  } else if (summationDB < 3) {
    warning = "Poor Coupling (Comb Filtering)";
  }

  // Override warning if final sum is critically bad
  if (finalSum < -3) warning = "Critical Cancellation - Check Distance";

  // Delay recomendado = SOLO el tiempo de vuelo físico. La versión anterior
  // sumaba también groupDelayMs (medio período en LR24): aplicada literal,
  // dejaba al sub 180° respecto al main en fc → cancelación en el crossover.
  // Ambas ramas del filtro comparten group delay en fc; no hay nada que
  // compensar entre ellas. La polaridad recomendada acompaña a ESTE delay
  // (offset físico compensado → queda solo la fase del filtro).
  const recommendedSubDelay = timeFlight;
  const recommendedPolarity = filterRequiresPolarityInversion(filterType) ? 'inverted' : 'normal';

  return {
      phaseDelta: parseFloat(totalRelativePhase.toFixed(1)),
      timeOffset: parseFloat(timeFlight.toFixed(2)),
      summationDB: parseFloat(finalSum.toFixed(1)),
      polarityInvert: recommendInvert,
      filterGroupDelay: parseFloat(groupDelayMs.toFixed(2)),
      warning: warning || undefined,
      recommendedSubDelay: parseFloat(recommendedSubDelay.toFixed(2)),
      recommendedPolarity: recommendedPolarity as 'normal' | 'inverted'
  };
};

// --- Level Alignment (Gain Shading) ---
export const calculateGainShading = (
  mainMaxSPL: number,
  towerMaxSPL: number,
  distanceMeters: number
): number => {
  const mainFalloff = 20 * Math.log10(distanceMeters);
  const mainSPLAtTower = mainMaxSPL - mainFalloff;
  // Target: Tower should be +3dB over Main PA at that position for seamless transition
  const targetTowerLevel = mainSPLAtTower + 3;
  const trim = targetTowerLevel - towerMaxSPL;
  return trim;
};