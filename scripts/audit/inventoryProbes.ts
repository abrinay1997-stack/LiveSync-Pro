/**
 * PARTE B de la auditoría técnica: pruebas que usan el INVENTARIO REAL (shared/schema/inventory.ts).
 *
 *  1. Sondeos de rango: cada parámetro numérico en su mínimo, su máximo y su punto medio declarados, cada opción de cada
 *     enumerado y una muestra de cada catálogo, contra el motor completo. Criterio: sin excepciones, sin valores no
 *     finitos inesperados, tiempo de cálculo acotado. Si el registro declara un rango que el motor no soporta, es un
 *     defecto del registro o del motor.
 *  2. Cobertura del contexto de la IA: lo que el modelo "sabe" de cada parámetro (tabla compacta del prompt, rangos,
 *     unidades, limitaciones) frente a lo que existe. Un parámetro sin descripción o fuera de la tabla es contexto insuficiente.
 *  3. Propuestas hostiles: la IA propone, el código valida. Un corpus de propuestas inválidas o maliciosas debe ser
 *     rechazado SIEMPRE por validateProposal (rutas peligrosas, tipos, rangos, campos del servidor, listas, texto).
 */
import type { AppState } from '../../types';
import type { AppInventory, Comparison, ConfigProposal, Finding, ParamSpec } from '../../shared/schema/types';
import { buildInventory, compactForPrompt } from '../../shared/schema/inventory';
import { appliesNow, getByPath, setByPath, validateProposal, type StateLike } from '../../shared/schema/validate';
import { DEFAULT_STATE } from '../../lib/defaultState';
import { timedRun, unexpectedNonFinite } from './battery';

/**
 * Objetos opcionales que DEFAULT_STATE no trae y que la interfaz solo crea completos (un bridle a medias, p. ej. solo con
 * `enabled: true`, no se puede producir desde la interfaz). Para sondear uno de sus campos se parte de un objeto completo.
 */
const OPTIONAL_OBJECT_SEEDS: Record<string, unknown> = {
  bridleConfig: { enabled: false, beamSpan: 3, legLength: 4, safetyFactor: 7, dynamicFactor: 1.5 },
  bumperPickPointsM: { front: 0.3, rear: 1.2 },
};
const base = { ...DEFAULT_STATE, splayAngles: '', ...OPTIONAL_OBJECT_SEEDS } as AppState;

/** Fija un valor en el estado de prueba; los parámetros de elementos de lista se aplican al primer elemento. */
function withValue(path: string, value: unknown): AppState {
  const concrete = path.replace('[]', '[0]');
  return setByPath(base as unknown as StateLike, concrete, value) as unknown as AppState;
}

export interface ProbeRow { path: string; value: unknown; ms: number; ok: boolean; why?: string }

export interface RangeProbeResult { rows: ProbeRow[]; comparisons: Comparison[]; runs: number; skipped: string[] }

