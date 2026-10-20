// Ronda 5A (2026-10-20): trim de torres por bandas (LAeq en A) frente al trim a 2 kHz (rondas 3B–4B).
// Ejecutar: npx vite-node docs/auditorias/2026-10-fisica/scripts/ronda5a_trim.ts
import { calculateTowerGainTrim, towerLevelOffsetDb } from '../../../../utils/physics/alignment';
import { calculateTowerDelayMs } from '../../../../utils/physics/delays';
import { buildArrayElements, GENERIC_PA_MODEL } from '../../../../utils/physics/arrayElements';
import { elementsEnergyLevelAtPoint } from '../../../../utils/physics/coupling';
import { buildSystemSources, sourceBandPowerAtPoint } from '../../../../utils/physics/splEngine';
import { systemMetricsEnv } from '../../../../utils/physics/systemLevelMetrics';
import { aWeightingDb } from '../../../../utils/physics/thirdOctave';
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { findSpeakerModel } from '../../../../constants';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import type { AppState } from '../../../../types';

// Trim de las rondas 3B–4B (energía caja a caja a 2 kHz, sin ponderar), reproducido para el "antes".
const oldTrim = (state: AppState, ti: number, c: number) => {
  const env = systemMetricsEnv(state, c);
  const t = state.towers[ti];
  const { referenceDepth } = calculateTowerDelayMs({ paHeight: state.paHeight, towerDistance: t.distance, towerHeight: t.height || 0,
    venueDepth: Math.max(state.targetDistance, t.distance + 20), precedenceMs: state.precedenceMs || 0, speedOfSound: c });
  const pa = findSpeakerModel(state.paModel, { category: 'top' })?.model ?? GENERIC_PA_MODEL;
  const els = buildArrayElements(state, pa, c);
  const main = els.filter(e => e.group?.startsWith('pa-'));
  const tw = els.filter(e => e.group?.startsWith(`tower-${ti}-`)).map(e => ({ ...e, gain: 0 }));
  const x = tw.reduce((b, e) => Math.abs(e.position.x) < Math.abs(b) ? e.position.x : b, tw[0].position.x);
  const P = { x, y: referenceDepth, z: 1.7 };
  const m = elementsEnergyLevelAtPoint(main, P, 2000, env), tl = elementsEnergyLevelAtPoint(tw, P, 2000, env);
  return { trim: m + towerLevelOffsetDb(state.precedenceMs || 0) - tl, m, tl, P };
};

const cases: Array<[string, AppState]> = [
  ['referencia (torre 60 m, 8 × Kara II, 2 posiciones)', REFERENCE_STATE],
  ['torre de 2 × Kara II', { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], boxCount: 2 }] } as AppState],
  ['torre a 40 m', { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], distance: 40 }] } as AppState],
  ['torre a 90 m (fondo 110 m)', { ...REFERENCE_STATE, targetDistance: 110, towers: [{ ...REFERENCE_STATE.towers[0], distance: 90 }] } as AppState],
  ['torre alta (10 m)', { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], height: 10 }] } as AppState],
  ['precedencia 0 ms (Δ = 0)', { ...REFERENCE_STATE, precedenceMs: 0 } as AppState]
];
for (const [name, st] of cases) {
  const c = runSystemSimulation(st).soundSpeed;
  const env = systemMetricsEnv(st, c);
  const o = oldTrim(st, 0, c);
  const n = calculateTowerGainTrim(st, 0, c, env)!;
  console.log(`${name}: P (${n.referencePoint.x}, ${n.referencePoint.y.toFixed(1)}) | antes trim ${o.trim.toFixed(2)} (main ${o.m.toFixed(2)}, torre ${o.tl.toFixed(2)} dB @2k) → después ${n.trimDb.toFixed(2)} dB (main ${n.mainLevelAtRefDb.toFixed(2)}, torre ${n.towerLevelAtRefDb.toFixed(2)} dB(A))`);
}

// Espectro en el punto del delay del proyecto de referencia: por qué cambia el trim.
{
  const c = runSystemSimulation(REFERENCE_STATE).soundSpeed;
  const env = systemMetricsEnv(REFERENCE_STATE, c);
  const P = { x: -8, y: 66, z: 1.7 };
  const src = buildSystemSources(REFERENCE_STATE, c);
  const sum = (ss: typeof src) => {
    const out = new Array(ss[0].bandCentresHz.length).fill(0);
    for (const s of ss) sourceBandPowerAtPoint(s, P, env).forEach((v, b) => { out[b] += v * 10 ** (s.nominalSPL / 10); });
    return out;
  };
  const main = sum(src.filter(s => s.kind === 'pa')), tower = sum(src.filter(s => s.id.startsWith('tower-0-')));
  const bands = src[0].bandCentresHz;
  console.log('main − torre por banda (dB) en (−8, 66, 1.7) m:');
  console.log(bands.map((f, b) => `${f < 1000 ? f.toFixed(0) : (f / 1000).toFixed(1) + 'k'}: ${(10 * Math.log10(main[b] / tower[b])).toFixed(1)}`).join(' · '));
  const share = (v: number[]) => { const w = v.map((x, b) => x * 10 ** (aWeightingDb(bands[b]) / 10)); const t = w.reduce((a, x) => a + x, 0); return w.map(x => x / t); };
  const sm = share(main), stw = share(tower);
  const band = (lo: number, hi: number, s: number[]) => (100 * s.reduce((a, x, b) => bands[b] >= lo && bands[b] < hi ? a + x : a, 0)).toFixed(0);
  console.log(`energía A: main <500 Hz ${band(0, 500, sm)} %, 0.5–4 kHz ${band(500, 4500, sm)} %, >4 kHz ${band(4500, 1e5, sm)} % | torre ${band(0, 500, stw)} / ${band(500, 4500, stw)} / ${band(4500, 1e5, stw)} %`);
}
