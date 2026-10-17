// Ronda 3B: trim de torres con directividad por elemento (proyecto de referencia).
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3b_trim.ts
import {
  calculateTowerGainTrim, buildArrayElements, elementsEnergyLevelAtPoint, TOWER_TRIM_REFERENCE_FREQUENCY_HZ
} from '../../../../utils/physics';
import { findSpeakerModel } from '../../../../constants';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';

const env = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.51 };
const r = calculateTowerGainTrim(REFERENCE_STATE, 0, env.speedOfSound, env)!;
console.log({
  trimDb: r.trimDb.toFixed(2),
  mainLevelAtRefDb: r.mainLevelAtRefDb.toFixed(2),
  towerLevelAtRefDb: r.towerLevelAtRefDb.toFixed(2),
  referencePoint: r.referencePoint,
  levelOffsetDb: r.levelOffsetDb
});

const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model;
const els = buildArrayElements(REFERENCE_STATE, pa, env.speedOfSound);
const main = els.filter(e => e.group?.startsWith('pa-'));
const tower = els.filter(e => e.group?.startsWith('tower-0-')).map(e => ({ ...e, gain: r.trimDb }));
for (const depth of [62, 66, 70, 80, 90]) {
  const p = { x: -8, y: depth, z: 1.7 };
  const lm = elementsEnergyLevelAtPoint(main, p, TOWER_TRIM_REFERENCE_FREQUENCY_HZ, env);
  const lt = elementsEnergyLevelAtPoint(tower, p, TOWER_TRIM_REFERENCE_FREQUENCY_HZ, env);
  console.log(`y=${depth} m: main ${lm.toFixed(1)} dB, torre+trim ${lt.toFixed(1)} dB, torre−main ${(lt - lm).toFixed(1)} dB`);
}
