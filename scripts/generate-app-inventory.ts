/**
 * Genera worker/knowledge/app-inventory.json desde buildInventory() (shared/schema/inventory.ts).
 *
 *   npm run inventory          # escribe el JSON
 *   npm run inventory:check    # falla (exit 1) si el JSON existente difiere de lo que generaría el código
 *
 * El JSON es el inventario técnico que consulta el asistente de IA en el Worker. Se genera del código real (registro de
 * parámetros, reglas, catálogos de constants.ts, valores por defecto) y lleva la huella de `interface AppState`, así que
 * un cambio en AppState o en el registro sin regenerar lo detecta la integración continua (inventory:check y las pruebas
 * de tests/unit/schema).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInventory } from '../shared/schema/inventory';
import type { AppInventory } from '../shared/schema/types';
import { appStateSourceHash } from './lib/appStateHash';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const TYPES_PATH = resolve(ROOT, 'types.ts');
export const OUTPUT_PATH = resolve(ROOT, 'worker/knowledge/app-inventory.json');

const isPrimitive = (v: unknown): boolean => v === null || typeof v !== 'object';

/** Longitud máxima de una línea para escribir un objeto o lista completos "en línea". */
const INLINE_MAX = 200;

/** Serialización en una sola línea (separadores «, » y «: »); undefined se omite. */
function flat(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(flat).join(', ')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).map(([k, v]) => `${JSON.stringify(k)}: ${flat(v)}`).join(', ')}}`;
  }
  return JSON.stringify(value);
}

/**
 * JSON estable con sangría de 1 espacio. Para que el archivo sea compacto, las listas y objetos que caben en una línea de
 * hasta 200 caracteres (specs de un catálogo, una opción, una condición, listas de ids) van en una sola línea.
 */
export function stringifyStable(value: unknown, depth = 0): string {
  const pad = ' '.repeat(depth + 1);
  const end = ' '.repeat(depth);
  if (isPrimitive(value)) return JSON.stringify(value);
  const inline = flat(value);
  if (inline.length <= INLINE_MAX) return inline;
  if (Array.isArray(value)) {
    return `[\n${value.map((v) => pad + stringifyStable(v, depth + 1)).join(',\n')}\n${end}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
  return `{\n${entries.map(([k, v]) => `${pad}${JSON.stringify(k)}: ${stringifyStable(v, depth + 1)}`).join(',\n')}\n${end}}`;
}

export function serializeInventory(inv: AppInventory): string {
  return stringifyStable(inv) + '\n';
}

/** Inventario actual con la huella de types.ts, serializado como se guarda en disco. */
export function generate(): string {
  const sourceHash = appStateSourceHash(readFileSync(TYPES_PATH, 'utf8'));
  return serializeInventory(buildInventory({ sourceHash }));
}

function main(): void {
  const next = generate();
  if (process.argv.includes('--check')) {
    const current = existsSync(OUTPUT_PATH) ? readFileSync(OUTPUT_PATH, 'utf8') : null;
    if (current === next) {
      console.log('El inventario está al día (worker/knowledge/app-inventory.json).');
      return;
    }
    console.error(
      current === null
        ? 'Falta worker/knowledge/app-inventory.json. Ejecuta: npm run inventory'
        : 'worker/knowledge/app-inventory.json está desactualizado respecto al código. Ejecuta: npm run inventory'
    );
    process.exit(1);
  }
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, next, 'utf8');
  const kb = (Buffer.byteLength(next, 'utf8') / 1024).toFixed(1);
  console.log(`Inventario escrito en worker/knowledge/app-inventory.json (${kb} kB).`);
}

// Solo se ejecuta al invocarlo directamente (las pruebas importan las funciones sin escribir nada).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
