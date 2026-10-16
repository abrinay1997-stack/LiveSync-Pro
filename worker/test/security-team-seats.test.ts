/**
 * Auditoría de seguridad 2026-10-16 — asientos corporativos / herencia de licencia de equipo.
 * Estos tests expresan el comportamiento SEGURO esperado: fallan mientras la vulnerabilidad exista.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import { call, createTeam, createUser, isoDaysFromNow, joinTeamDirect, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { handleStripeEvent } from '../src/routes/stripeWebhook';
import type { UserRow } from '../src/env';

let t: TestCtx;
beforeAll(async () => {
  t = await setup({ STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: 'whsec_x' });
});
afterAll(async () => teardown(t));

const reload = (id: string) => t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
const me = async (u: UserRow) => (await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, u) })).json<any>()).user;
const corporateOwner = () =>
  createUser(t, { subscription_status: 'active', subscription_tier: 'corporate', role: 'owner', subscription_end_date: isoDaysFromNow(300) });

describe('SEC: creación concurrente de equipos (POST /api/teams)', () => {
  it('una licencia corporativa no debe poder crear N equipos en paralelo (N×10 asientos)', async () => {
    const owner = await corporateOwner();
    const cookie = await sessionCookie(t, owner);
    const res = await Promise.all(Array.from({ length: 5 }, () => call(t, 'POST', '/api/teams', { cookie })));
    expect(res.every((r) => r.status === 200)).toBe(true);

    const teams = (await t.env.DB.prepare('SELECT * FROM teams WHERE owner_id = ?').bind(owner.id).all<any>()).results;
    const current = (await reload(owner.id))!.team_id;
    const orphan = teams.find((x) => x.id !== current);

    if (orphan) {
      // Un tercero se une con el código de un equipo "huérfano" y hereda la licencia del dueño…
      const outsider = await createUser(t);
      const join = await call(t, 'POST', '/api/teams/join', { cookie: await sessionCookie(t, outsider), body: { code: orphan.join_code } });
      expect(join.status).toBe(200);
      expect((await me(outsider)).has_access).toBe(true);
      // …el dueño no lo ve ni puede expulsarlo, y sobrevive a "Disolver equipo".
      const kick = await call(t, 'DELETE', `/api/teams/members/${outsider.id}`, { cookie });
      expect(kick.status).toBe(404);
      await call(t, 'POST', '/api/teams/dissolve', { cookie });
      expect((await me(outsider)).has_access).toBe(true);
    }

    // Esperado (seguro): un solo equipo por dueño.
    expect(teams.length).toBe(1);
  });
});

describe('SEC: carrera en /api/teams/join (max_members)', () => {
  it('uniones concurrentes no deben superar max_members', async () => {
    const owner = await corporateOwner();
    const { id, joinCode } = await createTeam(t, owner, { max: 3 }); // dueño + 2 asientos
    const users = await Promise.all(Array.from({ length: 8 }, () => createUser(t)));
    const cookies = await Promise.all(users.map((u) => sessionCookie(t, u)));
    await Promise.all(cookies.map((cookie) => call(t, 'POST', '/api/teams/join', { cookie, body: { code: joinCode } })));
    const n = (await t.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE team_id = ?').bind(id).first<{ n: number }>())!.n;
    expect(n).toBeLessThanOrEqual(3);
  });
});

describe('SEC: escalada precio→nivel (equipo corporativo pagando plan estándar)', () => {
  function sub(userId: string, price: string): Stripe.Subscription {
    return {
      id: 'sub_down',
      customer: `cus_${userId.slice(0, 8)}`,
      status: 'active',
      cancel_at_period_end: false,
      metadata: { livesync_user_id: userId },
      items: { data: [{ price: { id: price }, current_period_end: Math.floor(Date.now() / 1000) + 365 * 86400 }] },
    } as unknown as Stripe.Subscription;
  }

  it('dueño con corporativo vencido que compra Core ($97) no debe reactivar los asientos del equipo', async () => {
    const owner = await createUser(t, {
      subscription_status: 'expired',
      subscription_tier: 'corporate',
      role: 'owner',
      subscription_end_date: isoDaysFromNow(-1),
    });
    const { joinCode } = await createTeam(t, owner);
    const member = await createUser(t);
    await joinTeamDirect(t, member, (await reload(owner.id))!.team_id!);
    expect((await me(member)).has_access).toBe(false);

    const s = sub(owner.id, 'price_core');
    await handleStripeEvent(t.env, { subscriptions: { retrieve: async () => s } } as unknown as Stripe, {
      id: 'evt_sec_down',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_down', subscription: 'sub_down', customer: s.customer, amount_total: 9700, metadata: {} } },
    } as unknown as Stripe.Event);

    const o = (await reload(owner.id))!;
    expect(o.subscription_tier).toBe('standard'); // el webhook sí registra que pagó Core…
    const newcomer = await createUser(t);
    const join = await call(t, 'POST', '/api/teams/join', { cookie: await sessionCookie(t, newcomer), body: { code: joinCode } });

    // Esperado (seguro): sin plan corporativo vigente, el equipo no otorga acceso ni admite miembros.
    expect((await me(member)).has_access).toBe(false);
    expect(join.status).not.toBe(200);
  });

  it('un código de licencia ESTÁNDAR no debe reactivar/extender un plan corporativo', async () => {
    const owner = await createUser(t, {
      subscription_status: 'expired',
      subscription_tier: 'corporate',
      role: 'owner',
      subscription_end_date: isoDaysFromNow(-1),
    });
    await createTeam(t, owner);
    const member = await createUser(t);
    await joinTeamDirect(t, member, (await reload(owner.id))!.team_id!);
    await t.env.DB.prepare(
      `INSERT INTO license_keys (code, tier, status_granted, duration_days, max_redemptions) VALUES ('LSP-STD0-0000-0001', 'standard', 'active', 365, 1)`,
    ).run();
    const r = await call(t, 'POST', '/api/licenses/redeem', { cookie: await sessionCookie(t, owner), body: { code: 'LSP-STD0-0000-0001' } });
    expect(r.status).toBe(200);
    // Esperado (seguro): el nivel corporativo (y la herencia a miembros) no se compra con un código estándar.
    expect((await reload(owner.id))!.subscription_tier).toBe('standard');
    expect((await me(member)).has_access).toBe(false);
  });
});
