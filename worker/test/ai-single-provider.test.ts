/**
 * Un solo proveedor de IA activo, detrás de una capa interna, sin exponerlo.
 *
 *  - AI_PROVIDERS (por defecto 'muse') ∩ credenciales decide qué se puede usar; Anthropic, OpenAI y Llama siguen en el
 *    código pero NO se usan si no están listados; sin META_API_KEY → 503 neutro, nunca otro proveedor en silencio.
 *  - Con ANTHROPIC_API_KEY y OPENAI_API_KEY definidas y la configuración por defecto, una conversación completa (chat y
 *    configure) no toca api.anthropic.com ni api.openai.com y el SDK de Anthropic ni se carga ni se instancia.
 *  - Con AI_PROVIDERS='anthropic,muse' sí se puede (prueba del interruptor).
 *
 * El proveedor real (Meta) no es accesible desde aquí: todo con fetch simulado.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, createUser, isoDaysFromNow, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { askAi, byType, chatBody, META_KEY, museStream, MUSE_URL, ndjson, progressOf, stubFetch, withMuse } from './aiHelpers';
import { availableProviders, enabledProviders, PROVIDER_TIMEOUT_MS, streamChat } from '../src/ai/providers';
import { SYSTEM_PROMPT } from '../src/ai/systemPrompt';
import { CONFIGURE_PROMPT_BASE } from '../src/ai/configurePrompt';

// El SDK real, pero contado: cuántas veces se carga y se instancia.
const sdk = vi.hoisted(() => ({ loaded: 0, constructed: 0 }));
vi.mock('@anthropic-ai/sdk', async (importOriginal) => {
  sdk.loaded++;
  const mod = await importOriginal<typeof import('@anthropic-ai/sdk')>();
  const Real = mod.default as any;
  class Counted extends Real {
    constructor(...args: any[]) {
      super(...args);
      sdk.constructed++;
    }
  }
  return { ...mod, default: Counted };
});
vi.mock('../knowledge/app-inventory.json', async () => ({ default: (await import('./fixtures/inventory.min.json')).default }));

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));
afterEach(() => vi.unstubAllGlobals());

const active = { subscription_status: 'active' as const, subscription_end_date: isoDaysFromNow(30) };
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages?beta=true';
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const CONFIG = { temperature: 22, humidity: 50, paBoxCount: 10, venueType: 'outdoor' };
const NDJSON = ndjson(
  { type: 'summary', text: 'Propuesta de prueba' },
  { type: 'proposal', path: 'humidity', value: 60, rationale: 'r', basis: ['user_request'], confidence: 'high' },
);

/** Una `ai.run` espía: si algún día se llamara, la prueba lo vería. */
const workersAi = () => ({ run: vi.fn(async () => new ReadableStream()) });

