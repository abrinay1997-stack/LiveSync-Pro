import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { ApiError, readTextLimited } from '../lib/http';

const MAX_BYTES = 16_000;
const MAX_REPORTS = 5;
const ACCEPTED_TYPES = ['application/csp-report', 'application/reports+json', 'application/json'];
/** Por isolate: cada violación distinta se registra como mucho una vez cada 10 min, y en total ≤ 60/min. */
const DEDUPE_MS = 10 * 60_000;
const MAX_LOGS_PER_MINUTE = 60;
const seen = new Map<string, number>();
let windowStart = 0;
let loggedInWindow = 0;

/** Solo origen + ruta: las URLs pueden llevar parámetros sensibles (p. ej. ids de sesión de Stripe). */
function safeUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v) return undefined;
  try {
    const u = new URL(v);
    return `${u.origin}${u.pathname}`.slice(0, 300);
  } catch {
    return v.slice(0, 60); // 'inline', 'eval', 'data', ...
  }
}

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);

function shouldLog(key: string, now: number): boolean {
  if (now - windowStart > 60_000) {
    windowStart = now;
    loggedInWindow = 0;
    for (const [k, t] of seen) if (now - t > DEDUPE_MS) seen.delete(k);
  }
  const last = seen.get(key);
  if ((last !== undefined && now - last < DEDUPE_MS) || loggedInWindow >= MAX_LOGS_PER_MINUTE) return false;
  if (seen.size > 1000) seen.clear();
  seen.set(key, now);
  loggedInWindow++;
  return true;
}

/**
 * Informes de violación de la CSP (Content-Security-Policy-Report-Only de public/_headers).
 * Se registran en los logs del Worker para poder pasar la política estricta a obligatoria sin
 * romper nada. Sin cookies ni base de datos; va antes de la sesión y del CSRF porque el navegador
 * los envía sin credenciales. Acepta `application/csp-report` (report-uri) y
 * `application/reports+json` (report-to).
 *
 * Los informes NO son fiables: cualquiera puede enviarlos. Sirven para descubrir lo que la política
 * rompería, nunca para justificar por sí solos que se añada un dominio a la lista permitida.
 */
export const cspReportRoutes = new Hono<AppEnv>().post('/', async (c) => {
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!ACCEPTED_TYPES.includes(type)) return c.body(null, 415);
  let text: string;
  try {
    text = await readTextLimited(c.req.raw, MAX_BYTES);
  } catch (e) {
    return c.body(null, e instanceof ApiError ? e.status : 400);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return c.body(null, 400);
  }
  const raw = Array.isArray(data)
    ? data.map((r) => (r && typeof r === 'object' ? (r as Record<string, unknown>).body : null))
    : [data && typeof data === 'object' ? ((data as Record<string, unknown>)['csp-report'] ?? data) : null];
  const now = Date.now();
  for (const r of raw.slice(0, MAX_REPORTS)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const entry = {
      directive: str(o['effective-directive'] ?? o.effectiveDirective ?? o['violated-directive'], 80),
      blocked: safeUrl(o['blocked-uri'] ?? o.blockedURL),
      document: safeUrl(o['document-uri'] ?? o.documentURL),
      source: safeUrl(o['source-file'] ?? o.sourceFile),
      line: typeof (o['line-number'] ?? o.lineNumber) === 'number' ? o['line-number'] ?? o.lineNumber : undefined,
      disposition: str(o.disposition, 20),
    };
    if (shouldLog(`${entry.directive}|${entry.blocked}|${entry.document}`, now)) {
      console.warn('[csp]', JSON.stringify(entry));
    }
  }
  return c.body(null, 204);
});
