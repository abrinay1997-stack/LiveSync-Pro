// Ronda 3C (2026-10-17): cobertura vertical HF del arreglo curvo frente al sinc de línea recta.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3c_olson.ts
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import { curvedArrayHfPenalty, calculateLineSourceDirectivity } from '../../../../utils/physics/helpers';

for (const d of [15, 20, 25, 30, 35]) {
  const aa = runSystemSimulation({ ...REFERENCE_STATE, targetDistance: d }).acousticAnalysis;
  const angle = Math.atan((REFERENCE_STATE.paHeight - 1.7) / d) * 180 / Math.PI;
  console.log(`objetivo ${d} m: antes (línea recta) ${calculateLineSourceDirectivity(12 * 0.35, 8000, angle, 343.51).toFixed(1)} dB; ahora ${aa.verticalCoveragePenalty.toFixed(2)} dB; aviso ${aa.offAxisColoration}`);
}
const straight = curvedArrayHfPenalty({ boxCount: 12, splayAnglesDeg: new Array(11).fill(0), elementHeight: 0.35, arrayCenterHeight: 6, listenerDistance: 30, listenerHeight: 1.7, frequency: 8000, speedOfSound: 343 });
console.log('arreglo recto a 30 m:', straight);
