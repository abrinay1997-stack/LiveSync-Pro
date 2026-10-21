/**
 * Validación determinista compartida (cliente, Worker y scripts): rutas de estado, valores de parámetros,
 * propuestas de la IA, diferencias y cambios. Sin dependencias; opera sobre objetos planos.
 *
 * Una propuesta de la IA solo llega al usuario si pasa por validateProposal: ruta conocida, parámetro modificable
 * por la IA, valor del tipo correcto, dentro del rango válido, con una opción permitida y aplicable al estado
 * actual. Lo demás se descarta con un motivo (RejectedProposal) que se registra.
 */
import type {
  AppInventory,
  Cond,
  ConfigChange,
  ChangeSource,
  ConfigProposal,
  ParamSpec,
  RejectedProposal,
  RejectionReason,
  ValidatedProposal,
} from './types';

export type StateLike = Record<string, any>;

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

/** 'towers[0].distance' → ['towers', 0, 'distance']. Devuelve null si la ruta es inválida. */
export function parsePath(path: string): (string | number)[] | null {
  if (typeof path !== 'string' || !path || path.length > 200) return null;
  const out: (string | number)[] = [];
  const re = /([A-Za-z_][A-Za-z0-9_]*)|\[(\d+)\]/y;
  let i = 0;
  let expectName = true;
  while (i < path.length) {
    if (!expectName && path[i] === '.') {
      i++;
      expectName = true;
      continue;
    }
    re.lastIndex = i;
    const m = re.exec(path);
    if (!m) return null;
    if (m[1] !== undefined) {
      if (!expectName) return null;
      out.push(m[1]);
      expectName = false;
    } else {
      if (expectName) return null;
      out.push(Number(m[2]));
    }
    i = re.lastIndex;
  }
  if (expectName || out.length === 0) return null;
  // Rutas peligrosas: nunca se recorren.
  if (out.some((t) => t === '__proto__' || t === 'constructor' || t === 'prototype')) return null;
  return out;
}

/** 'towers[0].distance' → 'towers[].distance' (la clave del registro). */
export function normalizePath(path: string): string {
  return path.replace(/\[\d+\]/g, '[]');
}

export function getByPath(state: StateLike, path: string): unknown {
  const tokens = parsePath(path);
  if (!tokens) return undefined;
  let cur: any = state;
  for (const t of tokens) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[t as any];
  }
  return cur;
}

/** Copia inmutable con `value` en `path` (crea los objetos intermedios que falten; no crea elementos de array). */
export function setByPath<T extends StateLike>(state: T, path: string, value: unknown): T {
  const tokens = parsePath(path);
  if (!tokens) throw new Error(`Ruta inválida: ${path}`);
  const rec = (node: any, i: number): any => {
    const t = tokens[i];
    const isLast = i === tokens.length - 1;
    if (typeof t === 'number') {
      if (!Array.isArray(node) || t >= node.length) throw new Error(`El elemento ${t} no existe en ${path}`);
      const copy = node.slice();
      copy[t] = isLast ? value : rec(node[t], i + 1);
      return copy;
    }
    // Un nombre sobre una lista (`towers.distance`) no es una ruta válida: convertiría la lista en objeto (B4, 2026-10-21).
    if (Array.isArray(node)) throw new Error(`La ruta ${path} trata una lista como objeto`);
    const base = node !== null && typeof node === 'object' ? node : {};
    return { ...base, [t]: isLast ? value : rec(base[t], i + 1) };
  };
  return rec(state, 0);
}

export function getParamSpec(inv: Pick<AppInventory, 'params'>, path: string): ParamSpec | undefined {
  const key = normalizePath(path);
  return inv.params.find((p) => p.path === key);
}

// ---------------------------------------------------------------------------
// Condiciones
// ---------------------------------------------------------------------------

export function evalCond(state: StateLike, c: Cond): boolean {
  const v = getByPath(state, c.path);
  switch (c.op) {
    case 'eq': return v === c.value;
    case 'neq': return v !== c.value;
    case 'in': return Array.isArray(c.value) && c.value.includes(v);
    case 'gt': return typeof v === 'number' && v > (c.value as number);
    case 'gte': return typeof v === 'number' && v >= (c.value as number);
    case 'lt': return typeof v === 'number' && v < (c.value as number);
    case 'lte': return typeof v === 'number' && v <= (c.value as number);
    case 'truthy': return !!v;
    case 'falsy': return !v;
  }
}

/** ¿Tiene efecto el parámetro con el estado dado? (todas sus condiciones `appliesWhen` deben cumplirse). */
export function appliesNow(spec: ParamSpec, state: StateLike): boolean {
  return !spec.appliesWhen || spec.appliesWhen.every((c) => evalCond(state, c));
}

// ---------------------------------------------------------------------------
// Valores
// ---------------------------------------------------------------------------

export type ValueCheck =
  | { ok: true; value: unknown; warnings: string[] }
  | { ok: false; reason: RejectionReason; message: string };

