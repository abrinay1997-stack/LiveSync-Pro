import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireUser } from '../lib/session';
import { accessFor, AI_TRIAL_QUESTIONS, planFor } from '../lib/entitlements';
import { badRequest, isRecord, readJson, ApiError } from '../lib/http';
import type { ChatMessage } from '../ai/providers';
import { projectContextBlock, SYSTEM_PROMPT } from '../ai/systemPrompt';
import { sanitizeChatContext, sanitizeConfig } from '../ai/configSanitize';
import { knowledgeBlock, searchKnowledge } from '../ai/knowledge';
import { getInventory, inventoryBlock, inventoryDetail, selectInventory } from '../ai/inventory';
import { configureSystemPrompt, configureUserMessage } from '../ai/configurePrompt';
import { ConfigureOutputParser, normalizeProposal, type ParsedItem } from '../ai/configureParser';
import {
  admit,
  AI_BAD_FORMAT,
  aiAvailability,
  aiQuestionsUsed,
  budgetMicro,
  countLeafValues,
  FREE_LIMITS,
  msSince,
  now,
  plural,
  reserve,
  spentTodayMicro,
  streamAiResponse,
  type Admission,
} from '../ai/gateway';
import { progressEvent } from '../../../shared/schema/progress';
import { getByPath, validateProposal } from '../../../shared/schema/validate';
import type { AppInventory, ConfigureIntent, RejectedProposal, ValidatedProposal } from '../../../shared/schema/types';

const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 120_000;
const MAX_CONTEXT_CHARS = 40_000;

/** Límites de /configure (config ≤ 40.000 caracteres y solicitud ≤ 2.000; el plan Gratis, más corto). */
const MAX_CONFIGURE_BODY_BYTES = 300_000;
const MAX_REQUEST_CHARS = 2_000;
const MAX_CONFIG_CHARS = 40_000;
const MAX_EXTRA_CHARS = 40_000; // results, issues y answers: cada uno

/** Valida y normaliza la conversación del cliente. Cualquier `provider` del cuerpo se ignora: el servidor decide. */
export function parseConversation(
  body: unknown,
  limits: { maxMessages: number; maxTotalChars: number } = { maxMessages: MAX_MESSAGES, maxTotalChars: MAX_TOTAL_CHARS },
): { messages: ChatMessage[]; context: unknown } {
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
  return { messages, context: body.context };
}

/** Fuentes citables que se envían al cliente (evento `sources`). */
function sourcesEvent(hits: ReturnType<typeof searchKnowledge>) {
  return {
    type: 'sources',
    items: hits.map((h, n) => ({
      n: n + 1,
      title: h.title,
      source: h.source,
      url: h.url,
      citation: h.citation,
      source_url: h.source_url ?? null,
    })),
  };
}

