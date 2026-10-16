import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, UserRow } from '../env';
import { randomToken, sha256Hex } from './crypto';
import { unauthorized, forbidden } from './http';

export const SESSION_COOKIE = '__Host-lsp_session';
const SESSION_TTL_DAYS = 30;
const TOUCH_INTERVAL_MS = 24 * 3600 * 1000;

function isSecureRequest(c: Context): boolean {
  return new URL(c.req.url).protocol === 'https:';
}

/** En http://localhost los navegadores rechazan `__Host-` sin Secure; usamos otro nombre en dev. */
export function sessionCookieName(c: Context): string {
  return isSecureRequest(c) ? SESSION_COOKIE : 'lsp_session_dev';
}

export async function createSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = randomToken(32);
  const id = await sha256Hex(token);
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86400_000);
  await c.env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)')
    .bind(id, userId, expires.toISOString(), (c.req.header('user-agent') ?? '').slice(0, 300))
    .run();
  setCookie(c, sessionCookieName(c), token, {
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: 'Lax',
    path: '/',
    expires,
  });
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const name = sessionCookieName(c);
  const token = getCookie(c, name);
  if (token) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run();
  }
  deleteCookie(c, name, { path: '/', secure: isSecureRequest(c) });
}

/** Revoca todas las sesiones de un usuario (p. ej. tras un incidente). */
export async function destroyAllSessions(db: D1Database, userId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

/**
 * Middleware: resuelve la sesión (si existe) y adjunta el usuario a `c.var.user`.
 * No exige autenticación; para eso usar `requireUser`.
 */
export const loadSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null);
  c.set('sessionId', null);
  const token = getCookie(c, sessionCookieName(c));
  if (token && token.length >= 32 && token.length <= 128) {
    const id = await sha256Hex(token);
    const row = await c.env.DB.prepare(
      `SELECT s.id AS session_id, s.expires_at, s.last_seen_at, u.*
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ?`,
    )
      .bind(id)
      .first<UserRow & { session_id: string; expires_at: string; last_seen_at: string }>();
    if (row && Date.parse(row.expires_at) > Date.now()) {
      const { session_id, expires_at: _e, last_seen_at, ...user } = row;
      c.set('user', user as UserRow);
      c.set('sessionId', session_id);
      if (Date.now() - Date.parse(last_seen_at) > TOUCH_INTERVAL_MS) {
        c.executionCtx.waitUntil(
          c.env.DB.prepare(
            `UPDATE sessions SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
          )
            .bind(session_id)
            .run(),
        );
      }
    } else if (row) {
      c.executionCtx.waitUntil(c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run());
    }
  }
  await next();
};

export function requireUser(c: Context<AppEnv>): UserRow {
  const user = c.get('user');
  if (!user) throw unauthorized();
  return user;
}

export function requireAdmin(c: Context<AppEnv>): UserRow {
  const user = requireUser(c);
  if (!user.is_admin) throw forbidden('ADMIN_ONLY', 'Solo administradores');
  return user;
}

/**
 * Protección CSRF: las mutaciones solo se aceptan si el Origin coincide con el
 * del propio Worker. Complementa SameSite=Lax de la cookie.
 */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const origin = c.req.header('origin');
    const selfOrigin = new URL(c.req.url).origin;
    if (!origin || (origin !== selfOrigin && origin !== c.env.APP_ORIGIN)) {
      throw forbidden('BAD_ORIGIN', 'Origen no permitido');
    }
  }
  await next();
};
