// Ronda 3B: mapa por bandas frente al mapa de una sola frecuencia (proyecto de referencia).
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3b_heatmap.ts
import {
  buildArrayElements, calculateBandHeatmaps, calculateHeatmap, generateBeamformingGrid
} from '../../../../utils/physics';
import { findSpeakerModel } from '../../../../constants';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';

const c = 343.51;
const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model;
const els = buildArrayElements(REFERENCE_STATE, pa, c);
const maxD = Math.max(REFERENCE_STATE.targetDistance, REFERENCE_STATE.fohDistance) * 1.5;
const w = Math.max(REFERENCE_STATE.stageWidth * 3, 40);
const grid = generateBeamformingGrid(5, maxD, -w / 2, w / 2, 0, REFERENCE_STATE.paHeight * 1.5, 'medium');
const env = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: c };

const maxJump = (m: number[][]) => {
  let j = 0;
  for (let a = 0; a < m.length; a++) for (let b = 0; b < m[a].length; b++) {
    if (a + 1 < m.length) j = Math.max(j, Math.abs(m[a + 1][b] - m[a][b]));
    if (b + 1 < m[a].length) j = Math.max(j, Math.abs(m[a][b + 1] - m[a][b]));
  }
  return j;
};
const p95Jump = (m: number[][]) => {
  const v: number[] = [];
  for (let a = 0; a < m.length; a++) for (let b = 0; b < m[a].length; b++) {
    if (a + 1 < m.length) v.push(Math.abs(m[a + 1][b] - m[a][b]));
    if (b + 1 < m[a].length) v.push(Math.abs(m[a][b + 1] - m[a][b]));
  }
  v.sort((x, y) => x - y);
  return v[Math.floor(0.95 * v.length)];
};

const freqs = [1000, 2000, 4000, 8000, 16000];
const band = calculateBandHeatmaps(els, grid, freqs, 105, env);
for (const [i, f] of freqs.entries()) {
  const single = calculateHeatmap(els, grid, f, 105, 20, 50, 0, c);
  const b = band[i];
  console.log(`${f} Hz | una frecuencia (pico): max ${single.maxSPL.toFixed(1)} avg ${single.avgSPL.toFixed(1)} min ${single.minSPL.toFixed(1)} cob ${single.coverage6dB.toFixed(1)}% salto máx ${maxJump(single.splMatrix).toFixed(1)} p95 ${p95Jump(single.splMatrix).toFixed(1)} dB` +
    ` | banda LEQ: max ${b.maxSPL.toFixed(1)} avg ${b.avgSPL.toFixed(1)} min ${b.minSPL.toFixed(1)} cob ${b.coverage6dB.toFixed(1)}% salto máx ${maxJump(b.splMatrix).toFixed(1)} p95 ${p95Jump(b.splMatrix).toFixed(1)} dB`);
}
for (const target of [105, 110, 115, 118, 120]) {
  const h = calculateBandHeatmaps(els, grid, [1000], target, env)[0];
  console.log(`objetivo ${target} dB LEQ → objetivo por banda ${h.bandTargetSPL!.toFixed(1)} dB, cobertura 1 kHz ${h.coverage6dB.toFixed(1)} %`);
}
