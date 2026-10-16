import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
const r = runSystemSimulation(REFERENCE_STATE).acousticAnalysis;
console.log('verticalCoveragePenalty', r.verticalCoveragePenalty.toFixed(1), 'offAxisColoration', r.offAxisColoration, 'lfCoupling', r.lfCouplingGain.toFixed(1), 'hfCoupling', r.hfCouplingGain.toFixed(1), 'maxTheoreticalSPL', r.maxTheoreticalSPL.toFixed(1), 'transition', r.lineArrayTransitionDist.toFixed(1));
console.log('warnings:', r.structuralWarnings.filter(w => /COBERTURA|WST|HF|RESON/.test(w)));
for (const t of [15, 20, 25, 35]) {
  const rr = runSystemSimulation({ ...REFERENCE_STATE, targetDistance: t } as any).acousticAnalysis;
  console.log('target', t, 'penalty', rr.verticalCoveragePenalty.toFixed(1));
}
