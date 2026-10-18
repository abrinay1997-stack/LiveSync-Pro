// Ronda 3C (2026-10-17): contornos de subgraves como fuentes imagen.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3c_subs.ts
import {
  calculateBoundaryCoupling, calculateSubwooferPressureContribution, calculateTotalSubwooferPressure
} from '../../../../utils/physics/subwoofer/subwooferPhysics';
import { calculateSubwooferAnalysis } from '../../../../utils/physics/subwoofer';
import type { SubwooferElement, BoundaryCoupling } from '../../../../utils/physics/subwoofer/types';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import { findSpeakerModel } from '../../../../constants';

const C = 343;
const sub = (pos: { x: number; y: number; z: number }, coupling: BoundaryCoupling, space?: 'half-space' | 'full-space'): SubwooferElement => ({
  id: 's', position: pos, orientation: 0, model: 't', nominalSPL: 145, delay: 0, polarity: 'normal', gain: 0,
  boundaryCoupling: coupling, mutualCouplingFactor: 1, role: 'single', groupIndex: 0, splReferenceSpace: space
});

// Modelo anterior (λ/4): reproducido para el "antes"
const oldCoupling = (h: number, wall: number | null, f: number) => {
  const q = C / f / 4;
  const n = [h < q, wall !== null && wall < q].filter(Boolean).length;
  let g = n === 2 ? 12 : n === 1 ? 6 : 0;
  if (f > 100) g -= Math.min(g, (f - 100) / 50);
  if (wall !== null && wall < q && wall / q > 0.5) g -= (wall / q - 0.5) * 4;
  return Math.max(0, g);
};
console.log('pared trasera 1.07 m @80 Hz: antes', oldCoupling(0, 1.07, 80).toFixed(2), 'dB; ahora', calculateBoundaryCoupling(0, 1.07, null, 80, C).couplingGain.toFixed(2), 'dB');
const ground = calculateBoundaryCoupling(0, null, null, 80, C);
const wall = calculateBoundaryCoupling(0, 1.07, null, 80, C);
for (const obs of [{ x: 0, y: 30, z: 1.2 }, { x: 10, y: 20, z: 1.2 }, { x: 0, y: 10, z: 1.2 }]) {
  const a = calculateSubwooferPressureContribution(sub({ x: 0, y: 0, z: 0 }, ground, 'half-space'), obs, 80, C).spl;
  const b = calculateSubwooferPressureContribution(sub({ x: 0, y: 0, z: 0 }, wall, 'half-space'), obs, 80, C).spl;
  console.log(`obs ${JSON.stringify(obs)}: sin pared ${a.toFixed(2)} dB, con pared 1.07 m ${b.toFixed(2)} dB, Δ ${(b - a).toFixed(2)} dB`);
}
for (const f of [40, 60, 80, 100, 120, 160]) {
  console.log(`f ${f} Hz: ganancia pared 1.07 m + suelo (informativa) ${calculateBoundaryCoupling(0, 1.07, null, f, C).couplingGain.toFixed(2)} dB; antes ${oldCoupling(0, 1.07, f).toFixed(2)} dB`);
}
const s1 = calculateSubwooferPressureContribution(sub({ x: 0, y: 0, z: 0 }, ground, 'half-space'), { x: 0, y: 20, z: 1.2 }, 80, C).spl;
console.log('sub en suelo, semiespacio, 20 m: ahora', s1.toFixed(2), '; antes 145 + 6 − 20log r =', (145 + 6 - 20 * Math.log10(Math.hypot(20, 1.2))).toFixed(2));
// Acoplamiento mutuo anterior para 2 subs a 0.5 m @80 Hz
const half = C / 80 / 2;
console.log('mutuo anterior 2 subs a 0.5 m @80 Hz: +', (20 * Math.log10(1 + 0.12 * (1 - 0.5 / half))).toFixed(2), 'dB por caja');
const pair = [sub({ x: -0.25, y: 0, z: 0 }, ground, 'half-space'), sub({ x: 0.25, y: 0, z: 0 }, ground, 'half-space')];
console.log('par − una a 40 m:', (calculateTotalSubwooferPressure(pair, { x: 0, y: 40, z: 1.2 }, 80, C).spl - calculateTotalSubwooferPressure([pair[0]], { x: 0, y: 40, z: 1.2 }, 80, C).spl).toFixed(3));

const ks28 = findSpeakerModel(REFERENCE_STATE.subModel)!.model;
const r = calculateSubwooferAnalysis({ ...REFERENCE_STATE, subArrayMode: 'omni' }, ks28, [], { speedOfSound: C, includeCrossoverAnalysis: false });
console.log('motor omni 12×KS28 frontSPL por banda:', r.metrics.map(m => `${m.frequency}:${m.frontSPL.toFixed(1)}`).join(' '));
console.log(r.warnings.map(w => w.code + ': ' + w.message));
