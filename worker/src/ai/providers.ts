import type { Env } from '../env';
import { ApiError } from '../lib/http';
import { sanitizeJson } from '../lib/redact';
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
  /** Solo si el modelo no entregó texto: estructura del flujo (nombres de campos, contadores), NUNCA contenido. */
  diag?: string;
  /** La respuesta llegó por streaming (false = JSON completo). */
  streamed?: boolean;
}

export const MODELS: Record<ProviderId, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5',
  meta: '@cf/meta/llama-4-scout-17b-16e-instruct',
  // Meta Model API (Muse Spark), proveedor ACTIVO por defecto. El tier por defecto es '-contributor' (más barato; Meta
  // puede usar las conversaciones para mejorar sus modelos: la interfaz y /privacidad/ lo avisan). META_MODEL (wrangler
  // vars) puede sustituirlo, p. ej. por 'muse-spark-1.3' (sin ese uso).
  muse: 'muse-spark-1.3-contributor',
};

/**
 * Tope de tokens de salida por proveedor (coincide con max_tokens de cada llamada). Claude Opus 5.5 razona
 * siempre (no se puede desactivar) y ese razonamiento cuenta dentro de max_tokens: con 4.000 podía agotarlo
 * pensando y no responder nada (staging, 2026-10-19). 8.000 deja sitio a razonamiento + respuesta con una
 * reserva previa de ~0.16 USD; 16.000 (~0.34 USD) limitaba a un usuario Pro a 4–5 preguntas al día con el
 * presupuesto de 0.50 USD (docs/ESTRATEGIA_CRECIMIENTO.md §9).
 */
export const MAX_OUTPUT_TOKENS: Record<ProviderId, number> = { anthropic: 8000, openai: 4000, meta: 4000, muse: 8000 };

/** Plan Gratis (preguntas de bienvenida): modelo y salida más económicos. */
export const FREE_MODELS: Record<ProviderId, string> = {
  anthropic: 'claude-sonnet-5-5',
  openai: 'gpt-5',
  meta: '@cf/meta/llama-4-scout-17b-16e-instruct',
  muse: 'muse-spark-1.3-contributor',
};
export const FREE_MAX_OUTPUT_TOKENS = 2000;
/**
 * Muse Spark también puede razonar y ese razonamiento cuenta dentro de `max_tokens`: con 2.000 en el plan Gratis (4.000 en
 * Pro) una pregunta de análisis podía agotarlo pensando y devolver una respuesta VACÍA (staging, 2026-10-21, igual que
 * Opus 5.5 el 19-oct). A 0,10/0,20 USD por millón de tokens el coste de la holgura es despreciable.
 */
export const FREE_MAX_OUTPUT_TOKENS_BY_PROVIDER: Partial<Record<ProviderId, number>> = { muse: 4000 };
export const freeMaxOutputTokens = (provider: ProviderId): number => FREE_MAX_OUTPUT_TOKENS_BY_PROVIDER[provider] ?? FREE_MAX_OUTPUT_TOKENS;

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
  /** Prompt de sistema de la llamada (por defecto el del chat). Debe ser estable para que la caché funcione. */
  system?: string;
  /**
   * Fallback de servidor de Anthropic ante rechazos (puede servir otro modelo). Se desactiva en el plan
   * Gratis: la reserva se calcula con el precio del modelo pedido.
   */
  allowFallback?: boolean;
}

// ---------------------------------------------------------------------------
// Qué proveedores pueden usarse
// ---------------------------------------------------------------------------
const KNOWN_PROVIDERS: readonly ProviderId[] = ['anthropic', 'openai', 'meta', 'muse'];

/** Proveedor único activo por defecto. */
export const DEFAULT_PROVIDERS: readonly ProviderId[] = ['muse'];

/**
 * Proveedores HABILITADOS por configuración: la variable AI_PROVIDERS (lista separada por comas; por defecto
 * 'muse'). Anthropic, OpenAI y Llama (Workers AI) siguen en el código pero no pueden usarse mientras no estén aquí.
 * Una lista sin ningún id válido (p. ej. un error tipográfico) deja el asistente SIN proveedor: nunca se recurre
 * a otro en silencio.
 */
