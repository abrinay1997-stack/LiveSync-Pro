/**
 * Progreso REAL en /api/ai/chat: cada paso (shared/schema/progress.ts) se emite solo tras ejecutarse su operación,
 * con su duración medida; lo que no se ejecuta no se muestra. Proveedor simulado.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, createUser, isoDaysFromNow, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { askAi, byType, chatBody, museStream, progressOf, readSseUntil, stubFetch, stubMuse, withMuse } from './aiHelpers';
import { progressLabel, PROGRESS_LABELS } from '../../shared/schema/progress';
import { searchKnowledge } from '../src/ai/knowledge';

vi.mock('../knowledge/app-inventory.json', async () => ({ default: (await import('./fixtures/inventory.min.json')).default }));

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));
afterEach(() => vi.unstubAllGlobals());

const active = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30) };
const steps = (events: any[]) => progressOf(events).map((e) => `${e.step}:${e.status}`);

async function chat(content: string, extra: Record<string, unknown> = {}, opts: { free?: boolean } = {}) {
  const spy = stubMuse('Respuesta de prueba.');
  const u = await createUser(t, opts.free ? {} : active);
  const r = await askAi(t, withMuse(t), await sessionCookie(t, u), '/api/ai/chat', chatBody(content, extra));
  return { ...r, calls: spy.calls, u };
}

describe('pasos de /api/ai/chat', () => {
  const question = '¿Qué humedad relativa tiene el aire y cuánto absorbe las altas frecuencias?';

  it('con contexto y documentación: request → knowledge → inventory → context → model → done, con etiquetas oficiales', async () => {
    const nSources = searchKnowledge(question, 5).length;
    expect(nSources).toBeGreaterThan(0); // el corpus real tiene material sobre absorción atmosférica
    const { events } = await chat(question, { context: { proyecto: 'Gira', configuracion: { humidity: 50, venueType: 'outdoor', towers: [{ distance: 40 }] }, resultados: { spl: 98, delay: [1, 2, 3] } } });
    expect(steps(events)).toEqual(['request:ok', 'knowledge:ok', 'inventory:ok', 'context:ok', 'model:start', 'model:ok']);
    for (const e of progressOf(events)) {
      expect(e.label).toBe(progressLabel(e.step, e.status));
      expect(PROGRESS_LABELS[e.step as keyof typeof PROGRESS_LABELS]).toBeTruthy();
    }
    const by = (s: string) => progressOf(events).find((e) => e.step === s)!;
    expect(by('knowledge').detail).toBe(nSources === 1 ? '1 fuente' : `${nSources} fuentes`);
    expect(by('inventory').detail).toMatch(/^\d+ parámetros?( y \d+ reglas?)?$/);
    expect(by('context').detail).toBe('3 parámetros leídos'); // solo la configuración del proyecto, no los resultados
    for (const s of ['request', 'knowledge', 'inventory', 'context']) expect(typeof by(s).ms, s).toBe('number');
    // El orden de los eventos: los pasos previos, `sources` justo tras la documentación, luego el texto.
    const order = events.map((e) => (e.type === 'progress' ? `${e.step}` : e.type));
    expect(order.indexOf('sources')).toBe(order.indexOf('knowledge') + 1);
    expect(order.indexOf('model')).toBeLessThan(order.indexOf('delta'));
    expect(order.at(-1)).toBe('done');
    expect(byType(events, 'sources')[0].items).toHaveLength(nSources);
  });

  it('sin contexto del proyecto NO hay paso "context" (la operación no se ejecutó)', async () => {
    const { events } = await chat(question);
    expect(steps(events)).not.toContain('context:ok');
    expect(steps(events).some((s) => s.startsWith('context'))).toBe(false);
    expect(steps(events)).toEqual(['request:ok', 'knowledge:ok', 'inventory:ok', 'model:start', 'model:ok']);
    // Un contexto vacío tampoco cuenta.
    const empty = await chat(question, { context: {} });
    expect(steps(empty.events).some((s) => s.startsWith('context'))).toBe(false);
  });

  it('contexto sin parámetros → "context" con warn y "0 parámetros leídos"', async () => {
    const { events } = await chat(question, { context: { proyecto: 'Sin nombre', configuracion: {} } });
    expect(progressOf(events).find((e) => e.step === 'context')).toMatchObject({ status: 'warn', detail: '0 parámetros leídos', label: progressLabel('context', 'warn') });
  });

  it('sin documentación pertinente: "knowledge" sale con warn, "0 fuentes" y sin evento sources', async () => {
    const { events, calls } = await chat('xyzzy plugh qwerty');
    expect(progressOf(events).find((e) => e.step === 'knowledge')).toMatchObject({ status: 'warn', detail: '0 fuentes', label: progressLabel('knowledge', 'warn') });
    expect(byType(events, 'sources')).toHaveLength(0);
    expect(progressOf(events).find((e) => e.step === 'inventory')).toMatchObject({ status: 'warn', detail: '0 parámetros' });
    // Y lo que no se encontró no se inventa: el mensaje enviado al modelo no lleva bloques vacíos.
    const sent = calls[0].body.messages.at(-1).content as string;
    expect(sent).not.toContain('<knowledge>');
    expect(sent).not.toContain('<app_inventory>');
  });

  it('el inventario pertinente viaja al modelo como datos, junto al conocimiento y el contexto', async () => {
    const { calls } = await chat(question, { context: { configuracion: { humidity: 50 } } });
    const sent = calls[0].body.messages.at(-1).content as string;
    expect(sent.indexOf('<project_context>')).toBeLessThan(sent.indexOf('<knowledge>'));
    expect(sent.indexOf('<knowledge>')).toBeLessThan(sent.indexOf('<app_inventory>'));
    expect(sent).toContain('Humedad relativa');
    expect(sent.endsWith(question)).toBe(true);
  });

  it('plan Gratis: los mismos pasos, con menos inventario, y done con las preguntas que quedan', async () => {
    const { events, calls } = await chat(question, {}, { free: true });
    expect(steps(events)).toEqual(['request:ok', 'knowledge:ok', 'inventory:ok', 'model:start', 'model:ok']);
    expect(byType(events, 'done')[0]).toMatchObject({ trial_remaining: 2 });
    expect((calls[0].body.messages.at(-1).content as string).match(/^- \S+ \| /gm)?.length ?? 0).toBeLessThanOrEqual(4);
  });

  it('un modelo que no entrega texto → "model" termina en fail (sin respuesta) y no se consume la pregunta gratis', async () => {
    stubFetch(() => museStream([]));
    const free = await createUser(t);
    const { events } = await askAi(t, withMuse(t), await sessionCookie(t, free), '/api/ai/chat', chatBody(question));
    expect(progressOf(events).filter((e) => e.step === 'model').map((e) => `${e.status}${e.detail ? `(${e.detail})` : ''}`)).toEqual(['start', 'fail(sin respuesta)']);
    // Antes terminaba con `done` y cero palabras: la burbuja del chat quedaba cargando para siempre (staging, 2026-10-21).
    expect(byType(events, 'done')).toHaveLength(0);
    expect(byType(events, 'error')[0]).toMatchObject({ code: 'AI_EMPTY_RESPONSE' });
    const status = await (await call({ ...t, env: withMuse(t) }, 'GET', '/api/ai/status', { cookie: await sessionCookie(t, free) })).json<any>();
    expect(status.trial_remaining).toBe(3); // no se descuenta la pregunta de bienvenida
  });
});

describe('el paso "model" mide la latencia real y se emite cuando ocurre', () => {
  it('start al enviar la petición; ok solo al llegar el primer fragmento, con los ms transcurridos', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { calls } = stubFetch(() => museStream(['Hola ', 'mundo'], undefined, { gate }));
    const u = await createUser(t, active);
    const res = await call({ ...t, env: withMuse(t) }, 'POST', '/api/ai/chat', { cookie: await sessionCookie(t, u), body: chatBody('¿Qué delay pongo?') });

    const reader = await readSseUntil(res, (ev) => ev.some((e) => e.type === 'progress' && e.step === 'model' && e.status === 'start'));
    // El modelo todavía no ha contestado: ya se ve el inicio, pero NO "recibido", ni texto.
    for (let i = 0; i < 100 && calls.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    expect(calls).toHaveLength(1); // la petición salió hacia el proveedor
    await new Promise((r) => setTimeout(r, 150)); // latencia simulada del proveedor
    expect(steps(reader.events())).not.toContain('model:ok');
    expect(byType(reader.events(), 'delta')).toHaveLength(0);

    release();
    const events = await reader.finish();
    await Promise.all(t.waits);
    const ok = progressOf(events).find((e) => e.step === 'model' && e.status === 'ok')!;
    expect(ok.ms).toBeGreaterThanOrEqual(120); // latencia hasta el primer fragmento, medida
    expect(ok.ms).toBeLessThan(5000);
    expect(byType(events, 'delta').map((e) => e.text).join('')).toBe('Hola mundo');
    // `model:ok` precede al primer fragmento de texto.
    const order = events.map((e) => (e.type === 'progress' ? `${e.step}:${e.status}` : e.type));
    expect(order.indexOf('model:ok')).toBeLessThan(order.indexOf('delta'));
    expect(byType(events, 'done')[0].ms).toBeGreaterThanOrEqual(ok.ms);
  });
});