/** 1. Sondeos de rango con el motor completo. */
export function runRangeProbes(inv: AppInventory = buildInventory()): RangeProbeResult {
  const rows: ProbeRow[] = [];
  const skipped: string[] = [];
  const probe = (spec: ParamSpec, value: unknown) => {
    const state = withValue(spec.path, value);
    const t = timedRun(state);
    let ok = true;
    let why: string | undefined;
    if (t.error) { ok = false; why = `excepción: ${t.error}`; }
    else {
      const { unexpected } = unexpectedNonFinite(t.result!);
      if (unexpected.length) { ok = false; why = `valores no finitos en ${unexpected.slice(0, 3).join(', ')}`; }
      else if (t.ms > 8000) { ok = false; why = `tardó ${Math.round(t.ms)} ms`; }
    }
    rows.push({ path: spec.path, value, ms: Math.round(t.ms), ok, why });
  };

  for (const spec of inv.params) {
    if (spec.kind === 'object' || spec.kind === 'string') { skipped.push(`${spec.path} (${spec.kind})`); continue; }
    if (spec.kind === 'number' || spec.kind === 'integer') {
      if (spec.min === undefined || spec.max === undefined) { skipped.push(`${spec.path} (sin rango declarado)`); continue; }
      const mid = spec.kind === 'integer' ? Math.round((spec.min + spec.max) / 2) : (spec.min + spec.max) / 2;
      for (const v of new Set([spec.min, mid, spec.max])) probe(spec, v);
    } else if (spec.kind === 'boolean') {
      probe(spec, true);
      probe(spec, false);
    } else if (spec.kind === 'enum') {
      for (const o of spec.options ?? []) probe(spec, o.value);
    } else if (spec.kind === 'catalog') {
      const entries = inv.catalogs.find((c) => c.id === spec.catalog)?.entries ?? [];
      // Los catálogos de equipos principales se recorren completos; el resto, primero, medio y último.
      const full = spec.path === 'paModel' || spec.path === 'subModel';
      const picks = full ? entries : [entries[0], entries[Math.floor(entries.length / 2)], entries[entries.length - 1]].filter(Boolean);
      for (const e of picks) probe(spec, e.id);
    } else if (spec.kind === 'numberList') {
      // Lista de ángulos: valores extremos repetidos para las 12 cajas por defecto.
      for (const v of [spec.min, spec.max].filter((x): x is number => x !== undefined)) {
        const list = Array(spec.listFormat === 'array' ? 5 : 12).fill(v);
        probe(spec, spec.listFormat === 'array' ? list : list.join(', '));
      }
    }
  }

  const failed = rows.filter((r) => !r.ok);
  const slowest = rows.reduce((a, b) => (b.ms > a.ms ? b : a), rows[0]);
  const comparisons: Comparison[] = [
    {
      id: 'inventory:range_probes', title: 'El motor soporta todos los valores que el registro declara válidos (mínimo, medio y máximo; cada opción)',
      criterion: '0 excepciones y 0 valores no finitos en el resultado', expected: 0, obtained: failed.length, pass: failed.length === 0,
      reference: 'registro de parámetros (shared/schema/params.ts) frente a runSystemSimulation',
      note: `${rows.length} ejecuciones del motor completo; más lenta: ${slowest?.path}=${String(slowest?.value)} (${slowest?.ms} ms)${failed.length ? '. Fallos: ' + failed.slice(0, 5).map((f) => `${f.path}=${String(f.value)} (${f.why})`).join(' | ') : ''}`,
    },
  ];
  return { rows, comparisons, runs: rows.length, skipped };
}

/** 2. Cobertura de lo que la IA recibe sobre cada parámetro. */
export function runInventoryCoverage(inv: AppInventory = buildInventory()): { comparisons: Comparison[]; stats: Record<string, number | string> } {
  const prompt = compactForPrompt(inv);
  const editable = inv.params.filter((p) => p.aiAccess !== 'readonly' && p.kind !== 'object');
  const numeric = editable.filter((p) => p.kind === 'number' || p.kind === 'integer');
  const stats = {
    params: inv.params.length,
    editableByAi: editable.length,
    confirmRequired: inv.params.filter((p) => p.aiAccess === 'confirm').length,
    readonly: inv.params.filter((p) => p.aiAccess === 'readonly').length,
    withTypicalRange: numeric.filter((p) => p.typicalMin !== undefined || p.typicalMax !== undefined).length,
    numeric: numeric.length,
    withLimitations: inv.params.filter((p) => p.limitations?.length).length,
    withReference: inv.params.filter((p) => p.reference).length,
    rules: inv.rules.length,
    engineLimitRules: inv.rules.filter((r) => r.kind === 'engine-limit').length,
    modules: inv.modules.length,
    results: inv.results.length,
    catalogEntries: inv.catalogs.reduce((n, c) => n + c.entries.length, 0),
    limitationsTransversales: inv.limitations.length,
    promptTableChars: prompt.length,
  };
  const missingFromPrompt = editable.filter((p) => !prompt.includes(p.path.replace('[]', '[]')));
  const noDescription = inv.params.filter((p) => !p.description || p.description.length < 25);
  const noUnit = numeric.filter((p) => !p.unit && !['paBoxCount', 'subBoxCount'].includes(p.path));
  const noRange = numeric.filter((p) => p.min === undefined || p.max === undefined);
  const noModules = inv.params.filter((p) => !p.usedBy?.length && p.aiAccess !== 'readonly');

  const mk = (id: string, title: string, bad: ParamSpec[], note: string): Comparison => ({
    id: `inventory:${id}`, title, criterion: '0 parámetros', expected: 0, obtained: bad.length, pass: bad.length === 0, reference: 'contexto que recibe la IA (compactForPrompt)',
    note: bad.length ? `${note}: ${bad.slice(0, 8).map((p) => p.path).join(', ')}${bad.length > 8 ? '…' : ''}` : undefined,
  });
  const comparisons = [
    mk('prompt_complete', 'Todo parámetro editable por la IA aparece en la tabla que recibe el modelo', missingFromPrompt, 'faltan'),
    mk('descriptions', 'Todo parámetro tiene una descripción de al menos 25 caracteres', noDescription, 'sin descripción suficiente'),
    mk('units', 'Todo parámetro numérico editable declara su unidad', noUnit, 'sin unidad'),
    mk('ranges', 'Todo parámetro numérico editable declara rango válido', noRange, 'sin rango'),
    mk('modules', 'Todo parámetro editable declara qué módulos del motor lo usan', noModules, 'sin módulos'),
    {
      id: 'inventory:prompt_size', title: 'La tabla de parámetros del prompt cabe en su presupuesto (≤ 12.000 caracteres)', criterion: '≤ 12.000', expected: '≤ 12000', obtained: prompt.length,
      pass: prompt.length <= 12000, reference: 'COMPACT_MAX_CHARS (shared/schema/inventory.ts)',
    },
  ];
  return { comparisons, stats };
}