const fmt = (n: number, unit?: string) => `${n}${unit ? ' ' + unit : ''}`;

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function checkRange(spec: ParamSpec, n: number, label = ''): string | null {
  if (spec.min !== undefined && n < spec.min) return `${label}${fmt(n, spec.unit)} está por debajo del mínimo admitido (${fmt(spec.min, spec.unit)})`;
  if (spec.max !== undefined && n > spec.max) return `${label}${fmt(n, spec.unit)} supera el máximo admitido (${fmt(spec.max, spec.unit)})`;
  return null;
}

function typicalWarning(spec: ParamSpec, n: number, label = ''): string | null {
  if (spec.typicalMin !== undefined && n < spec.typicalMin) return `${label}${fmt(n, spec.unit)} es inferior al rango habitual (${fmt(spec.typicalMin, spec.unit)} – ${spec.typicalMax !== undefined ? fmt(spec.typicalMax, spec.unit) : '…'})`;
  if (spec.typicalMax !== undefined && n > spec.typicalMax) return `${label}${fmt(n, spec.unit)} es superior al rango habitual (${spec.typicalMin !== undefined ? fmt(spec.typicalMin, spec.unit) : '…'} – ${fmt(spec.typicalMax, spec.unit)})`;
  return null;
}

/**
 * Valida (y normaliza) un valor frente a su especificación. Tolera cadenas numéricas y 'true'/'false', que es lo que
 * suele devolver un modelo de lenguaje, y devuelve el valor ya convertido al tipo guardado en el proyecto.
 */
export function validateValue(spec: ParamSpec, raw: unknown, inv?: Pick<AppInventory, 'catalogs'>): ValueCheck {
  const warnings: string[] = [];
  const bad = (reason: RejectionReason, message: string): ValueCheck => ({ ok: false, reason, message });

  // «Sin valor» es un estado legítimo de los parámetros cuyo valor por defecto del proyecto es null (p. ej. la marca
  // del amplificador: sin marca el motor usa una estimación genérica). Antes el valor por defecto de un proyecto nuevo
  // no pasaba la validación y el asistente no dejaba aplicar (detectado en el E2E).
  if (raw === null && spec.default === null) return { ok: true, value: null, warnings };

  switch (spec.kind) {
    case 'number':
    case 'integer': {
      const n = toNumber(raw);
      if (n === null) return bad('invalid_type', `${spec.label} debe ser un número`);
      if (spec.kind === 'integer' && !Number.isInteger(n)) return bad('invalid_type', `${spec.label} debe ser un número entero`);
      const range = checkRange(spec, n);
      if (range) return bad('out_of_range', `${spec.label}: ${range}`);
      const tw = typicalWarning(spec, n);
      if (tw) warnings.push(`${spec.label}: ${tw}`);
      if (spec.step && spec.step > 0 && spec.kind === 'number') {
        const q = n / spec.step;
        if (Math.abs(q - Math.round(q)) > 1e-6 && spec.min !== undefined && Math.abs((n - spec.min) / spec.step - Math.round((n - spec.min) / spec.step)) > 1e-6) {
          warnings.push(`${spec.label}: el paso habitual es ${fmt(spec.step, spec.unit)}`);
        }
      }
      return { ok: true, value: n, warnings };
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw, warnings };
      if (raw === 'true') return { ok: true, value: true, warnings };
      if (raw === 'false') return { ok: true, value: false, warnings };
      return bad('invalid_type', `${spec.label} debe ser verdadero o falso`);
    }
    case 'enum': {
      const opts = spec.options ?? [];
      const hit = opts.find((o) => o.value === raw || String(o.value) === String(raw));
      if (!hit) return bad('invalid_option', `${spec.label}: «${String(raw)}» no es una opción válida (${opts.map((o) => String(o.value)).join(', ')})`);
      return { ok: true, value: hit.value, warnings };
    }
    case 'string': {
      if (typeof raw !== 'string') return bad('invalid_type', `${spec.label} debe ser texto`);
      if (raw.length > 500) return bad('out_of_range', `${spec.label}: el texto supera los 500 caracteres`);
      return { ok: true, value: raw, warnings };
    }
    case 'catalog': {
      if (typeof raw !== 'string' || !raw.trim()) return bad('invalid_type', `${spec.label} debe ser el identificador de un equipo del catálogo`);
      const cat = inv?.catalogs.find((c) => c.id === spec.catalog);
      if (!cat || cat.entries.length === 0) {
        warnings.push(`${spec.label}: no se pudo comprobar contra el catálogo`);
        return { ok: true, value: raw, warnings };
      }
      const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
      const hit = cat.entries.find((e) => e.id === raw) ?? cat.entries.find((e) => norm(e.name) === norm(raw) || norm(e.id) === norm(raw));
      if (!hit) return bad('invalid_option', `${spec.label}: «${raw}» no está en el catálogo de equipos`);
      return { ok: true, value: hit.id, warnings };
    }
    case 'numberList': {
      let items: unknown[];
      if (Array.isArray(raw)) items = raw;
      else if (typeof raw === 'string') items = raw.trim() === '' ? [] : raw.split(',').map((x) => x.trim());
      else return bad('invalid_type', `${spec.label} debe ser una lista de números`);
      const nums: number[] = [];
      for (const it of items) {
        const n = toNumber(it);
        if (n === null) return bad('invalid_type', `${spec.label}: «${String(it)}» no es un número`);
        const range = checkRange(spec, n);
        if (range) return bad('out_of_range', `${spec.label}: ${range}`);
        nums.push(n);
      }
      if (spec.listLength?.min !== undefined && nums.length < spec.listLength.min) return bad('out_of_range', `${spec.label}: necesita al menos ${spec.listLength.min} valores`);
      if (spec.listLength?.max !== undefined && nums.length > spec.listLength.max) return bad('out_of_range', `${spec.label}: admite como máximo ${spec.listLength.max} valores`);
      return { ok: true, value: spec.listFormat === 'array' ? nums : nums.join(', '), warnings };
    }
    case 'object':
      return bad('readonly', `${spec.label} es un grupo de parámetros: propón sus campos por separado`);
  }
}