export function enabledProviders(env: Pick<Env, 'AI_PROVIDERS'>): ProviderId[] {
  const raw = env.AI_PROVIDERS?.trim();
  if (!raw) return [...DEFAULT_PROVIDERS];
  const out: ProviderId[] = [];
  for (const part of raw.split(',')) {
    const id = part.trim().toLowerCase() as ProviderId;
    if (KNOWN_PROVIDERS.includes(id)) {
      if (!out.includes(id)) out.push(id);
    } else if (part.trim()) {
      console.warn(`[ai] AI_PROVIDERS: proveedor desconocido «${part.trim().slice(0, 40)}» (ignorado)`);
    }
  }
  return out;
}

function hasCredential(env: Env, p: ProviderId): boolean {
  switch (p) {
    case 'anthropic':
      return Boolean(env.ANTHROPIC_API_KEY);
    // Una clave que no es de OpenAI (p. ej. de Meta) nunca se envía a api.openai.com.
    case 'openai':
      return Boolean(env.OPENAI_API_KEY?.startsWith('sk-'));
    case 'muse':
      return Boolean(env.META_API_KEY);
    case 'meta':
      return Boolean(env.AI);
  }
}

/** Proveedores utilizables = habilitados (AI_PROVIDERS) ∩ con credencial. El primero es el preferido. */
export function availableProviders(env: Env): ProviderId[] {
  return enabledProviders(env).filter((p) => hasCredential(env, p));
}

/** Mensaje neutro al usuario: no nombra proveedores ni modelos. */
export const AI_UNAVAILABLE_MESSAGE = 'El asistente de IA no está disponible en este momento.';

// ---------------------------------------------------------------------------
// Anthropic (Claude) — SDK oficial, streaming, prompt caching del system prompt y
// fallback server-side ante rechazos de política (beta server-side-fallback).
// DESACTIVADO por defecto (AI_PROVIDERS): el SDK ni siquiera se carga si no se usa.
// ---------------------------------------------------------------------------
async function streamAnthropic(env: Env, messages: ChatMessage[], onText: (t: string) => void, opts: ChatOptions): Promise<ProviderResult> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const model = opts.model;
  const system = opts.system ?? SYSTEM_PROMPT;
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
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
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
/** Forma de un flujo SSE para diagnosticar (sin contenido): bytes leídos y las primeras líneas, enmascaradas. */
interface SseStats {
  bytes: number;
  lines: string[];
}

/**
 * Enmascara un valor JSON conservando su ESTRUCTURA: claves, números y booleanos tal cual; cada cadena pasa a `"<n>"` (su
 * longitud). Sirve para ver qué campos manda un proveedor sin exponer el contenido del prompt ni de la respuesta.
 */
export function maskJson(data: string): string {
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === 'string') return `<${v.length}>`;
    if (v === null || typeof v === 'number' || typeof v === 'boolean') return v;
    if (depth > 6) return '…';
    if (Array.isArray(v)) return v.slice(0, 4).map((x) => walk(x, depth + 1));
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).slice(0, 14).map(([k, x]) => [k.slice(0, 32), walk(x, depth + 1)]));
    return String(typeof v);
  };
  try {
    return JSON.stringify(walk(JSON.parse(data), 0));
  } catch {
    return `<no JSON: ${data.length} caracteres>`;
  }
}

async function* sseData(body: ReadableStream<Uint8Array>, stats?: SseStats): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (stats) stats.bytes += value.byteLength;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (stats && line && stats.lines.length < 6) stats.lines.push(line.startsWith('data:') ? `data:${maskJson(line.slice(5).trim())}` : line.slice(0, 24));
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

/** Pausa antes del único reintento automático (ante 5xx o error de red, solo si aún no se entregó texto). */
export const RETRY_DELAY_MS = 400;

/**
 * Error del proveedor. Su mensaje es NEUTRO (sin nombrar proveedor ni modelo): el detalle solo va a los registros.
 * `retryable`: 5xx, es decir, un reintento inmediato puede funcionar.
 */
export class ProviderError extends ApiError {
  constructor(
    status: ConstructorParameters<typeof ApiError>[0],
    code: string,
    message: string,
    public readonly retryable: boolean,
  ) {
    super(status, code, message);
  }
}

