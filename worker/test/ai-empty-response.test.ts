/**
 * Respuesta SIN TEXTO del modelo (staging, 2026-10-21): el dueño preguntó «Revisa mi diseño y dime los 3 mayores riesgos»
 * en el plan Gratis y la burbuja del asistente quedó con el indicador de carga para siempre. El flujo terminaba con `done`
 * y cero palabras (el modelo gastó su límite razonando, o respondió en un formato que no se leía), y ni el servidor ni
 * la interfaz lo trataban. Ahora: error explícito (AI_EMPTY_RESPONSE), la pregunta de bienvenida no se descuenta, hay un
 * diagnóstico sin contenido en los registros y se leen también las respuestas en partes (`content: [{type:'text'}]`).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, createUser, isoDaysFromNow, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { askAi, byType, chatBody, stubFetch, withMuse } from './aiHelpers';
import { AI_TRIAL_QUESTIONS } from '../src/lib/entitlements';
import { contentText, freeMaxOutputTokens, MAX_OUTPUT_TOKENS } from '../src/ai/providers';

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));
afterEach(() => vi.unstubAllGlobals());

const enc = new TextEncoder();
const active = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30) };

/** Flujo SSE con los chunks dados tal cual (cada uno es el objeto completo de un `data:`). */
const sse = (chunks: object[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const ch of chunks) c.enqueue(enc.encode(`data: ${JSON.stringify(ch)}\n\n`));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );

const reasoningOnly = () =>
  sse([
    ...Array.from({ length: 8 }, () => ({ choices: [{ delta: { reasoning_content: 'Analizando el rigging del usuario Ayuntamiento…' } }] })),
    { choices: [{ delta: {}, finish_reason: 'length' }] },
    { choices: [], usage: { prompt_tokens: 1500, completion_tokens: 2000, completion_tokens_details: { reasoning_tokens: 2000 } } },
  ]);

async function ask(user: { free: boolean }, body: unknown = chatBody('Revisa mi diseño y dime los 3 mayores riesgos, con números.')) {
  const u = await createUser(t, user.free ? {} : active);
  const cookie = await sessionCookie(t, u);
  const out = await askAi(t, withMuse(t), cookie, '/api/ai/chat', body);
  const status = await (await call({ ...t, env: withMuse(t) }, 'GET', '/api/ai/status', { cookie })).json<any>();
  return { ...out, u, cookie, status };
}

