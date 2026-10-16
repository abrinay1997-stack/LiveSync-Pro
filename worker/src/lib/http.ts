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

/** Lee y parsea JSON del body con límite de tamaño. */
export async function readJson<T = unknown>(c: Context, maxBytes = 2_000_000): Promise<T> {
  const len = Number(c.req.header('content-length') ?? '0');
  if (len > maxBytes) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'El contenido excede el tamaño permitido');
  const text = await c.req.text();
  if (text.length > maxBytes) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'El contenido excede el tamaño permitido');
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
