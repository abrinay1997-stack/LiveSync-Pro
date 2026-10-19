import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireUser } from '../lib/session';
import { accessFor, AI_QUESTIONS_USED_SQL, AI_TRIAL_QUESTIONS, planFor } from '../lib/entitlements';
import { badRequest, forbidden, isRecord, readJson, ApiError } from '../lib/http';
import { clientIp, enforceRateLimit } from '../lib/rateLimit';
import {
  availableProviders,
  FREE_MAX_OUTPUT_TOKENS,
  MAX_OUTPUT_TOKENS,
  modelFor,
  sharesDataForTraining,
  streamChat,
  type ChatMessage,
  type ProviderId,
} from '../ai/providers';
import { costMicroUsd, maxCostMicroUsd } from '../ai/pricing';
import { projectContextBlock, SYSTEM_PROMPT } from '../ai/systemPrompt';
import { knowledgeBlock, searchKnowledge } from '../ai/knowledge';

const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 120_000;
const MAX_CONTEXT_CHARS = 40_000;
/**
 * Plan Gratis (auditoría 2026-10-18, MEDIO 1): conversaciones cortas, reserva con cota superior real
 * (bytes UTF-8) y tope por pregunta, para que unas pocas cuentas no agoten el cupo de todos.
 */
const FREE_LIMITS = { maxMessages: 8, maxTotalChars: 12_000, maxContextChars: 12_000, knowledgeCharsPerDoc: 1_000 };
const FREE_MAX_RESERVE_MICRO = 100_000; // 0.10 USD por pregunta como máximo
const FREE_AI_PER_IP_PER_DAY = 10;
/** Peticiones de IA simultáneas por usuario (las reservas pendientes de más de 5 min se ignoran). */
const MAX_CONCURRENT = 2;
const PENDING_TTL_MS = 5 * 60_000;
/** Estimación conservadora de tokens a partir de caracteres (~3 caracteres/token en español). */
const tokensFromChars = (chars: number) => Math.ceil(chars / 3);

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

async function aiQuestionsUsed(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare(AI_QUESTIONS_USED_SQL)
    .bind(userId, new Date(Date.now() - PENDING_TTL_MS).toISOString())
    .first<{ n: number }>();
  return row?.n ?? 0;
}

function todayStartIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

async function spentTodayMicro(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(cost_micro_usd), 0) AS s FROM ai_usage WHERE user_id = ? AND created_at >= ?')
    .bind(userId, todayStartIso())
    .first<{ s: number }>();
  return row?.s ?? 0;
}

function budgetMicro(envBudget: string | undefined, fallbackUsd = 0.5): number {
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

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

/** Valida y normaliza la conversación del cliente. */
export function parseConversation(
  body: unknown,
  limits: { maxMessages: number; maxTotalChars: number } = { maxMessages: MAX_MESSAGES, maxTotalChars: MAX_TOTAL_CHARS },
): { provider?: ProviderId; messages: ChatMessage[]; context: unknown } {
  if (!isRecord(body)) throw badRequest('VALIDATION', 'Cuerpo inválido');
  const raw = body.messages;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > limits.maxMessages) {
    throw badRequest('VALIDATION', `La conversación debe tener entre 1 y ${limits.maxMessages} mensajes`);
  }
  let total = 0;
  const messages: ChatMessage[] = raw.map((m) => {
    if (!isRecord(m) || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) {
      throw badRequest('VALIDATION', 'Mensaje inválido');
    }
    total += m.content.length;
    return { role: m.role, content: m.content };
  });
  if (total > limits.maxTotalChars) throw badRequest('CONVERSATION_TOO_LONG', 'La conversación es demasiado larga; inicia una nueva');
  if (messages[0].role !== 'user' || messages[messages.length - 1].role !== 'user') {
    throw badRequest('VALIDATION', 'La conversación debe empezar y terminar con un mensaje del usuario');
  }
  const provider = body.provider as ProviderId | undefined;
  if (provider !== undefined && !['anthropic', 'openai', 'meta', 'muse'].includes(provider)) {
    throw badRequest('VALIDATION', 'Proveedor inválido');
  }
  return { provider, messages, context: body.context };
}

