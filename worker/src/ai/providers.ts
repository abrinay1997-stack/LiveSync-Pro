import Anthropic from '@anthropic-ai/sdk';
import type { Env } from '../env';
import { ApiError } from '../lib/http';
import type { Usage } from './pricing';
import { SYSTEM_PROMPT } from './systemPrompt';

export type ProviderId = 'anthropic' | 'openai' | 'meta' | 'muse';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProviderResult {
  provider: ProviderId;
  model: string;
  usage: Usage;
  stopReason: string;
}

export const MODELS: Record<ProviderId, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5',
  meta: '@cf/meta/llama-4-scout-17b-16e-instruct',
  // Meta Model API (Muse Spark). El tier se elige con META_MODEL (wrangler vars): '-contributor' es más
  // barato pero Meta puede usar las conversaciones para entrenar (se avisa en la UI y en /privacidad/).
  muse: 'muse-spark-1.3',
};

/**
 * Tope de tokens de salida por proveedor (coincide con max_tokens de cada llamada). Claude Opus 5.5 razona
 * siempre (no se puede desactivar) y ese razonamiento cuenta dentro de max_tokens: con 4.000 podía agotarlo
 * pensando y no responder nada (staging, 2026-10-19). 8.000 deja sitio a razonamiento + respuesta con una
 * reserva previa de ~0.16 USD; 16.000 (~0.34 USD) limitaba a un usuario Pro a 4–5 preguntas al día con el
 * presupuesto de 0.50 USD (docs/ESTRATEGIA_CRECIMIENTO.md §9).
 */
export const MAX_OUTPUT_TOKENS: Record<ProviderId, number> = { anthropic: 8000, openai: 4000, meta: 4000, muse: 4000 };

/** Plan Gratis (preguntas de bienvenida): modelo y salida más económicos. */
export const FREE_MODELS: Record<ProviderId, string> = {
  anthropic: 'claude-sonnet-5-5',
  openai: 'gpt-5',
  meta: '@cf/meta/llama-4-scout-17b-16e-instruct',
  muse: 'muse-spark-1.3',
};
export const FREE_MAX_OUTPUT_TOKENS = 2000;

/** Modelo efectivo de un proveedor: Muse Spark admite elegir versión y tier con META_MODEL. */
export function modelFor(env: Env, provider: ProviderId, free = false): string {
  if (provider === 'muse') {
    const m = env.META_MODEL?.trim();
    if (m && /^muse-[a-z0-9.-]+$/.test(m)) return m;
  }
  return free ? FREE_MODELS[provider] : MODELS[provider];
}

/** El tier contributor de Meta permite a Meta usar prompts y respuestas para mejorar sus modelos. */
export const sharesDataForTraining = (model: string) => model.endsWith('-contributor');

/** Modelo y salida máxima de una llamada concreta (por defecto, los del plan de pago). */
export interface ChatOptions {
  model: string;
  maxTokens: number;
  /**
   * Fallback de servidor de Anthropic ante rechazos (puede servir otro modelo). Se desactiva en el plan
   * Gratis: la reserva se calcula con el precio del modelo pedido.
   */
  allowFallback?: boolean;
}

export function availableProviders(env: Env): ProviderId[] {
  const out: ProviderId[] = [];
  if (env.ANTHROPIC_API_KEY) out.push('anthropic');
  // Una clave que no es de OpenAI (p. ej. de Meta) nunca se envía a api.openai.com.
  if (env.OPENAI_API_KEY?.startsWith('sk-')) out.push('openai');
  if (env.META_API_KEY) out.push('muse');
  if (env.AI) out.push('meta');
  return out;
}

// ---------------------------------------------------------------------------
// Anthropic (Claude) — SDK oficial, streaming, prompt caching del system prompt y
// fallback server-side ante rechazos de política (beta server-side-fallback).
// ---------------------------------------------------------------------------
async function streamAnthropic(env: Env, messages: ChatMessage[], onText: (t: string) => void, opts: ChatOptions): Promise<ProviderResult> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const model = opts.model;
  const fallback = opts.allowFallback === false ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
  // Los modelos Claude 5.x razonan por defecto y ese razonamiento cuenta dentro de max_tokens. En Sonnet 5.5
  // (preguntas de bienvenida, 2.000 tokens) se desactiva con 'between_tools' para que todo el límite vaya a la
  // respuesta: con razonamiento, la primera prueba en staging agotó el límite sin escribir nada. Opus 5.5 no
  // admite desactivarlo; su límite es mayor (MAX_OUTPUT_TOKENS).
  const thinking = model.startsWith('claude-sonnet-5') ? { thinking: { type: 'between_tools' as const } } : {};
  const stream = client.beta.messages.stream(
    {
      model,
      max_tokens: opts.maxTokens,
      ...fallback,
      ...thinking,
      output_config: { effort: 'medium' },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages,
    },
    { timeout: PROVIDER_TIMEOUT_MS, maxRetries: 1 },
  );
  let wroteText = false;
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      wroteText = true;
      onText(event.delta.text);
    }
  }
  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') {
    onText('\n\n[El modelo declinó responder esta consulta. Reformúlala con más contexto técnico.]');
  } else if (final.stop_reason === 'max_tokens') {
    onText(
      wroteText
        ? '\n\n[Respuesta truncada por longitud. Pide que continúe.]'
        : '[El modelo agotó su límite razonando y no llegó a responder. Haz una pregunta más concreta.]',
    );
  }
  return {
    provider: 'anthropic',
    model: final.model ?? model,
    stopReason: final.stop_reason ?? 'unknown',
    usage: {
      inputTokens: final.usage.input_tokens,
      outputTokens: final.usage.output_tokens,
      cacheReadTokens: final.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: final.usage.cache_creation_input_tokens ?? 0,
    },
  };
}