// ---------------------------------------------------------------------------
// Propuestas
// ---------------------------------------------------------------------------

export type ProposalCheck = { accepted: ValidatedProposal } | { rejected: RejectedProposal };

/** Validación completa de una propuesta de la IA contra el inventario y el estado actual. */
export function validateProposal(inv: AppInventory, state: StateLike, p: ConfigProposal): ProposalCheck {
  const rej = (reason: RejectionReason, message: string): ProposalCheck => ({ rejected: { path: String(p.path), value: p.value, reason, message } });
  const tokens = parsePath(p.path);
  if (!tokens) return rej('malformed', 'La ruta del parámetro no es válida');
  const spec = getParamSpec(inv, p.path);
  if (!spec) return rej('unknown_path', `«${p.path}» no es un parámetro configurable de la aplicación`);
  if (spec.aiAccess === 'readonly') return rej('readonly', `${spec.label} no puede modificarlo el asistente`);
  // Elementos de array: deben existir (la IA ajusta torres existentes; no las crea ni las elimina).
  const container = tokens.slice(0, -1).reduce<any>((n, t) => (n == null ? undefined : n[t as any]), state);
  if (tokens.length > 1 && (container === undefined || container === null)) return rej('not_applicable', `${spec.label}: el elemento indicado no existe en el proyecto`);
  if (!appliesNow(spec, state)) {
    return rej('not_applicable', `${spec.label} no tiene efecto con la configuración actual${spec.appliesWhenText ? ` (${spec.appliesWhenText})` : ''}`);
  }
  const check = validateValue(spec, p.value, inv);
  if (check.ok === false) return rej(check.reason, check.message);
  return {
    accepted: {
      ...p,
      value: check.value,
      requiresConfirmation: spec.aiAccess === 'confirm',
      warnings: check.warnings,
    },
  };
}

// ---------------------------------------------------------------------------
// Diferencias y cambios (historial, deshacer)
// ---------------------------------------------------------------------------

/**
 * Cambios que tocan algún parámetro de seguridad (`aiAccess: 'confirm'`), ya sea por su propia ruta o porque la ruta
 * del cambio es la de un ANCESTRO (al fijar por primera vez un grupo ausente de un proyecto antiguo, `diffStates` da
 * `bridleConfig` entero y no `bridleConfig.legLength`). Auditoría 2026-10-21, B3.
 */
export function confirmChanges(inv: Pick<AppInventory, 'params'>, changes: ConfigChange[]): ConfigChange[] {
  const confirm = inv.params.filter((p) => p.aiAccess === 'confirm').map((p) => p.path);
  return changes.filter((c) => {
    const n = normalizePath(c.path);
    return confirm.some((p) => p === n || p.startsWith(`${n}.`) || p.startsWith(`${n}[]`));
  });
}

const IGNORED_ROOTS = new Set(['configHistory']);

const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Diferencias hoja a hoja entre dos estados. Las listas de objetos (torres) se comparan elemento a elemento. */
export function diffStates(before: StateLike, after: StateLike, source: ChangeSource = 'wizard'): ConfigChange[] {
  const out: ConfigChange[] = [];
  const walk = (a: unknown, b: unknown, path: string) => {
    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) {
        if (!path && IGNORED_ROOTS.has(k)) continue;
        walk(a[k], b[k], path ? `${path}.${k}` : k);
      }
      return;
    }
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x) => isPlainObject(x)) && b.every((x) => isPlainObject(x))) {
      a.forEach((x, i) => walk(x, b[i], `${path}[${i}]`));
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ path, before: a, after: b, source });
  };
  walk(before, after, '');
  return out;
}

/** Aplica `after` de cada cambio (en orden). */
export function applyChanges<T extends StateLike>(state: T, changes: ConfigChange[]): T {
  return changes.reduce((s, c) => setByPath(s, c.path, c.after), state);
}

/** Revierte los cambios: aplica `before` en orden inverso. */
export function revertChanges<T extends StateLike>(state: T, changes: ConfigChange[]): T {
  return [...changes].reverse().reduce((s, c) => setByPath(s, c.path, c.before), state);
}
