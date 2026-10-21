/**
 * EJECUTOR de la auditoría técnica del configurador (línea 3 del plan de IA).
 *
 *   npx tsx scripts/run-config-audit.ts [--out docs/auditorias/2026-10-configurador]
 *
 * Corre la batería (scripts/audit/battery.ts), el análisis de capacidades y el perfilado del motor, y escribe:
 *   - RESULTADOS.json : registro estructurado y reproducible (entradas, criterios, esperado/obtenido, referencias);
 *   - RESULTADOS.md   : las mismas tablas legibles.
 * No usa Math.random() ni red; no registra secretos ni datos personales (solo escenarios sintéticos).
 * Sin referencia fiable un caso queda "no concluyente", nunca aprobado.
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Comparison, Finding } from '../shared/schema/types';
import { ENGINE_VERSION } from '../utils/physics/unifiedAnalysis';
import { countBySeverity, sortFindings } from '../lib/audit/findings';
import {
  runAirAbsorptionGrid, runAirAbsorptionPublished, runMetamorphic, runPerformance, runScenarios, runUnitInvariance, toFindings,
} from './audit/battery';
import { evaluateCapabilities, type CapabilityRow } from './audit/capabilities';
import { profileEngine } from './audit/profile';
import { probeFindings, runInventoryCoverage, runProposalFuzz, runRangeProbes } from './audit/inventoryProbes';
import { scenarioById } from './audit/scenarios';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const outDir = resolve(arg('--out', 'docs/auditorias/2026-10-configurador'));

const git = (cmd: string) => { try { return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const t0 = Date.now();

// 1. Batería ---------------------------------------------------------------
const scenarios = runScenarios();
const metamorphic = runMetamorphic();
const units = runUnitInvariance();
const air = [...runAirAbsorptionGrid(), runAirAbsorptionPublished()];
const perf = runPerformance();
const profileStress = profileEngine(scenarioById('max_stress').state);
const profileFestival = profileEngine(scenarioById('festival_outdoor').state);

// Parte B: pruebas con el inventario real (rangos, cobertura del contexto de la IA, propuestas hostiles)
const rangeProbes = runRangeProbes();
const coverage = runInventoryCoverage();
const fuzz = runProposalFuzz();

const comparisons: Comparison[] = [
  ...scenarios.flatMap((s) => s.comparisons),
  ...rangeProbes.comparisons,
  ...coverage.comparisons,
  ...fuzz.comparisons,
  ...metamorphic,
  ...units,
  ...air,
  ...perf.comparisons,
];

// 2. Capacidades -----------------------------------------------------------
const capabilities: CapabilityRow[] = evaluateCapabilities();
const controlsBroken = capabilities.filter((c) => c.kind === 'control' && c.status !== 'supported');
for (const c of controlsBroken) {
  comparisons.push({
    id: `capabilities:control:${c.id}`, title: `Control positivo del análisis de capacidades: ${c.title}`, criterion: 'el parámetro existe y el patrón lo encuentra',
    expected: 'supported', obtained: c.status, pass: false, reference: 'método del análisis de capacidades', note: 'Un patrón que no encuentra algo que existe invalidaría las ausencias detectadas.',
  });
}

// 3. Hallazgos ---------------------------------------------------------------
const findings: Finding[] = [...toFindings(comparisons), ...probeFindings(rangeProbes)];
for (const c of capabilities.filter((x) => x.kind === 'gap' && x.status !== 'supported')) {
  findings.push({
    id: `cap:${c.id}`, severity: c.impact === 'high' ? 'recommendation' : 'info', class: 'engine_limit', source: 'audit',
    title: `${c.status === 'engine_only' ? 'Capacidad del motor sin parámetro en el proyecto' : 'No existe en el motor'}: ${c.title}`,
    detail: `${c.why} ${c.evidence.join('; ')}.`, action: c.assistantRule,
  });
}
const sorted = sortFindings(findings);

// 4. Escritura ---------------------------------------------------------------
const decided = comparisons.filter((c) => c.pass !== null);
const summary = {
  comparisons: comparisons.length,
  passed: comparisons.filter((c) => c.pass === true).length,
  failed: comparisons.filter((c) => c.pass === false).length,
  inconclusive: comparisons.filter((c) => c.pass === null).length,
  decided: decided.length,
  findingsBySeverity: countBySeverity(sorted),
  gapsMissing: capabilities.filter((c) => c.kind === 'gap' && c.status === 'missing').length,
  gapsEngineOnly: capabilities.filter((c) => c.kind === 'gap' && c.status === 'engine_only').length,
};

const record = {
  meta: {
    generatedAt: new Date().toISOString(),
    node: process.version,
    engineVersion: ENGINE_VERSION,
    commit: git('rev-parse --short HEAD'),
    dirty: Boolean(git('status --porcelain')),
    durationMs: Date.now() - t0,
    method: 'Escenarios sintéticos desde DEFAULT_STATE; referencias independientes en scripts/audit/references.ts; sin aleatoriedad ni red.',
  },
  summary,
  scenarios: scenarios.map((s) => ({
    id: s.scenario.id, title: s.scenario.title, objective: s.scenario.objective, ms: Math.round(s.run.ms), error: s.run.error ?? null, summary: s.summary,
    comparisons: s.comparisons.map((c) => ({ id: c.id, pass: c.pass })),
  })),
  comparisons,
  performance: { rows: perf.rows, profileStress, profileFestival },
  inventory: { stats: coverage.stats, rangeProbeRuns: rangeProbes.runs, rangeProbeSkipped: rangeProbes.skipped, fuzz: fuzz.rows },
  capabilities,
  findings: sorted,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'RESULTADOS.json'), JSON.stringify(record, null, 2) + '\n');

const esc = (v: unknown) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const mark = (p: boolean | null) => (p === true ? '✅' : p === false ? '❌' : '➖');
const md: string[] = [];
md.push('# Resultados de la auditoría técnica del configurador', '');
md.push(`Generado por \`scripts/run-config-audit.ts\` · motor ${ENGINE_VERSION} · commit ${record.meta.commit ?? 's/d'}${record.meta.dirty ? ' (+cambios sin commit)' : ''} · ${record.meta.generatedAt}`, '');
md.push(`**${summary.passed} superadas · ${summary.failed} falladas · ${summary.inconclusive} no concluyentes** de ${summary.comparisons} comprobaciones. Duración: ${(record.meta.durationMs / 1000).toFixed(0)} s.`, '');

md.push('## Escenarios profesionales', '', '| Escenario | ms | Margen (dB) | STI | Rigging | Comprobaciones |', '|---|---:|---:|---:|---|---|');
for (const s of scenarios) {
  const ok = s.comparisons.filter((c) => c.pass === true).length;
  const bad = s.comparisons.filter((c) => c.pass === false).length;
  md.push(`| ${esc(s.scenario.title)} | ${Math.round(s.run.ms)} | ${esc(s.summary.systemHeadroomDb)} | ${esc(s.summary.sti)} | ${esc(s.summary.riggingStatus)} | ${ok} ✅ ${bad ? `${bad} ❌` : ''} |`);
}
md.push('');

const section = (title: string, list: Comparison[]) => {
  md.push(`## ${title}`, '', '| | Prueba | Criterio | Esperado | Obtenido | Referencia |', '|---|---|---|---|---|---|');
  for (const c of list) md.push(`| ${mark(c.pass)} | ${esc(c.title)} | ${esc(c.criterion)} | ${esc(c.expected)}${c.unit ? ' ' + c.unit : ''} | ${esc(c.obtained)}${c.unit ? ' ' + c.unit : ''} | ${esc(c.reference)} |`);
  md.push('');
};
section('Pruebas metamórficas (cómo debe cambiar el resultado)', metamorphic);
section('Invarianza de unidades', units);
section('Absorción atmosférica (ISO 9613-1 / 9613-2)', air);

md.push('## Rendimiento y cuellos de botella', '', '| Escenario | ms (mediana de 3) | Resultado (kB, JSON bruto) |', '|---|---:|---:|');
for (const r of perf.rows) md.push(`| ${esc(r.title)} | ${r.ms} | ${r.resultKb.toLocaleString('es')} |`);
md.push('', ...perf.comparisons.map((c) => `- ${mark(c.pass)} ${c.title}: ${c.obtained}${c.unit ? ' ' + c.unit : ''} (${c.criterion})${c.note ? ' — ' + c.note : ''}`), '');
for (const [label, p] of [['Configuración máxima (estrés)', profileStress], ['Festival al aire libre', profileFestival]] as const) {
  md.push(`### Perfil de CPU: ${label} (${p.totalMs} ms muestreados)`, '', '| Archivo | ms propios | % |', '|---|---:|---:|');
  for (const f of p.byFile) md.push(`| \`${esc(f.file)}\` | ${f.selfMs} | ${f.pct} |`);
  md.push('', '| Función | Archivo | ms propios | % |', '|---|---|---:|---:|');
  for (const f of p.byFunction) md.push(`| \`${esc(f.name)}\` | \`${esc(f.file)}\` | ${f.selfMs} | ${f.pct} |`);
  md.push('');
}

md.push('## Inventario real: sondeos de rango, contexto de la IA y propuestas hostiles', '');
md.push(`Sondeos de rango: **${rangeProbes.runs} ejecuciones** del motor completo (mínimo, medio y máximo de cada parámetro numérico, cada opción de cada enumerado, catálogos de equipos). Omitidos por no ser numéricos ni enumerables: ${rangeProbes.skipped.length}.`, '');
md.push('| Dato del inventario | Valor |', '|---|---:|');
for (const [k, v] of Object.entries(coverage.stats)) md.push(`| ${k} | ${v} |`);
md.push('', '| Propuesta de la IA | Esperado | Resultado |', '|---|---|---|');
for (const r of fuzz.rows) md.push(`| ${esc(r.what)} | ${r.expect === 'rejected' ? 'rechazada' : 'aceptada'} | ${r.ok ? '✅' : '❌'} ${r.got === 'rejected' ? 'rechazada' : r.got === 'accepted' ? 'aceptada' : r.got} |`);
md.push('');

md.push('## Capacidades que el proyecto no puede expresar', '', '| Estado | Necesidad | Impacto | Qué debe hacer la IA |', '|---|---|---|---|');
const statusLabel = { supported: '✅ existe', engine_only: '🟡 solo en el motor', missing: '❌ no existe' } as const;
for (const c of capabilities) md.push(`| ${statusLabel[c.status]}${c.kind === 'control' ? ' (control)' : ''} | ${esc(c.title)} | ${c.kind === 'gap' ? c.impact : '—'} | ${esc(c.assistantRule)} |`);
md.push('');

md.push('## Hallazgos de la auditoría', '', '| Gravedad | Clase | Hallazgo | Acción |', '|---|---|---|---|');
for (const f of sorted.filter((x) => x.source === 'audit')) md.push(`| ${f.severity} | ${f.class} | ${esc(f.title)} | ${esc(f.action)} |`);
md.push('');
writeFileSync(join(outDir, 'RESULTADOS.md'), md.join('\n'));

console.log(`Auditoría: ${summary.passed} superadas, ${summary.failed} falladas, ${summary.inconclusive} no concluyentes (${(record.meta.durationMs / 1000).toFixed(0)} s)`);
console.log(`Capacidades ausentes: ${summary.gapsMissing}; solo en el motor: ${summary.gapsEngineOnly}`);
for (const c of comparisons.filter((x) => x.pass === false)) console.log(`  ❌ ${c.id}: esperado ${c.expected}, obtenido ${c.obtained}`);
console.log(`Escrito en ${outDir}`);
