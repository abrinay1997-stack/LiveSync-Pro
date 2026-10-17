import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Error de API con código estable que el frontend puede interpretar. */
export class ApiError extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    public readonly code: string,
    message: string,
  ) {
    super(status, { message });
  }
}

export const badRequest = (code: string, message: string) => new ApiError(400, code, message);
export const unauthorized = (message = 'Inicia sesión para continuar') => new ApiError(401, 'UNAUTHENTICATED', message);
export const forbidden = (code: string, message: string) => new ApiError(403, code, message);
export const notFound = (message = 'No encontrado') => new ApiError(404, 'NOT_FOUND', message);
export const conflict = (code: string, message: string) => new ApiError(409, code, message);
export const tooMany = (message = 'Demasiadas solicitudes, intenta más tarde') =>
  new ApiError(429, 'RATE_LIMITED', message);

export function errorResponse(err: unknown, c: Context): Response {
  if (err instanceof ApiError) {
    return c.json({ error: { code: err.code, message: err.message } }, err.status);
  }
  if (err instanceof HTTPException) {
    return c.json({ error: { code: 'HTTP_ERROR', message: err.message } }, err.status);
  }
  // Nunca filtrar detalles internos al cliente.
  console.error('[unhandled]', err);
  return c.json({ error: { code: 'INTERNAL', message: 'Error interno del servidor' } }, 500);
}

const payloadTooLarge = () => new ApiError(413, 'PAYLOAD_TOO_LARGE', 'El contenido excede el tamaño permitido');

/**
 * Lee el cuerpo como texto con un tope REAL de bytes: corta el stream en cuanto lo supera, también
 * cuando llega troceado o sin Content-Length (HTTP/2-3). `c.req.text()` cargaría el cuerpo entero en
 * memoria antes de poder medirlo (auditoría de seguridad 2026-10-17, MEDIO 1).
 */
export async function readTextLimited(req: Request, maxBytes: number): Promise<string> {
  const declared = req.headers.get('content-length');
  if (declared !== null) {
    const n = Number(declared);
    if (!Number.isInteger(n) || n < 0) throw badRequest('INVALID_LENGTH', 'Content-Length inválido');
    if (n > maxBytes) throw payloadTooLarge();
  }
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw payloadTooLarge();
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(buf);
}

/** Lee y parsea JSON del body con límite de tamaño. */
export async function readJson<T = unknown>(c: Context, maxBytes = 2_000_000): Promise<T> {
  const text = await readTextLimited(c.req.raw, maxBytes);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw badRequest('INVALID_JSON', 'JSON inválido');
  }
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function requireString(obj: Record<string, unknown>, key: string, maxLen = 500): string {
  const v = obj[key];
  if (typeof v !== 'string' || v.trim().length === 0) throw badRequest('VALIDATION', `Campo requerido: ${key}`);
  if (v.length > maxLen) throw badRequest('VALIDATION', `Campo demasiado largo: ${key}`);
  return v.trim();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}
