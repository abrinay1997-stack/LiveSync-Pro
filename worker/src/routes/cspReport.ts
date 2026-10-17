import { Hono } from 'hono';
import type { AppEnv } from '../env';

const MAX_BYTES = 16_000;
const MAX_REPORTS = 20;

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

/**
 * Informes de violación de la CSP (Content-Security-Policy-Report-Only de public/_headers).
 * Se registran en los logs del Worker para poder pasar la política estricta a obligatoria sin
 * romper nada. Sin cookies ni base de datos; va antes de la sesión y del CSRF porque el navegador
 * los envía sin credenciales. Acepta `application/csp-report` (report-uri) y
 * `application/reports+json` (report-to).
 */
export const cspReportRoutes = new Hono<AppEnv>().post('/', async (c) => {
  if (Number(c.req.header('content-length') ?? '0') > MAX_BYTES) return c.body(null, 413);
  const text = await c.req.text();
  if (text.length > MAX_BYTES) return c.body(null, 413);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return c.body(null, 400);
  }
  const raw = Array.isArray(data)
    ? data.map((r) => (r && typeof r === 'object' ? (r as Record<string, unknown>).body : null))
    : [data && typeof data === 'object' ? ((data as Record<string, unknown>)['csp-report'] ?? data) : null];
  for (const r of raw.slice(0, MAX_REPORTS)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    console.warn(
      '[csp]',
      JSON.stringify({
        directive: str(o['effective-directive'] ?? o.effectiveDirective ?? o['violated-directive'], 80),
        blocked: safeUrl(o['blocked-uri'] ?? o.blockedURL),
        document: safeUrl(o['document-uri'] ?? o.documentURL),
        source: safeUrl(o['source-file'] ?? o.sourceFile),
        line: typeof (o['line-number'] ?? o.lineNumber) === 'number' ? o['line-number'] ?? o.lineNumber : undefined,
        disposition: str(o.disposition, 20),
      }),
    );
  }
  return c.body(null, 204);
});