describe('el modelo termina sin texto', () => {
  it('plan Gratis: error explícito, sin `done`, y la pregunta de bienvenida NO se descuenta', async () => {
    stubFetch(() => reasoningOnly());
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await ask({ free: true });
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();

    expect(byType(r.events, 'done')).toHaveLength(0);
    expect(byType(r.events, 'delta')).toHaveLength(0);
    const err = byType(r.events, 'error')[0];
    expect(err).toMatchObject({ type: 'error', code: 'AI_EMPTY_RESPONSE' });
    expect(err.message).toMatch(/agotó su límite de respuesta/);
    expect(err.message).toMatch(/no se ha descontado/);
    expect(JSON.stringify(r.events)).not.toMatch(/Muse|Meta|muse-spark|reasoning/i); // mensajes neutros
    expect(r.status.trial_remaining).toBe(AI_TRIAL_QUESTIONS);

    // Diagnóstico en los registros: nombres de campos y contadores, nunca el contenido del razonamiento ni del prompt.
    expect(logged).toContain('respuesta sin texto');
    expect(logged).toContain('reasoning_content');
    expect(logged).toMatch(/finish\\?":\\?"length/); // (el registro va como JSON dentro de JSON: comillas escapadas)
    expect(logged).toMatch(/reasoningTokens\\?":2000/);
    expect(logged).not.toMatch(/Ayuntamiento|Analizando|riesgos/);
  });

  it('plan de pago: mismo error, sin la frase de las preguntas de bienvenida', async () => {
    stubFetch(() => reasoningOnly());
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await ask({ free: false });
    vi.restoreAllMocks();
    const err = byType(r.events, 'error')[0];
    expect(err.code).toBe('AI_EMPTY_RESPONSE');
    expect(err.message).not.toMatch(/bienvenida/);
    expect(byType(r.events, 'done')).toHaveLength(0);
  });

  it('un flujo sin ningún chunk de contenido ni razonamiento (cerrado de golpe) también es error', async () => {
    stubFetch(() => sse([{ choices: [{ delta: {}, finish_reason: 'stop' }] }]));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await ask({ free: true });
    vi.restoreAllMocks();
    expect(byType(r.events, 'error')[0]?.code).toBe('AI_EMPTY_RESPONSE');
    expect(r.status.trial_remaining).toBe(AI_TRIAL_QUESTIONS);
  });

  it('una respuesta normal sigue consumiendo la pregunta y termina con `done`', async () => {
    stubFetch(() => sse([{ choices: [{ delta: { content: 'Riesgo 1: ' } }] }, { choices: [{ delta: { content: 'viento.' }, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 900, completion_tokens: 12 } }]));
    const r = await ask({ free: true });
    expect(byType(r.events, 'delta').map((e) => e.text).join('')).toBe('Riesgo 1: viento.');
    expect(byType(r.events, 'error')).toHaveLength(0);
    expect(byType(r.events, 'done')).toHaveLength(1);
    expect(r.status.trial_remaining).toBe(AI_TRIAL_QUESTIONS - 1);
  });
});

describe('formatos de respuesta del proveedor', () => {
  it('contentText: cadena, lista de partes y lo que no es texto', () => {
    expect(contentText('hola')).toBe('hola');
    expect(contentText([{ type: 'text', text: 'ho' }, { text: 'la' }, { type: 'image', text: 'x' }, 'ya'])).toBe('hola' + 'ya');
    expect(contentText([{ type: 'output_text', text: 'ok' }])).toBe('ok');
    expect(contentText(null)).toBe('');
    expect(contentText({ text: 'no' })).toBe('');
  });

  it('stream con `delta.content` en partes se entrega como texto', async () => {
    stubFetch(() => sse([{ choices: [{ delta: { content: [{ type: 'text', text: 'Hola ' }] } }] }, { choices: [{ delta: { content: [{ type: 'text', text: 'mundo' }] }, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 10, completion_tokens: 3 } }]));
    const r = await ask({ free: false });
    expect(byType(r.events, 'delta').map((e) => e.text).join('')).toBe('Hola mundo');
    expect(byType(r.events, 'done')).toHaveLength(1);
  });

  it('respuesta JSON (sin streaming) con el mensaje en partes', async () => {
    stubFetch(() => new Response(JSON.stringify({ choices: [{ message: { content: [{ type: 'text', text: 'Respuesta completa' }] }, finish_reason: 'stop' }], usage: { prompt_tokens: 50, completion_tokens: 3 } }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const r = await ask({ free: false });
    expect(byType(r.events, 'delta').map((e) => e.text).join('')).toBe('Respuesta completa');
  });

  it('JSON sin texto (solo razonamiento) también es error explícito', async () => {
    stubFetch(() => new Response(JSON.stringify({ choices: [{ message: { content: '', reasoning_content: 'pensando' }, finish_reason: 'length' }], usage: { prompt_tokens: 50, completion_tokens: 2000 } }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await ask({ free: true });
    vi.restoreAllMocks();
    expect(byType(r.events, 'error')[0]?.code).toBe('AI_EMPTY_RESPONSE');
  });
});

describe('holgura para el razonamiento (cuenta dentro de max_tokens)', () => {
  it('Muse: 8.000 en Pro y 4.000 en Gratis, y se envía tal cual al proveedor', async () => {
    expect(MAX_OUTPUT_TOKENS.muse).toBe(8000);
    expect(freeMaxOutputTokens('muse')).toBe(4000);
    expect(freeMaxOutputTokens('anthropic')).toBe(2000); // el resto de proveedores conserva su límite
    const seen: number[] = [];
    stubFetch((c) => {
      seen.push(c.body.max_tokens);
      return sse([{ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 10, completion_tokens: 1 } }]);
    });
    await ask({ free: true });
    await ask({ free: false });
    expect(seen).toEqual([4000, 8000]);
  });
});

describe('salvaguardas ante un flujo vacío (Muse Spark, staging 2026-10-21)', () => {
  const jsonAnswer = (text: string) =>
    new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 700, completion_tokens: 30 } }), { status: 200, headers: { 'content-type': 'application/json' } });

  it('un flujo sin texto se repite UNA vez sin streaming y, si trae la respuesta, se entrega', async () => {
    const bodies: any[] = [];
    stubFetch((c) => {
      bodies.push(c.body);
      return c.body.stream ? sse([{ choices: [{ delta: { role: 'assistant' } }] }, { choices: [{ delta: {}, finish_reason: 'stop' }] }]) : jsonAnswer('Los 3 riesgos son…');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await ask({ free: true });
    vi.restoreAllMocks();
    expect(bodies.map((b) => b.stream)).toEqual([true, false]);
    expect(bodies[1].stream_options).toBeUndefined();
    expect(byType(r.events, 'delta').map((e) => e.text).join('')).toBe('Los 3 riesgos son…');
    expect(byType(r.events, 'error')).toHaveLength(0);
    expect(r.status.trial_remaining).toBe(AI_TRIAL_QUESTIONS - 1); // hubo respuesta: la pregunta cuenta
  });

  it('un servidor que cierra con el mensaje completo en `message` (no en `delta`) también se lee', async () => {
    stubFetch(() => sse([{ choices: [{ delta: { role: 'assistant' } }] }, { choices: [{ message: { content: 'Respuesta en el último chunk' }, finish_reason: 'stop' }] }]));
    const r = await ask({ free: false });
    expect(byType(r.events, 'delta').map((e) => e.text).join('')).toBe('Respuesta en el último chunk');
  });

  it('solo se reintenta una vez: dos intentos vacíos → error, con el diagnóstico de ambos en los registros', async () => {
    const calls: boolean[] = [];
    stubFetch((c) => {
      calls.push(c.body.stream);
      return c.body.stream ? reasoningOnly() : new Response(JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'stop' }], usage: { prompt_tokens: 5, completion_tokens: 9 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await ask({ free: true });
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    expect(calls).toEqual([true, false]);
    expect(byType(r.events, 'error')[0]?.code).toBe('AI_EMPTY_RESPONSE');
    expect(logged.match(/respuesta sin texto/g)?.length).toBe(2);
    expect(r.status.trial_remaining).toBe(AI_TRIAL_QUESTIONS);
  });

  it('el diagnóstico solo aparece en el mensaje con AI_DEBUG=1 (staging) y nunca lleva contenido', async () => {
    const run = async (debug: boolean) => {
      stubFetch(() => reasoningOnly());
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const u = await createUser(t, {});
      const cookie = await sessionCookie(t, u);
      const out = await askAi(t, withMuse(t, debug ? { AI_DEBUG: '1' } : {}), cookie, '/api/ai/chat', chatBody('Cliente: Ayuntamiento de Villaverde, dime los riesgos'));
      vi.restoreAllMocks();
      return byType(out.events, 'error')[0].message as string;
    };
    const withDebug = await run(true);
    expect(withDebug).toMatch(/diagnóstico de staging/);
    expect(withDebug).toMatch(/campos=reasoning_content/);
    expect(withDebug).toMatch(/finish=length/);
    expect(withDebug).not.toMatch(/Ayuntamiento|Analizando|Villaverde/); // estructura y contadores, nunca contenido
    expect(await run(false)).not.toMatch(/diagnóstico/);
  });
});

describe('maskJson', () => {
  it('conserva claves y números y sustituye cada cadena por su longitud', async () => {
    const { maskJson } = await import('../src/ai/providers');
    expect(maskJson(JSON.stringify({ choices: [{ delta: { content: 'secreto', n: 3, ok: true, x: null } }] }))).toBe('{"choices":[{"delta":{"content":"<7>","n":3,"ok":true,"x":null}}]}');
    expect(maskJson('no es json con datos')).toMatch(/^<no JSON: \d+ caracteres>$/);
  });
});
