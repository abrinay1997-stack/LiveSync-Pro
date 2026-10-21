/**
 * Capa interna ÚNICA de IA. Las rutas (/api/ai/chat y /api/ai/configure) no conocen proveedores concretos: aquí se
 * decide cuál usar (AI_PROVIDERS ∩ credenciales), se aplican los límites (plan Gratis, rate limit, concurrencia,
 * presupuesto diario con reserva atómica) y se ejecuta la llamada con progreso real y conciliación del coste.
 *
 * Reglas:
 *  - Nunca se recurre a otro proveedor en silencio: sin proveedor habilitado y configurado → 503 AI_NOT_CONFIGURED.
 *  - Los mensajes al usuario no nombran proveedores ni modelos; el detalle solo va a console.error.
 *  - Cada evento `progress` se emite DESPUÉS de ejecutarse la operación que describe (shared/schema/progress.ts).
 */
import type { Context } from 'hono';
import type { AppEnv, UserRow } from '../env';
import { accessFor, AI_QUESTIONS_USED_SQL, AI_TRIAL_QUESTIONS } from '../lib/entitlements';
import { ApiError, badRequest, forbidden } from '../lib/http';
import { clientIp, enforceRateLimit } from '../lib/rateLimit';
import { progressEvent } from '../../../shared/schema/progress';
import {
  AI_UNAVAILABLE_MESSAGE,
  availableProviders,
  enabledProviders,
  freeMaxOutputTokens,
  MAX_OUTPUT_TOKENS,
  modelFor,
  sharesDataForTraining,
  streamChat,
  type ChatMessage,
  type ProviderId,
  type ProviderResult,
} from './providers';
import { costMicroUsd, maxCostMicroUsd } from './pricing';

export type AiKind = 'chat' | 'configure';

/**
 * Plan Gratis (auditoría 2026-10-18, MEDIO 1): conversaciones cortas, reserva con cota superior real
 * (bytes UTF-8) y tope por pregunta, para que unas pocas cuentas no agoten el cupo de todos.
 */
export const FREE_LIMITS = { maxMessages: 8, maxTotalChars: 12_000, maxContextChars: 12_000, knowledgeCharsPerDoc: 1_000 };
const FREE_MAX_RESERVE_MICRO = 100_000; // 0.10 USD por pregunta como máximo
const FREE_AI_PER_IP_PER_DAY = 10;
/** Peticiones de IA simultáneas por usuario (las reservas pendientes de más de 5 min se ignoran). */
const MAX_CONCURRENT = 2;
const PENDING_TTL_MS = 5 * 60_000;
/** Salida máxima del configurador en el plan Gratis (hasta 20 propuestas en líneas JSON). */
const FREE_CONFIGURE_MAX_OUTPUT_TOKENS = 3000;

/** Estimación conservadora de tokens a partir de caracteres (~3 caracteres/token en español). */
export const tokensFromChars = (chars: number) => Math.ceil(chars / 3);
const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

/** Reloj para medir duraciones (en Workers solo avanza tras operaciones de E/S: los pasos solo de CPU miden ~0). */
export const now = () => performance.now();
export const msSince = (t: number) => Math.max(0, Math.round(now() - t));

// ---------------------------------------------------------------------------
// Presupuesto
// ---------------------------------------------------------------------------
function todayStartIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

export async function spentTodayMicro(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(cost_micro_usd), 0) AS s FROM ai_usage WHERE user_id = ? AND created_at >= ?')
    .bind(userId, todayStartIso())
    .first<{ s: number }>();
  return row?.s ?? 0;
}

export function budgetMicro(envBudget: string | undefined, fallbackUsd = 0.5): number {
  const usd = Number(envBudget ?? String(fallbackUsd));
  return Math.round((Number.isFinite(usd) && usd > 0 ? usd : fallbackUsd) * 1_000_000);
}

/**
 * Tope global diario del plan Gratis. Sin definir → 5 USD. "0" apaga la IA gratuita (palanca ante un
 * abuso); un valor inválido cierra en 0 y se registra (auditoría 2026-10-18, BAJO 2).
 */
function freeBudgetMicro(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 5_000_000;
  const usd = Number(raw);
  if (!Number.isFinite(usd) || usd < 0) {
    console.warn('[ai] AI_FREE_DAILY_USD inválido; IA gratuita desactivada');
    return 0;
  }
  return Math.round(usd * 1_000_000);
}

