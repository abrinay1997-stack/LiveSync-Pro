import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createTeam, createUser, isoDaysFromNow, joinTeamDirect, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { extendEndDate } from '../src/routes/licenses';
import type { UserRow } from '../src/env';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

const reload = (id: string) => t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
const corp = { subscription_status: 'active' as const, subscription_tier: 'corporate' as const, subscription_end_date: isoDaysFromNow(200) };

describe('equipos', () => {
  it('crear equipo exige licencia corporativa vigente', async () => {
    const std = await createUser(t, { subscription_status: 'active', subscription_end_date: isoDaysFromNow(10) });
    expect((await call(t, 'POST', '/api/teams', { cookie: await sessionCookie(t, std) })).status).toBe(403);
    const expiredCorp = await createUser(t, { ...corp, subscription_end_date: isoDaysFromNow(-1) });
    expect((await call(t, 'POST', '/api/teams', { cookie: await sessionCookie(t, expiredCorp) })).status).toBe(403);
  });

  it('flujo completo: crear → unirse → ver miembros → expulsar → disolver', async () => {
    const owner = await createUser(t, corp);
    const co = await sessionCookie(t, owner);
    const created = await (await call(t, 'POST', '/api/teams', { cookie: co })).json<any>();
    expect(created.team.join_code).toMatch(/^TEAM-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    // idempotente
    const again = await (await call(t, 'POST', '/api/teams', { cookie: co })).json<any>();
    expect(again.created).toBe(false);

    const m1 = await createUser(t);
    const c1 = await sessionCookie(t, m1);
    expect((await call(t, 'POST', '/api/teams/join', { cookie: c1, body: { code: created.team.join_code.toLowerCase() } })).status).toBe(200);
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: c1 })).json<any>();
    expect(me.user.has_access).toBe(true);
    expect(me.user.inherited_from_team).toBe(true);
    // El miembro no ve el código ni la lista de miembros
    const memberView = await (await call(t, 'GET', '/api/teams/me', { cookie: c1 })).json<any>();
    expect(memberView.team.join_code).toBeUndefined();
    expect(memberView.team.members).toBeUndefined();
    // El dueño sí
    const ownerView = await (await call(t, 'GET', '/api/teams/me', { cookie: co })).json<any>();
    expect(ownerView.team.members).toHaveLength(2);

    // Un miembro no puede expulsar ni disolver
    expect((await call(t, 'DELETE', `/api/teams/members/${owner.id}`, { cookie: c1 })).status).toBe(403);
    expect((await call(t, 'POST', '/api/teams/dissolve', { cookie: c1 })).status).toBe(403);

    // Proyecto compartido del miembro vuelve a privado al expulsarlo
    const pid = crypto.randomUUID();
    await call(t, 'PUT', `/api/projects/${pid}`, { cookie: c1, body: { name: 'p', data: {}, team_id: created.team.id } });
    expect((await call(t, 'DELETE', `/api/teams/members/${m1.id}`, { cookie: co })).status).toBe(200);
    const after = await (await call(t, 'GET', '/api/auth/me', { cookie: c1 })).json<any>();
    expect(after.user.has_access).toBe(false);
    expect((await t.env.DB.prepare('SELECT team_id FROM projects WHERE id = ?').bind(pid).first<any>()).team_id).toBeNull();

    const m2 = await createUser(t);
    await call(t, 'POST', '/api/teams/join', { cookie: await sessionCookie(t, m2), body: { code: created.team.join_code } });
    const dis = await (await call(t, 'POST', '/api/teams/dissolve', { cookie: co })).json<any>();
    expect(dis.members_affected).toBe(1);
    const ownerAfter = (await reload(owner.id))!;
    expect(ownerAfter.team_id).toBeNull();
    expect(ownerAfter.subscription_status).toBe('active'); // el dueño conserva su licencia
    expect((await reload(m2.id))!.team_id).toBeNull();
  });

  it('código inexistente, equipo lleno y dueño vencido', async () => {
    const u = await createUser(t);
    const cu = await sessionCookie(t, u);
    expect((await call(t, 'POST', '/api/teams/join', { cookie: cu, body: { code: 'TEAM-1234' } })).status).toBe(404);

    const owner = await createUser(t, corp);
    const full = await createTeam(t, owner, { max: 1 });
    expect((await call(t, 'POST', '/api/teams/join', { cookie: cu, body: { code: full.joinCode } })).status).toBe(409);

    const expiredOwner = await createUser(t, { ...corp, subscription_end_date: isoDaysFromNow(-2) });
    const dead = await createTeam(t, expiredOwner);
    expect((await call(t, 'POST', '/api/teams/join', { cookie: cu, body: { code: dead.joinCode } })).status).toBe(403);
  });

  it('rate limit frena la fuerza bruta de códigos (máx 10/h)', async () => {
    const u = await createUser(t);
    const cu = await sessionCookie(t, u);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      statuses.push((await call(t, 'POST', '/api/teams/join', { cookie: cu, body: { code: `TEAM-${1000 + i}` } })).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 404)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it('el dueño no puede abandonar; el miembro sí', async () => {
    const owner = await createUser(t, corp);
    const team = await createTeam(t, owner);
    const ownerFresh = (await reload(owner.id))!;
    expect((await call(t, 'POST', '/api/teams/leave', { cookie: await sessionCookie(t, ownerFresh) })).status).toBe(403);
    const m = await createUser(t);
    await joinTeamDirect(t, m, team.id);
    expect((await call(t, 'POST', '/api/teams/leave', { cookie: await sessionCookie(t, m) })).status).toBe(200);
    expect((await reload(m.id))!.team_id).toBeNull();
  });
});

