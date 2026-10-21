/**
 * Inventario técnico de la aplicación para el asistente (parámetros, reglas, módulos, catálogos).
 *
 * Fuente: `knowledge/app-inventory.json`, GENERADO desde el código por scripts/generate-app-inventory.ts (nunca a
 * mano). Aquí solo se lee: recuperación BM25 de lo pertinente a la pregunta, bloque `<app_inventory>` para el
 * mensaje del usuario y tabla compacta de parámetros para el prompt de sistema del configurador.
 *
 * No importa shared/schema/inventory.ts (arrastra constants.ts, el catálogo de equipos): solo los TIPOS de
 * shared/schema/types.ts, que no tienen dependencias.
 */
import inventoryData from '../../knowledge/app-inventory.json';
import type { AppInventory, CatalogSpec, ModuleSpec, ParamSpec, RuleSpec } from '../../../shared/schema/types';
import { buildBm25, bm25Rank, type Bm25Index } from './knowledge';
import { escapeTags } from './systemPrompt';

/** Inventario empaquetado con el Worker. */
export function getInventory(): AppInventory {
  return inventoryData as unknown as AppInventory;
}

// ---------------------------------------------------------------------------
// Índices BM25 (uno por inventario, construidos una vez por isolate)
// ---------------------------------------------------------------------------

/** 'towers[].distance' / 'paBoxCount' → 'towers distance pa Box Count' (para que el BM25 vea las palabras). */
function pathWords(path: string): string {
  return path.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[.[\]_]+/g, ' ');
}

interface InventoryIndex {
  params: Bm25Index<ParamSpec>;
  rules: Bm25Index<RuleSpec>;
  modules: Bm25Index<ModuleSpec>;
}

const indexCache = new WeakMap<AppInventory, InventoryIndex>();

function indexFor(inv: AppInventory): InventoryIndex {
  let idx = indexCache.get(inv);
  if (!idx) {
    idx = {
      params: buildBm25(inv.params, (p) => ({
        title: `${p.label} ${pathWords(p.path)}`,
        text: [
          p.description,
          p.unit ?? '',
          p.reference ?? '',
          (p.options ?? []).map((o) => `${o.label} ${o.explanation}`).join(' '),
          (p.relatedTo ?? []).map(pathWords).join(' '),
          (p.limitations ?? []).join(' '),
        ].join(' '),
      })),
      rules: buildBm25(inv.rules, (r) => ({
        title: `${r.title} ${r.paths.map(pathWords).join(' ')}`,
        text: `${r.description} ${r.reference ?? ''}`,
      })),
      modules: buildBm25(inv.modules, (m) => ({
        title: m.label,
        text: `${m.description} ${m.inputs.map(pathWords).join(' ')} ${m.outputs.map(pathWords).join(' ')} ${(m.limitations ?? []).join(' ')}`,
      })),
    };
    indexCache.set(inv, idx);
  }
  return idx;
}

export interface InventorySelection {
  params: ParamSpec[];
  rules: RuleSpec[];
  modules: ModuleSpec[];
}

export interface SelectOptions {
  maxParams: number;
  maxRules: number;
  maxModules: number;
  /** Rutas que SIEMPRE se incluyen (p. ej. las de las incidencias detectadas), con o sin coincidencia. */
  forcePaths?: string[];
}

/**
 * Parámetros, reglas y módulos pertinentes a una consulta. Las rutas forzadas van primero; el resto por BM25.
 * Los parámetros de la sección interna nunca se incluyen.
 */
export function selectInventory(inv: AppInventory, query: string, opts: SelectOptions): InventorySelection {
  const idx = indexFor(inv);
  const params: ParamSpec[] = [];
  const seen = new Set<string>();
  const add = (p: ParamSpec) => {
    if (seen.has(p.path) || p.section === 'internal' || params.length >= opts.maxParams) return;
    seen.add(p.path);
    params.push(p);
  };
  for (const raw of opts.forcePaths ?? []) {
    const key = raw.replace(/\[\d+\]/g, '[]');
    const hit = inv.params.find((p) => p.path === key);
    if (hit) add(hit);
  }
  for (const { item } of bm25Rank(idx.params, query, opts.maxParams, 1)) add(item);
  const rules = bm25Rank(idx.rules, query, opts.maxRules, 1).map((r) => r.item);
  // Las reglas que mencionan los parámetros ya elegidos también son pertinentes.
  if (rules.length < opts.maxRules) {
    for (const r of inv.rules) {
      if (rules.length >= opts.maxRules) break;
      if (!rules.includes(r) && r.paths.some((p) => seen.has(p.replace(/\[\d+\]/g, '[]')))) rules.push(r);
    }
  }
  const modules = bm25Rank(idx.modules, query, opts.maxModules, 1).map((m) => m.item);
  return { params, rules, modules };
}

// ---------------------------------------------------------------------------
// Texto para los prompts
// ---------------------------------------------------------------------------

const ACCESS_LABEL = { propose: 'proponer', confirm: 'proponer + confirmación aparte', readonly: 'solo lectura' } as const;

function range(p: Pick<ParamSpec, 'min' | 'max'>): string {
  if (p.min === undefined && p.max === undefined) return '';
  return `${p.min ?? '…'}–${p.max ?? '…'}`;
}

function typical(p: ParamSpec): string {
  if (p.typicalMin === undefined && p.typicalMax === undefined) return '';
  return `${p.typicalMin ?? '…'}–${p.typicalMax ?? '…'}`;
}