/** Preguntas de IA consumidas por el usuario (con respuesta o en curso). */
export async function aiQuestionsUsed(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare(AI_QUESTIONS_USED_SQL)
    .bind(userId, new Date(Date.now() - PENDING_TTL_MS).toISOString())
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * Reserva atómica: inserta una fila pendiente con el costo máximo SOLO si cabe en el presupuesto
 * del día y hay menos de MAX_CONCURRENT peticiones en curso. Devuelve el id o null.
 */
async function reserveBudget(db: D1Database, userId: string, provider: ProviderId, model: string, reserveMicro: number, budget: number) {
  const row = await db
    .prepare(
      `INSERT INTO ai_usage (user_id, provider, model, cost_micro_usd, pending)
       SELECT ?, ?, ?, ?, 1
        WHERE (SELECT COALESCE(SUM(cost_micro_usd), 0) FROM ai_usage WHERE user_id = ? AND created_at >= ?) + ? <= ?
          AND (SELECT COUNT(*) FROM ai_usage WHERE user_id = ? AND pending = 1 AND created_at >= ?) < ?
       RETURNING id`,
    )
    .bind(
      userId, provider, model, reserveMicro,
      userId, todayStartIso(), reserveMicro, budget,
      userId, new Date(Date.now() - PENDING_TTL_MS).toISOString(), MAX_CONCURRENT,
    )
    .first<{ id: number }>();
  return row?.id ?? null;
}

/**
 * Plan Gratis: reserva una de las AI_TRIAL_QUESTIONS preguntas de bienvenida, de forma atómica, solo si
 * (1) le quedan preguntas, (2) no tiene otra en curso y (3) cabe en el tope global diario de todo el plan
 * Gratis (el coste no puede crecer con cuentas desechables).
 */
async function reserveFreeTrial(db: D1Database, userId: string, provider: ProviderId, model: string, reserveMicro: number, globalCapMicro: number) {
  const pendingSince = new Date(Date.now() - PENDING_TTL_MS).toISOString();
  const row = await db
    .prepare(
      `INSERT INTO ai_usage (user_id, provider, model, cost_micro_usd, pending, plan)
       SELECT ?, ?, ?, ?, 1, 'free'
        WHERE (${AI_QUESTIONS_USED_SQL.replace('COUNT(*) AS n', 'COUNT(*)')}) < ?
          AND (SELECT COUNT(*) FROM ai_usage WHERE user_id = ? AND pending = 1 AND created_at >= ?) = 0
          AND (SELECT COALESCE(SUM(cost_micro_usd), 0) FROM ai_usage WHERE plan = 'free' AND created_at >= ?) + ? <= ?
       RETURNING id`,
    )
    .bind(
      userId, provider, model, reserveMicro,
      userId, pendingSince, AI_TRIAL_QUESTIONS,
      userId, pendingSince,
      todayStartIso(), reserveMicro, globalCapMicro,
    )
    .first<{ id: number }>();
  return row?.id ?? null;
}

// ---------------------------------------------------------------------------
// Disponibilidad (para /api/ai/status y /api/health: sin nombrar proveedores)
// ---------------------------------------------------------------------------
export function aiAvailability(env: AppEnv['Bindings'], free: boolean): { available: boolean; sharesData: boolean } {
  const usable = availableProviders(env);
  const shown = usable[0] ?? enabledProviders(env)[0];
  return { available: usable.length > 0, sharesData: shown ? sharesDataForTraining(modelFor(env, shown, free)) : false };
}

// ---------------------------------------------------------------------------
// Admisión: proveedor, plan, límites (los MISMOS para /chat y /configure)
// ---------------------------------------------------------------------------
export interface Admission {
  user: UserRow;
  kind: AiKind;
  isFree: boolean;
  /** Tope global diario del plan Gratis (µUSD); 0 en planes de pago. */
  freeBudget: number;
  provider: ProviderId;
  model: string;
  maxTokens: number;
  /** now() al recibir la petición: base de las duraciones. */
  t0: number;
}

export async function admit(c: Context<AppEnv>, user: UserRow, kind: AiKind): Promise<Admission> {
  const t0 = now();
  const env = c.env;
  const provider = availableProviders(env)[0];
  if (!provider) throw new ApiError(503, 'AI_NOT_CONFIGURED', AI_UNAVAILABLE_MESSAGE);

  const access = await accessFor(env.DB, user);
  // Plan Gratis: AI_TRIAL_QUESTIONS preguntas de bienvenida (modelo y salida económicos); Pro: completo.
  const isFree = !access.hasAccess;
  if (isFree && (await aiQuestionsUsed(env.DB, user.id)) >= AI_TRIAL_QUESTIONS) {
    throw forbidden('AI_TRIAL_USED', 'Ya usaste tus preguntas de bienvenida al asistente de IA. Pásate a Pro para seguir preguntando.');
  }
  const freeBudget = isFree ? freeBudgetMicro(env.AI_FREE_DAILY_USD) : 0;
  if (isFree && freeBudget === 0) {
    throw new ApiError(429, 'AI_FREE_CAPACITY', 'Las preguntas gratuitas no están disponibles en este momento. Pásate a Pro para usar el asistente de IA.');
  }
  await enforceRateLimit(env.DB, `ai:${user.id}`, 30, 600);
  if (isFree) await enforceRateLimit(env.DB, `ai-free-ip:${clientIp(c.req.raw)}`, FREE_AI_PER_IP_PER_DAY, 86_400);

  const model = modelFor(env, provider, isFree);
  const maxTokens = isFree
    ? kind === 'configure' ? Math.max(freeMaxOutputTokens(provider), FREE_CONFIGURE_MAX_OUTPUT_TOKENS) : freeMaxOutputTokens(provider)
    : MAX_OUTPUT_TOKENS[provider];
  return { user, kind, isFree, freeBudget, provider, model, maxTokens, t0 };
}

export interface Reservation {
  id: number;
  estInputTokens: number;
}

/**
 * Reserva del costo máximo posible ANTES de llamar al proveedor (sin carreras entre peticiones): plan Gratis con cota
 * superior en bytes y tope por pregunta; plan de pago contra el presupuesto diario del usuario.
 */
export async function reserve(c: Context<AppEnv>, adm: Admission, system: string, messages: ChatMessage[]): Promise<Reservation> {
  const { user, isFree, provider, model, maxTokens } = adm;
  const db = c.env.DB;
  const estInputTokens = tokensFromChars(system.length + messages.reduce((n, m) => n + m.content.length, 0));
  // Gratis: cota superior real (tokens ≤ bytes UTF-8, al precio de entrada más caro), así el tope
  // global no se puede rebasar. Pro: estimación por caracteres (el presupuesto es por usuario).
  // + margen por el formato de la API (roles, envoltorio del system prompt): 512 + 32 por mensaje.
  const reserveMicro = isFree
    ? maxCostMicroUsd(model, utf8Bytes(system) + messages.reduce((n, m) => n + utf8Bytes(m.content) + 32, 512), maxTokens)
    : costMicroUsd(model, { inputTokens: estInputTokens, outputTokens: maxTokens });
  if (isFree && reserveMicro > FREE_MAX_RESERVE_MICRO) {
    throw badRequest('AI_QUESTION_TOO_LONG', 'La pregunta o el contexto son demasiado largos para el plan Gratis. Acórtala o pásate a Pro.');
  }
  let id: number | null;
  if (isFree) {
    id = await reserveFreeTrial(db, user.id, provider, model, reserveMicro, adm.freeBudget);
    if (id === null) {
      if ((await aiQuestionsUsed(db, user.id)) >= AI_TRIAL_QUESTIONS) {
        throw forbidden('AI_TRIAL_USED', 'Ya usaste tus preguntas de bienvenida al asistente de IA. Pásate a Pro para seguir preguntando.');
      }
      const busy = await db
        .prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND pending = 1 AND created_at >= ?')
        .bind(user.id, new Date(Date.now() - PENDING_TTL_MS).toISOString())
        .first<{ n: number }>();
      if ((busy?.n ?? 0) > 0) throw new ApiError(429, 'AI_BUSY', 'Ya tienes una respuesta en curso; espera a que termine.');
      throw new ApiError(429, 'AI_FREE_CAPACITY', 'Las preguntas gratuitas de hoy se agotaron para todos. Vuelve mañana o pásate a Pro.');
    }
  } else {
    const budget = budgetMicro(c.env.AI_DAILY_BUDGET_USD);
    id = await reserveBudget(db, user.id, provider, model, reserveMicro, budget);
    if (id === null) {
      const spent = await spentTodayMicro(db, user.id);
      if (spent + reserveMicro > budget) {
        throw new ApiError(429, 'AI_BUDGET_EXCEEDED', 'Alcanzaste el límite diario del asistente. Se renueva a las 00:00 UTC.');
      }
      throw new ApiError(429, 'AI_BUSY', 'Ya tienes respuestas en curso; espera a que terminen.');
    }
  }
  return { id, estInputTokens };
}

// ---------------------------------------------------------------------------
// Ejecución en streaming (SSE)
// ---------------------------------------------------------------------------
export interface AiIo {
  /** Escribe un evento SSE. Nunca lanza (un cliente que se fue no debe romper la conciliación del coste). */
  send(obj: unknown): Promise<void>;
  /**
   * Llama al modelo UNA vez con el prompt de sistema y los mensajes de la reserva. Emite el progreso real del paso
   * `model`: `start` al enviar la petición y `ok` al primer fragmento, con la latencia medida.
   */
  callModel(onText: (t: string) => void): Promise<void>;
}

export interface StreamOutcome {
  /** false → la respuesta no fue utilizable: no consume una pregunta de bienvenida del plan Gratis. */
  usable?: boolean;
}

/** Código de error cuando el modelo respondió algo que no se pudo interpretar (no consume pregunta gratis). */
export const AI_BAD_FORMAT = 'AI_BAD_FORMAT';
/** El modelo terminó sin escribir texto (p. ej. gastó el límite razonando). No consume pregunta gratis. */
export const AI_EMPTY_RESPONSE = 'AI_EMPTY_RESPONSE';

export function emptyResponseMessage(isFree: boolean, stopReason?: string): string {
  const why = stopReason === 'length' ? 'agotó su límite de respuesta sin llegar a escribirla' : 'no generó ninguna respuesta';
  return `El asistente ${why}. Inténtalo de nuevo, o haz una pregunta más concreta${isFree ? '; esta pregunta no se ha descontado de tus preguntas de bienvenida' : ''}.`;
}

/**
 * Abre la respuesta SSE. `pre` son los eventos de los pasos ya ejecutados antes de abrir el stream (con su duración
 * medida). `work` recibe el canal y debe llamar a `io.callModel`. Al terminar concilia el coste y envía `done`.
 */
export function streamAiResponse(
  c: Context<AppEnv>,
  adm: Admission,
  rsv: Reservation,
  system: string,
  messages: ChatMessage[],
  pre: unknown[],
  work: (io: AiIo) => Promise<StreamOutcome | void>,
): Response {
  const env = c.env;
  const { user, isFree, provider, model, maxTokens } = adm;
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const send = (obj: unknown) => writer.write(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)).catch(() => undefined);

  const finalize = (u: { provider: string; model: string; inputTokens: number; outputTokens: number; cacheRead: number; cacheWrite: number; cost: number }) =>
    env.DB.prepare(
      `UPDATE ai_usage SET provider = ?, model = ?, input_tokens = ?, output_tokens = ?, cache_read_tokens = ?,
              cache_write_tokens = ?, cost_micro_usd = ?, pending = 0 WHERE id = ?`,
    )
      .bind(u.provider, u.model, u.inputTokens, u.outputTokens, u.cacheRead, u.cacheWrite, u.cost, rsv.id)
      .run();

  const run = (async () => {
    let outChars = 0;
    let finalized = false;
    let result: ProviderResult | null = null;
    let refundQuestion = false;
    // Al primer texto entregado la pregunta queda consumida aunque el isolate muera antes de
    // conciliar (output_tokens > 0 es lo que cuenta en AI_QUESTIONS_USED_SQL; auditoría 2026-10-18).
    let delivered: Promise<unknown> | null = null;
    try {
      for (const e of pre) await send(e);

      const io: AiIo = {
        send,
        callModel: async (onText) => {
          const tModel = now();
          await send(progressEvent('model', 'start'));
          let first = true;
          try {
            result = await streamChat(
              env,
              provider,
              messages,
              (t) => {
                outChars += t.length;
                if (first) {
                  first = false;
                  void send(progressEvent('model', 'ok', { ms: msSince(tModel) }));
                }
                delivered ??= env.DB.prepare('UPDATE ai_usage SET output_tokens = MAX(output_tokens, 1) WHERE id = ?')
                  .bind(rsv.id)
                  .run()
                  .catch((err) => console.error('[ai] delivered mark failed', err));
                onText(t);
              },
              { model, maxTokens, system, allowFallback: !isFree },
            );
          } catch (e) {
            if (first) await send(progressEvent('model', 'fail', { ms: msSince(tModel) }));
            throw e;
          }
          await delivered;
          if (first) {
            await send(progressEvent('model', 'fail', { detail: 'sin respuesta', ms: msSince(tModel) }));
            // El chat no tiene otra forma de enterarse: sin este error el cliente recibía `done` sin una sola palabra
            // (burbuja vacía con el indicador de carga para siempre; staging, 2026-10-21). /configure ya lo trata
            // (AI_BAD_FORMAT) porque necesita propuestas.
            if (adm.kind === 'chat') {
              const debug = env.AI_DEBUG === '1' && result?.diag ? ` [diagnóstico de staging: ${result.diag}]` : '';
              throw new ApiError(502, AI_EMPTY_RESPONSE, emptyResponseMessage(isFree, result?.stopReason) + debug);
            }
          }
        },
      };

      const outcome = (await work(io)) || {};
      if (!result) throw new Error('el flujo no llamó al modelo');
      const r: ProviderResult = result;
      // Si el proveedor no informa la salida, se usa la estimación por lo entregado.
      r.usage.outputTokens = Math.max(r.usage.outputTokens, outChars > 0 ? tokensFromChars(outChars) : 0);
      const cost = costMicroUsd(r.model, r.usage);
      await finalize({
        provider: r.provider,
        model: r.model,
        inputTokens: r.usage.inputTokens,
        // Plan Gratis: una respuesta sin texto visible (o inutilizable) no gasta una pregunta de bienvenida (el coste
        // sí se registra y cuenta para el tope global). AI_QUESTIONS_USED_SQL cuenta filas con output_tokens > 0.
        outputTokens: isFree && (outChars === 0 || outcome.usable === false) ? 0 : r.usage.outputTokens,
        cacheRead: r.usage.cacheReadTokens ?? 0,
        cacheWrite: r.usage.cacheWriteTokens ?? 0,
        cost,
      });
      finalized = true;
      const trialRemaining = isFree ? Math.max(0, AI_TRIAL_QUESTIONS - (await aiQuestionsUsed(env.DB, user.id))) : undefined;
      await send({
        type: 'done',
        ms: msSince(adm.t0),
        stop_reason: r.stopReason,
        cost_usd: cost / 1_000_000,
        ...(isFree ? { trial_remaining: trialRemaining } : {}),
      });
    } catch (e) {
      console.error('[ai] stream failed', e);
      const known = e instanceof ApiError;
      if (known && (e.code === AI_BAD_FORMAT || e.code === AI_EMPTY_RESPONSE)) refundQuestion = true;
      await send({
        type: 'error',
        code: known ? e.code : 'AI_PROVIDER_ERROR',
        message: known ? e.message : 'El asistente no pudo completar la solicitud. Inténtalo de nuevo.',
      });
    } finally {
      if (!finalized) {
        // Corte a mitad o error: se cobra lo consumido (uso real si el modelo llegó a terminar; si no, entrada
        // estimada + salida ya entregada).
        const r = result as ProviderResult | null;
        const consumed = r?.usage ?? (outChars > 0 ? { inputTokens: rsv.estInputTokens, outputTokens: tokensFromChars(outChars) } : { inputTokens: 0, outputTokens: 0 });
        await finalize({
          provider: r?.provider ?? provider,
          model: r?.model ?? model,
          inputTokens: consumed.inputTokens,
          outputTokens: isFree && refundQuestion ? 0 : consumed.outputTokens,
          cacheRead: r?.usage.cacheReadTokens ?? 0,
          cacheWrite: r?.usage.cacheWriteTokens ?? 0,
          cost: costMicroUsd(r?.model ?? model, consumed),
        }).catch((err) => console.error('[ai] finalize failed', err));
      }
      await writer.close().catch(() => {});
    }
  })();
  c.executionCtx.waitUntil(run);

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}

/** Parámetros de entrada contados en un valor JSON (números, textos y booleanos de cualquier profundidad). */
export function countLeafValues(v: unknown, depth = 0): number {
  if (v === null || v === undefined || depth > 10) return 0;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return 1;
  if (Array.isArray(v)) return v.reduce<number>((n, x) => n + countLeafValues(x, depth + 1), 0);
  if (typeof v === 'object') return Object.values(v as Record<string, unknown>).reduce<number>((n, x) => n + countLeafValues(x, depth + 1), 0);
  return 0;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