// ---------------------------------------------------------------------------
// SSE genérico (OpenAI y Workers AI devuelven "data: {...}\n\n").
// ---------------------------------------------------------------------------
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim();
        if (data && data !== '[DONE]') yield data;
      }
    }
  }
  const rest = buf.trim();
  if (rest.startsWith('data:')) {
    const data = rest.slice(5).trim();
    if (data && data !== '[DONE]') yield data;
  }
}

const approxTokens = (s: string) => Math.ceil(s.length / 4);

/** Tiempo máximo hasta la primera respuesta del proveedor y entre fragmentos del stream. Sin él, un proveedor
 *  que no contesta deja el panel cargando indefinidamente (Muse Spark en staging, 2026-10-19). */
export const PROVIDER_TIMEOUT_MS = 60_000;

/** Error del proveedor para la interfaz: código HTTP y un extracto de su mensaje (nunca cabeceras ni claves). */
async function providerError(provider: string, res: Response): Promise<ApiError> {
  const raw = await res.text().catch(() => '');
  console.error(`[ai/${provider}] error`, res.status, raw.slice(0, 500));
  let detail = '';
  try {
    const j = JSON.parse(raw);
    detail = String(j?.error?.message ?? j?.message ?? j?.detail ?? '');
  } catch {
    detail = '';
  }
  detail = detail.replace(/\s+/g, ' ').slice(0, 160);
  return new ApiError(502, 'AI_PROVIDER_ERROR', `El proveedor de IA respondió ${res.status}${detail ? `: ${detail}` : ''}`);
}

// ---------------------------------------------------------------------------
// Chat Completions compatible con OpenAI, con streaming (fetch directo; la API key nunca sale del
// Worker). Lo usan OpenAI y la Meta Model API (Muse Spark, https://api.meta.ai/v1).
// ---------------------------------------------------------------------------
interface CompatTarget {
  provider: 'openai' | 'muse';
  url: string;
  apiKey: string;
  /** Nombre del límite de salida que acepta el proveedor. */
  maxTokensParam: 'max_completion_tokens' | 'max_tokens';
}

