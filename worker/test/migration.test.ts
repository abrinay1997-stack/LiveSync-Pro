import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { convertExport, countsOnly, lit, RESET_STATEMENTS, type SupabaseExport } from '../scripts/supabase-to-d1';
import type { UserRow } from '../src/env';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const MEMBER = 'aaaaaaaa-0000-4000-8000-000000000002';
const PAYPAL = 'aaaaaaaa-0000-4000-8000-000000000003';
const NOPROFILE = 'aaaaaaaa-0000-4000-8000-000000000004';
const future = new Date(Date.now() + 200 * 86400_000).toISOString();

// Fixture sintética con la forma exacta de scripts/export-supabase.sql (sin datos reales).
const fixture: SupabaseExport = {
  format: 'livesync-supabase-export/v1',
  exported_at: '2026-10-16T00:00:00Z',
  users: [
    { id: OWNER, email: 'Owner@Example.com', google_sub: 'g-owner', has_profile: true, full_name: "D'Angelo", subscription_status: 'active', subscription_tier: 'corporate', subscription_end_date: future, payment_method: 'paypal_legacy', role: 'owner', team_id: 'TEAM-1234', created_at: '2026-01-01T00:00:00Z' },
    { id: MEMBER, email: 'member@example.com', google_sub: 'g-member', has_profile: true, subscription_status: 'active', subscription_tier: 'standard', subscription_end_date: future, payment_method: 'none', role: 'member', team_id: 'TEAM-1234', created_at: '2026-01-02T00:00:00Z' },
    { id: PAYPAL, email: 'paypal@example.com', google_sub: null, has_profile: true, subscription_status: 'active', subscription_tier: 'standard', subscription_end_date: future, payment_method: 'paypal_legacy', role: 'member', team_id: null, created_at: '2026-01-03T00:00:00Z' },
    { id: NOPROFILE, email: 'noprofile@example.com', google_sub: 'g-np', has_profile: false, created_at: '2026-01-04T00:00:00Z' },
  ],
  teams: [{ team_code: 'TEAM-1234', name: 'Equipo de owner', owner_id: OWNER, created_at: '2026-01-01T00:00:00Z' }],
  projects: [
    { id: 'bbbbbbbb-0000-4000-8000-000000000001', user_id: OWNER, team_id: 'TEAM-1234', name: "Gira 'Sur'", client: null, data: { temperature: 30, _meta_client: 'ACME' }, created_at: '2026-02-01T00:00:00Z', updated_at: '2026-02-02T00:00:00Z' },
    { id: 'bbbbbbbb-0000-4000-8000-000000000002', user_id: PAYPAL, team_id: null, name: 'Teatro', client: 'Municipio', data: { humidity: 60 }, created_at: '2026-02-01T00:00:00Z', updated_at: '2026-02-01T00:00:00Z' },
    { id: 'bbbbbbbb-0000-4000-8000-000000000003', user_id: 'missing-user', team_id: null, name: 'Huérfano', data: {}, created_at: '2026-02-01T00:00:00Z', updated_at: '2026-02-01T00:00:00Z' },
  ],
  license_keys: [
    { code: 'used-1', type: 'standard', status: 'used', duration_days: 365, redeemed_by: PAYPAL, redeemed_at: '2026-01-05T00:00:00Z', created_at: '2026-01-01T00:00:00Z' },
    { code: 'CORP-1', type: 'Corporate', status: 'available', duration_days: 30, created_at: '2026-01-01T00:00:00Z' },
    { code: 'OFF-1', type: 'standard', status: 'disabled', duration_days: 7, created_at: '2026-01-01T00:00:00Z' },
  ],
  subscription_events: [],
};

