/**
 * Eliminar la cuenta (DELETE /api/auth/account): derecho de supresión.
 * Exige el correo escrito tal cual, no deja una suscripción de pago cobrando ni un equipo con miembros colgado, borra todo lo
 * personal por cascada y deja lo que se conserva (facturación, bitácora de seguridad) SIN datos personales.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, createTeam, createUser, isoDaysFromNow, joinTeamDirect, sessionCookie, setup, teardown, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

const PATH = '/api/auth/account';
const del = (cookie: string | undefined, body: unknown = undefined, opts: { origin?: string | null } = {}) => call(t, 'DELETE', PATH, { cookie, body, ...opts });
const count = async (sql: string, ...args: unknown[]) => (await t.env.DB.prepare(sql).bind(...(args as never[])).first<{ n: number }>())!.n;
const code = async (res: Response) => (await res.json<any>()).error?.code;
const paid = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30), stripe_customer_id: undefined as unknown as string };

async function withData(fields: Record<string, unknown> = {}) {
  const u = await createUser(t, fields);
  const cookie = await sessionCookie(t, u);
  const pid = crypto.randomUUID();
  await call(t, 'PUT', `/api/projects/${pid}`, { cookie, body: { name: 'Proyecto de prueba', data: { targetSPL: 100 } } });
  await t.env.DB.prepare(`INSERT INTO ai_usage (user_id, provider, model, input_tokens, output_tokens, cost_micro_usd) VALUES (?, 'muse', 'm', 10, 5, 3)`).bind(u.id).run();
  await t.env.DB.prepare(`INSERT INTO config_runs (id, user_id, project_id, mode, summary_json, record_json, bytes) VALUES (?, ?, ?, 'wizard', '{}', '{}', 2)`).bind(`run-${u.id.slice(0, 8)}-0001`, u.id, pid).run();
  await t.env.DB.prepare(`INSERT INTO audit_log (user_id, action, target) VALUES (?, 'auth.login', NULL), (?, 'team.kick', ?)`).bind(u.id, 'otro-usuario', u.id).run();
  await t.env.DB.prepare(`INSERT INTO subscription_events (user_id, event_type, amount_cents, metadata) VALUES (?, 'invoice.paid', 1990, ?)`).bind(u.id, JSON.stringify({ email: u.email })).run();
  return { u, cookie, pid };
}

describe('confirmación', () => {
  it('sin sesión → 401', async () => {
    expect((await del(undefined, { confirm: 'x@y.z' })).status).toBe(401);
  });

  it.each([
    ['sin cuerpo', undefined],
    ['sin el campo', {}],
    ['correo distinto', { confirm: 'otro@example.com' }],
    ['tipo no texto', { confirm: 12345 }],
    ['vacío', { confirm: '   ' }],
  ])('%s → 400 CONFIRM_MISMATCH y no se borra nada', async (_n, body) => {
    const { u, cookie } = await withData();
    const res = await del(cookie, body as never);
    expect(res.status).toBe(400);
    expect(await code(res)).toMatch(/CONFIRM_MISMATCH|INVALID_JSON|VALIDATION/);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', u.id)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?', u.id)).toBe(1);
  });

  it('un Origin ajeno (CSRF) → 403 y no se borra nada', async () => {
    const { u, cookie } = await withData();
    const res = await del(cookie, { confirm: u.email }, { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', u.id)).toBe(1);
  });

  it('solo se puede borrar la PROPIA cuenta: la sesión de otro no toca a la víctima', async () => {
    const victim = await withData();
    const attacker = await withData();
    const res = await del(attacker.cookie, { confirm: victim.u.email }); // conoce el correo de la víctima
    expect(res.status).toBe(400);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', victim.u.id)).toBe(1);
  });

  it('límite de frecuencia: el 6.º intento de la hora → 429', async () => {
    const { cookie } = await withData();
    for (let i = 0; i < 5; i++) expect((await del(cookie, { confirm: 'no@es.mio' })).status).toBe(400);
    expect((await del(cookie, { confirm: 'no@es.mio' })).status).toBe(429);
  });
});

describe('borrado', () => {
  it('con el correo (sin importar mayúsculas ni espacios) borra la cuenta y todo lo personal, y la sesión deja de valer', async () => {
    const { u, cookie, pid } = await withData();
    const res = await del(cookie, { confirm: `  ${u.email.toUpperCase()} ` });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    for (const [table, col] of [['users', 'id'], ['sessions', 'user_id'], ['projects', 'user_id'], ['ai_usage', 'user_id'], ['config_runs', 'user_id'], ['license_redemptions', 'user_id']] as const) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`, u.id), table).toBe(0);
    }
    expect(await count('SELECT COUNT(*) AS n FROM projects WHERE id = ?', pid)).toBe(0);
    expect((await call(t, 'GET', '/api/auth/me', { cookie })).status).toBe(401);
  });

  it('lo que se conserva no lleva datos personales: facturación sin usuario ni metadatos, bitácora anonimizada, y queda constancia sin identificar', async () => {
    const { u, cookie } = await withData();
    expect((await del(cookie, { confirm: u.email })).status).toBe(200);
    const ev = await t.env.DB.prepare(`SELECT user_id, metadata, amount_cents FROM subscription_events WHERE event_type = 'invoice.paid' AND amount_cents = 1990 AND user_id IS NULL ORDER BY id DESC LIMIT 1`).first<any>();
    expect(ev).toBeTruthy();
    expect(ev.metadata).toBe('{}');
    expect(await count('SELECT COUNT(*) AS n FROM audit_log WHERE user_id = ? OR target = ?', u.id, u.id)).toBe(0);
    const last = await t.env.DB.prepare(`SELECT user_id, target, metadata FROM audit_log WHERE action = 'account.delete' ORDER BY id DESC LIMIT 1`).first<any>();
    expect(last.user_id).toBeNull();
    expect(last.target).toBeNull();
    expect(last.metadata).not.toContain(u.email);
    expect(JSON.parse(last.metadata)).toMatchObject({ paid_plan: false, projects: 1 });
  });

  it('plan de pago por licencia (sin suscripción en Stripe) → se puede borrar', async () => {
    const { u, cookie } = await withData({ ...paid, stripe_customer_id: null });
    expect((await del(cookie, { confirm: u.email })).status).toBe(200);
  });
});

describe('suscripción de pago', () => {
  const sub = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30), stripe_subscription_id: 'sub_test_1' };

  it('con una suscripción de Stripe vigente → 409 SUBSCRIPTION_ACTIVE y no se borra nada', async () => {
    const { u, cookie } = await withData(sub);
    const res = await del(cookie, { confirm: u.email });
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('SUBSCRIPTION_ACTIVE');
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', u.id)).toBe(1);
  });

  it('con la baja programada al fin del periodo (cancel_at_period_end) → se puede borrar', async () => {
    const { u, cookie } = await withData({ ...sub, cancel_at_period_end: 1 });
    expect((await del(cookie, { confirm: u.email })).status).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', u.id)).toBe(0);
  });

  it('con pago pendiente (past_due) también se exige cancelar', async () => {
    const { u, cookie } = await withData({ ...sub, subscription_status: 'past_due' });
    expect((await del(cookie, { confirm: u.email })).status).toBe(409);
  });

  it('suscripción ya cancelada o vencida → se puede borrar', async () => {
    for (const status of ['cancelled', 'expired'] as const) {
      const { u, cookie } = await withData({ ...sub, subscription_status: status });
      expect((await del(cookie, { confirm: u.email })).status, status).toBe(200);
    }
  });
});

describe('equipos', () => {
  const corp = { subscription_status: 'active' as const, subscription_tier: 'corporate' as const, subscription_end_date: isoDaysFromNow(30) };

  it('dueño de un equipo con miembros → 409 TEAM_HAS_MEMBERS y no se borra nada', async () => {
    const owner = await createUser(t, corp);
    const team = await createTeam(t, owner);
    const member = await createUser(t, {});
    await joinTeamDirect(t, member, team.id);
    const res = await del(await sessionCookie(t, owner), { confirm: owner.email });
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('TEAM_HAS_MEMBERS');
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', owner.id)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM teams WHERE id = ?', team.id)).toBe(1);
  });

  it('dueño de un equipo SIN otros miembros → se borra la cuenta y el equipo', async () => {
    const owner = await createUser(t, corp);
    const team = await createTeam(t, owner);
    expect((await del(await sessionCookie(t, owner), { confirm: owner.email })).status).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM teams WHERE id = ?', team.id)).toBe(0);
  });

  it('un miembro puede borrar su cuenta: el equipo y el resto de miembros siguen intactos', async () => {
    const owner = await createUser(t, corp);
    const team = await createTeam(t, owner);
    const m1 = await createUser(t, {});
    const m2 = await createUser(t, {});
    await joinTeamDirect(t, m1, team.id);
    await joinTeamDirect(t, m2, team.id);
    expect((await del(await sessionCookie(t, m1), { confirm: m1.email })).status).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', m1.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE team_id = ?', team.id)).toBe(2); // dueño + m2
    expect(await count('SELECT COUNT(*) AS n FROM teams WHERE id = ?', team.id)).toBe(1);
  });

  it('el dueño que antes quitó a sus miembros ya puede borrar', async () => {
    const owner = await createUser(t, corp);
    const team = await createTeam(t, owner);
    const member = await createUser(t, {});
    await joinTeamDirect(t, member, team.id);
    const cookie = await sessionCookie(t, owner);
    expect((await call(t, 'DELETE', `/api/teams/members/${member.id}`, { cookie })).status).toBe(200);
    expect((await del(cookie, { confirm: owner.email })).status).toBe(200);
  });
});


describe('reautenticación reciente (ASVS 3.7.1; auditoría independiente 10-dic, B1)', () => {
  it('una sesión de hace más de 15 minutos → 403 REAUTH_REQUIRED y no se borra nada', async () => {
    const { u, cookie } = await withData();
    await t.env.DB.prepare(`UPDATE sessions SET created_at = ? WHERE user_id = ?`).bind(new Date(Date.now() - 16 * 60_000).toISOString(), u.id).run();
    const res = await del(cookie, { confirm: u.email });
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('REAUTH_REQUIRED');
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', u.id)).toBe(1);
  });

  it('una sesión de hace 5 minutos sí puede', async () => {
    const { u, cookie } = await withData();
    await t.env.DB.prepare(`UPDATE sessions SET created_at = ? WHERE user_id = ?`).bind(new Date(Date.now() - 5 * 60_000).toISOString(), u.id).run();
    expect((await del(cookie, { confirm: u.email })).status).toBe(200);
  });
});

describe('suscripción de Stripe viva con otro estado (auditoría 10-dic, M2)', () => {
  it('un canje de licencia `partner` deja el estado en otro valor pero NO cancela la suscripción: sigue contando como «pagando» → 409', async () => {
    const { u, cookie } = await withData({ subscription_status: 'partner', subscription_tier: 'standard', subscription_end_date: isoDaysFromNow(30), stripe_subscription_id: 'sub_partner_1' });
    const res = await del(cookie, { confirm: u.email });
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('SUBSCRIPTION_ACTIVE');
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', u.id)).toBe(1);
  });
});

describe('cliente de Stripe y residuos (auditoría 10-dic, B2/B4)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stripeCalls: { method: string; url: string }[] = [];
  function stubStripe(handler: (url: string, method: string) => Response) {
    stripeCalls.length = 0;
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: any, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input?.url ?? String(input);
      if (url.startsWith('https://api.stripe.com/')) {
        const method = (init?.method ?? input?.method ?? 'GET').toUpperCase();
        stripeCalls.push({ method, url });
        return handler(url, method);
      }
      return real(input, init);
    });
  }
  const json = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

  async function withStripe() {
    const ts = await setup({ STRIPE_SECRET_KEY: 'sk_test_dummy' });
    const u = await createUser(ts, { stripe_customer_id: 'cus_del_1', subscription_status: 'expired' });
    const cookie = await sessionCookie(ts, u);
    return { ts, u, cookie, del: (body: unknown) => call(ts, 'DELETE', PATH, { cookie, body }) };
  }

  it('al borrar se elimina el cliente en Stripe (DELETE /v1/customers/<id>) y luego la cuenta', async () => {
    const { ts, u, del: d } = await withStripe();
    try {
      stubStripe(() => json({ id: 'cus_del_1', object: 'customer', deleted: true }));
      expect((await d({ confirm: u.email })).status).toBe(200);
      expect(stripeCalls).toEqual([{ method: 'DELETE', url: 'https://api.stripe.com/v1/customers/cus_del_1' }]);
      expect((await ts.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').bind(u.id).first<{ n: number }>())!.n).toBe(0);
    } finally { await teardown(ts); }
  });

  it('si Stripe falla NO se borra nada (502 STRIPE_DELETE_FAILED) y se puede reintentar', async () => {
    const { ts, u, del: d } = await withStripe();
    try {
      stubStripe(() => json({ error: { type: 'invalid_request_error', message: 'boom' } }, 400));
      const res = await d({ confirm: u.email });
      expect(res.status).toBe(502);
      expect((await res.json<any>()).error.code).toBe('STRIPE_DELETE_FAILED');
      expect((await ts.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').bind(u.id).first<{ n: number }>())!.n).toBe(1);
    } finally { await teardown(ts); }
  });

  it('si el cliente ya no existe en Stripe (resource_missing) se continúa y se borra la cuenta', async () => {
    const { ts, u, del: d } = await withStripe();
    try {
      stubStripe(() => json({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such customer' } }, 404));
      expect((await d({ confirm: u.email })).status).toBe(200);
      expect((await ts.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').bind(u.id).first<{ n: number }>())!.n).toBe(0);
    } finally { await teardown(ts); }
  });

  it('sin cliente de Stripe (o Stripe sin configurar) no se llama a Stripe', async () => {
    stubStripe(() => json({}));
    const { u, cookie } = await withData();
    expect((await del(cookie, { confirm: u.email })).status).toBe(200);
    expect(stripeCalls).toHaveLength(0);
  });

  it('no quedan contadores de frecuencia con el id del usuario (redeem:, team-join:, project-write:…)', async () => {
    const { u, cookie } = await withData();
    const w = Math.floor(Date.now() / 1000);
    for (const k of ['redeem', 'team-join', 'project-write']) {
      await t.env.DB.prepare('INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)').bind(`${k}:${u.id}`, w).run();
    }
    expect((await del(cookie, { confirm: u.email })).status).toBe(200);
    expect(await count(`SELECT COUNT(*) AS n FROM rate_limits WHERE key LIKE ?`, `%:${u.id}`)).toBe(0);
  });
});