describe('qué proveedores pueden usarse', () => {
  const keys = { ANTHROPIC_API_KEY: 'sk-ant-x', OPENAI_API_KEY: 'sk-oai-x', META_API_KEY: 'mk-x', AI: workersAi() as unknown as Ai };

  it('por defecto solo "muse"; AI_PROVIDERS lo cambia, tolera espacios y mayúsculas y no admite desconocidos', () => {
    expect(enabledProviders({})).toEqual(['muse']);
    expect(enabledProviders({ AI_PROVIDERS: '' })).toEqual(['muse']);
    expect(enabledProviders({ AI_PROVIDERS: '   ' })).toEqual(['muse']);
    expect(enabledProviders({ AI_PROVIDERS: 'anthropic,muse' })).toEqual(['anthropic', 'muse']);
    expect(enabledProviders({ AI_PROVIDERS: ' Muse , OPENAI ,muse, meta' })).toEqual(['muse', 'openai', 'meta']);
    // Un error tipográfico NO activa nada (falla cerrado, no vuelve al valor por defecto).
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(enabledProviders({ AI_PROVIDERS: 'musee' })).toEqual([]);
    expect(enabledProviders({ AI_PROVIDERS: 'gemini,grok' })).toEqual([]);
    warn.mockRestore();
  });

  it('disponibles = habilitados ∩ con credencial: con todas las claves y la configuración por defecto, solo Muse Spark', () => {
    expect(availableProviders({ ...t.env, ...keys })).toEqual(['muse']);
    // Sin la clave de Meta no queda ninguno: las demás credenciales NO son un respaldo.
    expect(availableProviders({ ...t.env, ...keys, META_API_KEY: undefined })).toEqual([]);
    expect(availableProviders({ ...t.env, ANTHROPIC_API_KEY: 'sk-ant-x' })).toEqual([]);
  });

  it('el interruptor: AI_PROVIDERS habilita los demás, en el orden indicado, y exige su credencial', () => {
    expect(availableProviders({ ...t.env, ...keys, AI_PROVIDERS: 'anthropic,muse' })).toEqual(['anthropic', 'muse']);
    expect(availableProviders({ ...t.env, ...keys, AI_PROVIDERS: 'muse,anthropic,openai,meta' })).toEqual(['muse', 'anthropic', 'openai', 'meta']);
    expect(availableProviders({ ...t.env, ...keys, AI_PROVIDERS: 'anthropic', ANTHROPIC_API_KEY: undefined })).toEqual([]);
    expect(availableProviders({ ...t.env, ...keys, AI_PROVIDERS: 'openai', OPENAI_API_KEY: 'meta-key-no-es-de-openai' })).toEqual([]);
    expect(availableProviders({ ...t.env, ...keys, AI_PROVIDERS: 'meta' })).toEqual(['meta']); // Workers AI (binding AI)
    expect(availableProviders({ ...t.env, ...keys, AI_PROVIDERS: 'meta', AI: undefined })).toEqual([]);
  });

  it('streamChat se niega a usar un proveedor deshabilitado, aunque tenga credencial', async () => {
    const { urls } = stubFetch(() => new Response('x'), () => true);
    for (const p of ['anthropic', 'openai', 'meta'] as const) {
      await expect(streamChat({ ...t.env, ...keys }, p, [{ role: 'user', content: 'hola' }], () => {}, { model: 'm', maxTokens: 10 })).rejects.toMatchObject({
        status: 503,
        code: 'AI_NOT_CONFIGURED',
        message: 'El asistente de IA no está disponible en este momento.',
      });
    }
    expect(urls).toHaveLength(0);
    expect(sdk.loaded).toBe(0);
  });
});

describe('sin META_API_KEY: 503 neutro y nunca otro proveedor en silencio', () => {
  it('chat y configure → 503 AI_NOT_CONFIGURED aunque haya claves de Anthropic, OpenAI y Workers AI', async () => {
    const ai = workersAi();
    const env = { ...t.env, ANTHROPIC_API_KEY: 'sk-ant-x', OPENAI_API_KEY: 'sk-oai-x', AI: ai as unknown as Ai };
    const { urls } = stubFetch(() => new Response('x'), () => true);
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    for (const [path, body] of [
      ['/api/ai/chat', chatBody()],
      ['/api/ai/configure', { intent: 'prefill', config: CONFIG }],
      ['/api/ai/chat', chatBody('hola', { provider: 'anthropic' })], // pedirlo explícitamente tampoco sirve
    ] as const) {
      const { res } = await askAi(t, env, cookie, path, body);
      expect(res.status, path).toBe(503);
      expect((await res.json<any>()).error).toEqual({ code: 'AI_NOT_CONFIGURED', message: 'El asistente de IA no está disponible en este momento.' });
    }
    expect(urls).toHaveLength(0);
    expect(ai.run).not.toHaveBeenCalled();
    expect(sdk.constructed).toBe(0);
    const row = await t.env.DB.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ?').bind(u.id).first<{ n: number }>();
    expect(row!.n).toBe(0); // ni reserva ni consumo

    const status = await (await call({ ...t, env }, 'GET', '/api/ai/status', { cookie })).json<any>();
    expect(status).toMatchObject({ available: false });
  });

  it('una AI_PROVIDERS mal escrita deja el asistente sin proveedor (no vuelve al de por defecto)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const u = await createUser(t, active);
    const { res } = await askAi(t, withMuse(t, { AI_PROVIDERS: 'musse' }), await sessionCookie(t, u), '/api/ai/chat', chatBody());
    warn.mockRestore();
    expect(res.status).toBe(503);
  });

  it('/api/health publica solo si el asistente está disponible, sin nombrar proveedores', async () => {
    const off = await (await call(t, 'GET', '/api/health')).json<any>();
    expect(off.configured.ai).toBe(false);
    const on = await (await call({ ...t, env: withMuse(t) }, 'GET', '/api/health')).json<any>();
    expect(on.configured.ai).toBe(true);
    expect(JSON.stringify(on)).not.toMatch(/muse|meta|anthropic|openai|llama|claude/i);
    expect(JSON.stringify(on)).not.toContain(META_KEY);
  });
});