export const aiRoutes = new Hono<AppEnv>()
  .get('/status', async (c) => {
    const user = requireUser(c);
    const access = await accessFor(c.env.DB, user);
    const spent = await spentTodayMicro(c.env.DB, user.id);
    const used = access.hasAccess ? 0 : await aiQuestionsUsed(c.env.DB, user.id);
    const { available, sharesData } = aiAvailability(c.env, !access.hasAccess);
    return c.json({
      plan: planFor(access),
      ai: access.hasAccess ? 'full' : 'trial',
      trial_remaining: access.hasAccess ? 0 : Math.max(0, AI_TRIAL_QUESTIONS - used),
      available,
      shares_data: sharesData,
      spent_today_usd: spent / 1_000_000,
      daily_budget_usd: budgetMicro(c.env.AI_DAILY_BUDGET_USD) / 1_000_000,
    });
  })

  /**
   * Chat en streaming (SSE). Eventos (ninguno nombra proveedor ni modelo):
   *   data: {"type":"progress","step":"request|knowledge|inventory|context|model","status":…,"label":…,"detail"?,"ms"?}
   *   data: {"type":"sources","items":[{n,title,source,url,citation}]}   (si hubo recuperación)
   *   data: {"type":"delta","text":"..."}
   *   data: {"type":"done","ms":1234,"stop_reason":"…","cost_usd":0.0123,"trial_remaining"?}
   *   data: {"type":"error","code":"...","message":"..."}
   */
  .post('/chat', async (c) => {
    const user = requireUser(c);
    const adm = await admit(c, user, 'chat');
    const { isFree } = adm;

    const parsed = parseConversation(await readJson(c, 300_000), isFree ? FREE_LIMITS : undefined);
    const { messages } = parsed;
    // Solo las entradas del inventario salen hacia el modelo: sin nombre del cliente, notas ni texto libre (M1, 2026-10-21).
    const context = parsed.context == null ? null : sanitizeChatContext(parsed.context, getInventory());
    const ctxBlock = projectContextBlock(context);
    if (ctxBlock && ctxBlock.length > (isFree ? FREE_LIMITS.maxContextChars : MAX_CONTEXT_CHARS)) {
      throw badRequest('CONTEXT_TOO_LARGE', 'El contexto del proyecto es demasiado grande');
    }
    // Pasos ya ejecutados antes de abrir el stream; cada uno con su duración medida.
    const pre: unknown[] = [progressEvent('request', 'ok', { ms: msSince(adm.t0) })];

    // Recuperación con la pregunta actual (y la anterior, para seguimientos cortos).
    const userTurns = messages.filter((m) => m.role === 'user');
    const query = userTurns.slice(-2).map((m) => m.content).join('\n');
    let t = now();
    const hits = searchKnowledge(query, 5);
    const kBlock = knowledgeBlock(hits, isFree ? FREE_LIMITS.knowledgeCharsPerDoc : undefined);
    pre.push(progressEvent('knowledge', hits.length ? 'ok' : 'warn', { detail: plural(hits.length, 'fuente', 'fuentes'), ms: msSince(t) }));
    if (hits.length) pre.push(sourcesEvent(hits));

    // Inventario de la aplicación: parámetros y reglas pertinentes a la pregunta.
    t = now();
    const sel = selectInventory(getInventory(), query, isFree ? { maxParams: 4, maxRules: 1, maxModules: 1 } : { maxParams: 8, maxRules: 3, maxModules: 2 });
    const iBlock = inventoryBlock(sel);
    pre.push(progressEvent('inventory', sel.params.length ? 'ok' : 'warn', { detail: inventoryDetail(sel), ms: msSince(t) }));

    // Contexto del proyecto (solo si lo hay).
    if (ctxBlock) {
      t = now();
      const cfg = isRecord(context) && isRecord(context.configuracion) ? context.configuracion : context;
      const leaves = countLeafValues(cfg);
      pre.push(progressEvent('context', leaves > 0 ? 'ok' : 'warn', { detail: `${plural(leaves, 'parámetro leído', 'parámetros leídos')}`, ms: msSince(t) }));
    }

    // Contexto, conocimiento e inventario se anteponen al último mensaje del usuario (no al system prompt → caché estable).
    const prefix = [ctxBlock, kBlock, iBlock].filter(Boolean).join('\n\n');
    if (prefix) {
      const last = messages[messages.length - 1];
      messages[messages.length - 1] = { role: 'user', content: `${prefix}\n\n${last.content}` };
    }

    const rsv = await reserve(c, adm, SYSTEM_PROMPT, messages);
    return streamAiResponse(c, adm, rsv, SYSTEM_PROMPT, messages, pre, async (io) => {
      await io.callModel((text) => void io.send({ type: 'delta', text }));
    });
  })

  /**
   * Configuración asistida (SSE). Cuerpo: ConfigureRequest. La IA SOLO propone: cada propuesta se valida contra el
   * inventario y la configuración recibida (shared/schema/validate.ts) y el servidor nunca escribe en el proyecto.
   * Eventos: progress (request, knowledge, inventory, context, model, validate), sources, summary {text},
   * proposal {proposal: ValidatedProposal}, rejected {rejected: RejectedProposal}, question {text},
   * done {ms, stop_reason, cost_usd, trial_remaining?}, error {code, message}.
   */
  .post('/configure', async (c) => {
    const user = requireUser(c);
    const adm = await admit(c, user, 'configure');
    const req = parseConfigureRequest(await readJson(c, MAX_CONFIGURE_BODY_BYTES), adm);
    const inv = getInventory();

    const pre: unknown[] = [progressEvent('request', 'ok', { ms: msSince(adm.t0) })];

    // Documentación: solicitud, respuestas y avisos como consulta.
    const issuePaths = req.issues.flatMap((i) => (isRecord(i) && Array.isArray(i.paths) ? i.paths.filter((p): p is string => typeof p === 'string') : []));
    const issueText = req.issues.map((i) => (isRecord(i) && typeof i.message === 'string' ? i.message : '')).join(' ');
    const query = [req.request ?? '', answersText(req.answers), issueText, req.intent === 'review' ? 'revisión configuración' : ''].join('\n');
    let t = now();
    const hits = searchKnowledge(query, 5);
    const kBlock = knowledgeBlock(hits, adm.isFree ? FREE_LIMITS.knowledgeCharsPerDoc : undefined);
    pre.push(progressEvent('knowledge', hits.length ? 'ok' : 'warn', { detail: plural(hits.length, 'fuente', 'fuentes'), ms: msSince(t) }));
    if (hits.length) pre.push(sourcesEvent(hits));

    // Inventario: parámetros y reglas pertinentes (más los de los avisos recibidos).
    t = now();
    const sel = selectInventory(inv, query, {
      maxParams: adm.isFree ? 8 : 14,
      maxRules: adm.isFree ? 3 : 6,
      maxModules: adm.isFree ? 1 : 3,
      forcePaths: [...issuePaths, ...Object.keys(req.answers)],
    });
    pre.push(progressEvent('inventory', sel.params.length ? 'ok' : 'warn', { detail: inventoryDetail(sel), ms: msSince(t) }));

    // Configuración del proyecto recibida.
    t = now();
    const leaves = countLeafValues(req.config);
    pre.push(progressEvent('context', leaves > 0 ? 'ok' : 'warn', { detail: plural(leaves, 'parámetro leído', 'parámetros leídos'), ms: msSince(t) }));

    const system = configureSystemPrompt(inv);
    const messages: ChatMessage[] = [
      {
        role: 'user',
        content: configureUserMessage({
          intent: req.intent,
          request: req.request,
          answers: req.answers,
          config: req.config,
          results: req.results,
          issues: req.issues,
          knowledge: kBlock,
          inventory: inventoryBlock(sel),
        }),
      },
    ];
    const rsv = await reserve(c, adm, system, messages);

    return streamAiResponse(c, adm, rsv, system, messages, pre, async (io) => {
      const parser = new ConfigureOutputParser();
      const accepted = new Map<string, ValidatedProposal>(); // ruta → propuesta aceptada vigente
      let seq = 0;
      let total = 0; // propuestas evaluadas
      let valid = 0; // vigentes tras deduplicar
      let validateMs = 0;
      let validateStarted = false;
      let sawAny = false;

      const handle = async (items: ParsedItem[]) => {
        for (const item of items) {
          sawAny = true;
          if (item.kind === 'summary') {
            await io.send({ type: 'summary', text: item.text });
          } else if (item.kind === 'question') {
            await io.send({ type: 'question', text: item.text });
          } else {
            if (!validateStarted) {
              validateStarted = true;
              await io.send(progressEvent('validate', 'start'));
            }
            total++;
            const t1 = now();
            const norm = normalizeProposal(item.proposal, hits.length);
            let rejected: RejectedProposal | null = null;
            let ok: ValidatedProposal | null = null;
            if ('rejected' in norm) rejected = norm.rejected;
            else {
              const check = validateProposal(inv, req.config, norm.proposal);
              if ('rejected' in check) rejected = check.rejected;
              else ok = check.accepted;
            }
            validateMs += now() - t1;
            if (rejected) {
              await io.send({ type: 'rejected', rejected });
              continue;
            }
            const proposal = ok!;
            proposal.id = `p${++seq}`;
            if (JSON.stringify(getByPath(req.config, proposal.path)) === JSON.stringify(proposal.value)) {
              proposal.warnings = [...proposal.warnings, 'Coincide con el valor actual: no cambia nada'];
            }
            // "La última gana": la propuesta anterior sobre la misma ruta se retira como duplicada.
            const prev = accepted.get(proposal.path);
            if (prev) {
              valid--;
              await io.send({
                type: 'rejected',
                rejected: {
                  path: prev.path,
                  value: prev.value,
                  reason: 'duplicate',
                  message: 'Se descartó porque otra propuesta posterior cambia el mismo parámetro (prevalece la última)',
                  proposalId: prev.id,
                } satisfies RejectedProposal,
              });
            }
            accepted.set(proposal.path, proposal);
            valid++;
            await io.send({ type: 'proposal', proposal });
          }
        }
      };

      // La cola de eventos mantiene el orden: cada fragmento se procesa tras el anterior.
      let queue: Promise<void> = Promise.resolve();
      await io.callModel((text) => {
        const items = parser.feed(text);
        if (items.length) queue = queue.then(() => handle(items)).catch((e) => console.error('[ai] configure: error al procesar propuestas', e));
      });
      await queue;
      await handle(parser.finish());

      if (validateStarted) {
        const status = valid === total ? 'ok' : valid > 0 ? 'warn' : 'fail';
        await io.send(progressEvent('validate', status, { detail: `${valid} de ${plural(total, 'propuesta válida', 'propuestas válidas')}`, ms: Math.round(validateMs) }));
      }
      if (!sawAny) {
        throw new ApiError(502, AI_BAD_FORMAT, 'El asistente no devolvió propuestas utilizables. Inténtalo de nuevo o reformula la solicitud.');
      }
      return { usable: true };
    });
  });