describe('migración Supabase → D1', () => {
  it('escapa literales SQL', () => {
    expect(lit("O'Brien")).toBe("'O''Brien'");
    expect(lit(null)).toBe('NULL');
    expect(lit(true)).toBe('1');
    expect(lit({ a: "x'y" })).toBe(`'{"a":"x''y"}'`);
  });

  it('convierte e importa en D1 respetando claves foráneas y reglas de acceso', async () => {
    const { statements, summary } = convertExport(fixture, { joinCode: () => 'TEAM-TEST-CODE' });
    expect(summary.users).toBe(4);
    expect(summary.users_without_profile).toBe(1);
    expect(summary.members_reset_to_inherit).toBe(1);
    expect(summary.projects).toBe(2);
    expect(summary.projects_skipped).toBe(1);
    expect(summary.licenses).toBe(3);
    expect(summary.redemptions).toBe(1);

    for (const s of statements) await t.env.DB.prepare(s).run();

    const owner = (await t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(OWNER).first<UserRow>())!;
    expect(owner.email).toBe('owner@example.com');
    expect(owner.team_id).toBe('TEAM-1234');
    expect(owner.role).toBe('owner');
    expect(owner.name).toBe("D'Angelo");

    // El miembro hereda acceso del dueño (su estado propio quedó en expired).
    const member = (await t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(MEMBER).first<UserRow>())!;
    expect(member.subscription_status).toBe('expired');
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, member) })).json<any>();
    expect(me.user.has_access).toBe(true);
    expect(me.user.inherited_from_team).toBe(true);

    // El miembro ve el proyecto compartido del dueño.
    const list = await (await call(t, 'GET', '/api/projects', { cookie: await sessionCookie(t, member) })).json<any>();
    expect(list.projects.map((p: any) => p.name)).toContain("Gira 'Sur'");

    // Cliente legado migrado a _meta_client; usuario sin perfil queda en trial.
    const teatro = await t.env.DB.prepare("SELECT data FROM projects WHERE name = 'Teatro'").first<{ data: string }>();
    expect(JSON.parse(teatro!.data)._meta_client).toBe('Municipio');
    expect((await t.env.DB.prepare('SELECT subscription_status s FROM users WHERE id = ?').bind(NOPROFILE).first<any>()).s).toBe('trial');

    // Licencias: normalizadas, usadas y deshabilitadas.
    const corp = await t.env.DB.prepare("SELECT * FROM license_keys WHERE code = 'CORP-1'").first<any>();
    expect(corp.tier).toBe('corporate');
    const used = await t.env.DB.prepare("SELECT * FROM license_keys WHERE code = 'USED-1'").first<any>();
    expect([used.redemptions, used.max_redemptions]).toEqual([1, 1]);
    expect((await t.env.DB.prepare("SELECT max_redemptions m FROM license_keys WHERE code = 'OFF-1'").first<any>()).m).toBe(0);

    // El código legado TEAM-1234 ya no sirve para unirse; el nuevo sí.
    const outsider = await t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(PAYPAL).first<UserRow>();
    const c = await sessionCookie(t, outsider!);
    expect((await call(t, 'POST', '/api/teams/join', { cookie: c, body: { code: 'TEAM-1234' } })).status).toBe(404);
    expect((await call(t, 'POST', '/api/teams/join', { cookie: c, body: { code: 'TEAM-TEST-CODE' } })).status).toBe(200);
  });

  it('rechaza formatos desconocidos', () => {
    expect(() => convertExport({ ...fixture, format: 'otro' })).toThrow();
  });
});

describe('copia de datos a staging (workflow import-data.yml)', () => {
  it('con --reset reimporta sobre una base con cuentas de prueba (mismo email) y conserva los IDs de Supabase', async () => {
    const t2 = await setup();
    try {
      // Cuenta creada en staging antes de la copia: mismo email que el dueño migrado, otro ID.
      await t2.env.DB.prepare(
        "INSERT INTO users (id, email, google_sub, subscription_status) VALUES ('staging-test-user', 'owner@example.com', 'g-owner', 'trial')",
      ).run();
      await t2.env.DB.prepare(
        "INSERT INTO projects (id, user_id, name, data) VALUES ('staging-proj', 'staging-test-user', 'Prueba de Evento', '{}')",
      ).run();

      const { statements } = convertExport(fixture, { joinCode: () => 'TEAM-TEST-CODE' });
      for (const s of [...RESET_STATEMENTS, ...statements]) await t2.env.DB.prepare(s).run();

      const users = await t2.env.DB.prepare('SELECT id FROM users ORDER BY id').all<{ id: string }>();
      expect(users.results.map((u) => u.id)).toEqual([OWNER, MEMBER, PAYPAL, NOPROFILE].sort());
      expect(await t2.env.DB.prepare("SELECT id FROM projects WHERE id = 'staging-proj'").first()).toBeNull();
      const owner = await t2.env.DB.prepare('SELECT email, team_id FROM users WHERE id = ?').bind(OWNER).first<any>();
      expect(owner).toMatchObject({ email: 'owner@example.com', team_id: 'TEAM-1234' });
    } finally {
      await teardown(t2);
    }
  });

  it('el resumen para CI solo lleva recuentos (los avisos con identificadores no van a los registros)', () => {
    const { summary } = convertExport(fixture, { joinCode: () => 'X' });
    expect(summary.warnings.length).toBeGreaterThan(0);
    const c = countsOnly(summary);
    expect(c.warnings).toBe(summary.warnings.length);
    expect(JSON.stringify(c)).not.toContain('aaaaaaaa-');
  });
});