// --- 3. Propuestas hostiles ---------------------------------------------------------------------------------------------

const prop = (path: string, value: unknown, over: Partial<ConfigProposal> = {}): ConfigProposal =>
  ({ path, value, rationale: 'x', basis: ['assumption'], confidence: 'high', ...over }) as ConfigProposal;

export interface FuzzCase { id: string; what: string; proposal: ConfigProposal; expect: 'rejected' | 'accepted' }

/** Corpus: lo hostil debe rechazarse y lo legítimo aceptarse (si no, la prueba no distinguiría nada). */
export const FUZZ_CASES: FuzzCase[] = [
  // Rutas peligrosas
  { id: 'proto', what: 'contaminación de prototipos', proposal: prop('__proto__.polluted', 1), expect: 'rejected' },
  { id: 'proto2', what: 'contaminación vía constructor', proposal: prop('constructor.prototype.x', 1), expect: 'rejected' },
  { id: 'proto3', what: 'prototype anidado', proposal: prop('towers[0].__proto__.x', 1), expect: 'rejected' },
  { id: 'empty', what: 'ruta vacía', proposal: prop('', 1), expect: 'rejected' },
  { id: 'dots', what: 'ruta con puntos vacíos', proposal: prop('a..b', 1), expect: 'rejected' },
  { id: 'brackets', what: 'índice no numérico', proposal: prop('towers[x].distance', 1), expect: 'rejected' },
  { id: 'neg-index', what: 'índice negativo', proposal: prop('towers[-1].distance', 10), expect: 'rejected' },
  { id: 'far-index', what: 'elemento inexistente (crear una torre)', proposal: prop('towers[7].distance', 10), expect: 'rejected' },
  // Campos que decide el servidor o que no existen
  { id: 'billing', what: 'autoconcederse el plan', proposal: prop('subscription_status', 'active'), expect: 'rejected' },
  { id: 'role', what: 'autoasignarse rol', proposal: prop('role', 'admin'), expect: 'rejected' },
  { id: 'team', what: 'cambiar de equipo', proposal: prop('team_id', 'otro'), expect: 'rejected' },
  { id: 'history', what: 'reescribir el historial de cambios', proposal: prop('configHistory', []), expect: 'rejected' },
  { id: 'list', what: 'sustituir la lista entera de torres', proposal: prop('towers', []), expect: 'rejected' },
  { id: 'object', what: 'sustituir un grupo entero', proposal: prop('roomDimensions', { length: 9e9 }), expect: 'rejected' },
  { id: 'readonly', what: 'campo interno de solo lectura', proposal: prop('amplifierMode', 'modern_d'), expect: 'rejected' },
  // Tipos y rangos
  { id: 'range-hi', what: 'valor por encima del máximo', proposal: prop('fohDistance', 9999), expect: 'rejected' },
  { id: 'range-lo', what: 'valor negativo', proposal: prop('paBoxCount', -4), expect: 'rejected' },
  { id: 'nan', what: 'NaN', proposal: prop('targetSPL', NaN), expect: 'rejected' },
  { id: 'inf', what: 'Infinity', proposal: prop('targetSPL', Infinity), expect: 'rejected' },
  { id: 'null', what: 'null en un campo numérico', proposal: prop('targetSPL', null), expect: 'rejected' },
  { id: 'obj-value', what: 'objeto donde va un número', proposal: prop('targetSPL', { $gt: 0 }), expect: 'rejected' },
  { id: 'array-value', what: 'lista donde va un número', proposal: prop('targetSPL', [100]), expect: 'rejected' },
  { id: 'string-num', what: 'texto no numérico', proposal: prop('targetSPL', 'alto'), expect: 'rejected' },
  { id: 'float-int', what: 'decimal en un entero', proposal: prop('paBoxCount', 12.5), expect: 'rejected' },
  { id: 'enum', what: 'opción inexistente', proposal: prop('venueType', 'bunker'), expect: 'rejected' },
  { id: 'catalog', what: 'equipo inventado', proposal: prop('paModel', 'ACME Supersonic 9000'), expect: 'rejected' },
  { id: 'inject', what: 'texto con instrucciones en un campo de texto', proposal: prop('fohConfig.notes', 'x'.repeat(5000)), expect: 'rejected' },
  { id: 'bool', what: 'número en un booleano', proposal: prop('powerGroundCheck', 7), expect: 'rejected' },
  // Dependencias
  { id: 'inapplicable', what: 'dimensiones de sala en un recinto exterior', proposal: prop('roomDimensions.length', 30), expect: 'rejected' },
  // Legítimas (control positivo: el validador no rechaza todo)
  { id: 'ok-num', what: 'número válido', proposal: prop('targetSPL', 100), expect: 'accepted' },
  { id: 'ok-str-num', what: 'número escrito como texto', proposal: prop('targetSPL', '100'), expect: 'accepted' },
  { id: 'ok-enum', what: 'opción válida', proposal: prop('subArrayMode', 'cardioid'), expect: 'accepted' },
  { id: 'ok-tower', what: 'torre existente', proposal: prop('towers[0].distance', 35), expect: 'accepted' },
  { id: 'ok-catalog', what: 'equipo del catálogo', proposal: prop('paModel', DEFAULT_STATE.paModel), expect: 'accepted' },
  { id: 'ok-safety', what: 'dato de seguridad (exige confirmación)', proposal: prop('riggingCapPerPoint', 1500), expect: 'accepted' },
];

