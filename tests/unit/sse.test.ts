// @vitest-environment node
/**
 * Lector SSE común (lib/sse.ts) y clientes de IA y de registros de lib/api.ts, con flujos y fetch simulados.
 * No hay red: el servidor real se prueba en worker/test.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSseStream } from '../../lib/sse';
import { api, ApiError, streamAiChat, streamConfigure, type AiStatus, type ChatDone } from '../../lib/api';
import type { ConfigRunRecord, ProgressEvent, ValidatedProposal } from '../../shared/schema/types';

const enc = new TextEncoder();
const sse = (...events: unknown[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');

/** Flujo que entrega `text` en trozos de `size` BYTES (puede partir caracteres multibyte). */
function streamOf(text: string, size = 7, opts: { failAfter?: Error; onCancel?: () => void } = {}) {
  const bytes = enc.encode(text);
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < bytes.length) {
        c.enqueue(bytes.slice(i, i + size));
        i += size;
      } else if (opts.failAfter) c.error(opts.failAfter);
      else c.close();
    },
    cancel() {
      opts.onCancel?.();
    },
  });
}
async function collect(body: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const out: any[] = [];
  await readSseStream(body, (e) => out.push(e), signal);
  return out;
}

describe('readSseStream', () => {
  const events = [
    { type: 'progress', step: 'request', status: 'ok', label: 'Solicitud analizada', ms: 3 },
    { type: 'delta', text: 'Atenuación de 3 dB · ñandú · 音響 · 🔊' },
    { type: 'done', ms: 10, cost_usd: 0.001 },
  ];

  it('entrega los eventos completos sea cual sea el troceado, incluso partiendo caracteres multibyte', async () => {
    const text = sse(...events);
    for (const size of [1, 2, 3, 5, 13, 64, 10_000]) expect(await collect(streamOf(text, size)), `size ${size}`).toEqual(events);
  });

  it('tolera CRLF (también partido entre dos trozos)', async () => {
    const text = sse(...events).replace(/\n/g, '\r\n');
    for (const size of [1, 4, 9, 10_000]) expect(await collect(streamOf(text, size)), `size ${size}`).toEqual(events);
  });

  it('ignora comentarios (keep-alive), campos event:/id:/retry: y bloques sin data', async () => {
    const text = `: keep-alive\n\nretry: 3000\n\nevent: mensaje\nid: 7\ndata: ${JSON.stringify(events[0])}\n\n: otro\n\n${sse(events[1])}`;
    expect(await collect(streamOf(text, 5))).toEqual([events[0], events[1]]);
  });

  it('data: en varias líneas se une con salto de línea; el espacio tras "data:" es opcional', async () => {
    const text = `data: {"type":"delta",\ndata: "text":"hola"}\n\ndata:{"type":"done","ms":1}\n\n`;
    expect(await collect(streamOf(text, 6))).toEqual([{ type: 'delta', text: 'hola' }, { type: 'done', ms: 1 }]);
  });

  it('un bloque con JSON inválido se salta sin cortar el flujo', async () => {
    const text = `data: {no es json}\n\n${sse(events[2])}data: [DONE]\n\n`;
    expect(await collect(streamOf(text, 4))).toEqual([events[2]]);
  });

  it('el último evento se entrega aunque falte la línea en blanco final', async () => {
    const text = `${sse(events[0])}data: ${JSON.stringify(events[2])}`;
    expect(await collect(streamOf(text, 8))).toEqual([events[0], events[2]]);
  });

  it('flujo vacío o solo con latidos → ningún evento', async () => {
    expect(await collect(streamOf(''))).toEqual([]);
    expect(await collect(streamOf(': ping\n\n: ping\n\n'))).toEqual([]);
  });

  it('si el manejador lanza (p. ej. evento de error) se cancela la lectura y se propaga el error', async () => {
    const onCancel = vi.fn();
    const seen: unknown[] = [];
    const body = streamOf(sse(events[0], { type: 'error', code: 'X' }, events[2]), 5, { onCancel });
    await expect(
      readSseStream(body, (e) => {
        seen.push(e);
        if (e.type === 'error') throw new Error('corte');
      }),
    ).rejects.toThrow('corte');
    expect(seen).toHaveLength(2); // el evento posterior ya no se procesa
    expect(onCancel).toHaveBeenCalled();
  });

  it('un aborto (AbortError o signal abortada) termina en silencio; otros fallos de lectura se propagan', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    expect(await collect(streamOf(sse(events[0]), 5, { failAfter: abort }))).toEqual([events[0]]);
    const ctl = new AbortController();
    ctl.abort();
    expect(await collect(streamOf(sse(events[0]), 5, { failAfter: new Error('x') }), ctl.signal)).toEqual([events[0]]);
    await expect(collect(streamOf(sse(events[0]), 5, { failAfter: new TypeError('network error') }))).rejects.toThrow('network error');
  });
});

