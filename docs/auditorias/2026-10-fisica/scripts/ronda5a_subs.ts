// Ronda 5A (2026-10-20): subgraves cardioide / end-fire en splEngine.
// Ejecutar: npx vite-node docs/auditorias/2026-10-fisica/scripts/ronda5a_subs.ts
// "Antes" = la línea omnidireccional que splEngine usaba en todos los modos (mismas cajas en
// y = subDistance, paso 1.5 m, sin retardos ni polaridades).
import { buildSystemSources, sourceLevelAtPoint, sourceBandPowerAtPoint, SystemSource } from '../../../../utils/physics/splEngine';
import { computeSystemLevelMetrics, systemMetricsEnv } from '../../../../utils/physics/systemLevelMetrics';
import { runSystemSimulation } from '../../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';
import type { AppState } from '../../../../types';

const C = runSystemSimulation(REFERENCE_STATE).soundSpeed;
const env = systemMetricsEnv(REFERENCE_STATE, C);
const oldLine = (s: SystemSource): SystemSource => {
  const n = s.elements.length;
  return { ...s, elements: Array.from({ length: n }, (_, i) => ({ position: { x: (i - (n - 1) / 2) * 1.5, y: s.position.y, z: 0 }, tiltDeg: 0, directivity: null })) };
};
const f2 = (x: number) => x.toFixed(2);
for (const mode of ['omni', 'cardioid', 'end-fire'] as const) {
  const st: AppState = { ...REFERENCE_STATE, subArrayMode: mode };
  const subs = buildSystemSources(st, C).find(s => s.kind === 'sub')!;
  const old = oldLine(subs);
  const pts = { front30: { x: 0, y: 30, z: 1.7 }, rear10: { x: 0, y: -10, z: 1.7 }, rear30: { x: 0, y: -30, z: 1.7 } };
  const row: string[] = [mode];
  for (const [k, p] of Object.entries(pts)) {
    row.push(`${k}: Z ${f2(sourceLevelAtPoint(old, p, env, 'program', 'Z'))} → ${f2(sourceLevelAtPoint(subs, p, env, 'program', 'Z'))}  A ${f2(sourceLevelAtPoint(old, p, env, 'program', 'A'))} → ${f2(sourceLevelAtPoint(subs, p, env, 'program', 'A'))}`);
  }
  console.log(row.join(' | '));
  const bf = sourceBandPowerAtPoint(subs, pts.front30, env), br = sourceBandPowerAtPoint(subs, pts.rear30, env);
  console.log('  rechazo por banda (30 m, frente − detrás):', subs.bandCentresHz.map((f, b) => `${f.toFixed(1)}: ${f2(10 * Math.log10(bf[b] / br[b]))}`).join(', '));
  const m = computeSystemLevelMetrics(st, C);
  console.log(`  panel: capacidad ${f2(m.capacityAtTargetDbA)} dB(A), headroom ${f2(m.headroomDb)}, cobertura op. ${m.operating.coverage6dB.toFixed(1)} %, min/max/avg op ${f2(m.operating.min)}/${f2(m.operating.max)}/${f2(m.operating.avg)}`);
  const r = runSystemSimulation(st);
  console.log(`  motor: systemHeadroom ${r.acousticAnalysis.systemHeadroom}`);
}

// subArrayStats (index.ts, topología "recomendada": λ/4 a 63 Hz, ⌊N/3⌋ traseras, apiladas) frente al
// arreglo configurado (1.5 m, ⌈0.6·N⌉ frontales) con el mismo criterio (octava de 63 Hz, campo lejano).
import { bandAxialRejectionDb } from '../../../../utils/physics/subwoofer/arrayModes';
import { buildConfiguredSubArray } from '../../../../utils/physics/subwoofer/subArrayLayout';
import { findSpeakerModel } from '../../../../constants';
const ks28 = findSpeakerModel(REFERENCE_STATE.subModel)!.model;
for (const mode of ['cardioid', 'end-fire'] as const) {
  const st: AppState = { ...REFERENCE_STATE, subArrayMode: mode };
  const stats = runSystemSimulation(st).acousticAnalysis.subArrayStats!;
  const lay = buildConfiguredSubArray(st, ks28, C);
  const drives = lay.elements.map(e => ({ x: e.position.x, y: e.position.y, delayMs: e.delayMs, gainDb: e.gainDb, polarity: e.polarity }));
  console.log(`${mode}: subArrayStats ${stats.rearRejectionDB} dB (paso ${stats.requiredSpacing.toFixed(3)} m) | configurado ${bandAxialRejectionDb(drives, 63, C).toFixed(2)} dB (paso ${lay.spacingM} m)`);
}