async function streamOpenAICompatible(
  target: CompatTarget,
  messages: ChatMessage[],
  onText: (t: string) => void,
  opts: ChatOptions,
): Promise<ProviderResult> {
  const model = opts.model;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  };
  const request = (withUsageOption: boolean) => {
    arm();
    return fetch(target.url, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${target.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: true,
        ...(withUsageOption ? { stream_options: { include_usage: true } } : {}),
        [target.maxTokensParam]: opts.maxTokens,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      }),
    });
  };
  try {
    return await readCompatibleResponse(target, model, messages, onText, request, arm);
  } catch (e) {
    if (controller.signal.aborted) {
      console.error(`[ai/${target.provider}] timeout`);
      throw new ApiError(504, 'AI_TIMEOUT', `El proveedor de IA no respondió en ${PROVIDER_TIMEOUT_MS / 1000} s. Prueba otro modelo o inténtalo más tarde.`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function readCompatibleResponse(
  target: CompatTarget,
  model: string,
  messages: ChatMessage[],
  onText: (t: string) => void,
  request: (withUsageOption: boolean) => Promise<Response>,
  arm: () => void,
): Promise<ProviderResult> {
  let res = await request(true);
  // Algunos servidores compatibles rechazan stream_options: un reintento sin él (el uso se aproxima abajo).
  if (res.status === 400 && target.provider !== 'openai') res = await request(false);
  if (!res.ok || !res.body) throw await providerError(target.provider, res);

  // Un proveedor que ignora stream:true devuelve la respuesta completa en JSON.
  if ((res.headers.get('content-type') ?? '').includes('application/json')) {
    const raw = await res.text();
    let j: any;
    try {
      j = JSON.parse(raw);
    } catch {
      console.error(`[ai/${target.provider}] respuesta no reconocida`, raw.slice(0, 300));
      throw new ApiError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA devolvió una respuesta en un formato no reconocido');
    }
    const text = typeof j?.choices?.[0]?.message?.content === 'string' ? j.choices[0].message.content : '';
    if (text) onText(text);
    const cached = j?.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    return {
      provider: target.provider,
      model,
      stopReason: j?.choices?.[0]?.finish_reason ?? 'unknown',
      usage: j?.usage
        ? { inputTokens: (j.usage.prompt_tokens ?? 0) - cached, outputTokens: j.usage.completion_tokens ?? 0, cacheReadTokens: cached }
        : { inputTokens: approxTokens([SYSTEM_PROMPT, ...messages.map((m) => m.content)].join('\n')), outputTokens: approxTokens(text) },
    };
  }
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let stopReason = 'unknown';
  let outText = '';
  for await (const data of sseData(res.body)) {
    arm(); // cada fragmento reinicia el tiempo máximo de espera
    let chunk: any;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    const delta = chunk.choices?.[0]?.delta?.content;
    if (typeof delta === 'string' && delta) {
      outText += delta;
      onText(delta);
    }
    if (chunk.choices?.[0]?.finish_reason) stopReason = chunk.choices[0].finish_reason;
    if (chunk.usage) {
      const cached = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
      usage = {
        inputTokens: (chunk.usage.prompt_tokens ?? 0) - cached,
        outputTokens: chunk.usage.completion_tokens ?? 0,
        cacheReadTokens: cached,
      };
    }
  }
  // Sin chunk de `usage` (p. ej. stream cortado): se aproxima, igual que en Workers AI, para que el
  // costo y el consumo de la pregunta no queden en 0 habiendo entregado texto (auditoría 2026-10-18).
  if (usage.outputTokens === 0 && outText) {
    usage = {
      inputTokens: usage.inputTokens || approxTokens([SYSTEM_PROMPT, ...messages.map((m) => m.content)].join('\n')),
      outputTokens: approxTokens(outText),
    };
  }
  return { provider: target.provider, model, usage, stopReason };
}

// ---------------------------------------------------------------------------
// Meta Llama vía Workers AI (corre dentro de Cloudflare, sin API key externa).
// ---------------------------------------------------------------------------
async function streamMeta(env: Env, messages: ChatMessage[], onText: (t: string) => void, opts: ChatOptions): Promise<ProviderResult> {
  if (!env.AI) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Workers AI no está configurado');
  const model = opts.model;
  const all = [{ role: 'system', content: SYSTEM_PROMPT }, ...messages];
  const stream = (await env.AI.run(model as any, { messages: all, stream: true, max_tokens: opts.maxTokens } as any)) as ReadableStream<Uint8Array>;
  let out = '';
  let usage: Usage | null = null;
  for await (const data of sseData(stream)) {
    let chunk: any;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    if (typeof chunk.response === 'string' && chunk.response) {
      out += chunk.response;
      onText(chunk.response);
    }
    if (chunk.usage) usage = { inputTokens: chunk.usage.prompt_tokens ?? 0, outputTokens: chunk.usage.completion_tokens ?? 0 };
  }
  return {
    provider: 'meta',
    model,
    stopReason: 'end_turn',
    usage: usage ?? {
      inputTokens: approxTokens(all.map((m) => m.content).join('\n')),
      outputTokens: approxTokens(out),
    },
  };
}

export async function streamChat(
  env: Env,
  provider: ProviderId,
  messages: ChatMessage[],
  onText: (t: string) => void,
  opts: ChatOptions = { model: MODELS[provider], maxTokens: MAX_OUTPUT_TOKENS[provider] },
): Promise<ProviderResult> {
  switch (provider) {
    case 'anthropic':
      if (!env.ANTHROPIC_API_KEY) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Claude no está configurado');
      return streamAnthropic(env, messages, onText, opts);
    case 'openai':
      if (!env.OPENAI_API_KEY?.startsWith('sk-')) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'OpenAI no está configurado');
      return streamOpenAICompatible(
        { provider: 'openai', url: 'https://api.openai.com/v1/chat/completions', apiKey: env.OPENAI_API_KEY, maxTokensParam: 'max_completion_tokens' },
        messages, onText, opts,
      );
    case 'muse':
      if (!env.META_API_KEY) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Meta Muse Spark no está configurado');
      return streamOpenAICompatible(
        { provider: 'muse', url: 'https://api.meta.ai/v1/chat/completions', apiKey: env.META_API_KEY, maxTokensParam: 'max_tokens' },
        messages, onText, opts,
      );
    case 'meta':
      return streamMeta(env, messages, onText, opts);
  }
}
