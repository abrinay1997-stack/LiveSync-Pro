/**
 * Saneado de registros que se guardan en el servidor (config_runs): redacta lo que parezca un secreto o un correo
 * antes de persistir, sea cual sea el origen del dato (un registro lo construye el cliente, que no es de fiar).
 */

const SENSITIVE_KEY = /secret|passw(or)?d|api[-_]?key|authorization|cookie|credential|private[-_]?key|token/i;
/** Contadores de uso de la IA (inputTokens, outputTokens…): son números, no credenciales. */
const TOKEN_COUNTER_KEY = /^(input|output|total|cache[a-z]*)_?tokens$/i;
/** Correo con letras Unicode (josé@…, maría@…) y cuantificadores acotados: sin retroceso cuadrático (auditoría 2026-10-21, B1). */
const EMAIL = /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){0,6}\.\p{L}{2,24}/gu;
const KEY_LIKE: RegExp[] = [
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g, // claves de API (sk-…, pk_live_…)
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\bwhsec_[A-Za-z0-9]{16,}/g, // secreto de webhook de Stripe
  /\bAIza[0-9A-Za-z_-]{20,}/g, // clave de API de Google
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g, // token de GitHub
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, // token de Slack
  /\bAKIA[0-9A-Z]{16}\b/g, // clave de acceso de AWS
  /\b(?:pwd|passwd|password|secret|token|api[-_]?key)\s*[=:]\s*[^\s,;"']{4,}/gi, // «clave=valor» en texto libre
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
