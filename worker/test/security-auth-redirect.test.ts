/**
 * Auditoría de seguridad 2026-10-16 — open redirect en `next` tras el login con Google.
 * El navegador elimina TAB/LF de las URLs (WHATWG URL §basic-url-parser), así que
 * "/\t/evil.example" se convierte en "//evil.example" (protocol-relative).
 * Este test expresa el comportamiento SEGURO esperado: falla mientras la vulnerabilidad exista.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, ORIGIN, setup, teardown, type TestCtx } from './helpers';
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

const fakeIdToken = (claims: Record<string, unknown>) => {
  const e = (o: unknown) => base64UrlEncode(new TextEncoder().encode(JSON.stringify(o)));
  return `${e({ alg: 'RS256' })}.${e(claims)}.c2ln`;
};

describe('SEC: open redirect en /api/auth/google/start?next=', () => {
  // (LF/CR no son explotables: la API Headers rechaza esos valores → 500, no redirección.)
  it.each(['/\t/evil.example', '/\t\\evil.example'])('safeNext(%j) debe quedar en el mismo origen', (next) => {
    expect(new URL(safeNext(next), ORIGIN).origin).toBe(ORIGIN);
  });

  it('flujo completo: tras un login real, Location no debe sacar al usuario del sitio', async () => {
    const start = await call(t, 'GET', `/api/auth/google/start?next=${encodeURIComponent('/\t/evil.example/phish')}`);
    const loc = new URL(start.headers.get('location')!);
    const cookie = start.headers.get('set-cookie')!.split(';')[0];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          id_token: fakeIdToken({
            iss: 'https://accounts.google.com',
            aud: t.env.GOOGLE_CLIENT_ID,
            exp: Math.floor(Date.now() / 1000) + 600,
            nonce: loc.searchParams.get('nonce'),
            sub: 'sub-redirect-victim',
            email: 'victim@example.com',
            email_verified: true,
          }),
        }),
      ),
    );
    const res = await call(t, 'GET', `/api/auth/google/callback?code=abc&state=${loc.searchParams.get('state')}`, { cookie });
    vi.unstubAllGlobals();
    expect(res.status).toBe(302);
    const location = res.headers.get('location')!;
    expect(res.headers.getSetCookie().some((c) => c.startsWith('__Host-lsp_session='))).toBe(true); // login real
    // El navegador resuelve Location contra la URL actual (como hace `new URL`).
    expect(new URL(location, `${ORIGIN}/api/auth/google/callback`).origin).toBe(ORIGIN);
  });
});