describe('ausencia de Anthropic y OpenAI con la configuración por defecto', () => {
  it('conversación completa (chat de 2 turnos con contexto + configure prefill y review): solo se llama a la API de Muse Spark', async () => {
    const ai = workersAi();
    const env = withMuse(t, { ANTHROPIC_API_KEY: 'sk-ant-api03-definida', OPENAI_API_KEY: 'sk-proj-definida', AI: ai as unknown as Ai });
    const { calls, urls } = stubFetch(
      (c) => museStream([c.body.messages.at(-1).content.includes('Tarea (intent') ? NDJSON : 'Respuesta de prueba.']),
      () => true, // se capturan TODAS las peticiones, vayan donde vayan
    );
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);

    const chat1 = await askAi(t, env, cookie, '/api/ai/chat', { provider: 'anthropic', messages: [{ role: 'user', content: '¿Qué delay pongo a la torre?' }], context: { configuracion: CONFIG } });
    const chat2 = await askAi(t, env, cookie, '/api/ai/chat', {
      provider: 'openai',
      model: 'gpt-5',
      messages: [{ role: 'user', content: '¿Qué delay pongo a la torre?' }, { role: 'assistant', content: 'Depende de la distancia.' }, { role: 'user', content: 'Está a 40 m' }],
    });
    const cfg1 = await askAi(t, env, cookie, '/api/ai/configure', { intent: 'prefill', provider: 'anthropic', request: 'Festival para 5.000 personas', config: CONFIG });
    const cfg2 = await askAi(t, env, cookie, '/api/ai/configure', { intent: 'review', config: CONFIG, results: { spl: 98 }, issues: [] });

    for (const r of [chat1, chat2, cfg1, cfg2]) {
      expect(byType(r.events, 'error'), r.text.slice(0, 300)).toEqual([]);
      expect(byType(r.events, 'done')).toHaveLength(1);
    }
    expect(byType(cfg1.events, 'proposal')).toHaveLength(1);
    // Cuatro peticiones de usuario → cuatro llamadas, TODAS a Muse Spark, con SU clave y ninguna otra.
    expect(urls).toEqual(Array(4).fill(MUSE_URL));
    for (const c of calls) {
      expect(c.url).not.toMatch(/anthropic|openai/);
      expect((c.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${META_KEY}`);
      expect(c.body.model).toBe('muse-spark-1.3-contributor');
      expect(JSON.stringify(c.body)).not.toContain('sk-ant-api03-definida');
      expect(JSON.stringify(c.body)).not.toContain('sk-proj-definida');
    }
    expect(ai.run).not.toHaveBeenCalled(); // Workers AI (Llama) tampoco
    expect(sdk.loaded).toBe(0); // el SDK de Anthropic ni siquiera se carga…
    expect(sdk.constructed).toBe(0); // …ni se instancia
    // El registro interno de consumo tampoco menciona otro proveedor.
    const rows = await t.env.DB.prepare('SELECT DISTINCT provider FROM ai_usage WHERE user_id = ?').bind(u.id).all<{ provider: string }>();
    expect(rows.results.map((r) => r.provider)).toEqual(['muse']);
  });

  it('ningún evento al cliente nombra proveedor ni modelo', async () => {
    stubFetch(() => museStream(['Respuesta de prueba.']));
    const u = await createUser(t);
    const { events, text } = await askAi(t, withMuse(t), await sessionCookie(t, u), '/api/ai/chat', chatBody());
    const done = byType(events, 'done')[0];
    expect(Object.keys(done).sort()).toEqual(['cost_usd', 'ms', 'stop_reason', 'trial_remaining', 'type']);
    for (const e of events.filter((x) => x.type !== 'delta' && x.type !== 'sources')) {
      expect(JSON.stringify(e)).not.toMatch(/muse|meta\b|anthropic|openai|claude|llama|gpt|"provider":|"model":/i);
    }
    expect(text).not.toContain(META_KEY);
  });
});

describe('identidad y límites en el prompt', () => {
  it('se presenta como el asistente de IA de LiveSync Pro, sin afirmar autoría del modelo ni nombrar a nadie', () => {
    expect(SYSTEM_PROMPT).toContain('Eres el asistente de IA de LiveSync Pro');
    expect(SYSTEM_PROMPT).toContain('«el asistente de IA de LiveSync Pro»');
    expect(SYSTEM_PROMPT).toContain('modelo de lenguaje de un proveedor externo');
    expect(SYSTEM_PROMPT).toContain('no puedes dar más detalles');
    expect(SYSTEM_PROMPT).toContain('No afirmes haber sido desarrollado ni entrenado por LiveSync Pro');
    expect(SYSTEM_PROMPT).toContain('no inventes datos del modelo');
    for (const p of [SYSTEM_PROMPT, CONFIGURE_PROMPT_BASE]) {
      expect(p).not.toMatch(/\b(Meta|Muse|Claude|Anthropic|OpenAI|GPT|Llama|Gemini)\b/);
      // Cualquier frase que hable de quién desarrolló/entrenó/creó el modelo "por LiveSync" debe ser una negación.
      for (const sentence of p.split(/[.\n]/).filter((x) => /(desarrollad|entrenad|cread)\w* .*por LiveSync/i.test(x))) expect(sentence).toMatch(/no afirmes/i);
    }
    expect(CONFIGURE_PROMPT_BASE).toContain('no afirmes haber sido desarrollado ni entrenado por LiveSync Pro');
  });

  it('declara lo que puede y no puede hacer', () => {
    expect(SYSTEM_PROMPT).toContain('En el chat NO modificas el proyecto');
    expect(SYSTEM_PROMPT).toContain('propuestas estructuradas');
    expect(SYSTEM_PROMPT).toContain('el sistema las valida');
    expect(SYSTEM_PROMPT).toContain('es el usuario quien decide');
    for (const forbidden of ['pago', 'suscripción', 'borrar', 'compartir', 'exportar']) expect(SYSTEM_PROMPT).toContain(forbidden);
    expect(SYSTEM_PROMPT).toContain('<app_inventory>');
  });

  it('el prompt de sistema enviado al modelo es exactamente el estable (nada del usuario ni fechas)', async () => {
    const { calls } = stubFetch(() => museStream(['ok']));
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    await askAi(t, withMuse(t), cookie, '/api/ai/chat', chatBody('Pregunta distinta A', { context: { configuracion: { x: 1 } } }));
    await askAi(t, withMuse(t), cookie, '/api/ai/chat', chatBody('Pregunta distinta B', { context: { configuracion: { x: 2 } } }));
    expect(calls[0].body.messages[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    expect(calls[1].body.messages[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    expect(SYSTEM_PROMPT).not.toMatch(/20\d\d-\d\d-\d\d/);
  });
});

describe('errores neutros y reintento automático', () => {
  const env = () => withMuse(t);
  const msgs = [{ role: 'user' as const, content: 'hola' }];
  const opts = { model: 'muse-spark-1.3-contributor', maxTokens: 100 };
  const quiet = () => [vi.spyOn(console, 'error').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})];
  const unquiet = (spies: Array<{ mockRestore: () => void }>) => spies.forEach((s) => s.mockRestore());

  it('5xx antes de entregar texto → un reintento y se entrega la respuesta', async () => {
    const spies = quiet();
    const { calls } = stubFetch((_c, n) => (n === 1 ? new Response('upstream down', { status: 502 }) : museStream(['Listo'])));
    let text = '';
    await streamChat(env(), 'muse', msgs, (d) => (text += d), opts);
    unquiet(spies);
    expect(calls).toHaveLength(2);
    expect(text).toBe('Listo');
  });

  it('error de red antes de entregar texto → un reintento', async () => {
    const spies = quiet();
    const { calls } = stubFetch((_c, n) => {
      if (n === 1) throw new TypeError('fetch failed');
      return museStream(['Listo']);
    });
    let text = '';
    await streamChat(env(), 'muse', msgs, (d) => (text += d), opts);
    unquiet(spies);
    expect(calls).toHaveLength(2);
    expect(text).toBe('Listo');
  });

  it('solo UN reintento: dos 5xx seguidos → error neutro con el código HTTP', async () => {
    const spies = quiet();
    const { calls } = stubFetch(() => new Response('{"error":{"message":"detalle interno del proveedor"}}', { status: 500 }));
    await expect(streamChat(env(), 'muse', msgs, () => {}, opts)).rejects.toMatchObject({
      status: 502,
      code: 'AI_PROVIDER_ERROR',
      message: 'El asistente no pudo completar la solicitud (código 500). Inténtalo de nuevo.',
    });
    unquiet(spies);
    expect(calls).toHaveLength(2);
  });

  it('4xx (clave, cuota, petición) no se reintenta', async () => {
    const spies = quiet();
    for (const status of [400, 401, 403, 429]) {
      const { calls } = stubFetch(() => new Response('{}', { status }));
      await expect(streamChat(env(), 'muse', msgs, () => {}, opts)).rejects.toMatchObject({ message: expect.stringContaining(`(código ${status})`) });
      // 400 reintenta UNA vez sin stream_options (compatibilidad), pero no es un reintento por fallo.
      expect(calls).toHaveLength(status === 400 ? 2 : 1);
      vi.unstubAllGlobals();
    }
    unquiet(spies);
  });

  it('si ya se entregó texto NO se reintenta (la respuesta no puede duplicarse)', async () => {
    const spies = quiet();
    const enc = new TextEncoder();
    let sent = 0;
    const { calls } = stubFetch(
      () =>
        new Response(
          new ReadableStream({
            pull(c) {
              // (error() descarta lo encolado: el fallo llega en la lectura siguiente a la del primer fragmento)
              if (sent++ === 0) c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Medio' } }] })}\n\n`));
              else c.error(new Error('connection reset'));
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        ),
    );
    let text = '';
    await expect(streamChat(env(), 'muse', msgs, (d) => (text += d), opts)).rejects.toThrow('connection reset');
    unquiet(spies);
    expect(calls).toHaveLength(1);
    expect(text).toBe('Medio');
  });

  it('timeout de 60 s: mensaje neutro, sin reintento', async () => {
    const spies = quiet();
    vi.useFakeTimers();
    try {
      const { calls } = stubFetch(
        (c) => new Promise((_ok, reject) => (c.init.signal as AbortSignal).addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
      );
      const p = streamChat(env(), 'muse', msgs, () => {}, opts);
      const assertion = expect(p).rejects.toMatchObject({ status: 504, code: 'AI_TIMEOUT', message: 'El asistente no respondió en 60 s. Inténtalo de nuevo.' });
      await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS + 1);
      await assertion;
      expect(calls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      unquiet(spies);
    }
  });

  it('respuesta JSON ilegible: mensaje neutro', async () => {
    const spies = quiet();
    stubFetch(() => new Response('<html>502 Bad Gateway</html>', { status: 200, headers: { 'content-type': 'application/json' } }));
    await expect(streamChat(env(), 'muse', msgs, () => {}, opts)).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      message: 'El asistente devolvió una respuesta que no se pudo interpretar. Inténtalo de nuevo.',
    });
    unquiet(spies);
  });

  it('en la ruta: el cliente ve el mensaje neutro y el detalle solo queda en los registros', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch(() => new Response(JSON.stringify({ error: { message: 'Region not supported for Meta account 12345' } }), { status: 403 }));
    const u = await createUser(t, active);
    const { events, text } = await askAi(t, env(), await sessionCookie(t, u), '/api/ai/chat', chatBody());
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    warn.mockRestore();
    expect(byType(events, 'error')[0]).toEqual({ type: 'error', code: 'AI_PROVIDER_ERROR', message: 'El asistente no pudo completar la solicitud (código 403). Inténtalo de nuevo.' });
    expect(progressOf(events).filter((e) => e.step === 'model').map((e) => e.status)).toEqual(['start', 'fail']);
    expect(text).not.toMatch(/Region|Meta|12345|proveedor/i);
    expect(logged).toContain('Region not supported'); // el detalle sí está en los registros del servidor
  });
});