/**
 * Lo único que se registra de un error del proveedor: tipo, código y mensaje de `error` (≤ 200 caracteres, con correos y
 * claves redactados). El cuerpo completo puede repetir trozos del prompt (datos del usuario) y los registros de Workers se
 * conservan: auditoría 2026-10-21, B6. Si no es JSON con esa forma, solo el tamaño.
 */
export function providerDetail(raw: string): string {
  try {
    const j = JSON.parse(raw);
    const e = j && typeof j === 'object' && j.error && typeof j.error === 'object' ? j.error : j;
    const parts = [e?.type, e?.code, e?.message].filter((x) => typeof x === 'string' || typeof x === 'number').map(String);
    if (!parts.length) return `(${raw.length} bytes)`;
    return sanitizeJson({ d: parts.join(' | ').replace(/[\u0000-\u001f]+/g, ' ').slice(0, 200) }).value.d;
  } catch {
    return `(${raw.length} bytes)`;
  }
}

/** Error del proveedor para la interfaz: mensaje neutro con el código HTTP; el detalle solo se registra. */
async function providerError(provider: string, res: Response): Promise<ProviderError> {
  const raw = await res.text().catch(() => '');
  console.error(`[ai/${provider}] error`, res.status, providerDetail(raw));
  return new ProviderError(
    502,
    'AI_PROVIDER_ERROR',
    `El asistente no pudo completar la solicitud (código ${res.status}). Inténtalo de nuevo.`,
    res.status >= 500,
  );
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

/** Texto de `content`: cadena o lista de partes (`{text}` / `{type:'text'|'output_text', text}`), como las de otras APIs. */
export function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((p) => {
      if (typeof p === 'string') return p;
      if (p && typeof p === 'object' && typeof (p as any).text === 'string' && [undefined, 'text', 'output_text'].includes((p as any).type)) return (p as any).text as string;
      return '';
    })
    .join('');
}

/** Resumen de un flujo SIN texto (solo nombres y contadores, nunca contenido): lo que hace falta para diagnosticarlo. */
interface StreamDiag {
  chunks: number;
  keys: Set<string>;
  reasoningChars: number;
  finish?: string;
  completionTokens?: number;
  reasoningTokens?: number;
  /** Bytes del flujo y primeras líneas enmascaradas (maskJson). */
  bytes?: number;
  shape?: string[];
}
/** Texto corto del diagnóstico (para la interfaz de staging cuando AI_DEBUG está activo). */
function diagText(d: StreamDiag): string {
  return [
    `finish=${d.finish ?? 'sin dato'}`,
    `fragmentos=${d.chunks}`,
    d.bytes !== undefined ? `bytes=${d.bytes}` : '',
    `campos=${[...d.keys].join(',') || 'ninguno'}`,
    `razonamiento=${d.reasoningChars} car.`,
    d.completionTokens !== undefined ? `tokens_salida=${d.completionTokens}` : '',
    d.reasoningTokens !== undefined ? `tokens_razonamiento=${d.reasoningTokens}` : '',
    d.shape?.length ? `forma=${d.shape.join(' ¦ ')}` : '',
  ]
    .filter(Boolean)
    .join('; ');
}
const REASONING_KEYS = ['reasoning_content', 'reasoning', 'thinking'];
function diagDelta(d: StreamDiag, delta: any) {
  if (!delta || typeof delta !== 'object') return;
  for (const k of Object.keys(delta).slice(0, 12)) d.keys.add(k);
  for (const k of REASONING_KEYS) if (typeof delta[k] === 'string') d.reasoningChars += delta[k].length;
}
function logEmpty(provider: string, d: StreamDiag) {
  console.error(`[ai/${provider}] respuesta sin texto`, JSON.stringify({ ...d, keys: [...d.keys] }));
}

