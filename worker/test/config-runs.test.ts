/**
 * Registro de ejecuciones del asistente de configuración (/api/config-runs): solo el propietario, tamaño acotado,
 * redacción de secretos y correos, retención (200 por usuario, 180 días) y borrado en cascada.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createTeam, createUser, isoDaysFromNow, joinTeamDirect, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import worker from '../src/index';
import { MAX_RUN_RECORD_BYTES, MAX_RUNS_PER_USER } from '../../shared/schema/types';
import { sanitizeJson } from '../src/lib/redact';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

const PATH = '/api/config-runs';
const uuid = () => crypto.randomUUID();
const bytes = (s: string) => new TextEncoder().encode(s).length;

function record(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: uuid(),
    schemaVersion: '1.0.0',
    engineVersion: 'test-1',
    createdAt: Date.now(),
    projectId: uuid(),
    mode: 'wizard',
    request: 'Festival para 5.000 personas',
    initialConfig: { paBoxCount: 10, towers: [{ distance: 40 }] },
    finalConfig: { paBoxCount: 12, towers: [{ distance: 40 }] },
    rules: [{ id: 'splay-count', hit: true, severity: 'warning' }],
    engine: { ran: true, ms: 420, summary: { spl: 98.5 }, warnings: [] },
    ai: {
      used: true,
      ms: 1800,
      inputTokens: 900,
      outputTokens: 120,
      proposals: [{ id: 'p1', path: 'paBoxCount', value: 12, rationale: 'r', basis: ['user_request'], confidence: 'high', requiresConfirmation: false, warnings: [] }],
      rejected: [{ path: 'x', value: 1, reason: 'unknown_path', message: 'm' }],
      questions: [],
    },
    decisions: [{ proposalId: 'p1', decision: 'accepted' }],
    changes: [{ path: 'paBoxCount', before: 10, after: 12, source: 'ai', proposalId: 'p1' }],
    issues: [],
    findings: [],
    comparisons: [],
    limitations: ['Los subgraves se modelan como un único arreglo.'],
    progress: [{ type: 'progress', step: 'request', status: 'ok', label: 'Solicitud analizada', ms: 3 }],
    timings: { totalMs: 2500 },
    ...over,
  };
}

async function user(fields = {}) {
  const u = await createUser(t, fields);
  return { u, cookie: await sessionCookie(t, u) };
}
const post = (cookie: string | undefined, body: unknown, opts: { origin?: string | null } = {}) => call(t, 'POST', PATH, { cookie, body, ...opts });
const rows = async (userId: string) => (await t.env.DB.prepare('SELECT * FROM config_runs WHERE user_id = ?').bind(userId).all<any>()).results;

describe('guardar, listar, leer y borrar', () => {
  it('ciclo completo del propietario', async () => {
    const { u, cookie } = await user();
    const projectId = uuid();
    const rec = record({ projectId });
    const saved = await post(cookie, rec);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ id: rec.id });

    const list = (await (await call(t, 'GET', PATH, { cookie })).json<any>()).runs;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: rec.id,
      projectId,
      mode: 'wizard',
      request: 'Festival para 5.000 personas',
      proposals: 1,
      rejected: 1,
      decisions: 1,
      changes: 1,
      issues: 0,
      findings: 0,
      aiUsed: true,
      engineRan: true,
      totalMs: 2500,
      createdAt: rec.createdAt,
    });
    expect(list[0].bytes).toBeGreaterThan(500);
    expect(Date.parse(list[0].savedAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(list[0]).not.toHaveProperty('initialConfig'); // el listado no lleva el registro completo

    const full = (await (await call(t, 'GET', `${PATH}/${rec.id}`, { cookie })).json<any>()).run;
    expect(full).toEqual(rec); // sin nada sensible que redactar, el registro vuelve idéntico
    expect(full.finalConfig.paBoxCount).toBe(12);

    const del = await call(t, 'DELETE', `${PATH}/${rec.id}`, { cookie });
    expect(await del.json()).toEqual({ ok: true });
    expect((await call(t, 'GET', `${PATH}/${rec.id}`, { cookie })).status).toBe(404);
    expect((await call(t, 'DELETE', `${PATH}/${rec.id}`, { cookie })).status).toBe(404);
    expect(await rows(u.id)).toHaveLength(0);
  });

  it('GET ?project_id= filtra por proyecto y sin filtro lista todos (más recientes primero)', async () => {
    const { cookie } = await user();
    const [a, b] = [uuid(), uuid()];
    for (const [pid, mode] of [[a, 'wizard'], [b, 'review'], [a, 'audit'], [null, 'wizard']] as const) {
      expect((await post(cookie, record({ projectId: pid, mode }))).status).toBe(200);
    }
    const all = (await (await call(t, 'GET', PATH, { cookie })).json<any>()).runs;
    expect(all).toHaveLength(4);
    expect(all[0].mode).toBe('wizard'); // el último guardado
    const onlyA = (await (await call(t, 'GET', `${PATH}?project_id=${a}`, { cookie })).json<any>()).runs;
    expect(onlyA.map((r: any) => r.mode)).toEqual(['audit', 'wizard']);
    expect((await call(t, 'GET', `${PATH}?project_id=${encodeURIComponent("x' OR '1'='1")}`, { cookie })).status).toBe(400);
  });

  it('guardar dos veces con el mismo id actualiza el registro (p. ej. al registrar las decisiones del usuario)', async () => {
    const { u, cookie } = await user();
    const rec = record({ decisions: [] });
    await post(cookie, rec);
    await post(cookie, { ...rec, decisions: [{ proposalId: 'p1', decision: 'accepted' }] });
    expect(await rows(u.id)).toHaveLength(1);
    const full = (await (await call(t, 'GET', `${PATH}/${rec.id}`, { cookie })).json<any>()).run;
    expect(full.decisions).toHaveLength(1);
  });

  it('sin id válido el servidor genera uno y lo devuelve; el id guardado en el registro es el definitivo', async () => {
    const { cookie } = await user();
    for (const id of [undefined, 'x', 42, '../../etc', 'a'.repeat(80)]) {
      const rec = record({ id });
      if (id === undefined) delete rec.id;
      const res = await post(cookie, rec);
      expect(res.status).toBe(200);
      const { id: newId } = await res.json<any>();
      expect(newId).toMatch(/^[0-9a-f-]{36}$/);
      const full = (await (await call(t, 'GET', `${PATH}/${newId}`, { cookie })).json<any>()).run;
      expect(full.id).toBe(newId);
    }
  });

  it('registra la acción en la bitácora de auditoría sin copiar el contenido', async () => {
    const { u, cookie } = await user();
    const rec = record({ request: 'contenido-privado-123' });
    await post(cookie, rec);
    await call(t, 'DELETE', `${PATH}/${rec.id}`, { cookie });
    const log = (await t.env.DB.prepare(`SELECT action, target, metadata FROM audit_log WHERE user_id = ? AND action LIKE 'config_run.%' ORDER BY id`).bind(u.id).all<any>()).results;
    expect(log.map((l) => [l.action, l.target])).toEqual([['config_run.save', rec.id], ['config_run.delete', rec.id]]);
    expect(JSON.parse(log[0].metadata)).toMatchObject({ mode: 'wizard' });
    expect(JSON.stringify(log)).not.toContain('contenido-privado-123');
  });
});

describe('seguridad: sesión, propietario y CSRF', () => {
  it('sin sesión → 401 en todas las operaciones', async () => {
    const id = uuid();
    expect((await post(undefined, record())).status).toBe(401);
    expect((await call(t, 'GET', PATH)).status).toBe(401);
    expect((await call(t, 'GET', `${PATH}/${id}`)).status).toBe(401);
    expect((await call(t, 'DELETE', `${PATH}/${id}`)).status).toBe(401);
  });

  it('origen no permitido → 403 BAD_ORIGIN (CSRF)', async () => {
    const { u, cookie } = await user();
    const res = await post(cookie, record(), { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect((await res.json<any>()).error.code).toBe('BAD_ORIGIN');
    expect((await call(t, 'DELETE', `${PATH}/${uuid()}`, { cookie, origin: null })).status).toBe(403);
    expect(await rows(u.id)).toHaveLength(0);
  });

  it('IDOR: otro usuario no puede leer, listar ni borrar un registro ajeno (404 idéntico al de un id inexistente)', async () => {
    const alice = await user();
    const mallory = await user();
    const rec = record();
    await post(alice.cookie, rec);

    const read = await call(t, 'GET', `${PATH}/${rec.id}`, { cookie: mallory.cookie });
    const missing = await call(t, 'GET', `${PATH}/${uuid()}`, { cookie: mallory.cookie });
    expect(read.status).toBe(404);
    expect(await read.json()).toEqual(await missing.json()); // no revela que el id existe
    expect((await call(t, 'DELETE', `${PATH}/${rec.id}`, { cookie: mallory.cookie })).status).toBe(404);
    expect((await (await call(t, 'GET', PATH, { cookie: mallory.cookie })).json<any>()).runs).toEqual([]);
    expect((await (await call(t, 'GET', `${PATH}?project_id=${(rec as any).projectId}`, { cookie: mallory.cookie })).json<any>()).runs).toEqual([]);
    // El registro de Alice sigue intacto.
    expect((await call(t, 'GET', `${PATH}/${rec.id}`, { cookie: alice.cookie })).status).toBe(200);
    expect(await rows(alice.u.id)).toHaveLength(1);
  });

  it('IDOR al guardar: usar el id de otro usuario no sobrescribe su registro; se guarda con un id nuevo', async () => {
    const alice = await user();
    const mallory = await user();
    const rec = record({ request: 'original de Alice' });
    await post(alice.cookie, rec);
    const res = await post(mallory.cookie, { ...rec, request: 'sobrescritura de Mallory' });
    expect(res.status).toBe(200);
    const { id } = await res.json<any>();
    expect(id).not.toBe(rec.id);
    const aliceRun = (await (await call(t, 'GET', `${PATH}/${rec.id}`, { cookie: alice.cookie })).json<any>()).run;
    expect(aliceRun.request).toBe('original de Alice');
    const malloryRun = (await (await call(t, 'GET', `${PATH}/${id}`, { cookie: mallory.cookie })).json<any>()).run;
    expect(malloryRun.request).toBe('sobrescritura de Mallory');
    expect((await call(t, 'GET', `${PATH}/${id}`, { cookie: alice.cookie })).status).toBe(404);
  });

  it('un compañero de equipo tampoco ve los registros de otro miembro, aunque compartan el proyecto', async () => {
    const owner = await user({ subscription_status: 'active', subscription_end_date: isoDaysFromNow(30), subscription_tier: 'corporate' });
    const team = await createTeam(t, owner.u);
    const member = await user();
    await joinTeamDirect(t, member.u, team.id);
    const pid = uuid();
    const rec = record({ projectId: pid });
    await post(owner.cookie, rec);
    expect((await call(t, 'GET', `${PATH}/${rec.id}`, { cookie: member.cookie })).status).toBe(404);
    expect((await (await call(t, 'GET', `${PATH}?project_id=${pid}`, { cookie: member.cookie })).json<any>()).runs).toEqual([]);
  });
});

describe('validación de entrada', () => {
  it('JSON malformado → 400 INVALID_JSON', async () => {
    const { cookie } = await user();
    const res = await post(cookie, '{"id": "abc", ');
    expect(res.status).toBe(400);
    expect((await res.json<any>()).error.code).toBe('INVALID_JSON');
  });

  it('cuerpos que no son un registro → 400', async () => {
    const { cookie } = await user();
    for (const body of ['null', '[]', '"texto"', '42', '{}']) expect((await post(cookie, body)).status, body).toBe(400);
  });

  it.each([
    ['schemaVersion', undefined],
    ['engineVersion', undefined],
    ['createdAt', undefined],
    ['createdAt', 'ayer'],
    ['createdAt', -5],
    ['projectId', undefined],
    ['projectId', 'con espacios y </script>'],
    ['mode', undefined],
    ['mode', 'hackeo'],
    ['request', 123],
    ['initialConfig', undefined],
    ['initialConfig', [1, 2]],
    ['finalConfig', 'texto'],
    ['engine', 'x'],
    ['ai', 7],
    ['rules', {}],
    ['decisions', undefined],
    ['changes', 'no'],
    ['issues', undefined],
    ['findings', null],
    ['comparisons', undefined],
    ['limitations', undefined],
    ['progress', undefined],
    ['timings', undefined],
    ['timings', { totalMs: 'mucho' }],
  ])('campo %s = %j inválido → 400 VALIDATION y no se guarda nada', async (field, value) => {
    const { u, cookie } = await user();
    const rec = record();
    if (value === undefined) delete rec[field as string];
    else rec[field as string] = value;
    const res = await post(cookie, rec);
    expect(res.status).toBe(400);
    expect((await res.json<any>()).error.code).toBe('VALIDATION');
    expect(await rows(u.id)).toHaveLength(0);
  });

  it('los campos opcionales pueden faltar y la solicitud se recorta a 2.000 caracteres', async () => {
    const { cookie } = await user();
    const rec = record({ request: 'x'.repeat(3000) });
    for (const k of ['finalConfig', 'engine', 'ai']) delete rec[k];
    const res = await post(cookie, rec);
    expect(res.status).toBe(200);
    const full = (await (await call(t, 'GET', `${PATH}/${rec.id}`, { cookie })).json<any>()).run;
    expect(full.request).toHaveLength(2000);
    const list = (await (await call(t, 'GET', PATH, { cookie })).json<any>()).runs;
    expect(list.find((r: any) => r.id === rec.id)).toMatchObject({ aiUsed: false, engineRan: false, proposals: 0 });
  });

  it('el modo "audit" es válido', async () => {
    const { cookie } = await user();
    expect((await post(cookie, record({ mode: 'audit' }))).status).toBe(200);
  });
});

describe('tamaño', () => {
  it(`más de ${MAX_RUN_RECORD_BYTES} bytes → 413 PAYLOAD_TOO_LARGE`, async () => {
    const { u, cookie } = await user();
    const big = record({ initialConfig: { blob: 'x'.repeat(MAX_RUN_RECORD_BYTES) } });
    const res = await post(cookie, big);
    expect(res.status).toBe(413);
    expect((await res.json<any>()).error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await rows(u.id)).toHaveLength(0);
  });

  it('un registro justo por debajo del tope se guarda', async () => {
    const { u, cookie } = await user();
    const base = record({ initialConfig: { blob: '' } });
    const room = MAX_RUN_RECORD_BYTES - bytes(JSON.stringify(base)) - 200;
    const rec = record({ initialConfig: { blob: 'x'.repeat(room) } });
    expect(bytes(JSON.stringify(rec))).toBeLessThanOrEqual(MAX_RUN_RECORD_BYTES);
    expect(bytes(JSON.stringify(rec))).toBeGreaterThan(MAX_RUN_RECORD_BYTES - 1000);
    // (Los textos muy largos se recortan a 5.000 caracteres al redactar: el registro guardado es menor.)
    const res = await post(cookie, rec);
    expect(res.status).toBe(200);
    const [row] = await rows(u.id);
    expect(row.bytes).toBeLessThanOrEqual(MAX_RUN_RECORD_BYTES);
  });

  it('más de 2.000 elementos en una lista → 400', async () => {
    const { cookie } = await user();
    const res = await post(cookie, record({ progress: Array.from({ length: 2001 }, () => ({})) }));
    expect(res.status).toBe(400);
  });
});

describe('redacción de secretos y correos', () => {
  it('claves con secret/token/password/api key/authorization/cookie y correos se redactan antes de guardar', async () => {
    const { u, cookie } = await user();
    const rec = record({
      request: 'Escribe a juan.perez@example.com cuando esté listo',
      initialConfig: { paBoxCount: 10 },
      // La configuración se reduce al inventario (M1, 2026-10-21): la estructura sensible se prueba en un campo libre del registro.
      diagnostics: {
        apiToken: 'tok-123',
        accessToken: 'abc',
        client_secret: 'shh',
        Password: 'hunter2',
        user_password: 'p',
        apiKey: 'AKIA...',
        'api-key': 'k',
        Authorization: 'Bearer abcdefghijklmnopqrstuvwxyz',
        cookie: '__Host-lsp_session=zzz',
        credentials: { u: 'x' },
        privateKey: '-----BEGIN',
        nested: { deep: { refresh_token: 'rrr', note: 'contacto: ana@estudio.audio y bob@x.io' } },
        lista: [{ secretCode: 1 }, 'sk-proj-abcdefghijklmnopqrstu', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk'],
        ai_note: 'usa Bearer abcdefghij1234567890 para entrar',
        nombreDelCliente: 'Estudio Sur', // dato legítimo: se conserva
      },
      ai: { used: true, inputTokens: 900, outputTokens: 120, proposals: [], rejected: [], questions: ['¿Escribo a soporte@livesyncpro.com?'] },
    });
    const res = await post(cookie, rec);
    expect(res.status).toBe(200);
    const stored = (await (await call(t, 'GET', `${PATH}/${rec.id}`, { cookie })).json<any>()).run;
    const cfg = stored.diagnostics;
    expect(stored.initialConfig).toEqual({ paBoxCount: 10 });
    expect(cfg.nombreDelCliente).toBe('Estudio Sur');
    for (const k of ['apiToken', 'accessToken', 'client_secret', 'Password', 'user_password', 'apiKey', 'api-key', 'Authorization', 'cookie', 'credentials', 'privateKey']) {
      expect(cfg[k], k).toBe('[redactado]');
    }
    expect(cfg.nested.deep.refresh_token).toBe('[redactado]');
    expect(cfg.nested.deep.note).toBe('contacto: [correo redactado] y [correo redactado]');
    expect(cfg.lista[0].secretCode).toBe('[redactado]');
    expect(cfg.lista[1]).toBe('[redactado]'); // clave tipo sk-…
    expect(cfg.lista[2]).toBe('[redactado]'); // JWT
    expect(cfg.ai_note).toBe('usa [redactado] para entrar');
    expect(stored.request).toBe('Escribe a [correo redactado] cuando esté listo');
    expect(stored.ai.questions).toEqual(['¿Escribo a [correo redactado]?']);
    expect(stored.ai.inputTokens).toBe(900); // contadores de uso: no son credenciales
    expect(stored.ai.outputTokens).toBe(120);
    // Y en la base de datos no queda nada sensible, ni en el registro ni en el resumen.
    const [row] = await rows(u.id);
    for (const s of ['juan.perez@example.com', 'ana@estudio.audio', 'tok-123', 'hunter2', 'shh', 'sk-proj-abcdefghijklmnopqrstu', 'abcdefghijklmnopqrstuvwxyz', 'soporte@livesyncpro.com']) {
      expect(row.record_json, s).not.toContain(s);
      expect(row.summary_json, s).not.toContain(s);
    }
    const [{ metadata }] = (await t.env.DB.prepare(`SELECT metadata FROM audit_log WHERE user_id = ? AND action = 'config_run.save'`).bind(u.id).all<any>()).results;
    expect(JSON.parse(metadata).redactions).toBeGreaterThan(10);
  });

  it('claves peligrosas (__proto__, constructor, prototype) se descartan y no contaminan el prototipo', async () => {
    const { cookie } = await user();
    const rec = record();
    const raw = JSON.stringify(rec).replace('"initialConfig":{', '"initialConfig":{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"prototype":1,');
    const res = await post(cookie, raw);
    expect(res.status).toBe(200);
    const stored = (await (await call(t, 'GET', `${PATH}/${rec.id}`, { cookie })).json<any>()).run;
    expect(Object.keys(stored.initialConfig).sort()).toEqual(['paBoxCount', 'towers']);
    expect(({} as any).polluted).toBeUndefined();
    expect(({} as any).polluted2).toBeUndefined();
  });

  it('sanitizeJson: unidad (profundidad, cadenas largas, tipos no JSON)', () => {
    const deep: any = {};
    let cur = deep;
    for (let i = 0; i < 40; i++) cur = cur.n = {};
    const { value, redactions } = sanitizeJson({ deep, largo: 'y'.repeat(9000), f: () => 1, u: undefined, nulo: null, ok: [1, true, 'a'] });
    expect(JSON.stringify(value)).toContain('[redactado]'); // más profundo que el límite
    expect((value as any).largo.length).toBeLessThanOrEqual(5001);
    expect((value as any).nulo).toBeNull();
    expect((value as any).ok).toEqual([1, true, 'a']);
    expect(redactions).toBeGreaterThan(0);
  });
});

describe('retención', () => {
  async function seed(userId: string, n: number, ageDays = 0) {
    const stmts = Array.from({ length: n }, (_, i) =>
      t.env.DB.prepare(`INSERT INTO config_runs (id, user_id, project_id, mode, created_at, summary_json, record_json, bytes) VALUES (?, ?, ?, 'wizard', ?, '{}', '{}', 2)`)
        .bind(`seed-${userId.slice(0, 8)}-${String(i).padStart(4, '0')}`, userId, null, new Date(Date.now() - ageDays * 86_400_000 - (n - i) * 1000).toISOString()),
    );
    await t.env.DB.batch(stmts);
  }

  it(`máx. ${MAX_RUNS_PER_USER} por usuario: al guardar uno nuevo se borran los más antiguos (y solo los suyos)`, async () => {
    // Plan de pago: el plan Gratis tiene su propia cuota (FREE_MAX_RUNS; ver security-ai-privacy.test.ts).
    const a = await user({ subscription_status: 'active', subscription_end_date: isoDaysFromNow(30) });
    const b = await user();
    await seed(a.u.id, MAX_RUNS_PER_USER);
    await seed(b.u.id, 5);
    const rec = record();
    expect((await post(a.cookie, rec)).status).toBe(200);
    const mine = await rows(a.u.id);
    expect(mine).toHaveLength(MAX_RUNS_PER_USER);
    expect(mine.some((r) => r.id === rec.id)).toBe(true);
    expect(mine.some((r) => r.id.endsWith('-0000'))).toBe(false); // el más antiguo se fue
    expect(mine.some((r) => r.id.endsWith('-0001'))).toBe(true);
    expect(await rows(b.u.id)).toHaveLength(5); // los de otro usuario no se tocan
  });

  it('al escribir se borran los registros propios de más de 180 días', async () => {
    const a = await user();
    const b = await user();
    await seed(a.u.id, 3, 181);
    await seed(b.u.id, 2, 181);
    expect((await post(a.cookie, record())).status).toBe(200);
    expect((await rows(a.u.id)).every((r) => Date.parse(r.created_at) > Date.now() - 180 * 86_400_000)).toBe(true);
    expect(await rows(a.u.id)).toHaveLength(1);
    expect(await rows(b.u.id)).toHaveLength(2); // los de otro usuario esperan a su próxima escritura o al cron
  });

  it('el cron diario purga los de más de 180 días de todos los usuarios y conserva el resto', async () => {
    const a = await user();
    const b = await user();
    await seed(a.u.id, 2, 200);
    await seed(b.u.id, 2, 179);
    const waits: Promise<unknown>[] = [];
    await (worker as any).scheduled({}, t.env, { waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect(await rows(a.u.id)).toHaveLength(0);
    expect(await rows(b.u.id)).toHaveLength(2);
  });

  it('límite de frecuencia: 60 guardados por hora → 429 RATE_LIMITED', async () => {
    const { u, cookie } = await user();
    const now = Math.floor(Date.now() / 1000);
    await t.env.DB.prepare('INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 60)').bind(`config-run:${u.id}`, now - (now % 3600)).run();
    const res = await post(cookie, record());
    expect(res.status).toBe(429);
    expect((await res.json<any>()).error.code).toBe('RATE_LIMITED');
    expect(await rows(u.id)).toHaveLength(0);
  });

  it('borrar un proyecto borra sus registros (y solo los suyos)', async () => {
    const { u, cookie } = await user();
    const [p1, p2] = [uuid(), uuid()];
    for (const pid of [p1, p2]) {
      expect((await call(t, 'PUT', `/api/projects/${pid}`, { cookie, body: { name: pid, data: {} } })).status).toBe(200);
      await post(cookie, record({ projectId: pid }));
    }
    expect(await rows(u.id)).toHaveLength(2);
    expect((await call(t, 'DELETE', `/api/projects/${p1}`, { cookie })).status).toBe(200);
    expect((await rows(u.id)).map((r) => r.project_id)).toEqual([p2]);
  });

  it('borrar al usuario borra sus registros (ON DELETE CASCADE)', async () => {
    const { u, cookie } = await user();
    await post(cookie, record());
    expect(await rows(u.id)).toHaveLength(1);
    await t.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id).run();
    expect(await rows(u.id)).toHaveLength(0);
  });

  it('la tabla rechaza JSON inválido y modos desconocidos', async () => {
    const { u } = await user();
    const ins = (mode: string, summary: string, rec: string) =>
      t.env.DB.prepare('INSERT INTO config_runs (id, user_id, mode, summary_json, record_json, bytes) VALUES (?, ?, ?, ?, ?, 1)').bind(uuid(), u.id, mode, summary, rec).run();
    await expect(ins('wizard', 'no json', '{}')).rejects.toThrow();
    await expect(ins('wizard', '{}', 'no json')).rejects.toThrow();
    await expect(ins('otro', '{}', '{}')).rejects.toThrow();
    await expect(ins('wizard', '{}', '{}')).resolves.toBeTruthy();
  });
});
