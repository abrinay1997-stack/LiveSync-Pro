import { calculateComplexPressureAtPoint, calculateFrequencyDependentDirectivity } from '../../../../utils/physics/coupling';
import type { ArrayElement } from '../../../../types';

// Build a 12-box K2-like hang the way buildArrayElements does (x=0, y=0, z=top - i*h*cos(cum))
function build(splays: number[], sign = 1, correctGeom = false): ArrayElement[] {
  const h = 0.35; const top = 10; const els: ArrayElement[] = [];
  let cum = 0, z = top, y = 0;
  for (let i = 0; i < 12; i++) {
    cum += splays[i] || 0;
    let pos;
    if (!correctGeom) pos = { x: 0, y: 0, z: top - i * h * Math.cos(cum * Math.PI / 180) };
    else { pos = { x: 0, y, z }; }
    els.push({ index: i, position: pos, splayAngle: sign * cum, delay: 0, gain: 0, model: 'K2', verticalDispersion: 10, horizontalDispersion: 80, nominalSPL: 147 } as any);
    if (correctGeom) { const a = (cum + (splays[i+1]||0)/2) * Math.PI/180; z -= h * Math.cos(a); y -= h * Math.sin(a); }
  }
  return els;
}
const splays = [1,1,2,2,3,3,4,4,5,5,6];
// Elevation-correction sign check: element aimed 10 deg DOWN (splayAngle +10), observer on a 10 deg downward ray
console.log('Directivity of an element with splayAngle=+10 deg:');
const el = { position: { x: 0, y: 0, z: 10 } };
for (const obsDeg of [-10, 0, 10]) {
  const d = 30; const obs = { x: 0, y: d, z: 10 + d * Math.tan(obsDeg * Math.PI / 180) };
  const elevRaw = Math.atan2(obs.z - 10, d) * 180 / Math.PI;
  const elev = elevRaw - 10; // code: elevationRaw - elementSplayAngle
  console.log(`  observer at ${obsDeg} deg (neg=below): code elevation=${elev.toFixed(1)} -> loss@4k=${calculateFrequencyDependentDirectivity(0, elev, 10, 80, 4000).toFixed(1)} dB`);
}
for (const f of [1000, 4000]) {
  console.log(`\nf=${f}  SPL at ear height (1.7 m) on centreline (x=0), PA top at 10 m`);
  console.log(' depth  code(+splay)  negSplay  straight(0)');
  const a = build(splays, 1), b = build(splays, -1), s = build([], 1);
  for (const dep of [5, 10, 15, 20, 30, 45, 60]) {
    const p = { x: 0, y: dep, z: 1.7 };
    const r = (els: ArrayElement[]) => calculateComplexPressureAtPoint(els, p, f, 20, 50, 0, 343).spl.toFixed(1);
    console.log(String(dep).padStart(5), r(a).padStart(10), r(b).padStart(10), r(s).padStart(10));
  }
}
// geometry error of z positions
let cum = 0, zc = 0; const h = 0.35;
for (let i = 0; i < 12; i++) { cum += splays[i] || 0; }
let c2 = 0, zc2 = 0, yc2 = 0;
for (let i = 1; i < 12; i++) { c2 += splays[i-1]; zc2 += h * Math.cos(c2 * Math.PI/180); yc2 += h * Math.sin(c2*Math.PI/180); }
console.log(`\nBottom box: code drop = ${(11*h*Math.cos(36*Math.PI/180)).toFixed(2)} m (11*h*cos(cum)); cumulative-sum drop = ${zc2.toFixed(2)} m; missing horizontal offset = ${yc2.toFixed(2)} m`);
