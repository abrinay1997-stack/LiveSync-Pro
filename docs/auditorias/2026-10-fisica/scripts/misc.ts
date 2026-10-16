import { calculateSummationGain } from '../../../../utils/physics/crossoverIntegration/coherenceCalculator';
import { calculateGainShading, calculateComplexAlignment, calculateGroundEffect, calculateCableSize, calculateRiggingVectors, calculateElectricalDynamics, calculateRoomModes } from '../../../../utils/physics';
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';

console.log('--- two-source summation, equal amplitude');
for (const ph of [0, 60, 90, 120, 150, 170]) {
  const code = calculateSummationGain(Math.cos(ph * Math.PI / 180));
  const exact = 20 * Math.log10(Math.abs(2 * Math.cos(ph * Math.PI / 360)));
  console.log(ph, 'code', code.toFixed(2), 'exact', exact.toFixed(2));
}
console.log('--- gain shading: main 12xK2 (147+21.6), tower 8xKara II (142+18.1) at 60 m');
const mainMax = 147 + 20 * Math.log10(12), towerMax = 142 + 20 * Math.log10(8);
const trim = calculateGainShading(mainMax, towerMax, 60);
console.log('code trim', trim.toFixed(1));
// level of each at a listener 20 m behind the tower (80 m from PA)
const mainAt80 = mainMax - 20 * Math.log10(80), towerAt20 = towerMax + trim - 20 * Math.log10(20);
console.log('main @80 m', mainAt80.toFixed(1), 'tower(with trim) @20 m from tower', towerAt20.toFixed(1), '=> tower is', (towerAt20 - mainAt80).toFixed(1), 'dB relative to main (target +3)');
console.log('correct trim for +3 dB at that listener:', (mainAt80 + 3 - (towerMax - 20 * Math.log10(20))).toFixed(1));

console.log('--- sub/main alignment ignoring flown height');
for (const [h, d] of [[6, 30], [12, 20], [12, 30], [15, 25]]) {
  const al = calculateComplexAlignment(0, 80, 343, 'LR24');
  const rMain = Math.hypot(d, h - 1.7), rSub = Math.hypot(d, 0.5 - 1.7);
  const dt = (rMain - rSub) / 343 * 1000;
  console.log(`PA ${h} m, listener ${d} m: code recommends delay ${al.recommendedSubDelay} ms, sum ${al.summationDB} dB; true path diff ${dt.toFixed(2)} ms -> phase @80Hz ${(dt/1000*80*360).toFixed(0)} deg, sum ${(20*Math.log10(Math.abs(2*Math.cos(dt/1000*80*Math.PI)))).toFixed(1)} dB`);
}

console.log('--- ground effect null depth (code vs including spherical spreading r1/r2)');
for (const [hs, d] of [[6, 5], [6, 10], [6, 30], [10, 10]]) {
  const g = calculateGroundEffect(hs, 1.7, d, 'concrete', 343)!;
  const r1 = Math.hypot(d, hs - 1.7), r2 = Math.hypot(d, hs + 1.7);
  const R = g.reflectionCoeff;
  const exactNull = 20 * Math.log10(1 - R * r1 / r2);
  console.log(`hs=${hs} d=${d}: R=${R} code null ${g.notches[0].depthDb.toFixed(1)} dB at ${g.notches[0].freq.toFixed(0)} Hz; with r1/r2=${(r1/r2).toFixed(2)}: ${exactNull.toFixed(1)} dB`);
}

console.log('--- cable sizing by voltage drop only');
for (const [I, L] of [[63, 10], [100, 10], [200, 10], [125, 5]]) {
  console.log(`I=${I} A L=${L} m -> ${JSON.stringify(calculateCableSize(I, L, 2.0, 230))}`);
}

console.log('--- bridle with in-plane wind');
const br = calculateRiggingVectors(1000, { enabled: true, beamSpan: 2, legLength: 2, safetyFactor: 5, dynamicFactor: 1.0 } as any, 15, 12 * 0.47);
const th = Math.acos(Math.sqrt(4 - 1) / 2);
const H = br!.windLoadKg;
console.log('code legTension', br!.legTension, 'wind kg', H, 'static in-plane max leg = W/(2cos)+H/(2sin) =', (1000/(2*Math.cos(th)) + H/(2*Math.sin(th))).toFixed(1));
console.log('wind kg with code area (12*0.15)', calculateRiggingVectors(1000, { enabled: true, beamSpan: 2, legLength: 2, safetyFactor: 5, dynamicFactor: 1.0 } as any, 15, 12 * 0.15)!.windLoadKg);

console.log('--- power compression (10log vs 20log)');
const ed = calculateElectricalDynamics(10, 2, 4);
const rr = 1 + 0.00393 * (ed.voiceCoilTemp - 25);
console.log('code', ed.powerCompressionDB, 'dB; SPL loss for voltage drive = 20log(Rh/Rc) =', (20 * Math.log10(rr)).toFixed(1));

console.log('--- room modes truncated at p,q,r<=4');
for (const [L, W, H] of [[30, 20, 10], [60, 40, 18]]) {
  const m = calculateRoomModes(L, W, H, 200);
  // full count
  let n = 0; const c = 343;
  for (let p = 0; p <= 200; p++) for (let q = 0; q <= 200; q++) for (let r = 0; r <= 200; r++) {
    if (!p && !q && !r) continue; const f = c/2*Math.sqrt((p/L)**2+(q/W)**2+(r/H)**2); if (f <= 200) n++; }
  const V = L*W*H;
  console.log(`${L}x${W}x${H}: code lists ${m.length} modes <=200 Hz, actual ${n}; highest listed ${m[m.length-1].freq.toFixed(1)} Hz`);
}

console.log('--- reference project: power & delays');
const res = runSystemSimulation(REFERENCE_STATE);
console.log('towers', res.towers.map(t => ({ id: t.id, delay: t.delayTime.toFixed(1), spl: t.splAtTarget.toFixed(1), trim: t.gainTrim.toFixed(1) })));
console.log('drift towers', res.driftAnalysis);
const st2 = { ...REFERENCE_STATE, showtimeTemperature: 30 } as any;
const r2 = runSystemSimulation(st2);
console.log('drift newDelayRequired vs delays.ts', r2.driftAnalysis?.towers.map(t => t.originalDelay.toFixed(1)), r2.towers.map(t => t.delayTime.toFixed(1)));
const st3 = { ...REFERENCE_STATE, amplifierBrand: 'Lab.gruppen', amplifierModel: 'PLM 20000Q' } as any;
const r3 = runSystemSimulation(st3);
console.log('PLM20000Q:', r3.logistics.amplifiers, 'amps', r3.logistics.powerAnalysis, r3.logistics.electricalDistribution.mainBreaker, r3.logistics.electricalDistribution.cableSpecs.mainFeeder);
