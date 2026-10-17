import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireUser } from '../lib/session';
import { accessFor, AI_QUESTIONS_USED_SQL, AI_TRIAL_QUESTIONS, planFor } from '../lib/entitlements';
import { badRequest, forbidden, isRecord, readJson, ApiError } from '../lib/http';
import { enforceRateLimit } from '../lib/rateLimit';
import {
  availableProviders,
  FREE_MAX_OUTPUT_TOKENS,
  FREE_MODELS,
  MAX_OUTPUT_TOKENS,
  MODELS,
  streamChat,
  type ChatMessage,
  type ProviderId,
} from '../ai/providers';
import { costMicroUsd } from '../ai/pricing';
import { projectContextBlock, SYSTEM_PROMPT } from '../ai/systemPrompt';
import { knowledgeBlock, searchKnowledge } from '../ai/knowledge';

const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 120_000;
const MAX_CONTEXT_CHARS = 40_000;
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

/** Valida y normaliza la conversación del cliente. */
export function parseConversation(body: unknown): { provider?: ProviderId; messages: ChatMessage[]; context: unknown } {
  if (!isRecord(body)) throw badRequest('VALIDATION', 'Cuerpo inválido');
  const raw = body.messages;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MESSAGES) {
    throw badRequest('VALIDATION', `La conversación debe tener entre 1 y ${MAX_MESSAGES} mensajes`);
  }
  let total = 0;
  const messages: ChatMessage[] = raw.map((m) => {
    if (!isRecord(m) || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) {
      throw badRequest('VALIDATION', 'Mensaje inválido');
    }
    total += m.content.length;
    return { role: m.role, content: m.content };
  });
  if (total > MAX_TOTAL_CHARS) throw badRequest('CONVERSATION_TOO_LONG', 'La conversación es demasiado larga; inicia una nueva');
  if (messages[0].role !== 'user' || messages[messages.length - 1].role !== 'user') {
    throw badRequest('VALIDATION', 'La conversación debe empezar y terminar con un mensaje del usuario');
  }
  const provider = body.provider as ProviderId | undefined;
  if (provider !== undefined && !['anthropic', 'openai', 'meta'].includes(provider)) {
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
      providers: providers.map((p) => ({ id: p, model: MODELS[p] })),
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
    await enforceRateLimit(c.env.DB, `ai:${user.id}`, 30, 600);

    const { provider: requested, messages, context } = parseConversation(await readJson(c, 300_000));
    const ctxBlock = projectContextBlock(context);
    if (ctxBlock && ctxBlock.length > MAX_CONTEXT_CHARS) {
      throw badRequest('CONTEXT_TOO_LARGE', 'El contexto del proyecto es demasiado grande');
    }
    const providers = availableProviders(c.env);
    const provider = requested ?? ((c.env.AI_DEFAULT_PROVIDER as ProviderId) || 'anthropic');
    if (!providers.includes(provider)) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Ese proveedor de IA no está disponible');


    // Recuperación de conocimiento con la pregunta actual (y la anterior, para seguimientos cortos).
    const userTurns = messages.filter((m) => m.role === 'user');
    const query = userTurns.slice(-2).map((m) => m.content).join('\n');
    const hits = searchKnowledge(query, 5);
    const kBlock = knowledgeBlock(hits);

    // Contexto y conocimiento se anteponen al último mensaje del usuario (no al system prompt → cache estable).
    const prefix = [ctxBlock, kBlock].filter(Boolean).join('\n\n');
    if (prefix) {
      const last = messages[messages.length - 1];
      messages[messages.length - 1] = { role: 'user', content: `${prefix}\n\n${last.content}` };
    }

    // Reserva del costo máximo posible antes de llamar al proveedor (sin carreras entre peticiones).
    const model = isFree ? FREE_MODELS[provider] : MODELS[provider];
    const maxTokens = isFree ? FREE_MAX_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS[provider];
    const inputChars = SYSTEM_PROMPT.length + messages.reduce((n, m) => n + m.content.length, 0);
    const estInputTokens = tokensFromChars(inputChars);
    const reserveMicro = costMicroUsd(model, { inputTokens: estInputTokens, outputTokens: maxTokens });
    let reservationId: number | null;
    if (isFree) {
      reservationId = await reserveFreeTrial(c.env.DB, user.id, provider, model, reserveMicro, budgetMicro(c.env.AI_FREE_DAILY_USD, 5));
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
            void send({ type: 'delta', text: t });
          },
          { model, maxTokens },
        );
        const cost = costMicroUsd(result.model, result.usage);
        await finalize({
          provider: result.provider,
          model: result.model,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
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
