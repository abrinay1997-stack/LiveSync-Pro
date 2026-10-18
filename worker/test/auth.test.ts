import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, createUser, isoDaysFromNow, ORIGIN, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { safeNext } from '../src/routes/auth';
import { base64UrlEncode } from '../src/lib/crypto';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await teardown(t);
});

function fakeIdToken(claims: Record<string, unknown>): string {
  const enc = (o: unknown) => base64UrlEncode(new TextEncoder().encode(JSON.stringify(o)));
  return `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc(claims)}.c2ln`;
}

async function startLogin(next = '/app'): Promise<{ state: string; nonce: string; cookie: string; location: URL }> {
  const res = await call(t, 'GET', `/api/auth/google/start?next=${encodeURIComponent(next)}`);
  expect(res.status).toBe(302);
  const location = new URL(res.headers.get('location')!);
  const setCookie = res.headers.get('set-cookie')!;
  const cookie = setCookie.split(';')[0];
  return { state: location.searchParams.get('state')!, nonce: location.searchParams.get('nonce')!, cookie, location };
}

describe('básicos', () => {
  it('health responde y aplica cabeceras de seguridad', async () => {
    const res = await call(t, 'GET', '/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });

  it('rutas no-API se sirven como SPA', async () => {
    const res = await call(t, 'GET', '/proyectos/123');
    expect(await res.text()).toContain('spa');
  });

  it('/api/auth/me sin sesión → 401', async () => {
    const res = await call(t, 'GET', '/api/auth/me');
    expect(res.status).toBe(401);
    expect((await res.json<any>()).error.code).toBe('UNAUTHENTICATED');
  });

  it('cookie inválida no autentica', async () => {
    const res = await call(t, 'GET', '/api/auth/me', { cookie: '__Host-lsp_session=' + 'x'.repeat(43) });
    expect(res.status).toBe(401);
  });

  it('sesión expirada no autentica', async () => {
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    await t.env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE user_id = ?').bind(isoDaysFromNow(-1), u.id).run();
    expect((await call(t, 'GET', '/api/auth/me', { cookie })).status).toBe(401);
  });

  it('/api/auth/me devuelve perfil público sin datos internos', async () => {
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: isoDaysFromNow(30), stripe_customer_id: 'cus_X' });
    const res = await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, u) });
    const { user } = await res.json<any>();
    expect(user.has_access).toBe(true);
    expect(user.has_stripe_customer).toBe(true);
    expect(user).not.toHaveProperty('stripe_customer_id');
    expect(user).not.toHaveProperty('google_sub');
  });

  it('licencia vencida → expired y sin acceso', async () => {
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: isoDaysFromNow(-1) });
    const { user } = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, u) })).json<any>();
    expect(user.subscription_status).toBe('expired');
    expect(user.has_access).toBe(false);
  });

  it('partner nunca vence por fecha', async () => {
    const u = await createUser(t, { subscription_status: 'partner', subscription_end_date: isoDaysFromNow(-100) });
    const { user } = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, u) })).json<any>();
    expect(user.has_access).toBe(true);
  });
});

describe('CSRF', () => {
  it('mutación sin Origin → 403', async () => {
    const u = await createUser(t);
    const res = await call(t, 'POST', '/api/auth/logout', { cookie: await sessionCookie(t, u), origin: null });
    expect(res.status).toBe(403);
  });
  it('mutación con Origin ajeno → 403', async () => {
    const u = await createUser(t);
    const res = await call(t, 'POST', '/api/auth/logout', { cookie: await sessionCookie(t, u), origin: 'https://evil.example' });
    expect(res.status).toBe(403);
  });
  it('logout revoca la sesión', async () => {
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    expect((await call(t, 'POST', '/api/auth/logout', { cookie })).status).toBe(200);
    expect((await call(t, 'GET', '/api/auth/me', { cookie })).status).toBe(401);
  });
});

