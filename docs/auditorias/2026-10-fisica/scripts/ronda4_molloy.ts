// Ronda 4 (2026-10-18): Q de Molloy frente a 36000/(H·V) y efecto en Dc y STI de la sala de referencia.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda4_molloy.ts
import { molloyDirectivityFactor, calculateRoomAcoustics } from '../../../../utils/physics/acoustics';
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import type { AppState } from '../../../../types';

for (const [h, v] of [[90, 50], [90, 40], [70, 46], [90, 46], [120, 60], [180, 180]]) {
    console.log(`${h}° × ${v}°: Molloy ${molloyDirectivityFactor(h, v).toFixed(3)} | 36000/(H·V) ${(36000 / (h * v)).toFixed(3)}`);
}
const indoor: AppState = { ...REFERENCE_STATE, venueType: 'indoor', venueOccupancy: 100 };
const ra = calculateRoomAcoustics(indoor, indoor.paBoxCount, indoor.splayAngles);
const oldQ = 36000 / (90 * 46);
const oldDc = 0.057 * Math.sqrt((ra.volume ?? 0) / ra.rt60) * Math.sqrt(oldQ);
console.log(`\nSala de referencia (30×20×10 m, 100 % de ocupación, K2 70° × (10° + 36°)): T ${ra.rt60.toFixed(2)} s`);
console.log(`Q ${oldQ.toFixed(2)} → ${ra.directivityQ!.toFixed(2)}; Dc ${oldDc.toFixed(2)} → ${ra.criticalDistance.toFixed(2)} m`);
const sim = runSystemSimulation(indoor);
console.log(`STI (motor completo): ${sim.acousticAnalysis.sti}`);
