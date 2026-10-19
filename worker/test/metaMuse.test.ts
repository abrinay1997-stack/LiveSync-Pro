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
  it('una clave que no es de OpenAI nunca habilita OpenAI; META_API_KEY habilita Muse Spark', () => {
    expect(availableProviders({ ...t.env, OPENAI_API_KEY: 'meta-key-123' })).not.toContain('openai');
    expect(availableProviders({ ...t.env, OPENAI_API_KEY: 'sk-proj-abc' })).toContain('openai');
    expect(availableProviders({ ...t.env, META_API_KEY: 'mk' })).toContain('muse');
  });

  it('META_MODEL elige versión y tier; valores raros caen al modelo estándar', () => {
    expect(modelFor({ ...t.env, META_MODEL: 'muse-spark-1.3-contributor' }, 'muse')).toBe('muse-spark-1.3-contributor');
    expect(modelFor({ ...t.env, META_MODEL: 'gpt-5; drop' }, 'muse')).toBe('muse-spark-1.3');
    expect(modelFor(t.env, 'muse')).toBe('muse-spark-1.3');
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

  it('/api/ai/status publica Muse Spark con su modelo y el aviso de entrenamiento (sin la clave)', async () => {
    const env = { ...t.env, META_API_KEY: 'mk-secret', META_MODEL: 'muse-spark-1.3-contributor' };
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: '2099-01-01T00:00:00Z' });
    const cookie = await sessionCookie(t, u);
    const res = await call({ ...t, env }, 'GET', '/api/ai/status', { cookie });
    const body = (await res.json()) as { providers: { id: string; model: string; trains_on_data: boolean }[] };
    expect(body.providers).toContainEqual({ id: 'muse', model: 'muse-spark-1.3-contributor', trains_on_data: true });
    expect(JSON.stringify(body)).not.toContain('mk-secret');
  });
});