// ---------------------------------------------------------------------------
// Clientes de IA y de registros (fetch simulado)
// ---------------------------------------------------------------------------
interface Call {
  url: string;
  init: RequestInit;
  body: any;
}
function stubFetch(responder: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const c = { url, init, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    return responder(c);
  });
  return calls;
}
const sseResponse = (text: string, size = 11) => new Response(streamOf(text, size), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
afterEach(() => {
  vi.unstubAllGlobals();
});

const prog = (step: ProgressEvent['step'], status: ProgressEvent['status'], extra: Partial<ProgressEvent> = {}): ProgressEvent => ({ type: 'progress', step, status, label: `${step} ${status}`, ...extra });

describe('streamAiChat', () => {
  it('manda solo mensajes y contexto (aunque se le cuele un provider) y reparte los eventos a sus manejadores', async () => {
    const calls = stubFetch(() =>
      sseResponse(
        sse(
          prog('request', 'ok', { ms: 2 }),
          { type: 'sources', items: [{ n: 1, title: 'ISO 9613-1', source: 'ciencia', url: '/ciencia/#iso', citation: 'ISO' }] },
          prog('model', 'start'),
          { type: 'delta', text: 'El ' },
          { type: 'delta', text: 'delay' },
          { type: 'sin-conocer', x: 1 },
          { type: 'done', ms: 1200, stop_reason: 'stop', cost_usd: 0.0004, trial_remaining: 2 },
        ),
      ),
    );
    const progress: ProgressEvent[] = [];
    let text = '';
    const sources: unknown[] = [];
    let done: ChatDone | undefined;
    await streamAiChat(
      { messages: [{ role: 'user', content: '¿Delay?' }], context: { configuracion: { a: 1 } }, ...({ provider: 'anthropic', model: 'x' } as object) } as any,
      { onDelta: (t) => (text += t), onSources: (s) => sources.push(...s), onProgress: (p) => progress.push(p), onDone: (d) => (done = d) },
    );
    expect(calls[0].url).toBe('/api/ai/chat');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].body).toEqual({ messages: [{ role: 'user', content: '¿Delay?' }], context: { configuracion: { a: 1 } } });
    expect(JSON.stringify(calls[0].body)).not.toMatch(/provider|anthropic/);
    expect(text).toBe('El delay');
    expect(progress.map((p) => `${p.step}:${p.status}`)).toEqual(['request:ok', 'model:start']);
    expect(sources).toHaveLength(1);
    expect(done).toEqual({ type: 'done', ms: 1200, stop_reason: 'stop', cost_usd: 0.0004, trial_remaining: 2 });
  });

  it('sin contexto no envía la clave context', async () => {
    const calls = stubFetch(() => sseResponse(sse({ type: 'done', ms: 1, cost_usd: 0 })));
    await streamAiChat({ messages: [{ role: 'user', content: 'hola' }] }, { onDelta: () => {} });
    expect(Object.keys(calls[0].body)).toEqual(['messages']);
  });

  it('error HTTP antes del flujo → ApiError con el código y el mensaje del servidor', async () => {
    stubFetch(() => jsonResponse({ error: { code: 'AI_TRIAL_USED', message: 'Ya usaste tus preguntas' } }, 403));
    await expect(streamAiChat({ messages: [{ role: 'user', content: 'x' }] }, { onDelta: () => {} })).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'AI_TRIAL_USED',
      message: 'Ya usaste tus preguntas',
    });
  });

  it('evento error dentro del flujo → ApiError; el texto ya recibido se conserva', async () => {
    stubFetch(() => sseResponse(sse({ type: 'delta', text: 'Medio' }, { type: 'error', code: 'AI_PROVIDER_ERROR', message: 'El asistente no pudo completar la solicitud (código 502). Inténtalo de nuevo.' })));
    let text = '';
    const err = await streamAiChat({ messages: [{ role: 'user', content: 'x' }] }, { onDelta: (t) => (text += t) }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'AI_PROVIDER_ERROR', message: expect.stringContaining('código 502') });
    expect(text).toBe('Medio');
  });

  it('sin conexión → ApiError NETWORK; aborto → termina sin error', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(streamAiChat({ messages: [{ role: 'user', content: 'x' }] }, { onDelta: () => {} })).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('aborted', 'AbortError');
    });
    await expect(streamAiChat({ messages: [{ role: 'user', content: 'x' }] }, { onDelta: () => {} }, new AbortController().signal)).resolves.toBeUndefined();
  });
});

