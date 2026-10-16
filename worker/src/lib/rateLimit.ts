import { tooMany } from './http';

/**
 * Rate limit de ventana fija sobre D1. Suficiente para acciones sensibles de
 * bajo volumen (login, canje de licencias, unirse a equipos, IA).
 * Lanza 429 si se excede `limit` dentro de `windowSec`.
 */
export async function enforceRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSec: number,
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(key, windowStart)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > limit) throw tooMany();
}

/** Limpieza periódica (cron) de ventanas antiguas. */
export async function pruneRateLimits(db: D1Database, olderThanSec = 86400): Promise<void> {
  const cutoff = Math.floor(Date.now() / 1000) - olderThanSec;
  await db.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(cutoff).run();
}

export function clientIp(req: Request): string {
  return req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}