function optionsOf(p: ParamSpec): string {
  switch (p.kind) {
    case 'enum':
      return (p.options ?? []).map((o) => String(o.value)).join(' / ');
    case 'catalog':
      return `id de catálogo ${p.catalog ?? ''}`.trim();
    case 'numberList': {
      const len = p.listLength ? ` (${p.listLength.min ?? 0}–${p.listLength.max ?? '…'} valores)` : '';
      return `lista de números${len}, formato ${p.listFormat === 'array' ? 'array' : 'texto "a, b, c"'}`;
    }
    case 'object':
      return 'grupo (proponer sus campos por separado)';
    default:
      return '';
  }
}

const fmtDefault = (d: unknown) => (d === undefined ? '' : typeof d === 'string' ? d : JSON.stringify(d));

/** Una fila de la tabla compacta: ruta | tipo | unidad | rango | opciones | defecto | acceso | aplica cuando. */
export function paramRow(p: ParamSpec): string {
  const cols = [
    p.path,
    p.kind,
    p.unit ?? '',
    range(p),
    optionsOf(p),
    fmtDefault(p.default),
    ACCESS_LABEL[p.aiAccess],
    p.appliesWhenText ?? '',
  ];
  return cols.join(' | ').replace(/( \| )+$/, '');
}

const TABLE_HEADER = 'ruta | tipo | unidad | rango válido | opciones | defecto | acceso de la IA | aplica cuando';

/** Tabla compacta de TODOS los parámetros visibles (para el prompt de sistema del configurador). */
export function compactParamTable(inv: AppInventory): string {
  const lines: string[] = [];
  for (const section of inv.sections) {
    if (section.id === 'internal') continue;
    const rows = inv.params.filter((p) => p.section === section.id);
    if (rows.length === 0) continue;
    lines.push(`## ${section.label}`);
    lines.push(...rows.map(paramRow));
  }
  const orphan = inv.params.filter((p) => p.section !== 'internal' && !inv.sections.some((s) => s.id === p.section));
  if (orphan.length) lines.push('## Otros', ...orphan.map(paramRow));
  return `${TABLE_HEADER}\n${lines.join('\n')}`;
}

/** Catálogos de equipos (solo ids y nombres): el modelo debe elegir de aquí y nunca inventar modelos. */
export function catalogsSection(catalogs: CatalogSpec[]): string {
  return catalogs
    .filter((c) => c.entries.length > 0)
    .map((c) => `${c.id} (${c.label}): ${c.entries.map((e) => (e.name && e.name !== e.id ? `${e.id} = ${e.name}` : e.id)).join('; ')}`)
    .join('\n');
}

/** Detalle de un parámetro para el bloque dinámico (descripción, opciones explicadas, límites, referencia). */
function paramDetail(p: ParamSpec): string {
  const lines = [`- ${paramRow(p)}`, `  ${p.label}: ${p.description}`];
  const typ = typical(p);
  if (typ) lines.push(`  Rango habitual: ${typ}${p.unit ? ' ' + p.unit : ''} (fuera de él se avisa, sin bloquear).`);
  if (p.kind === 'enum' && p.options?.length) lines.push(`  Opciones: ${p.options.map((o) => `${String(o.value)} = ${o.explanation}`).join('; ')}`);
  if (p.relatedTo?.length) lines.push(`  Relacionado con: ${p.relatedTo.join(', ')}`);
  if (p.reference) lines.push(`  Referencia: ${p.reference}`);
  if (p.limitations?.length) lines.push(`  Limitaciones: ${p.limitations.slice(0, 3).join(' · ')}`);
  return lines.join('\n');
}

/** Bloque `<app_inventory>` con lo pertinente a la consulta. Null si no hay nada que mostrar. */
export function inventoryBlock(sel: InventorySelection): string | null {
  if (sel.params.length + sel.rules.length + sel.modules.length === 0) return null;
  const parts: string[] = [];
  if (sel.params.length) parts.push(`Parámetros pertinentes (${TABLE_HEADER}):\n${sel.params.map(paramDetail).join('\n')}`);
  if (sel.rules.length) {
    parts.push(
      `Reglas del motor pertinentes:\n${sel.rules
        .map((r) => `- [${r.severity}] ${r.title} (${r.paths.join(', ')}): ${r.description}${r.reference ? ` Ref.: ${r.reference}` : ''}`)
        .join('\n')}`,
    );
  }
  if (sel.modules.length) {
    parts.push(
      `Módulos de la aplicación pertinentes:\n${sel.modules
        .map((m) => `- ${m.label} (${m.kind}): ${m.description}${m.limitations?.length ? ` Limitaciones: ${m.limitations.slice(0, 2).join(' · ')}` : ''}`)
        .join('\n')}`,
    );
  }
  return `<app_inventory>\n${escapeTags(parts.join('\n\n'))}\n</app_inventory>`;
}

/** "3 parámetros" / "1 parámetro y 2 reglas" para el detalle del paso `inventory`. */
export function inventoryDetail(sel: InventorySelection): string {
  const n = sel.params.length;
  const base = `${n} ${n === 1 ? 'parámetro' : 'parámetros'}`;
  return sel.rules.length ? `${base} y ${sel.rules.length} ${sel.rules.length === 1 ? 'regla' : 'reglas'}` : base;
}

/** Limitaciones transversales del producto, para el prompt de sistema. */
export function limitationsSection(inv: AppInventory): string {
  return inv.limitations.length ? inv.limitations.map((l) => `- ${l}`).join('\n') : '';
}