export const aiRoutes = new Hono<AppEnv>()
  .get('/status', async (c) => {
    const user = requireUser(c);
    const access = await accessFor(c.env.DB, user);
    const spent = await spentTodayMicro(c.env.DB, user.id);
    const providers = availableProviders(c.env);
    const used = access.hasAccess ? 0 : await aiQuestionsUsed(c.env.DB, user.id);
    return c.json({
      plan: planFor(access),
      ai: access.hasAccess ? 'full' : 'trial',
      trial_remaining: access.hasAccess ? 0 : Math.max(0, AI_TRIAL_QUESTIONS - used),
      providers: providers.map((p) => {
        const model = modelFor(c.env, p);
        return { id: p, model, trains_on_data: sharesDataForTraining(model) };
      }),
      default_provider: providers.includes((c.env.AI_DEFAULT_PROVIDER ?? 'anthropic') as ProviderId)
        ? c.env.AI_DEFAULT_PROVIDER ?? 'anthropic'
        : providers[0] ?? null,
      spent_today_usd: spent / 1_000_000,
      daily_budget_usd: budgetMicro(c.env.AI_DAILY_BUDGET_USD) / 1_000_000,
    });
  })

  /**
   * Chat en streaming (SSE). Eventos:
   *   data: {"type":"sources","items":[{n,title,source,url,citation}]}   (si hubo recuperación)
   *   data: {"type":"delta","text":"..."}
   *   data: {"type":"done","provider":"anthropic","model":"...","cost_usd":0.0123}
   *   data: {"type":"error","code":"...","message":"..."}
   */
  .post('/chat', async (c) => {
    const user = requireUser(c);
    const access = await accessFor(c.env.DB, user);
    // Plan Gratis: AI_TRIAL_QUESTIONS preguntas de bienvenida (modelo y salida económicos); Pro: completo.
    const isFree = !access.hasAccess;
    if (isFree && (await aiQuestionsUsed(c.env.DB, user.id)) >= AI_TRIAL_QUESTIONS) {
      throw forbidden('AI_TRIAL_USED', 'Ya usaste tus preguntas de bienvenida al Ingeniero IA. Pásate a Pro para seguir preguntando.');
    }
    const freeBudget = isFree ? freeBudgetMicro(c.env.AI_FREE_DAILY_USD) : 0;
    if (isFree && freeBudget === 0) {
      throw new ApiError(429, 'AI_FREE_CAPACITY', 'Las preguntas gratuitas no están disponibles en este momento. Pásate a Pro para usar el Ingeniero IA.');
    }
    await enforceRateLimit(c.env.DB, `ai:${user.id}`, 30, 600);
    if (isFree) await enforceRateLimit(c.env.DB, `ai-free-ip:${clientIp(c.req.raw)}`, FREE_AI_PER_IP_PER_DAY, 86_400);

    const { provider: requested, messages, context } = parseConversation(await readJson(c, 300_000), isFree ? FREE_LIMITS : undefined);
    const ctxBlock = projectContextBlock(context);
    if (ctxBlock && ctxBlock.length > (isFree ? FREE_LIMITS.maxContextChars : MAX_CONTEXT_CHARS)) {
      throw badRequest('CONTEXT_TOO_LARGE', 'El contexto del proyecto es demasiado grande');
    }
    const providers = availableProviders(c.env);
    const provider = requested ?? ((c.env.AI_DEFAULT_PROVIDER as ProviderId) || 'anthropic');
    if (!providers.includes(provider)) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Ese proveedor de IA no está disponible');


    // Recuperación de conocimiento con la pregunta actual (y la anterior, para seguimientos cortos).
    const userTurns = messages.filter((m) => m.role === 'user');
    const query = userTurns.slice(-2).map((m) => m.content).join('\n');
    const hits = searchKnowledge(query, 5);
    const kBlock = knowledgeBlock(hits, isFree ? FREE_LIMITS.knowledgeCharsPerDoc : undefined);

    // Contexto y conocimiento se anteponen al último mensaje del usuario (no al system prompt → cache estable).
    const prefix = [ctxBlock, kBlock].filter(Boolean).join('\n\n');
    if (prefix) {
      const last = messages[messages.length - 1];
      messages[messages.length - 1] = { role: 'user', content: `${prefix}\n\n${last.content}` };
    }

    // Reserva del costo máximo posible antes de llamar al proveedor (sin carreras entre peticiones).
    const model = modelFor(c.env, provider, isFree);
    const maxTokens = isFree ? FREE_MAX_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS[provider];
    const inputChars = SYSTEM_PROMPT.length + messages.reduce((n, m) => n + m.content.length, 0);
    const estInputTokens = tokensFromChars(inputChars);
    // Gratis: cota superior real (tokens ≤ bytes UTF-8, al precio de entrada más caro), así el tope
    // global no se puede rebasar. Pro: estimación por caracteres (el presupuesto es por usuario).
    // + margen por el formato de la API (roles, envoltorio del system prompt): 512 + 32 por mensaje.
    const reserveMicro = isFree
      ? maxCostMicroUsd(model, utf8Bytes(SYSTEM_PROMPT) + messages.reduce((n, m) => n + utf8Bytes(m.content) + 32, 512), maxTokens)
      : costMicroUsd(model, { inputTokens: estInputTokens, outputTokens: maxTokens });
    if (isFree && reserveMicro > FREE_MAX_RESERVE_MICRO) {
      throw badRequest('AI_QUESTION_TOO_LONG', 'La pregunta o el contexto son demasiado largos para el plan Gratis. Acórtala o pásate a Pro.');
    }
    let reservationId: number | null;
    if (isFree) {
      reservationId = await reserveFreeTrial(c.env.DB, user.id, provider, model, reserveMicro, freeBudget);
      if (reservationId === null) {
        if ((await aiQuestionsUsed(c.env.DB, user.id)) >= AI_TRIAL_QUESTIONS) {
          throw forbidden('AI_TRIAL_USED', 'Ya usaste tus preguntas de bienvenida al Ingeniero IA. Pásate a Pro para seguir preguntando.');
        }
        const busy = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND pending = 1 AND created_at >= ?')
          .bind(user.id, new Date(Date.now() - PENDING_TTL_MS).toISOString())
          .first<{ n: number }>();
        if ((busy?.n ?? 0) > 0) throw new ApiError(429, 'AI_BUSY', 'Ya tienes una respuesta en curso; espera a que termine.');
        throw new ApiError(429, 'AI_FREE_CAPACITY', 'Las preguntas gratuitas de hoy se agotaron para todos. Vuelve mañana o pásate a Pro.');
      }
    } else {
      const budget = budgetMicro(c.env.AI_DAILY_BUDGET_USD);
      reservationId = await reserveBudget(c.env.DB, user.id, provider, model, reserveMicro, budget);
      if (reservationId === null) {
        const spent = await spentTodayMicro(c.env.DB, user.id);
        if (spent + reserveMicro > budget) {
          throw new ApiError(429, 'AI_BUDGET_EXCEEDED', 'Alcanzaste el límite diario del asistente. Se renueva a las 00:00 UTC.');
        }
        throw new ApiError(429, 'AI_BUSY', 'Ya tienes respuestas en curso; espera a que terminen.');
      }
    }
    const finalize = (u: { provider: string; model: string; inputTokens: number; outputTokens: number; cacheRead: number; cacheWrite: number; cost: number }) =>
      c.env.DB.prepare(
        `UPDATE ai_usage SET provider = ?, model = ?, input_tokens = ?, output_tokens = ?, cache_read_tokens = ?,
                cache_write_tokens = ?, cost_micro_usd = ?, pending = 0 WHERE id = ?`,
      )
        .bind(u.provider, u.model, u.inputTokens, u.outputTokens, u.cacheRead, u.cacheWrite, u.cost, reservationId)
        .run();

    const encoder = new TextEncoder();
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    const send = (obj: unknown) => writer.write(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

    const run = (async () => {
      let outChars = 0;
      let finalized = false;
      // Al primer texto entregado la pregunta queda consumida aunque el isolate muera antes de
      // conciliar (output_tokens > 0 es lo que cuenta en AI_QUESTIONS_USED_SQL; auditoría 2026-10-18).
      let delivered: Promise<unknown> | null = null;
      try {
        if (hits.length) {
          await send({
            type: 'sources',
            items: hits.map((h, n) => ({
              n: n + 1,
              title: h.title,
              source: h.source,
              url: h.url,
              citation: h.citation,
              source_url: h.source_url ?? null,
            })),
          });
        }
        const result = await streamChat(
          c.env,
          provider,
          messages,
          (t) => {
            outChars += t.length;
            delivered ??= c.env.DB.prepare('UPDATE ai_usage SET output_tokens = MAX(output_tokens, 1) WHERE id = ?')
              .bind(reservationId)
              .run()
              .catch((err) => console.error('[ai] delivered mark failed', err));
            void send({ type: 'delta', text: t });
          },
          { model, maxTokens, allowFallback: !isFree },
        );
        await delivered;
        // Si el proveedor no informa la salida, se usa la estimación por lo entregado.
        result.usage.outputTokens = Math.max(result.usage.outputTokens, outChars > 0 ? tokensFromChars(outChars) : 0);
        const cost = costMicroUsd(result.model, result.usage);
        await finalize({
          provider: result.provider,
          model: result.model,
          inputTokens: result.usage.inputTokens,
          // Plan Gratis: una respuesta sin texto visible no gasta una pregunta de bienvenida (el coste sí se
          // registra y cuenta para el tope global). AI_QUESTIONS_USED_SQL cuenta filas con output_tokens > 0.
          outputTokens: isFree && outChars === 0 ? 0 : result.usage.outputTokens,
          cacheRead: result.usage.cacheReadTokens ?? 0,
          cacheWrite: result.usage.cacheWriteTokens ?? 0,
          cost,
        });
        finalized = true;
        const trialRemaining = isFree ? Math.max(0, AI_TRIAL_QUESTIONS - (await aiQuestionsUsed(c.env.DB, user.id))) : undefined;
        await send({
          type: 'done',
          provider: result.provider,
          model: result.model,
          stop_reason: result.stopReason,
          cost_usd: cost / 1_000_000,
          ...(isFree ? { trial_remaining: trialRemaining } : {}),
        });
      } catch (e) {
        console.error('[ai] stream failed', e);
        const code = e instanceof ApiError ? e.code : 'AI_PROVIDER_ERROR';
        const message = e instanceof ApiError ? e.message : 'El asistente no está disponible en este momento';
        await send({ type: 'error', code, message });
      } finally {
        if (!finalized) {
          // Corte a mitad o error: se cobra lo consumido (entrada estimada + salida ya entregada).
          const outputTokens = tokensFromChars(outChars);
          const consumed = outChars > 0 ? { inputTokens: estInputTokens, outputTokens } : { inputTokens: 0, outputTokens: 0 };
          await finalize({
            provider,
            model,
            inputTokens: consumed.inputTokens,
            outputTokens: consumed.outputTokens,
            cacheRead: 0,
            cacheWrite: 0,
            cost: costMicroUsd(model, consumed),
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
  });
