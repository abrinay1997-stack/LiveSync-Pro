import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createTeam, createUser, isoDaysFromNow, joinTeamDirect, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { computeAccess } from '../src/lib/entitlements';
import type { UserRow } from '../src/env';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

const active = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30) };

describe('computeAccess (lógica de licencias portada de Supabase)', () => {
  const base = { team_id: null, role: 'member', subscription_tier: 'standard' } as unknown as UserRow;
  it('miembro hereda acceso del dueño vigente', () => {
    const a = computeAccess({ ...base, subscription_status: 'expired', team_id: 'T', role: 'member' } as UserRow, {
      subscription_status: 'active',
      subscription_tier: 'corporate',
      subscription_end_date: isoDaysFromNow(5),
    });
    expect(a.hasAccess).toBe(true);
    expect(a.inheritedFromTeam).toBe(true);
  });
  it('no hereda si el dueño venció', () => {
    const a = computeAccess({ ...base, subscription_status: 'trial', team_id: 'T' } as UserRow, {
      subscription_status: 'active',
      subscription_tier: 'corporate',
      subscription_end_date: isoDaysFromNow(-1),
    });
    expect(a.hasAccess).toBe(false);
  });
  it('no hereda si el dueño solo tiene plan estándar (no respalda asientos)', () => {
    const a = computeAccess({ ...base, subscription_status: 'trial', team_id: 'T' } as UserRow, {
      subscription_status: 'active',
      subscription_tier: 'standard',
      subscription_end_date: isoDaysFromNow(30),
    });
    expect(a.hasAccess).toBe(false);
  });
});

describe('proyectos', () => {
  it('trial no puede crear proyectos (403 LICENSE_REQUIRED) pero sí listar', async () => {
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    const res = await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, { cookie, body: { name: 'X', data: {} } });
    expect(res.status).toBe(403);
    expect((await res.json<any>()).error.code).toBe('LICENSE_REQUIRED');
    expect((await call(t, 'GET', '/api/projects', { cookie })).status).toBe(200);
  });

  it('CRUD completo con control de versión', async () => {
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    const id = crypto.randomUUID();
    const created = await (await call(t, 'PUT', `/api/projects/${id}`, { cookie, body: { name: 'Estadio', data: { temperature: 25 } } })).json<any>();
    expect(created.project.version).toBe(1);
    expect(created.project.data.temperature).toBe(25);

    const updated = await (
      await call(t, 'PUT', `/api/projects/${id}`, { cookie, body: { name: 'Estadio 2', data: { temperature: 30 }, base_version: 1 } })
    ).json<any>();
    expect(updated.project.version).toBe(2);

    const stale = await call(t, 'PUT', `/api/projects/${id}`, { cookie, body: { name: 'viejo', data: {}, base_version: 1 } });
    expect(stale.status).toBe(409);

    const list = await (await call(t, 'GET', '/api/projects', { cookie })).json<any>();
    expect(list.projects.map((p: any) => p.id)).toContain(id);

    expect((await call(t, 'DELETE', `/api/projects/${id}`, { cookie })).status).toBe(200);
    expect((await call(t, 'GET', `/api/projects/${id}`, { cookie })).status).toBe(404);
  });

  it('aislamiento: otro usuario no puede leer, editar ni borrar', async () => {
    const a = await createUser(t, active);
    const b = await createUser(t, active);
    const id = crypto.randomUUID();
    await call(t, 'PUT', `/api/projects/${id}`, { cookie: await sessionCookie(t, a), body: { name: 'Privado', data: {} } });
    const cb = await sessionCookie(t, b);
    expect((await call(t, 'GET', `/api/projects/${id}`, { cookie: cb })).status).toBe(404);
    expect((await call(t, 'PUT', `/api/projects/${id}`, { cookie: cb, body: { name: 'hack', data: {} } })).status).toBe(404);
    expect((await call(t, 'DELETE', `/api/projects/${id}`, { cookie: cb })).status).toBe(404);
    const row = await t.env.DB.prepare('SELECT name FROM projects WHERE id = ?').bind(id).first<{ name: string }>();
    expect(row?.name).toBe('Privado');
  });

  it('no se puede asignar un proyecto a un equipo ajeno', async () => {
    const owner = await createUser(t, { ...active, subscription_tier: 'corporate' });
    const team = await createTeam(t, owner);
    const outsider = await createUser(t, active);
    const res = await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, {
      cookie: await sessionCookie(t, outsider),
      body: { name: 'X', data: {}, team_id: team.id },
    });
    expect(res.status).toBe(403);
  });

  it('miembro de equipo ve y edita proyectos compartidos, pero no puede borrarlos ni descompartirlos', async () => {
    const owner = await createUser(t, { ...active, subscription_tier: 'corporate' });
    const team = await createTeam(t, owner);
    const member = await createUser(t, { subscription_status: 'expired' });
    await joinTeamDirect(t, member, team.id);
    const id = crypto.randomUUID();
    await call(t, 'PUT', `/api/projects/${id}`, {
      cookie: await sessionCookie(t, (await t.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(owner.id).first<UserRow>())!),
      body: { name: 'Gira', data: {}, team_id: team.id },
    });
    const cm = await sessionCookie(t, member);
    const list = await (await call(t, 'GET', '/api/projects', { cookie: cm })).json<any>();
    expect(list.projects.map((p: any) => p.id)).toContain(id);
    const edit = await call(t, 'PUT', `/api/projects/${id}`, { cookie: cm, body: { name: 'Gira v2', data: { a: 1 }, team_id: null } });
    expect(edit.status).toBe(200);
    expect((await edit.json<any>()).project.team_id).toBe(team.id); // el miembro no puede descompartir
    expect((await call(t, 'DELETE', `/api/projects/${id}`, { cookie: cm })).status).toBe(404);
  });

  it('rechaza IDs no-UUID y cuerpos inválidos', async () => {
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    expect((await call(t, 'PUT', `/api/projects/not-a-uuid`, { cookie, body: { name: 'x', data: {} } })).status).toBe(400);
    expect((await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, { cookie, body: { name: '', data: {} } })).status).toBe(400);
    expect((await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, { cookie, body: { name: 'x', data: [1] } })).status).toBe(400);
    expect((await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, { cookie, body: '{malformado' })).status).toBe(400);
  });
});

describe('cuotas de proyectos (auditoría 2026-10-16, MEDIO 8)', () => {
  it('rechaza proyectos de más de 256 KB', async () => {
    const u = await createUser(t, active);
    const big = { blob: 'x'.repeat(300_000) };
    const res = await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, { cookie: await sessionCookie(t, u), body: { name: 'grande', data: big } });
    expect([400, 413]).toContain(res.status);
  });
  it('limita la cantidad de proyectos propios', async () => {
    const u = await createUser(t, active);
    const stmts = Array.from({ length: 500 }, () =>
      t.env.DB.prepare('INSERT INTO projects (id, user_id, name, data) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), u.id, 'p', '{}'),
    );
    await t.env.DB.batch(stmts);
    const res = await call(t, 'PUT', `/api/projects/${crypto.randomUUID()}`, { cookie: await sessionCookie(t, u), body: { name: 'uno más', data: {} } });
    expect(res.status).toBe(403);
    expect((await res.json<any>()).error.code).toBe('PROJECT_QUOTA');
  });
});
