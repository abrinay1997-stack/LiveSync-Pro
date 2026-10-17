import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createTeam, createUser, isoDaysFromNow, joinTeamDirect, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { AI_TRIAL_QUESTIONS, FREE_PROJECT_LIMIT } from '../src/lib/entitlements';
import { FREE_MODELS } from '../src/ai/providers';

// Plan gratuito (docs/ESTRATEGIA_CRECIMIENTO.md §3 y §10): el servidor decide qué incluye cada plan.

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

const active = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30) };
const newId = () => crypto.randomUUID();

/** Workers AI simulado: cada llamada responde un texto corto con uso de tokens. */
function fakeAi(onCall?: () => void) {
  const enc = new TextEncoder();
  return {
    run: async () => {
      onCall?.();
      return new ReadableStream({
        start(c) {
          c.enqueue(enc.encode('data: {"response":"Respuesta de prueba."}\n\n'));
          c.enqueue(enc.encode('data: {"usage":{"prompt_tokens":800,"completion_tokens":12}}\n\ndata: [DONE]\n\n'));
          c.close();
        },
      });
    },
  } as unknown as Ai;
}

async function ask(env: TestCtx['env'], cookie: string) {
  const res = await call({ ...t, env }, 'POST', '/api/ai/chat', { cookie, body: { provider: 'meta', messages: [{ role: 'user', content: '¿Qué delay pongo?' }] } });
  const text = res.headers.get('content-type')?.includes('event-stream') ? await res.text() : '';
  await Promise.all(t.waits);
  return { res, text };
}

describe('perfil: plan y funciones', () => {
  it('Gratis: 3 proyectos, sin exportación profesional, IA de bienvenida', async () => {
    const u = await createUser(t);
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, u) })).json<any>();
    expect(me.user.has_access).toBe(false);
    expect(me.user.plan).toBe('free');
    expect(me.user.features).toEqual({
      cloud_projects_limit: FREE_PROJECT_LIMIT,
      own_projects: 0,
      export_cad: false,
      export_clean_pdf: false,
      full_band_maps: false,
      ai: 'trial',
      ai_trial_remaining: AI_TRIAL_QUESTIONS,
      teams: false,
    });
  });
  it('Pro (core): todo desbloqueado; Corporativo: equipos', async () => {
    const core = await createUser(t, active);
    const meCore = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, core) })).json<any>();
    expect(meCore.user.plan).toBe('core');
    expect(meCore.user.features).toMatchObject({ cloud_projects_limit: null, export_cad: true, export_clean_pdf: true, full_band_maps: true, ai: 'full', teams: false });
    const corp = await createUser(t, { ...active, subscription_tier: 'corporate' });
    const meCorp = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, corp) })).json<any>();
    expect(meCorp.user.plan).toBe('corporate');
    expect(meCorp.user.features.teams).toBe(true);
  });
  it('miembro de un equipo corporativo vigente hereda el plan corporativo', async () => {
    const owner = await createUser(t, { ...active, subscription_tier: 'corporate' });
    const team = await createTeam(t, owner);
    const member = await createUser(t, { subscription_status: 'expired' });
    await joinTeamDirect(t, member, team.id);
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, member) })).json<any>();
    expect(me.user.plan).toBe('corporate');
    expect(me.user.features.export_cad).toBe(true);
  });
});

describe('proyectos en el plan Gratis', () => {
  it(`crea hasta ${FREE_PROJECT_LIMIT} y el siguiente → 403 FREE_PROJECT_LIMIT`, async () => {
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    for (let i = 0; i < FREE_PROJECT_LIMIT; i++) {
      expect((await call(t, 'PUT', `/api/projects/${newId()}`, { cookie, body: { name: `P${i}`, data: {} } })).status).toBe(200);
    }
    const res = await call(t, 'PUT', `/api/projects/${newId()}`, { cookie, body: { name: 'uno más', data: {} } });
    expect(res.status).toBe(403);
    expect((await res.json<any>()).error.code).toBe('FREE_PROJECT_LIMIT');
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie })).json<any>();
    expect(me.user.features.own_projects).toBe(FREE_PROJECT_LIMIT);
  });

  it('el límite se respeta con peticiones simultáneas', async () => {
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => call(t, 'PUT', `/api/projects/${newId()}`, { cookie, body: { name: `C${i}`, data: {} } })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(FREE_PROJECT_LIMIT);
    const n = await t.env.DB.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').bind(u.id).first<{ n: number }>();
    expect(n?.n).toBe(FREE_PROJECT_LIMIT);
  });

  it('una licencia vencida con más proyectos los conserva y los puede editar (no se quita nada)', async () => {
    const u = await createUser(t, { subscription_status: 'expired', subscription_end_date: isoDaysFromNow(-3) });
    const ids = Array.from({ length: 5 }, newId);
    await t.env.DB.batch(ids.map((id) => t.env.DB.prepare('INSERT INTO projects (id, user_id, name, data) VALUES (?, ?, ?, ?)').bind(id, u.id, 'viejo', '{}')));
    const cookie = await sessionCookie(t, u);
    expect((await call(t, 'PUT', `/api/projects/${ids[4]}`, { cookie, body: { name: 'editado', data: { a: 1 } } })).status).toBe(200);
    expect((await call(t, 'PUT', `/api/projects/${newId()}`, { cookie, body: { name: 'nuevo', data: {} } })).status).toBe(403);
    expect((await call(t, 'DELETE', `/api/projects/${ids[0]}`, { cookie })).status).toBe(200);
  });

  it('no puede compartir con un equipo ni editar proyectos del equipo', async () => {
    const owner = await createUser(t, { ...active, subscription_tier: 'corporate' });
    const team = await createTeam(t, owner);
    const shared = newId();
    await call(t, 'PUT', `/api/projects/${shared}`, { cookie: await sessionCookie(t, owner), body: { name: 'Gira', data: {}, team_id: team.id } });
    // El dueño pierde el plan: su equipo deja de respaldar asientos y el miembro pasa a Gratis.
    await t.env.DB.prepare(`UPDATE users SET subscription_status = 'expired' WHERE id = ?`).bind(owner.id).run();
    const member = await createUser(t, { subscription_status: 'expired' });
    await joinTeamDirect(t, member, team.id);
    const cm = await sessionCookie(t, member);
    const edit = await call(t, 'PUT', `/api/projects/${shared}`, { cookie: cm, body: { name: 'hack', data: {}, team_id: team.id } });
    expect(edit.status).toBe(403);
    expect((await edit.json<any>()).error.code).toBe('PLAN_REQUIRED');
    const share = await call(t, 'PUT', `/api/projects/${newId()}`, { cookie: cm, body: { name: 'nuevo', data: {}, team_id: team.id } });
    expect(share.status).toBe(403);
    // El dueño (ahora Gratis) sí puede seguir editando su proyecto sin perder la visibilidad que tenía.
    const ownerEdit = await call(t, 'PUT', `/api/projects/${shared}`, { cookie: await sessionCookie(t, owner), body: { name: 'Gira 2', data: {}, team_id: team.id } });
    expect(ownerEdit.status).toBe(200);
    expect((await ownerEdit.json<any>()).project.team_id).toBe(team.id);
  });
});

