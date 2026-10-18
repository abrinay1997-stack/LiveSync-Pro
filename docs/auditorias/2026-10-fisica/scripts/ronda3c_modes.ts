// Ronda 3C (2026-10-17): análisis modal del proyecto de referencia en interior.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3c_modes.ts
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import { countRoomModes, weylModeCount, calculateRoomModes } from '../../../../utils/physics/acoustics';

console.log('30x20x10 m, <=200 Hz: exacto', countRoomModes(30, 20, 10, 200), 'lista', calculateRoomModes(30, 20, 10, 200).length,
  'Weyl', weylModeCount(30, 20, 10, 200).toFixed(1));
for (const occ of [0, 100]) {
  const st = { ...REFERENCE_STATE, venueType: 'indoor' as const, venueOccupancy: occ };
  const aa = runSystemSimulation(st).acousticAnalysis;
  console.log(`indoor occ ${occ}%:`, aa.roomModeAnalysis, 'modos listados', aa.roomModes.length,
    'máx', aa.roomModes.at(-1)?.freq.toFixed(1),
    'avisos de resonancia', aa.structuralWarnings.filter(w => w.startsWith('RESONANCIA')));
  const eq = aa.roomEQCorrection;
  console.log('  notches EQ', eq?.points.filter(p => p.filterType === 'Notch').map(p => p.frequency.toFixed(1)));
}
