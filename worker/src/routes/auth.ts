import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, UserRow } from '../env';
import { pkceChallenge, randomToken, signPayload, verifyPayload } from '../lib/crypto';
import { buildGoogleAuthUrl, exchangeGoogleCode, type GoogleIdentity } from '../lib/google';
import { createSession, destroySession, requireUser } from '../lib/session';
import { accessFor, publicProfile, featuresFor, planFor, usageCounts } from '../lib/entitlements';
import { enforceRateLimit, clientIp } from '../lib/rateLimit';
import { audit } from '../lib/audit';
import { ApiError } from '../lib/http';
import { tierForPrice } from '../lib/stripe';

/** `__Host-` impide que un subdominio hermano fije esta cookie (login-CSRF). */
const OAUTH_COOKIE = '__Host-lsp_oauth';
const OAUTH_COOKIE_DEV = 'lsp_oauth_dev';
const oauthCookieName = (reqUrl: string) => (new URL(reqUrl).protocol === 'https:' ? OAUTH_COOKIE : OAUTH_COOKIE_DEV);
const OAUTH_TTL_SEC = 600;

interface OAuthState {
  state: string;
  verifier: string;
  nonce: string;
  next: string;
  exp: number;
}

/**
 * Solo rutas del propio sitio (evita open redirect). Se rechazan caracteres de control y `\`
 * (el navegador elimina TAB/LF de las URLs: "/\t/evil.com" se convierte en "//evil.com") y se
 * verifica el origen resolviendo contra una base fija.
 */
export function safeNext(next: string | undefined | null): string {
  if (!next || typeof next !== 'string' || next.length > 500) return '/';
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return '/';
  if (!next.startsWith('/') || next.startsWith('//')) return '/';
  const base = 'https://livesync.invalid';
  let u: URL;
  try {
    u = new URL(next, base);
  } catch {
    return '/';
  }
  if (u.origin !== base || u.pathname.startsWith('/api/')) return '/';
  return u.pathname + u.search + u.hash;
}

function callbackUrl(reqUrl: string): string {
  return `${new URL(reqUrl).origin}/api/auth/google/callback`;
}

/** Busca o crea el usuario a partir de la identidad de Google; vincula cuentas migradas por email. */
export async function upsertGoogleUser(db: D1Database, g: GoogleIdentity): Promise<UserRow> {
  let user = await db.prepare('SELECT * FROM users WHERE google_sub = ?').bind(g.sub).first<UserRow>();
  if (!user) {
    const byEmail = await db.prepare('SELECT * FROM users WHERE email = ?').bind(g.email).first<UserRow>();
    if (byEmail) {
      if (byEmail.google_sub && byEmail.google_sub !== g.sub) {
        throw new ApiError(409, 'ACCOUNT_CONFLICT', 'Este email ya está vinculado a otra cuenta de Google');
      }
      await db.prepare('UPDATE users SET google_sub = ? WHERE id = ?').bind(g.sub, byEmail.id).run();
      user = { ...byEmail, google_sub: g.sub };
    }
  }
  if (!user) {
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO users (id, email, google_sub, name, avatar_url, subscription_status, role)
         VALUES (?, ?, ?, ?, ?, 'trial', 'member')`,
      )
      .bind(id, g.email, g.sub, g.name, g.picture)
      .run();
    user = (await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>())!;
  }
  await db
    .prepare(
      `UPDATE users SET
         name = COALESCE(name, ?), avatar_url = COALESCE(?, avatar_url),
         last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`,
    )
    .bind(g.name, g.picture, user.id)
    .run();
  return user;
}

export const authRoutes = new Hono<AppEnv>()
  .get('/google/start', async (c) => {
    // Sin credenciales de Google (p. ej. staging recién creado) se vuelve a la app con un aviso claro
    // en lugar de mandar al usuario a una página de error de Google.
    if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) return c.redirect('/?auth_error=login_not_configured', 302);
    await enforceRateLimit(c.env.DB, `login:${clientIp(c.req.raw)}`, 30, 600);
    const verifier = randomToken(48);
    const st: OAuthState = {
      state: randomToken(24),
      verifier,
      nonce: randomToken(24),
      next: safeNext(c.req.query('next')),
      exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SEC,
    };
    const secure = new URL(c.req.url).protocol === 'https:';
    setCookie(c, oauthCookieName(c.req.url), await signPayload(st, c.env.SESSION_SECRET), {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: OAUTH_TTL_SEC,
    });
    return c.redirect(
      buildGoogleAuthUrl({
        clientId: c.env.GOOGLE_CLIENT_ID,
        redirectUri: callbackUrl(c.req.url),
        state: st.state,
        nonce: st.nonce,
        codeChallenge: await pkceChallenge(verifier),
      }),
      302,
    );
  })

  .get('/google/callback', async (c) => {
    const fail = (reason: string) => c.redirect(`/?auth_error=${encodeURIComponent(reason)}`, 302);
    const cookieName = oauthCookieName(c.req.url);
    const raw = getCookie(c, cookieName);
    deleteCookie(c, cookieName, { path: '/', secure: new URL(c.req.url).protocol === 'https:' });
    if (c.req.query('error')) return fail('cancelled');
    const code = c.req.query('code');
    const state = c.req.query('state');
    if (!raw || !code || !state) return fail('invalid_request');
    const st = await verifyPayload<OAuthState>(raw, c.env.SESSION_SECRET);
    if (!st || st.state !== state || st.exp < Math.floor(Date.now() / 1000)) return fail('invalid_state');

    let identity: GoogleIdentity;
    try {
      identity = await exchangeGoogleCode({
        code,
        codeVerifier: st.verifier,
        clientId: c.env.GOOGLE_CLIENT_ID,
        clientSecret: c.env.GOOGLE_CLIENT_SECRET,
        redirectUri: callbackUrl(c.req.url),
        expectedNonce: st.nonce,
      });
    } catch (e) {
      return fail(e instanceof ApiError ? e.code.toLowerCase() : 'oauth_failed');
    }

    let user: UserRow;
    try {
      user = await upsertGoogleUser(c.env.DB, identity);
    } catch (e) {
      return fail(e instanceof ApiError ? e.code.toLowerCase() : 'account_error');
    }
    await createSession(c, user.id);
    await audit(c.env.DB, user.id, 'auth.login', null, { method: 'google' });
    return c.redirect(st.next, 302);
  })

  .post('/logout', async (c) => {
    const user = c.get('user');
    await destroySession(c);
    if (user) await audit(c.env.DB, user.id, 'auth.logout');
    return c.json({ ok: true });
  })

  .get('/me', async (c) => {
    const user = requireUser(c);
    const access = await accessFor(c.env.DB, user);
    const planName = user.stripe_price_id ? tierForPrice(c.env, user.stripe_price_id).name : null;
    const counts = await usageCounts(c.env.DB, user.id, new Date(Date.now() - 5 * 60_000).toISOString());
    return c.json({
      user: { ...publicProfile(user, access), plan_name: planName, plan: planFor(access), features: featuresFor(access, counts) },
    });
  });
