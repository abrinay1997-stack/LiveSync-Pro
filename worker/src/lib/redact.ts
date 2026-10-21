/**
 * Saneado de registros que se guardan en el servidor (config_runs): redacta lo que parezca un secreto o un correo
 * antes de persistir, sea cual sea el origen del dato (un registro lo construye el cliente, que no es de fiar).
 */

const SENSITIVE_KEY = /secret|passw(or)?d|api[-_]?key|authorization|cookie|credential|private[-_]?key|token/i;
/** Contadores de uso de la IA (inputTokens, outputTokens…): son números, no credenciales. */
const TOKEN_COUNTER_KEY = /^(input|output|total|cache[a-z]*)_?tokens$/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const KEY_LIKE: RegExp[] = [
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g, // claves de API (sk-…, pk_live_…)
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const REDACTED = '[redactado]';
const MAX_DEPTH = 24;
const MAX_STRING = 5_000;
const MAX_ARRAY = 2_000;

export interface SanitizeResult<T> {
  value: T;
  /** Cuántos valores o claves se redactaron o eliminaron. */
  redactions: number;
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key) && !TOKEN_COUNTER_KEY.test(key);
}

function cleanString(s: string, count: () => void): string {
  let out = s.length > MAX_STRING ? `${s.slice(0, MAX_STRING)}…` : s;
  const before = out;
  out = out.replace(EMAIL, '[correo redactado]');
  for (const re of KEY_LIKE) out = out.replace(re, REDACTED);
  if (out !== before) count();
  return out;
}

/** Copia profunda del valor JSON con claves y textos sensibles redactados. Sin prototipos peligrosos. */
export function sanitizeJson<T>(input: T): SanitizeResult<T> {
  let redactions = 0;
  const count = () => void redactions++;
  const walk = (v: unknown, depth: number): unknown => {
    if (v === null || typeof v === 'number' || typeof v === 'boolean') return v;
    if (typeof v === 'string') return cleanString(v, count);
    if (depth > MAX_DEPTH) {
      count();
      return REDACTED;
    }
    if (Array.isArray(v)) return v.slice(0, MAX_ARRAY).map((x) => walk(x, depth + 1));
    if (typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (FORBIDDEN_KEYS.has(k)) {
          count();
          continue;
        }
        if (isSensitiveKey(k)) {
          count();
          out[k] = REDACTED;
          continue;
        }
        out[k] = walk(x, depth + 1);
      }
      return out;
    }
    return undefined; // funciones, símbolos, undefined: no son JSON
  };
  return { value: walk(input, 0) as T, redactions };
}