describe('Ingeniero IA en el plan Gratis', () => {
  it(`${AI_TRIAL_QUESTIONS} preguntas de bienvenida con el modelo económico; la siguiente → 403 AI_TRIAL_USED`, async () => {
    const env = { ...t.env, AI: fakeAi() };
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    for (let i = 0; i < AI_TRIAL_QUESTIONS; i++) {
      const { res, text } = await ask(env, cookie);
      expect(res.status).toBe(200);
      expect(text).toContain(`"trial_remaining":${AI_TRIAL_QUESTIONS - i - 1}`);
    }
    const { res } = await ask(env, cookie);
    expect(res.status).toBe(403);
    expect((await res.json<any>()).error.code).toBe('AI_TRIAL_USED');
    const rows = await t.env.DB.prepare('SELECT plan, model, pending FROM ai_usage WHERE user_id = ?').bind(u.id).all<any>();
    expect(rows.results).toHaveLength(AI_TRIAL_QUESTIONS);
    expect(rows.results.every((r) => r.plan === 'free' && r.model === FREE_MODELS.meta && r.pending === 0)).toBe(true);
    const status = await (await call({ ...t, env }, 'GET', '/api/ai/status', { cookie })).json<any>();
    expect(status).toMatchObject({ plan: 'free', ai: 'trial', trial_remaining: 0 });
  });

  it('un fallo del proveedor antes de responder no consume la pregunta', async () => {
    const env = { ...t.env, AI: { run: async () => { throw new Error('caído'); } } as unknown as Ai };
    const u = await createUser(t);
    const cookie = await sessionCookie(t, u);
    const { text } = await ask(env, cookie);
    expect(text).toContain('"type":"error"');
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie })).json<any>();
    expect(me.user.features.ai_trial_remaining).toBe(AI_TRIAL_QUESTIONS);
  });

  it('tope global diario del plan Gratis agotado → 429 AI_FREE_CAPACITY (sin llamar al proveedor)', async () => {
    let calls = 0;
    const env = { ...t.env, AI: fakeAi(() => calls++), AI_FREE_DAILY_USD: '0.000001' };
    const u = await createUser(t);
    const { res } = await ask(env, await sessionCookie(t, u));
    expect(res.status).toBe(429);
    expect((await res.json<any>()).error.code).toBe('AI_FREE_CAPACITY');
    expect(calls).toBe(0);
  });

  it('el plan de pago no tiene límite de preguntas de bienvenida', async () => {
    const env = { ...t.env, AI: fakeAi() };
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    for (let i = 0; i < AI_TRIAL_QUESTIONS + 1; i++) expect((await ask(env, cookie)).res.status).toBe(200);
    const row = await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND plan = 'paid'`).bind(u.id).first<{ n: number }>();
    expect(row?.n).toBe(AI_TRIAL_QUESTIONS + 1);
  });
});

describe('oferta de lanzamiento (GET /api/public/promo)', () => {
  const get = async (vars: Record<string, string>) =>
    (await call({ ...t, env: { ...t.env, ...vars } }, 'GET', '/api/public/promo')).json<any>();
  it('sin configurar o mal configurada → null', async () => {
    expect((await get({})).promo).toBeNull();
    expect((await get({ LAUNCH_PROMO_CODE: 'FUNDADORES', LAUNCH_PROMO_PERCENT: '0' })).promo).toBeNull();
    expect((await get({ LAUNCH_PROMO_CODE: '<script>', LAUNCH_PROMO_PERCENT: '30' })).promo).toBeNull();
  });
  it('vigente → código y porcentaje; caducada → null', async () => {
    const ok = await get({ LAUNCH_PROMO_CODE: 'fundadores', LAUNCH_PROMO_PERCENT: '30', LAUNCH_PROMO_ENDS: isoDaysFromNow(10) });
    expect(ok.promo).toMatchObject({ code: 'FUNDADORES', percent: 30 });
    expect((await get({ LAUNCH_PROMO_CODE: 'FUNDADORES', LAUNCH_PROMO_PERCENT: '30', LAUNCH_PROMO_ENDS: isoDaysFromNow(-1) })).promo).toBeNull();
  });
});