describe('safeNext (open redirect)', () => {
  it.each([
    ['/app', '/app'],
    ['//evil.com', '/'],
    ['https://evil.com', '/'],
    ['/\\evil.com', '/'],
    ['/api/auth/logout', '/'],
    [undefined, '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNext(input as string | undefined)).toBe(expected);
  });
});

describe('OAuth Google', () => {
  it('start redirige a Google con PKCE S256, state y nonce', async () => {
    const { location, cookie } = await startLogin();
    expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(cookie.startsWith('__Host-lsp_oauth=')).toBe(true);
  });

  it('callback con state alterado → error, sin sesión', async () => {
    const { cookie } = await startLogin();
    const res = await call(t, 'GET', '/api/auth/google/callback?code=abc&state=otro', { cookie });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('auth_error=invalid_state');
    expect(res.headers.get('set-cookie') ?? '').not.toContain('lsp_session=');
  });

  it('callback válido crea usuario trial y sesión; vuelve a `next`', async () => {
    const { state, nonce, cookie } = await startLogin('/app');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          id_token: fakeIdToken({
            iss: 'https://accounts.google.com',
            aud: t.env.GOOGLE_CLIENT_ID,
            exp: Math.floor(Date.now() / 1000) + 600,
            nonce,
            sub: 'google-sub-new',
            email: 'Nuevo@Example.com',
            email_verified: true,
            name: 'Nuevo Usuario',
          }),
        }),
      ),
    );
    const res = await call(t, 'GET', `/api/auth/google/callback?code=abc&state=${state}`, { cookie });
    vi.unstubAllGlobals();
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/app');
    const sess = res.headers.getSetCookie().find((c) => c.startsWith('__Host-lsp_session='))!;
    expect(sess).toContain('HttpOnly');
    expect(sess).toContain('Secure');
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: sess.split(';')[0] })).json<any>();
    expect(me.user.email).toBe('nuevo@example.com');
    expect(me.user.subscription_status).toBe('trial');
    expect(me.user.has_access).toBe(false);
  });

  it('usuario migrado de Supabase se vincula por email y conserva su licencia e ID', async () => {
    const legacy = await createUser(t, {
      email: 'legacy@example.com',
      subscription_status: 'active',
      subscription_end_date: isoDaysFromNow(100),
    });
    const { state, nonce, cookie } = await startLogin();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          id_token: fakeIdToken({
            iss: 'accounts.google.com',
            aud: t.env.GOOGLE_CLIENT_ID,
            exp: Math.floor(Date.now() / 1000) + 600,
            nonce,
            sub: 'google-sub-legacy',
            email: 'legacy@example.com',
            email_verified: true,
          }),
        }),
      ),
    );
    const res = await call(t, 'GET', `/api/auth/google/callback?code=abc&state=${state}`, { cookie });
    vi.unstubAllGlobals();
    const sess = res.headers.getSetCookie().find((c) => c.startsWith('__Host-lsp_session='))!.split(';')[0];
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: sess })).json<any>();
    expect(me.user.id).toBe(legacy.id);
    expect(me.user.has_access).toBe(true);
  });

  it('rechaza email no verificado y nonce incorrecto', async () => {
    for (const claims of [
      { email_verified: false },
      { nonce: 'otro-nonce' },
      { aud: 'otro-cliente' },
      { exp: Math.floor(Date.now() / 1000) - 3600 },
    ]) {
      const { state, nonce, cookie } = await startLogin();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          Response.json({
            id_token: fakeIdToken({
              iss: 'https://accounts.google.com',
              aud: t.env.GOOGLE_CLIENT_ID,
              exp: Math.floor(Date.now() / 1000) + 600,
              nonce,
              sub: 'sub-x',
              email: 'x@example.com',
              email_verified: true,
              ...claims,
            }),
          }),
        ),
      );
      const res = await call(t, 'GET', `/api/auth/google/callback?code=abc&state=${state}`, { cookie });
      vi.unstubAllGlobals();
      expect(res.headers.get('location')).toContain('auth_error=');
      expect(res.headers.getSetCookie().some((c) => c.startsWith('__Host-lsp_session='))).toBe(false);
    }
  });
});

describe('despliegue sin todas las claves (staging)', () => {
  it('health informa qué servicios están configurados sin revelar valores', async () => {
    const res = await call(t, 'GET', '/api/health');
    const body = (await res.json()) as { ok: boolean; configured: Record<string, unknown> };
    expect(body.ok).toBe(true);
    expect(body.configured).toEqual({
      database: true,
      login_google: true,
      ai_providers: [],
      payments_stripe: false,
      stripe_webhook: false,
      email: false,
    });
    expect(JSON.stringify(body)).not.toContain(t.env.GOOGLE_CLIENT_SECRET);
  });

  it('sin credenciales de Google, el login vuelve a la app con un aviso (no a Google)', async () => {
    const bare = await setup({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' });
    try {
      const res = await call(bare, 'GET', '/api/auth/google/start');
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/?auth_error=login_not_configured');
      const health = (await (await call(bare, 'GET', '/api/health')).json()) as { configured: { login_google: boolean } };
      expect(health.configured.login_google).toBe(false);
    } finally {
      await teardown(bare);
    }
  });
});