describe('streamConfigure', () => {
  const proposal = (id: string, path: string, value: unknown): ValidatedProposal => ({ id, path, value, rationale: 'r', basis: ['user_request'], confidence: 'high', requiresConfirmation: false, warnings: [] });

  it('reparte progreso, fuentes, resumen, propuestas, descartes, preguntas y fin, y envía la solicitud tal cual', async () => {
    const calls = stubFetch(() =>
      sseResponse(
        sse(
          prog('request', 'ok', { ms: 1 }),
          prog('knowledge', 'warn', { detail: '0 fuentes' }),
          prog('inventory', 'ok', { detail: '3 parámetros' }),
          prog('context', 'ok', { detail: '13 parámetros leídos' }),
          prog('model', 'start'),
          prog('model', 'ok', { ms: 640 }),
          { type: 'summary', text: 'Propongo 12 cajas' },
          prog('validate', 'start'),
          { type: 'proposal', proposal: proposal('p1', 'paBoxCount', 10) },
          { type: 'rejected', rejected: { path: 'temperature', value: 80, reason: 'out_of_range', message: 'fuera de rango' } },
          { type: 'rejected', rejected: { path: 'paBoxCount', value: 10, reason: 'duplicate', message: 'sustituida', proposalId: 'p1' } },
          { type: 'proposal', proposal: proposal('p2', 'paBoxCount', 12) },
          { type: 'question', text: '¿Qué modelo de PA?' },
          prog('validate', 'warn', { detail: '1 de 3 propuestas válidas', ms: 0 }),
          { type: 'done', ms: 2100, stop_reason: 'stop', cost_usd: 0.0007, trial_remaining: 1 },
        ),
        23,
      ),
    );
    const log: string[] = [];
    const req = { intent: 'prefill' as const, request: 'Festival', config: { paBoxCount: 8 }, answers: { venueType: 'outdoor' } };
    await streamConfigure(
      req,
      {
        onProgress: (p) => log.push(`progress ${p.step}:${p.status}${p.detail ? ` (${p.detail})` : ''}`),
        onSources: () => log.push('sources'),
        onSummary: (t) => log.push(`summary ${t}`),
        onProposal: (p) => log.push(`proposal ${p.id} ${p.path}=${p.value}`),
        onRejected: (r) => log.push(`rejected ${r.reason} ${r.path}${r.proposalId ? ` ${r.proposalId}` : ''}`),
        onQuestion: (q) => log.push(`question ${q}`),
        onDone: (d) => log.push(`done ${d.ms} ${d.trial_remaining}`),
      },
    );
    expect(calls[0].url).toBe('/api/ai/configure');
    expect(calls[0].body).toEqual(req);
    expect(log).toEqual([
      'progress request:ok',
      'progress knowledge:warn (0 fuentes)',
      'progress inventory:ok (3 parámetros)',
      'progress context:ok (13 parámetros leídos)',
      'progress model:start',
      'progress model:ok',
      'summary Propongo 12 cajas',
      'progress validate:start',
      'proposal p1 paBoxCount=10',
      'rejected out_of_range temperature',
      'rejected duplicate paBoxCount p1',
      'proposal p2 paBoxCount=12',
      'question ¿Qué modelo de PA?',
      'progress validate:warn (1 de 3 propuestas válidas)',
      'done 2100 1',
    ]);
  });

  it('errores: HTTP previo (límite del plan), evento error y aborto', async () => {
    stubFetch(() => jsonResponse({ error: { code: 'AI_BUDGET_EXCEEDED', message: 'Alcanzaste el límite diario' } }, 429));
    await expect(streamConfigure({ intent: 'review', config: {} }, {})).rejects.toMatchObject({ status: 429, code: 'AI_BUDGET_EXCEEDED' });

    stubFetch(() => sseResponse(sse({ type: 'summary', text: 's' }, { type: 'error', code: 'AI_BAD_FORMAT', message: 'El asistente no devolvió propuestas utilizables.' })));
    const summaries: string[] = [];
    await expect(streamConfigure({ intent: 'review', config: {} }, { onSummary: (t) => summaries.push(t) })).rejects.toMatchObject({ code: 'AI_BAD_FORMAT' });
    expect(summaries).toEqual(['s']);

    vi.stubGlobal('fetch', async () => {
      throw new DOMException('aborted', 'AbortError');
    });
    await expect(streamConfigure({ intent: 'review', config: {} }, {}, new AbortController().signal)).resolves.toBeUndefined();
  });

  it('ignora eventos desconocidos y propuestas sin contenido; los manejadores son opcionales', async () => {
    stubFetch(() => sseResponse(sse({ type: 'proposal' }, { type: 'rejected' }, { type: 'futuro', x: 1 }, { type: 'done', ms: 5, cost_usd: 0 })));
    await expect(streamConfigure({ intent: 'prefill', config: {} }, {})).resolves.toBeUndefined();
    const proposals: unknown[] = [];
    stubFetch(() => sseResponse(sse({ type: 'proposal' })));
    await streamConfigure({ intent: 'prefill', config: {} }, { onProposal: (p) => proposals.push(p) });
    expect(proposals).toEqual([]);
  });
});