async function streamOpenAICompatible(
  target: CompatTarget,
  messages: ChatMessage[],
  onText: (t: string) => void,
  opts: ChatOptions,
): Promise<ProviderResult> {
  const model = opts.model;
  const system = opts.system ?? SYSTEM_PROMPT;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  };
  const request = (withUsageOption: boolean, stream = true) => {
    arm();
    return fetch(target.url, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${target.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream,
        ...(withUsageOption && stream ? { stream_options: { include_usage: true } } : {}),
        [target.maxTokensParam]: opts.maxTokens,
        messages: [{ role: 'system', content: system }, ...messages],
      }),
    });
  };
  let delivered = 0;
  const sink = (t: string) => {
    delivered += t.length;
    onText(t);
  };
  try {
    const first = await readCompatibleResponse(target, model, system, messages, sink, request, arm);
    // Salvaguarda (Muse Spark, staging 2026-10-21): un flujo que termina sin texto se repite UNA vez sin streaming. Cubre los
    // proveedores que entregan el mensaje completo solo así; si también viene vacío, el diagnóstico une ambos intentos.
    if (delivered === 0 && first.streamed && target.provider === 'muse') {
      const second = await readCompatibleResponse(target, model, system, messages, sink, (u) => request(u, false), arm);
      return {
        ...second,
        usage: {
          inputTokens: first.usage.inputTokens + second.usage.inputTokens,
          outputTokens: first.usage.outputTokens + second.usage.outputTokens,
          cacheReadTokens: (first.usage.cacheReadTokens ?? 0) + (second.usage.cacheReadTokens ?? 0),
        },
        diag: delivered === 0 ? `intento 1 (stream): ${first.diag ?? '-'} | intento 2 (sin stream): ${second.diag ?? '-'}` : undefined,
      };
    }
    return first;
  } catch (e) {
    if (controller.signal.aborted) {
      console.error(`[ai/${target.provider}] timeout`);
      throw new ApiError(504, 'AI_TIMEOUT', `El asistente no respondió en ${PROVIDER_TIMEOUT_MS / 1000} s. Inténtalo de nuevo.`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function readCompatibleResponse(
  target: CompatTarget,
  model: string,
  system: string,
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
      console.error(`[ai/${target.provider}] respuesta no reconocida`, `(${raw.length} bytes)`);
      throw new ApiError(502, 'AI_PROVIDER_ERROR', 'El asistente devolvió una respuesta que no se pudo interpretar. Inténtalo de nuevo.');
    }
    const msg = j?.choices?.[0]?.message;
    const text = contentText(msg?.content);
    let diag: string | undefined;
    if (text) onText(text);
    else {
      const d: StreamDiag = { chunks: 1, keys: new Set(), reasoningChars: 0, finish: j?.choices?.[0]?.finish_reason, completionTokens: j?.usage?.completion_tokens, reasoningTokens: j?.usage?.completion_tokens_details?.reasoning_tokens };
      diagDelta(d, msg);
      d.shape = [maskJson(raw).slice(0, 600)];
      logEmpty(target.provider, d);
      diag = diagText(d);
    }
    const cached = j?.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    return {
      provider: target.provider,
      model,
      stopReason: j?.choices?.[0]?.finish_reason ?? 'unknown',
      diag,
      streamed: false,
      usage: j?.usage
        ? { inputTokens: (j.usage.prompt_tokens ?? 0) - cached, outputTokens: j.usage.completion_tokens ?? 0, cacheReadTokens: cached }
        : { inputTokens: approxTokens([system, ...messages.map((m) => m.content)].join('\n')), outputTokens: approxTokens(text) },
    };
  }
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let stopReason = 'unknown';
  let outText = '';
  const diag: StreamDiag = { chunks: 0, keys: new Set(), reasoningChars: 0 };
  const stats: SseStats = { bytes: 0, lines: [] };
  for await (const data of sseData(res.body, stats)) {
    arm(); // cada fragmento reinicia el tiempo máximo de espera
    let chunk: any;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    diag.chunks++;
    diagDelta(diag, chunk.choices?.[0]?.delta);
    // Algunos servidores cierran con un chunk que trae el mensaje completo en `message` en vez de `delta`.
    const choice = chunk.choices?.[0];
    const delta = contentText(choice?.delta?.content) || (outText ? '' : contentText(choice?.message?.content));
    if (delta) {
      outText += delta;
      onText(delta);
    }
    if (chunk.choices?.[0]?.finish_reason) stopReason = chunk.choices[0].finish_reason;
    if (chunk.usage) {
      diag.completionTokens = chunk.usage.completion_tokens;
      diag.reasoningTokens = chunk.usage.completion_tokens_details?.reasoning_tokens;
      const cached = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
      usage = {
        inputTokens: (chunk.usage.prompt_tokens ?? 0) - cached,
        outputTokens: chunk.usage.completion_tokens ?? 0,
        cacheReadTokens: cached,
      };
    }
  }
  diag.finish = stopReason;
  diag.bytes = stats.bytes;
  diag.shape = stats.lines;
  if (!outText) logEmpty(target.provider, diag);
  // Sin chunk de `usage` (p. ej. stream cortado): se aproxima, igual que en Workers AI, para que el
  // costo y el consumo de la pregunta no queden en 0 habiendo entregado texto (auditoría 2026-10-18).
  if (usage.outputTokens === 0 && outText) {
    usage = {
      inputTokens: usage.inputTokens || approxTokens([system, ...messages.map((m) => m.content)].join('\n')),
      outputTokens: approxTokens(outText),
    };
  }
  return { provider: target.provider, model, usage, stopReason, streamed: true, ...(outText ? {} : { diag: diagText(diag) }) };
}

// ---------------------------------------------------------------------------
// Meta Llama vía Workers AI (corre dentro de Cloudflare, sin API key externa).
// ---------------------------------------------------------------------------
async function streamMeta(env: Env, messages: ChatMessage[], onText: (t: string) => void, opts: ChatOptions): Promise<ProviderResult> {
  if (!env.AI) throw new ApiError(503, 'AI_NOT_CONFIGURED', AI_UNAVAILABLE_MESSAGE);
  const model = opts.model;
  const all = [{ role: 'system', content: opts.system ?? SYSTEM_PROMPT }, ...messages];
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

function streamOnce(
  env: Env,
  provider: ProviderId,
  messages: ChatMessage[],
  onText: (t: string) => void,
  opts: ChatOptions,
): Promise<ProviderResult> {
  switch (provider) {
    case 'anthropic':
      return streamAnthropic(env, messages, onText, opts);
    case 'openai':
      return streamOpenAICompatible(
        { provider: 'openai', url: 'https://api.openai.com/v1/chat/completions', apiKey: env.OPENAI_API_KEY!, maxTokensParam: 'max_completion_tokens' },
        messages, onText, opts,
      );
    case 'muse':
      return streamOpenAICompatible(
        { provider: 'muse', url: 'https://api.meta.ai/v1/chat/completions', apiKey: env.META_API_KEY!, maxTokensParam: 'max_tokens' },
        messages, onText, opts,
      );
    case 'meta':
      return streamMeta(env, messages, onText, opts);
  }
}

/** ¿Merece la pena un reintento inmediato? 5xx del proveedor o fallo de red (no timeouts, 4xx ni errores propios). */
function isRetryable(e: unknown): boolean {
  if (e instanceof ProviderError) return e.retryable;
  if (e instanceof ApiError) return false;
  return !(e instanceof DOMException && e.name === 'AbortError');
}

/**
 * Llama al modelo del proveedor indicado y entrega el texto por `onText`.
 *  - Solo funciona con proveedores habilitados (AI_PROVIDERS) y con credencial; si no, 503 sin recurrir a otro.
 *  - Un reintento automático ante 5xx o error de red, SOLO si aún no se entregó ningún texto (Anthropic ya
 *    reintenta dentro de su SDK).
 */
export async function streamChat(
  env: Env,
  provider: ProviderId,
  messages: ChatMessage[],
  onText: (t: string) => void,
  opts: ChatOptions = { model: MODELS[provider], maxTokens: MAX_OUTPUT_TOKENS[provider] },
): Promise<ProviderResult> {
  if (!availableProviders(env).includes(provider)) throw new ApiError(503, 'AI_NOT_CONFIGURED', AI_UNAVAILABLE_MESSAGE);
  let delivered = false;
  const track = (t: string) => {
    if (t) delivered = true;
    onText(t);
  };
  for (let attempt = 0; ; attempt++) {
    try {
      return await streamOnce(env, provider, messages, track, opts);
    } catch (e) {
      if (attempt === 0 && provider !== 'anthropic' && !delivered && isRetryable(e)) {
        console.warn(`[ai/${provider}] fallo transitorio; un reintento`, e instanceof Error ? e.message : e);
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      throw e;
    }
  }
}
