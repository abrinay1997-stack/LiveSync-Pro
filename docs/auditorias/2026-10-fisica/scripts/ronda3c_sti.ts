// Ronda 3C (2026-10-17): STI del proyecto de referencia antes/después.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3c_sti.ts
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import { calculateSTI, calculateSTIDetailed } from '../../../../utils/physics/acoustics';

const out = runSystemSimulation(REFERENCE_STATE);
console.log('outdoor ref: STI', out.acousticAnalysis.sti, out.acousticAnalysis.stiDetails);

const indoor = { ...REFERENCE_STATE, venueType: 'indoor' as const, venueOccupancy: 100 };
const inRes = runSystemSimulation(indoor);
console.log('indoor ref (100 %): STI', inRes.acousticAnalysis.sti, 'rt60', inRes.acousticAnalysis.rt60.toFixed(2),
  'Dc', inRes.acousticAnalysis.criticalDistance.toFixed(1), inRes.acousticAnalysis.stiDetails);
console.log('indoor ref (100 %) antes (campo difuso, SNR 20):', calculateSTI(inRes.acousticAnalysis.rt60, 20));

for (const T of [0.5, 1, 2, 4]) {
  const d = calculateSTIDetailed({ rt60: T, snrDb: 20, directToReverberant: 0 }).sti;
  const q1 = calculateSTIDetailed({ rt60: T, snrDb: 20, directToReverberant: 1 }).sti;
  console.log(`T=${T}s SNR=20: difuso ${d.toFixed(4)} | r=Dc ${q1.toFixed(4)}`);
}