// ---------------------------------------------------------------------------
// Entrada de /configure
// ---------------------------------------------------------------------------
interface ParsedConfigure {
  intent: ConfigureIntent;
  request?: string;
  answers: Record<string, unknown>;
  config: Record<string, unknown>;
  results?: Record<string, unknown>;
  issues: unknown[];
}

const jsonLen = (v: unknown) => {
  try {
    return JSON.stringify(v)?.length ?? 0;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
};

function answersText(answers: Record<string, unknown>): string {
  return Object.entries(answers)
    .map(([k, v]) => `${k} ${typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : ''}`)
    .join(' ');
}

export function parseConfigureRequest(body: unknown, adm: Pick<Admission, 'isFree'>, inv: AppInventory = getInventory()): ParsedConfigure {
  if (!isRecord(body)) throw badRequest('VALIDATION', 'Cuerpo inválido');
  if (body.intent !== 'prefill' && body.intent !== 'review') throw badRequest('VALIDATION', 'intent debe ser "prefill" o "review"');
  const limit = (n: number) => (adm.isFree ? Math.min(n, FREE_LIMITS.maxContextChars) : n);
  let request: string | undefined;
  if (body.request !== undefined) {
    if (typeof body.request !== 'string') throw badRequest('VALIDATION', 'La solicitud debe ser texto');
    if (body.request.length > MAX_REQUEST_CHARS) throw badRequest('REQUEST_TOO_LONG', `La solicitud no puede superar ${MAX_REQUEST_CHARS} caracteres`);
    request = body.request.trim() || undefined;
  }
  if (!isRecord(body.config)) throw badRequest('VALIDATION', 'Falta la configuración del proyecto (config)');
  // El historial de cambios es metadato del proyecto: nunca se envía al modelo.
  const { configHistory: _history, ...rawConfig } = body.config;
  if (jsonLen(rawConfig) > limit(MAX_CONFIG_CHARS)) throw badRequest('CONTEXT_TOO_LARGE', 'La configuración del proyecto es demasiado grande');
  // El servidor no se fía del cliente: solo las rutas del inventario llegan al modelo y al registro (M1, 2026-10-21).
  const config = sanitizeConfig(rawConfig, inv);
  const answers = body.answers === undefined ? {} : body.answers;
  if (!isRecord(answers)) throw badRequest('VALIDATION', 'answers debe ser un objeto');
  const results = body.results === undefined ? undefined : body.results;
  if (results !== undefined && !isRecord(results)) throw badRequest('VALIDATION', 'results debe ser un objeto');
  const issues = body.issues === undefined ? [] : body.issues;
  if (!Array.isArray(issues) || issues.length > 100) throw badRequest('VALIDATION', 'issues debe ser una lista de hasta 100 elementos');
  for (const [name, v] of [['answers', answers], ['results', results], ['issues', issues]] as const) {
    if (v !== undefined && jsonLen(v) > limit(MAX_EXTRA_CHARS)) throw badRequest('CONTEXT_TOO_LARGE', `${name} es demasiado grande`);
  }
  return { intent: body.intent, request, answers, config, results, issues };
}

