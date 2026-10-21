import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, createUser, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { availableProviders, modelFor, sharesDataForTraining, streamChat } from '../src/ai/providers';
import { costMicroUsd } from '../src/ai/pricing';

/**
 * Meta Model API (Muse Spark): Chat Completions compatible con OpenAI en https://api.meta.ai/v1.
 * El tier se elige con META_MODEL; '-contributor' permite a Meta entrenar con las conversaciones.
 */
let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await teardown(t);
});

const sse = (...events: string[]) => {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const e of events) c.enqueue(enc.encode(`data: ${e}\n\n`));
      c.enqueue(enc.encode('data: [DONE]\n\n'));
      c.close();
    },
  });
};

describe('Meta Muse Spark', () => {
  // Cambio de diseño (2026-10-21): un solo proveedor activo. Una clave de OpenAI solo cuenta si AI_PROVIDERS lo habilita.
  it('una clave que no es de OpenAI nunca habilita OpenAI; META_API_KEY habilita Muse Spark', () => {
    expect(availableProviders({ ...t.env, AI_PROVIDERS: 'openai', OPENAI_API_KEY: 'meta-key-123' })).not.toContain('openai');
    expect(availableProviders({ ...t.env, AI_PROVIDERS: 'openai', OPENAI_API_KEY: 'sk-proj-abc' })).toContain('openai');
    expect(availableProviders({ ...t.env, META_API_KEY: 'mk' })).toContain('muse');
  });

  it('META_MODEL elige versión y tier; por defecto y ante valores raros: el contributor', () => {
    expect(modelFor({ ...t.env, META_MODEL: 'muse-spark-1.3' }, 'muse')).toBe('muse-spark-1.3');
    expect(modelFor({ ...t.env, META_MODEL: 'muse-spark-1.3-contributor' }, 'muse')).toBe('muse-spark-1.3-contributor');
    expect(modelFor({ ...t.env, META_MODEL: 'gpt-5; drop' }, 'muse')).toBe('muse-spark-1.3-contributor');
    expect(modelFor(t.env, 'muse')).toBe('muse-spark-1.3-contributor');
    expect(modelFor(t.env, 'muse', true)).toBe('muse-spark-1.3-contributor'); // plan Gratis: el mismo proveedor y modelo
    expect(sharesDataForTraining('muse-spark-1.3-contributor')).toBe(true);
    expect(sharesDataForTraining('muse-spark-1.3')).toBe(false);
  });

  it('precios: contributor 0.10/0.20 USD por millón (1M entrada + 1M salida = 0.30 USD)', () => {
    expect(costMicroUsd('muse-spark-1.3-contributor', { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBe(300_000);
    expect(costMicroUsd('muse-spark-1.3', { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBe(5_500_000);
  });

  it('llama a api.meta.ai con Bearer, max_tokens y el modelo pedido; lee texto y uso del stream', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        sse(
          '{"choices":[{"delta":{"content":"Delay "}}]}',
          '{"choices":[{"delta":{"content":"de 58 ms."},"finish_reason":"stop"}]}',
          '{"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":9}}',
        ),
        { status: 200 },
      );
    });
    let text = '';
    const r = await streamChat({ ...t.env, META_API_KEY: 'mk-test' }, 'muse', [{ role: 'user', content: 'hola' }], (d) => (text += d), {
      model: 'muse-spark-1.3-contributor',
      maxTokens: 500,
    });
    vi.unstubAllGlobals();
    expect(calls[0].url).toBe('https://api.meta.ai/v1/chat/completions');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer mk-test');
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({ model: 'muse-spark-1.3-contributor', stream: true, max_tokens: 500 });
    expect(body.messages[0].role).toBe('system');
    expect(text).toBe('Delay de 58 ms.');
    expect(r).toMatchObject({ provider: 'muse', model: 'muse-spark-1.3-contributor', stopReason: 'stop' });
    expect(r.usage).toMatchObject({ inputTokens: 120, outputTokens: 9 });
  });

  it('si el servidor rechaza stream_options (400) reintenta sin él y aproxima el uso', async () => {
    const bodies: any[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      bodies.push(b);
      if (b.stream_options) return new Response('{"error":"unknown field stream_options"}', { status: 400 });
      return new Response(sse('{"choices":[{"delta":{"content":"Listo"}}]}'), { status: 200 });
    });
    const r = await streamChat({ ...t.env, META_API_KEY: 'mk' }, 'muse', [{ role: 'user', content: 'hola' }], () => {}, { model: 'muse-spark-1.3', maxTokens: 100 });
    vi.unstubAllGlobals();
    expect(bodies).toHaveLength(2);
    expect(bodies[1].stream_options).toBeUndefined();
    expect(r.usage.outputTokens).toBeGreaterThan(0);
  });

  it('/api/ai/status informa disponibilidad y aviso de entrenamiento, sin nombrar proveedor ni modelo ni la clave', async () => {
    const env = { ...t.env, META_API_KEY: 'mk-secret', META_MODEL: 'muse-spark-1.3-contributor' };
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: '2099-01-01T00:00:00Z' });
    const cookie = await sessionCookie(t, u);
    const res = await call({ ...t, env }, 'GET', '/api/ai/status', { cookie });
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ plan: 'core', ai: 'full', available: true, shares_data: true, spent_today_usd: 0, daily_budget_usd: 0.5 });
    expect(Object.keys(body).sort()).toEqual(['ai', 'available', 'daily_budget_usd', 'plan', 'shares_data', 'spent_today_usd', 'trial_remaining']);
    const text = JSON.stringify(body).toLowerCase();
    for (const forbidden of ['mk-secret', 'muse', 'meta', 'anthropic', 'openai', 'claude', 'llama', 'provider']) expect(text).not.toContain(forbidden);
    // Sin clave: no disponible (y sigue sin nombrar a nadie).
    const off = (await (await call({ ...t, env: { ...t.env } }, 'GET', '/api/ai/status', { cookie })).json()) as Record<string, unknown>;
    expect(off).toMatchObject({ available: false });
  });
});