describe('licencias', () => {
  async function addLicense(code: string, fields: Record<string, unknown> = {}) {
    const row = { code, tier: 'standard', status_granted: 'active', duration_days: 365, max_redemptions: 1, ...fields };
    const cols = Object.keys(row);
    await t.env.DB.prepare(`INSERT INTO license_keys (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .bind(...cols.map((c) => (row as any)[c]))
      .run();
  }

  it('extendEndDate suma desde la fecha vigente, o desde hoy si ya venció', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(extendEndDate('2026-03-01T00:00:00.000Z', 10, now)).toBe('2026-03-11T00:00:00.000Z');
    expect(extendEndDate('2025-03-01T00:00:00.000Z', 10, now)).toBe('2026-01-11T00:00:00.000Z');
    expect(extendEndDate(null, 1, now)).toBe('2026-01-02T00:00:00.000Z');
  });

  it('canje estándar activa licencia; un segundo usuario no puede reutilizarla', async () => {
    await addLicense('LSP-STD-0001');
    const a = await createUser(t);
    const res = await call(t, 'POST', '/api/licenses/redeem', { cookie: await sessionCookie(t, a), body: { code: ' lsp-std-0001 ' } });
    expect(res.status).toBe(200);
    const ua = (await reload(a.id))!;
    expect(ua.subscription_status).toBe('active');
    expect(Date.parse(ua.subscription_end_date!)).toBeGreaterThan(Date.now() + 360 * 86400_000);
    const b = await createUser(t);
    const res2 = await call(t, 'POST', '/api/licenses/redeem', { cookie: await sessionCookie(t, b), body: { code: 'LSP-STD-0001' } });
    expect(res2.status).toBe(409);
    expect((await reload(b.id))!.subscription_status).toBe('trial');
  });

  it('código deshabilitado o inexistente', async () => {
    await addLicense('LSP-OFF-0001', { max_redemptions: 0 });
    const u = await createUser(t);
    const cu = await sessionCookie(t, u);
    expect((await call(t, 'POST', '/api/licenses/redeem', { cookie: cu, body: { code: 'LSP-OFF-0001' } })).status).toBe(403);
    expect((await call(t, 'POST', '/api/licenses/redeem', { cookie: cu, body: { code: 'NOPE' } })).status).toBe(404);
  });

  it('licencia corporativa crea equipo con código fuerte y rol owner', async () => {
    await addLicense('LSP-CORP-0001', { tier: 'corporate' });
    const u = await createUser(t);
    const res = await (await call(t, 'POST', '/api/licenses/redeem', { cookie: await sessionCookie(t, u), body: { code: 'LSP-CORP-0001' } })).json<any>();
    expect(res.team_code).toMatch(/^TEAM-/);
    const fresh = (await reload(u.id))!;
    expect(fresh.role).toBe('owner');
    expect(fresh.subscription_tier).toBe('corporate');
    expect(fresh.team_id).not.toBeNull();
  });

  it('licencia partner no vence', async () => {
    await addLicense('LSP-PARTNER-01', { status_granted: 'partner', duration_days: null });
    const u = await createUser(t);
    await call(t, 'POST', '/api/licenses/redeem', { cookie: await sessionCookie(t, u), body: { code: 'LSP-PARTNER-01' } });
    const fresh = (await reload(u.id))!;
    expect(fresh.subscription_status).toBe('partner');
    expect(fresh.subscription_end_date).toBeNull();
  });

  it('licencia multiuso respeta el máximo de canjes', async () => {
    await addLicense('LSP-MULTI-0001', { max_redemptions: 2 });
    const codes = [];
    for (let i = 0; i < 3; i++) {
      const u = await createUser(t);
      codes.push((await call(t, 'POST', '/api/licenses/redeem', { cookie: await sessionCookie(t, u), body: { code: 'LSP-MULTI-0001' } })).status);
    }
    expect(codes).toEqual([200, 200, 409]);
  });

  it('generación de códigos solo para administradores', async () => {
    const u = await createUser(t);
    expect((await call(t, 'POST', '/api/licenses/admin/generate', { cookie: await sessionCookie(t, u), body: { count: 2 } })).status).toBe(403);
    const admin = await createUser(t, { is_admin: 1 });
    const res = await (await call(t, 'POST', '/api/licenses/admin/generate', { cookie: await sessionCookie(t, admin), body: { count: 3, tier: 'corporate' } })).json<any>();
    expect(res.codes).toHaveLength(3);
    expect(res.codes[0]).toMatch(/^LSP-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });
});
