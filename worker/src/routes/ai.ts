import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireUser } from '../lib/session';
import { accessFor } from '../lib/entitlements';
import { badRequest, forbidden, isRecord, readJson, ApiError } from '../lib/http';
import { enforceRateLimit } from '../lib/rateLimit';
import { availableProviders, MODELS, streamChat, type ChatMessage, type ProviderId } from '../ai/providers';
import { costMicroUsd } from '../ai/pricing';
import { projectContextBlock } from '../ai/systemPrompt';
import { knowledgeBlock, searchKnowledge } from '../ai/knowledge';

const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 120_000;
const MAX_CONTEXT_CHARS = 40_000;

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

function budgetMicro(envBudget: string | undefined): number {
  const usd = Number(envBudget ?? '0.5');
  return Math.round((Number.isFinite(usd) && usd > 0 ? usd : 0.5) * 1_000_000);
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
    const spent = await spentTodayMicro(c.env.DB, user.id);
    const providers = availableProviders(c.env);
    return c.json({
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
    if (!access.hasAccess) throw forbidden('LICENSE_REQUIRED', 'El asistente de IA requiere una licencia activa');
    await enforceRateLimit(c.env.DB, `ai:${user.id}`, 30, 600);

    const { provider: requested, messages, context } = parseConversation(await readJson(c, 300_000));
    const ctxBlock = projectContextBlock(context);
    if (ctxBlock && ctxBlock.length > MAX_CONTEXT_CHARS) {
      throw badRequest('CONTEXT_TOO_LARGE', 'El contexto del proyecto es demasiado grande');
    }
    const providers = availableProviders(c.env);
    const provider = requested ?? ((c.env.AI_DEFAULT_PROVIDER as ProviderId) || 'anthropic');
    if (!providers.includes(provider)) throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Ese proveedor de IA no está disponible');

    const budget = budgetMicro(c.env.AI_DAILY_BUDGET_USD);
    if ((await spentTodayMicro(c.env.DB, user.id)) >= budget) {
      throw new ApiError(429, 'AI_BUDGET_EXCEEDED', 'Alcanzaste el límite diario del asistente. Se renueva a las 00:00 UTC.');
    }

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

    const encoder = new TextEncoder();
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    const send = (obj: unknown) => writer.write(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

    const run = (async () => {
      try {
        if (hits.length) {
          await send({
            type: 'sources',
            items: hits.map((h, n) => ({ n: n + 1, title: h.title, source: h.source, url: h.url, citation: h.citation })),
          });
        }
        const result = await streamChat(c.env, provider, messages, (t) => void send({ type: 'delta', text: t }));
        const cost = costMicroUsd(result.model, result.usage);
        await c.env.DB.prepare(
          `INSERT INTO ai_usage (user_id, provider, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micro_usd)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            user.id,
            result.provider,
            result.model,
            result.usage.inputTokens,
            result.usage.outputTokens,
            result.usage.cacheReadTokens ?? 0,
            result.usage.cacheWriteTokens ?? 0,
            cost,
          )
          .run();
        await send({ type: 'done', provider: result.provider, model: result.model, stop_reason: result.stopReason, cost_usd: cost / 1_000_000 });
      } catch (e) {
        console.error('[ai] stream failed', e);
        const code = e instanceof ApiError ? e.code : 'AI_PROVIDER_ERROR';
        const message = e instanceof ApiError ? e.message : 'El asistente no está disponible en este momento';
        await send({ type: 'error', code, message });
      } finally {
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
