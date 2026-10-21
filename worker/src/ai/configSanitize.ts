/**
 * Reduce la configuración del proyecto que llega del cliente a lo que figura en el inventario técnico.
 *
 * El cliente ya descarta el nombre del cliente y el texto libre (shared/schema/privacy.ts), pero el servidor no puede
 * fiarse de él: un cliente antiguo, una versión modificada o un proyecto compartido con un compañero pueden traer
 * campos que no son entradas del motor (`_meta_client`, notas, descripciones libres). Todo lo que no sea una ruta del
 * inventario se descarta ANTES de construir el prompt y de guardar el registro. Los textos que sí se conservan
 * (nombres de torre, ángulos en CSV) se recortan y pierden los caracteres de control. Auditoría 2026-10-21, M1.
 */
import type { AppInventory, ParamSpec } from '../../../shared/schema/types';
import { PRIVATE_PATHS } from '../../../shared/schema/privacy';

interface Node {
  children: Map<string, Node>;
  /** Parámetro hoja (o de tipo objeto) en este nodo: se conserva el valor. */
  param?: ParamSpec;
  /** Elementos de una lista de objetos (`towers[]`). */
  item?: Node;
}

const MAX_STRING = 60;
const MAX_ITEMS = 50;
const MAX_OBJECT_DEPTH = 3;
const SEGMENT = /([A-Za-z_][A-Za-z0-9_]*)|\[\]/g;
const trieCache = new WeakMap<object, Node>();

const newNode = (): Node => ({ children: new Map() });

function buildTrie(inv: Pick<AppInventory, 'params'>): Node {
  const root = newNode();
  for (const p of inv.params) {
    if (PRIVATE_PATHS.includes(p.path)) continue;
    let node = root;
    for (const m of p.path.matchAll(SEGMENT)) {
      if (m[0] === '[]') node = node.item ??= newNode();
      else {
        let next = node.children.get(m[1]);
        if (!next) node.children.set(m[1], (next = newNode()));
        node = next;
      }
    }
    node.param = p;
  }
  return root;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

function cleanString(s: string): string {
  return s.replace(CONTROL, ' ').slice(0, MAX_STRING);
}

/** Valor primitivo recortado; null para lo que no es JSON simple. */
function leaf(v: unknown): string | number | boolean | null | undefined {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return cleanString(v);
  return undefined;
}

/** Copia acotada de un valor de tipo objeto del inventario (p. ej. RT60 por banda): sin claves peligrosas, sin texto largo. */
function plain(v: unknown, depth: number): unknown {
  const p = leaf(v);
  if (p !== undefined) return p;
  if (depth >= MAX_OBJECT_DEPTH) return undefined;
  if (Array.isArray(v)) return v.slice(0, MAX_ITEMS).map((x) => plain(x, depth + 1)).filter((x) => x !== undefined);
  if (isRecord(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v).slice(0, MAX_ITEMS)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const c = plain(x, depth + 1);
      if (c !== undefined) out[cleanString(k)] = c;
    }
    return out;
  }
  return undefined;
}

function walk(value: unknown, node: Node): unknown {
  if (node.param) {
    // Parámetro: primitivo o lista de números (CSV ya viene como texto); los de tipo objeto se copian acotados.
    if (node.param.kind === 'object') return plain(value, 0);
    if (Array.isArray(value) && node.param.kind === 'numberList') return value.slice(0, MAX_ITEMS).filter((x) => typeof x === 'number' && Number.isFinite(x));
    const p = leaf(value);
    // Un parámetro con descendientes (objeto con hijos propios) sigue la rama de sus hijos.
    if (p !== undefined || !node.children.size) return p;
  }
  if (Array.isArray(value) && node.item) {
    const item = node.item;
    return value
      .slice(0, MAX_ITEMS)
      .map((x) => (isRecord(x) ? walk(x, item) : undefined))
      .filter((x) => x !== undefined);
  }
  if (isRecord(value) && node.children.size) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of node.children) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
      const c = walk(value[key], child);
      if (c !== undefined) out[key] = c;
    }
    return out;
  }
  return undefined;
}

/** Configuración restringida a las rutas del inventario (más las privadas excluidas). Nunca lanza. */
export function sanitizeConfig(config: unknown, inv: Pick<AppInventory, 'params'>): Record<string, unknown> {
  let root = trieCache.get(inv.params);
  if (!root) {
    root = buildTrie(inv);
    trieCache.set(inv.params, root);
  }
  const out = walk(config, root);
  return isRecord(out) ? out : {};
}

/**
 * Contexto del chat (`{ configuracion, resultados, nota }`): la configuración se restringe al inventario; el nombre del
 * proyecto y cualquier otra clave se descartan. Si el cliente envía la configuración sin envoltorio, se trata como tal.
 */
export function sanitizeChatContext(context: unknown, inv: Pick<AppInventory, 'params'>): unknown {
  if (!isRecord(context)) return undefined;
  if (!('configuracion' in context) && !('resultados' in context)) return sanitizeConfig(context, inv);
  const out: Record<string, unknown> = {};
  if (isRecord(context.configuracion)) out.configuracion = sanitizeConfig(context.configuracion, inv);
  if (context.resultados !== undefined) out.resultados = context.resultados;
  if (typeof context.nota === 'string') out.nota = cleanString(context.nota);
  return out;
}
