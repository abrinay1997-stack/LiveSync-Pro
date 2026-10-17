// Ronda 3B: tiempo de cálculo del mapa de cobertura (beamforming) en el proyecto
// de referencia, rejilla por defecto ('medium', 50 × 50), 40 elementos y 5 bandas.
// Compara, en el mismo proceso, el mapa antiguo (calculateHeatmap: 5 frecuencias
// puras) con el nuevo (calculateBandHeatmaps: 5 bandas × 5 subfrecuencias).
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3b_bench.ts
import {
  calculateBeamformingAnalysis, buildArrayElements, calculateHeatmap, calculateBandHeatmaps, generateBeamformingGrid
} from '../../../../utils/physics';
import { findSpeakerModel } from '../../../../constants';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';

const c = 343.51;
const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model;
const els = buildArrayElements(REFERENCE_STATE, pa, c);
const maxD = Math.max(REFERENCE_STATE.targetDistance, REFERENCE_STATE.fohDistance) * 1.5;
const w = Math.max(REFERENCE_STATE.stageWidth * 3, 40);
const grid = generateBeamformingGrid(5, maxD, -w / 2, w / 2, 0, REFERENCE_STATE.paHeight * 1.5, 'medium');
const freqs = [1000, 2000, 4000, 8000, 16000];
const env = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: c };

const median = (fn: () => void, runs = 9) => {
  const t: number[] = [];
  for (let i = 0; i < runs; i++) { const t0 = performance.now(); fn(); t.push(performance.now() - t0); }
  t.sort((a, b) => a - b);
  return t[Math.floor(runs / 2)];
};

// Calentamiento del JIT
for (let i = 0; i < 2; i++) { freqs.forEach(f => calculateHeatmap(els, grid, f, 105, 20, 50, 0, c)); calculateBandHeatmaps(els, grid, freqs, 105, env); }

const tOld = median(() => freqs.forEach(f => calculateHeatmap(els, grid, f, 105, 20, 50, 0, c)));
const tNew = median(() => calculateBandHeatmaps(els, grid, freqs, 105, env));
const tAll = median(() => calculateBeamformingAnalysis(REFERENCE_STATE, pa, c));
console.log(`elementos ${els.length}, rejilla ${grid.xResolution}×${grid.yResolution}, ${freqs.length} bandas`);
console.log(`mapa antiguo (5 frecuencias puras): mediana ${tOld.toFixed(0)} ms`);
console.log(`mapa por bandas (5 × 5 subfrecuencias): mediana ${tNew.toFixed(0)} ms (×${(tNew / tOld).toFixed(2)})`);
console.log(`calculateBeamformingAnalysis completo: mediana ${tAll.toFixed(0)} ms`);
