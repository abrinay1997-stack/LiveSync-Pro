import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, UserRow } from '../env';
import { pkceChallenge, randomToken, signPayload, verifyPayload } from '../lib/crypto';
import { buildGoogleAuthUrl, exchangeGoogleCode, type GoogleIdentity } from '../lib/google';
import { createSession, destroySession, requireUser } from '../lib/session';
import { accessFor, publicProfile, featuresFor, planFor, usageCounts } from '../lib/entitlements';
import { enforceRateLimit, clientIp } from '../lib/rateLimit';
import { audit } from '../lib/audit';
import { ApiError, badRequest, conflict, isRecord, readJson } from '../lib/http';
import { stripeClient, tierForPrice } from '../lib/stripe';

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

/** Antigüedad máxima de la sesión para poder eliminar la cuenta (reautenticación reciente). */
const ACCOUNT_DELETE_MAX_SESSION_AGE_MS = 15 * 60_000;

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

  /**
   * Eliminar la cuenta (derecho de supresión). Exige:
   *  - sesión válida y el CORREO de la cuenta escrito tal cual (confirmación deliberada; el CSRF ya lo cubre csrfGuard);
   *  - ninguna suscripción de pago vigente (Stripe seguiría cobrando una cuenta que ya no existe): hay que cancelarla antes
   *    en «Gestionar suscripción»; una cancelación programada al fin del periodo sí vale;
   *  - ningún equipo propio con otros miembros (se quitan o se disuelve antes: no se deja a nadie sin su licencia por sorpresa).
   *  - sesión RECIENTE (≤ 15 min, ASVS 3.7.1): el correo que se pide como confirmación lo entrega /api/auth/me, así que con solo la cookie
   *    de un equipo compartido o robada bastaban dos peticiones para destruir la cuenta; volver a entrar con Google lo evita.
   * Borra la cuenta y, por cascada, sus sesiones, proyectos, canjes de licencia, uso de IA, registros de ejecución y el equipo
   * propio vacío. También elimina el cliente en Stripe (corta cualquier suscripción restante y borra su correo, nombre y dirección). Se conserva lo que la ley o la seguridad piden, SIN datos personales: los eventos de facturación (sin
   * metadatos ni referencia al usuario) y la bitácora de seguridad (anonimizada). Stripe conserva sus propios registros de pago.
   */
  .delete('/account', async (c) => {
    const user = requireUser(c);
    const db = c.env.DB;
    await enforceRateLimit(db, `account-delete:${user.id}`, 5, 3600);
    const sid = c.get('sessionId');
    const sess = sid ? await db.prepare('SELECT created_at FROM sessions WHERE id = ?').bind(sid).first<{ created_at: string }>() : null;
    if (!sess || Date.now() - Date.parse(sess.created_at) > ACCOUNT_DELETE_MAX_SESSION_AGE_MS) {
      throw new ApiError(403, 'REAUTH_REQUIRED', 'Por seguridad, cierra sesión y vuelve a entrar con Google; después podrás eliminar tu cuenta (la sesión debe haberse iniciado en los últimos 15 minutos).');
    }
    const body = await readJson<unknown>(c, 2_000);
    const typed = isRecord(body) && typeof body.confirm === 'string' ? body.confirm.trim().toLowerCase() : '';
    if (typed !== user.email.trim().toLowerCase()) {
      throw badRequest('CONFIRM_MISMATCH', 'Escribe el correo de tu cuenta, exactamente, para confirmar que quieres eliminarla.');
    }

    // «Pagando» = hay una suscripción de Stripe y la cuenta no está vencida o cancelada, sea cual sea su estado (un canje de licencia
    // `partner` deja `subscription_status` en otro valor pero NO cancela la suscripción: Stripe seguiría cobrando una cuenta borrada).
    const paying = Boolean(user.stripe_subscription_id) && !['expired', 'cancelled', 'canceled'].includes(user.subscription_status);
    if (paying && !user.cancel_at_period_end) {
      throw conflict('SUBSCRIPTION_ACTIVE', 'Tienes una suscripción de pago vigente. Cancélala primero desde «Gestionar suscripción» y, cuando quede programada su baja, vuelve a eliminar tu cuenta.');
    }
    const team = await db.prepare('SELECT id FROM teams WHERE owner_id = ?').bind(user.id).first<{ id: string }>();
    if (team) {
      const others = await db.prepare('SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND id != ?').bind(team.id, user.id).first<{ n: number }>();
      if ((others?.n ?? 0) > 0) {
        throw conflict('TEAM_HAS_MEMBERS', `Eres el dueño de un equipo con ${others!.n} ${others!.n === 1 ? 'miembro' : 'miembros'}. Quítalos o disuelve el equipo antes de eliminar tu cuenta.`);
      }
    }

    // Cliente de Stripe: se elimina ANTES de tocar D1 y, si falla, se aborta (mejor no borrar que dejar un cliente con datos personales o un
    // cobro huérfano). `resource_missing` = ya no existe: nada que hacer. Sin Stripe configurado (staging sin claves) se omite.
    if (user.stripe_customer_id && c.env.STRIPE_SECRET_KEY) {
      try {
        await stripeClient(c.env).customers.del(user.stripe_customer_id);
      } catch (e) {
        const err = e as { code?: string; statusCode?: number };
        if (err?.code !== 'resource_missing' && err?.statusCode !== 404) {
          console.error('[account.delete] stripe customers.del falló', err?.code ?? 'error');
          throw new ApiError(502, 'STRIPE_DELETE_FAILED', 'No se pudo cerrar tu cliente de pagos. No se ha borrado nada: inténtalo de nuevo en unos minutos.');
        }
      }
    }

    const projects = await db.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').bind(user.id).first<{ n: number }>();
    await db.batch([
      // Sin datos personales en lo que se conserva (el FK de subscription_events pasa a NULL al borrar el usuario).
      db.prepare(`UPDATE subscription_events SET metadata = '{}' WHERE user_id = ?`).bind(user.id),
      db.prepare('UPDATE audit_log SET user_id = NULL WHERE user_id = ?').bind(user.id),
      db.prepare('UPDATE audit_log SET target = NULL WHERE target = ?').bind(user.id),
      // Contadores de frecuencia con el id del usuario (redeem:, team-join:, project-write:, account-delete:…): no quedan residuos.
      db.prepare('DELETE FROM rate_limits WHERE key LIKE ?').bind(`%:${user.id}`),
      db.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
    ]);
    await audit(db, null, 'account.delete', null, { paid_plan: paying, projects: projects?.n ?? 0 });
    await destroySession(c); // la fila de la sesión ya se borró en cascada; esto limpia la cookie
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
