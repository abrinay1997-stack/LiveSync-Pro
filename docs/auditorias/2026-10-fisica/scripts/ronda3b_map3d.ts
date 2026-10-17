// Ronda 3B: mapa del visor 3D con el nivel del motor (proyecto de referencia).
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda3b_map3d.ts
import { computeSystemLeqGrid, createSystemLevelEvaluator, systemMapEnv, DEFAULT_CREST_FACTOR_DB } from '../../../../utils/physics';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import type { AppState } from '../../../../types';

const t0 = performance.now();
const g = computeSystemLeqGrid(REFERENCE_STATE);
const t1 = performance.now();
console.log(`malla ${g.resolution}×${g.resolution}: ${(t1 - t0).toFixed(0)} ms`);
const t2 = performance.now();
computeSystemLeqGrid(REFERENCE_STATE);
console.log(`segunda ejecución: ${(performance.now() - t2).toFixed(0)} ms`);

const env = systemMapEnv(REFERENCE_STATE);
const all = createSystemLevelEvaluator(REFERENCE_STATE, env);
const paOnly = createSystemLevelEvaluator({ ...REFERENCE_STATE, towers: [], subBoxCount: 0 } as AppState, env);
const towersOnly = createSystemLevelEvaluator({ ...REFERENCE_STATE, paBoxCount: 0, subBoxCount: 0 } as AppState, env);
const subsOnly = createSystemLevelEvaluator({ ...REFERENCE_STATE, paBoxCount: 0, towers: [] } as AppState, env);
for (const [x, y] of [[0, 30], [0, 40], [0, 66], [-8, 66], [0, -10], [25, 20]]) {
  const p = { x, y, z: 1.7 };
  const c = DEFAULT_CREST_FACTOR_DB;
  console.log(`(${x}, ${y}): sistema ${(all(p) - c).toFixed(1)} dB LEQ | PA ${(paOnly(p) - c).toFixed(1)} | torres ${(towersOnly(p) - c).toFixed(1)} | subs ${(subsOnly(p) - c).toFixed(1)}`);
}
// Antiguo heatmapEngine (pesos inventados), mismo punto (0, 30): PA L/R = 70 + 20·log10(12) a ±6 m;
// torres = 126 + 20·log10(8) a (±10, 60) con −10 dB por estar detrás; subs = 115 + 18·log10(12) en (0, 0).
const oldAt = (x: number, y: number) => {
  const src = [
    { x: -6, z: 0, p: 70 + 20 * Math.log10(12), att: 0 }, { x: 6, z: 0, p: 70 + 20 * Math.log10(12), att: 0 },
    { x: 0, z: 0, p: 115 + 18 * Math.log10(12), att: 0 },
    { x: -10, z: 60, p: 126 + 20 * Math.log10(8), att: y < 60 ? 10 : 0 }, { x: 10, z: 60, p: 126 + 20 * Math.log10(8), att: y < 60 ? 10 : 0 }
  ];
  const lv = src.map(s => s.p - 20 * Math.log10(Math.max(1, Math.hypot(x - s.x, y - s.z))) - s.att);
  return { pa: 10 * Math.log10(10 ** (lv[0] / 10) + 10 ** (lv[1] / 10)), sub: lv[2], towers: 10 * Math.log10(10 ** (lv[3] / 10) + 10 ** (lv[4] / 10)) };
};
const o = oldAt(0, 30);
console.log(`antiguo en (0, 30): PA ${o.pa.toFixed(1)}, subs ${o.sub.toFixed(1)}, torres ${o.towers.toFixed(1)} (PA − torres = ${(o.pa - o.towers).toFixed(1)} dB)`);
