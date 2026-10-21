/**
 * Utilidades de las pruebas de IA: proveedor SIMULADO (la red real de Meta no está disponible aquí) y lector de SSE.
 * El proveedor activo es Muse Spark: Chat Completions compatible con OpenAI en https://api.meta.ai/v1.
 */
import { vi } from 'vitest';
import { call, type TestCtx } from './helpers';

export const MUSE_URL = 'https://api.meta.ai/v1/chat/completions';
export const META_KEY = 'mk-test-0123456789abcdef';

const enc = new TextEncoder();

/** Respuesta SSE en el formato de Chat Completions: un `delta.content` por fragmento y un chunk final de uso. */
export function museStream(chunks: string[], usage = { prompt_tokens: 900, completion_tokens: 40 }, opts: { delayMs?: number; gate?: Promise<void> } = {}) {
  return new Response(
    new ReadableStream({
      async start(c) {
        if (opts.gate) await opts.gate;
        for (const [i, text] of chunks.entries()) {
          if (opts.delayMs && i === 0) await new Promise((r) => setTimeout(r, opts.delayMs));
          c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`));
        }
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`));
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [], usage })}\n\n`));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}

export interface FetchCall {
  url: string;
  init: RequestInit;
  body: any;
}

/**
 * Sustituye `fetch` global: las llamadas a `urls` (por defecto la API de Muse Spark) las atiende `handler`; cualquier
 * otra va al `fetch` real (p. ej. el acceso a D1 de Miniflare). Devuelve todas las llamadas vistas.
 */
export function stubFetch(handler: (c: FetchCall, n: number) => Response | Promise<Response>, urls: (url: string) => boolean = (u) => u === MUSE_URL) {
  const real = globalThis.fetch;
  const seen: FetchCall[] = [];
  const all: string[] = [];
  vi.stubGlobal('fetch', async (input: any, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    all.push(url);
    if (!urls(url)) return real(input, init);
    let body: any = null;
    try {
      body = init?.body ? JSON.parse(String(init.body)) : null;
    } catch {
      body = null;
    }
    const c = { url, init: init ?? {}, body };
    seen.push(c);
    return handler(c, seen.length);
  });
  return { calls: seen, urls: all };
}

/** El proveedor simulado responde siempre con este texto (troceado) y este uso. */
export function stubMuse(chunks: string[] | string, usage?: { prompt_tokens: number; completion_tokens: number }) {
  const parts = typeof chunks === 'string' ? [chunks] : chunks;
  return stubFetch(() => museStream(parts, usage));
}

/** Eventos SSE completos de un texto (un último bloque a medias se ignora). */
export function parseSse(text: string): any[] {
  const out: any[] = [];
  for (const block of text.split('\n\n')) {
    const b = block.trim();
    if (!b.startsWith('data:')) continue;
    try {
      out.push(JSON.parse(b.slice(5).trim()));
    } catch {
      /* bloque incompleto */
    }
  }
  return out;
}

/** Lee la respuesta SSE de forma incremental hasta que `until` se cumple (para comprobar qué llega y cuándo). */
export async function readSseUntil(res: Response, until: (events: any[]) => boolean, timeoutMs = 8000) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let text = '';
  const started = Date.now();
  while (!until(parseSse(text))) {
    if (Date.now() - started > timeoutMs) throw new Error(`timeout esperando eventos; recibido: ${text.slice(-400)}`);
    const { done, value } = await reader.read();
    if (done) break;
    text += dec.decode(value, { stream: true });
  }
  return {
    get text() {
      return text;
    },
    events: () => parseSse(text),
    /** Lee el resto del flujo. */
    async finish() {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += dec.decode(value, { stream: true });
      }
      return parseSse(text);
    },
  };
}

/** Texto NDJSON del modelo a partir de objetos (o de líneas ya en texto). */
export const ndjson = (...lines: Array<object | string>) => lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n';

/** Trocea un texto en fragmentos de `n` caracteres, como llega un flujo real. */
export const slices = (text: string, n = 37) => Array.from({ length: Math.ceil(text.length / n) }, (_, i) => text.slice(i * n, (i + 1) * n));

export const progressOf = (events: any[]) => events.filter((e) => e.type === 'progress');
export const byType = (events: any[], type: string) => events.filter((e) => e.type === type);

/** Entorno con la clave de Muse Spark (proveedor activo por defecto). */
export const withMuse = (t: TestCtx, extra: Record<string, unknown> = {}) => ({ ...t.env, META_API_KEY: META_KEY, ...extra }) as TestCtx['env'];

let ipSeq = 0;
/** POST a una ruta de IA con IP distinta (el plan Gratis limita por IP) y espera el cierre del flujo. */
export async function askAi(
  t: TestCtx,
  env: TestCtx['env'],
  cookie: string,
  path: '/api/ai/chat' | '/api/ai/configure',
  body: unknown,
  ip = `198.51.100.${(++ipSeq % 250) + 1}`,
) {
  const res = await call({ ...t, env }, 'POST', path, { cookie, headers: { 'cf-connecting-ip': ip }, body });
  const text = res.headers.get('content-type')?.includes('event-stream') ? await res.text() : '';
  await Promise.all(t.waits);
  return { res, text, events: text ? parseSse(text) : [] };
}

export const chatBody = (content = '¿Qué delay pongo a la torre?', extra: Record<string, unknown> = {}) => ({
  messages: [{ role: 'user', content }],
  ...extra,
});