describe('robustez de los proveedores (staging, 2026-10-19)', () => {
  it('Muse Spark sin respuesta: corta a los 60 s con AI_TIMEOUT (antes el panel cargaba sin fin)', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('fetch', (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
      );
      const p = streamChat({ ...t.env, META_API_KEY: 'mk' }, 'muse', [{ role: 'user', content: 'hola' }], () => {}, { model: 'muse-spark-1.3', maxTokens: 100 });
      const assertion = expect(p).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
      await vi.advanceTimersByTimeAsync(60_001);
      await assertion;
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('respuesta JSON sin streaming: se muestra el texto completo', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'Respuesta completa' }, finish_reason: 'stop' }], usage: { prompt_tokens: 50, completion_tokens: 3 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    let text = '';
    const r = await streamChat({ ...t.env, META_API_KEY: 'mk' }, 'muse', [{ role: 'user', content: 'hola' }], (d) => (text += d), { model: 'muse-spark-1.3', maxTokens: 100 });
    vi.unstubAllGlobals();
    expect(text).toBe('Respuesta completa');
    expect(r.usage).toMatchObject({ inputTokens: 50, outputTokens: 3 });
  });

  it('error del proveedor: mensaje NEUTRO con el código HTTP (sin nombrar proveedor, sin su detalle ni la clave)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { message: 'Region not supported' } }), { status: 403 }));
    const p = streamChat({ ...t.env, META_API_KEY: 'mk-secreta' }, 'muse', [{ role: 'user', content: 'hola' }], () => {}, { model: 'muse-spark-1.3', maxTokens: 100 });
    await expect(p).rejects.toMatchObject({
      code: 'AI_PROVIDER_ERROR',
      message: 'El asistente no pudo completar la solicitud (código 403). Inténtalo de nuevo.',
    });
    // El detalle del proveedor solo va a los registros.
    expect(JSON.stringify(log.mock.calls)).toContain('Region not supported');
    log.mockRestore();
    vi.unstubAllGlobals();
  });

  it('Claude: Sonnet 5.5 (preguntas gratis) va sin razonamiento; Opus 5.5 no lo admite y no se envía', async () => {
    const bodies: any[] = [];
    const sseMsg = (model: string) =>
      [
        `event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"${model}","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":10,"output_tokens":1}}}\n\n`,
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hola"}}\n\n',
        'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":5}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n',
      ].join('');
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      bodies.push(b);
      return new Response(sseMsg(b.model), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    });
    let text = '';
    // Claude sigue en el código pero solo funciona si AI_PROVIDERS lo habilita (prueba del interruptor).
    const claudeEnv = { ...t.env, AI_PROVIDERS: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-test' };
    await streamChat(claudeEnv, 'anthropic', [{ role: 'user', content: 'hola' }], (d) => (text += d), {
      model: 'claude-sonnet-5-5',
      maxTokens: 2000,
      allowFallback: false,
    });
    await streamChat(claudeEnv, 'anthropic', [{ role: 'user', content: 'hola' }], () => {}, {
      model: 'claude-opus-5-5',
      maxTokens: 8000,
    });
    vi.unstubAllGlobals();
    expect(text).toBe('Hola');
    expect(bodies[0]).toMatchObject({ model: 'claude-sonnet-5-5', max_tokens: 2000, thinking: { type: 'between_tools' } });
    expect(bodies[1].thinking).toBeUndefined();
    expect(bodies[1].max_tokens).toBe(8000);
  });
});