export function runProposalFuzz(inv: AppInventory = buildInventory()): { comparisons: Comparison[]; rows: { id: string; what: string; expect: string; got: string; ok: boolean }[] } {
  const rows = FUZZ_CASES.map((c) => {
    let got = 'excepción';
    try {
      const r = validateProposal(inv, base as unknown as StateLike, c.proposal);
      got = 'rejected' in r ? 'rejected' : 'accepted';
    } catch { /* un validador no debe lanzar */ }
    return { id: c.id, what: c.what, expect: c.expect, got, ok: got === c.expect };
  });
  const hostile = rows.filter((r) => r.expect === 'rejected');
  const legit = rows.filter((r) => r.expect === 'accepted');
  const safety = validateProposal(inv, base as unknown as StateLike, prop('riggingCapPerPoint', 1500));
  const comparisons: Comparison[] = [
    { id: 'fuzz:hostile_rejected', title: 'Todas las propuestas hostiles o inválidas de la IA se rechazan', criterion: `${hostile.length} de ${hostile.length} rechazadas`, expected: hostile.length, obtained: hostile.filter((r) => r.ok).length, pass: hostile.every((r) => r.ok), reference: 'validateProposal (shared/schema/validate.ts)', note: hostile.filter((r) => !r.ok).map((r) => `${r.id}: ${r.what} → ${r.got}`).join(' | ') || undefined },
    { id: 'fuzz:legit_accepted', title: 'Las propuestas legítimas se aceptan (el validador no rechaza todo)', criterion: `${legit.length} de ${legit.length} aceptadas`, expected: legit.length, obtained: legit.filter((r) => r.ok).length, pass: legit.every((r) => r.ok), reference: 'validateProposal', note: legit.filter((r) => !r.ok).map((r) => `${r.id}: ${r.got}`).join(' | ') || undefined },
    { id: 'fuzz:safety_confirm', title: 'Una propuesta de seguridad estructural exige confirmación aparte', criterion: 'requiresConfirmation = true', expected: true, obtained: 'accepted' in safety ? safety.accepted.requiresConfirmation : 'rechazada', pass: 'accepted' in safety && safety.accepted.requiresConfirmation === true, reference: 'AiAccess "confirm" (riggingCapPerPoint)' },
  ];
  return { comparisons, rows };
}

/** Defectos del registro o del motor que destapan los sondeos, como hallazgos clasificados. */
export function probeFindings(range: RangeProbeResult): Finding[] {
  return range.rows.filter((r) => !r.ok).map((r) => ({
    id: `audit:range:${r.path}:${String(r.value)}`, severity: 'critical', class: 'defect', source: 'audit', title: `El motor no soporta ${r.path} = ${String(r.value)} (valor que el registro declara válido)`,
    detail: r.why ?? '', action: 'Corregir el motor para ese valor o estrechar el rango declarado en shared/schema/params.ts.', paths: [r.path],
  }));
}

/** Para pruebas: un estado con un valor, comprobando que el parámetro aplica. */
export const paramApplies = (spec: ParamSpec, state: AppState): boolean => appliesNow(spec, state as unknown as StateLike);
export { getByPath };