describe('registro de ejecuciones y estado de la IA', () => {
  const record = { id: 'run-0001-aaaa', schemaVersion: '1.0.0', mode: 'wizard' } as unknown as ConfigRunRecord;

  it('saveConfigRun / listConfigRuns / getConfigRun / deleteConfigRun usan las rutas y los verbos del servidor', async () => {
    const calls = stubFetch((c) => {
      if (c.init.method === 'POST') return jsonResponse({ id: 'definitivo-123' });
      if (c.init.method === 'DELETE') return jsonResponse({ ok: true });
      if (c.url.includes('?project_id') || c.url === '/api/config-runs') return jsonResponse({ runs: [{ id: 'a' }, { id: 'b' }] });
      return jsonResponse({ run: record, saved_at: '2026-10-21T00:00:00.000Z' });
    });
    expect(await api.saveConfigRun(record)).toEqual({ id: 'definitivo-123' });
    expect(await api.listConfigRuns('proyecto-1')).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(await api.listConfigRuns(null)).toHaveLength(2);
    expect(await api.getConfigRun('run/../x')).toEqual(record);
    expect(await api.deleteConfigRun('run-0001-aaaa')).toEqual({ ok: true });
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      'POST /api/config-runs',
      'GET /api/config-runs?project_id=proyecto-1',
      'GET /api/config-runs',
      `GET /api/config-runs/${encodeURIComponent('run/../x')}`,
      'DELETE /api/config-runs/run-0001-aaaa',
    ]);
    expect(calls[0].body).toEqual(record);
    expect(calls.every((c) => c.init.credentials === 'same-origin')).toBe(true);
  });

  it('los errores del servidor llegan como ApiError (404 de un registro ajeno, 413 de uno enorme)', async () => {
    stubFetch(() => jsonResponse({ error: { code: 'NOT_FOUND', message: 'No encontrado' } }, 404));
    await expect(api.getConfigRun('x'.repeat(10))).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    stubFetch(() => jsonResponse({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'El registro excede el tamaño permitido' } }, 413));
    await expect(api.saveConfigRun(record)).rejects.toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it('AiStatus no expone proveedores ni modelos (comprobado en compilación)', () => {
    const status: AiStatus = { plan: 'free', ai: 'trial', trial_remaining: 3, available: true, shares_data: true, spent_today_usd: 0, daily_budget_usd: 0.5 };
    // @ts-expect-error — la interfaz no conoce la lista de proveedores
    void status.providers;
    // @ts-expect-error — ni el proveedor por defecto
    void status.default_provider;
    expect(Object.keys(status)).not.toContain('providers');
  });
});
