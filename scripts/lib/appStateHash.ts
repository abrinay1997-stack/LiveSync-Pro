/**
 * Huella del texto de `interface AppState {…}` en types.ts: permite saber si el inventario generado
 * (worker/knowledge/app-inventory.json) corresponde al estado actual de la aplicación.
 *
 * Solo para Node (scripts y pruebas). Normaliza los saltos de línea (CRLF → LF) para que la huella no dependa del
 * sistema operativo de quien edite el archivo.
 */
import { createHash } from 'node:crypto';

/** Texto de `interface AppState {…}` (sin `export`), de la palabra `interface` a la llave de cierre. */
export function extractAppStateInterface(source: string): string {
  const text = source.replace(/\r\n/g, '\n');
  const start = text.search(/\binterface\s+AppState\s*\{/);
  if (start < 0) throw new Error('No se encontró «interface AppState» en types.ts');
  let i = text.indexOf('{', start);
  const open = i;
  let depth = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '/' && next === '/') { i = text.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && next === '*') { i = text.indexOf('*/', i + 2); if (i < 0) break; i += 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      for (i++; i < text.length && text[i] !== q; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error(`Llaves sin cerrar en «interface AppState» (abre en el carácter ${open})`);
}

export function appStateSourceHash(typesSource: string): string {
  return createHash('sha256').update(extractAppStateInterface(typesSource), 'utf8').digest('hex');
}