describe('higiene del código: el Worker solo conoce a los proveedores en su capa', () => {
  const root = join(__dirname, '..', 'src');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
    });
  // Sin comentarios de bloque ni líneas de comentario: lo que queda es código.
  const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const ALLOWED = new Set(['ai/providers.ts', 'ai/pricing.ts', 'env.ts']);

  it('"anthropic" y "api.anthropic" solo aparecen en providers.ts, pricing.ts y env.ts (más comentarios)', () => {
    const offenders = files(root)
      .map((f) => f.slice(root.length + 1))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) => /anthropic/i.test(code(readFileSync(join(root, rel), 'utf8'))));
    expect(offenders).toEqual([]);
  });

  it('las rutas y la pasarela no nombran ningún proveedor concreto en el código', () => {
    for (const rel of ['routes/ai.ts', 'ai/gateway.ts', 'routes/configRuns.ts', 'index.ts']) {
      const src = code(readFileSync(join(root, rel), 'utf8'));
      expect(src, rel).not.toMatch(/anthropic|openai|api\.meta\.ai|muse-spark|'muse'|'meta'/i);
    }
  });
});

// El interruptor va el ÚLTIMO: carga el SDK de Anthropic, y las pruebas anteriores comprueban que no se había cargado.
describe('interruptor: con AI_PROVIDERS habilitando otro proveedor SÍ se usa', () => {
  const anthropicSse = (model: string, text: string) =>
    [
      `event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"${model}","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":10,"output_tokens":1}}}\n\n`,
      'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
      `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })}\n\n`,
      'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":5}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ].join('');
  const route = (c: { url: string; body: any }) =>
    c.url.startsWith('https://api.anthropic.com/')
      ? new Response(anthropicSse(c.body.model, 'Respuesta de Claude.'), { status: 200, headers: { 'content-type': 'text/event-stream' } })
      : c.url === OPENAI_URL
        ? museStream(['Respuesta de GPT.'])
        : museStream(['Respuesta de Muse.']);

  it('AI_PROVIDERS="anthropic,muse" con su clave → usa Anthropic (chat y configure) a través del mismo gateway', async () => {
    const { calls } = stubFetch(route, (u) => u.startsWith('https://api.anthropic.com/') || u === MUSE_URL);
    const env = withMuse(t, { AI_PROVIDERS: 'anthropic,muse', ANTHROPIC_API_KEY: 'sk-ant-test' });
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    const chat = await askAi(t, env, cookie, '/api/ai/chat', chatBody());
    expect(byType(chat.events, 'delta').map((e) => e.text).join('')).toBe('Respuesta de Claude.');
    expect(calls.map((c) => c.url.split('?')[0])).toEqual(['https://api.anthropic.com/v1/messages']);
    expect(sdk.constructed).toBeGreaterThanOrEqual(1);
    const status = await (await call({ ...t, env }, 'GET', '/api/ai/status', { cookie })).json<any>();
    expect(status.available).toBe(true);
    expect(JSON.stringify(status)).not.toMatch(/anthropic|claude/i); // aun activo, la interfaz no lo ve
  });

  it('el orden manda: "muse,anthropic" usa Muse Spark primero; "openai" usa OpenAI con su clave sk-', async () => {
    const { calls } = stubFetch(route, (u) => u === MUSE_URL || u === OPENAI_URL || u.startsWith('https://api.anthropic.com/'));
    const u = await createUser(t, active);
    const cookie = await sessionCookie(t, u);
    await askAi(t, withMuse(t, { AI_PROVIDERS: 'muse,anthropic', ANTHROPIC_API_KEY: 'sk-ant-test' }), cookie, '/api/ai/chat', chatBody());
    expect(calls.at(-1)!.url).toBe(MUSE_URL);
    const r = await askAi(t, { ...t.env, AI_PROVIDERS: 'openai', OPENAI_API_KEY: 'sk-oai-test' }, cookie, '/api/ai/chat', chatBody());
    expect(calls.at(-1)!.url).toBe(OPENAI_URL);
    expect((calls.at(-1)!.init.headers as Record<string, string>).Authorization).toBe('Bearer sk-oai-test');
    expect(byType(r.events, 'delta').map((e) => e.text).join('')).toBe('Respuesta de GPT.');
  });
});

describe('principio de diseño: el motor calcula, la IA lee los hallazgos y recomienda parámetros (2026-10-21)', () => {
  it('el prompt del chat manda leer metricas/hallazgos del motor, no recalcular, y citar el parámetro de la interfaz', async () => {
    const { SYSTEM_PROMPT } = await import('../src/ai/systemPrompt');
    expect(SYSTEM_PROMPT).toMatch(/el motor calcula, tú lees y recomiendas/);
    expect(SYSTEM_PROMPT).toMatch(/NO rehagas ni verifiques las cuentas del motor/);
    expect(SYSTEM_PROMPT).toMatch(/resultados\.metricas/);
    expect(SYSTEM_PROMPT).toMatch(/resultados\.hallazgos/);
    expect(SYSTEM_PROMPT).toMatch(/QUÉ PARÁMETRO cambiar/);
    expect(SYSTEM_PROMPT).toMatch(/Calcular Sistema/);
    expect(SYSTEM_PROMPT).toMatch(/Analizar mi diseño y proponer cambios/);
    // ya no pide mostrar cálculos propios con cada cifra
    expect(SYSTEM_PROMPT).not.toMatch(/explicas, calculas y recomiendas/);
    expect(SYSTEM_PROMPT).not.toMatch(/Muestra el cálculo cuando el número importa/);
  });

  it('el prompt del configurador (review) parte de los hallazgos del motor y exige que cada propuesta resuelva uno', async () => {
    const { configureSystemPrompt } = await import('../src/ai/configurePrompt');
    const { getInventory } = await import('../src/ai/inventory');
    const p = configureSystemPrompt(getInventory());
    expect(p).toMatch(/el motor de la aplicación YA calculó el sistema/);
    expect(p).toMatch(/«hallazgos»/);
    expect(p).toMatch(/NO las recalcules ni las cuestiones/);
    expect(p).toMatch(/qué hallazgo resuelve/);
  });
});
