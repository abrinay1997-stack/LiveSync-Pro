import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Send, Square, RotateCcw, AlertTriangle, Loader2, Lock, CreditCard, ListChecks } from 'lucide-react';
import type { AppState, CalculationResult, PlanFeatures } from '../../types';
import type { ProgressEvent } from '../../shared/schema/types';
import { api, ApiError, streamAiChat, type AiStatus, type ChatSource, type ChatTurn } from '../../lib/api';
import { buildProjectContext, FREE_CONTEXT_CHARS } from './projectContext';
import { loadRuleKit } from '../../lib/audit/ruleKit';
import { ProgressTimeline } from './ProgressTimeline';
import { useStripe } from '../../hooks/useStripe';
import { FREE_AI_TRIAL, aiTrialLabel, featuresFor, priceLabel, type UpgradeReason } from '../../lib/plan';

/** Solo enlaces https o las páginas internas de la plataforma: nunca javascript:, data:, etc. */
function safeHref(u: string | null | undefined): string | null {
  if (!u) return null;
  if (/^\/(manual|ciencia)\/#[\w%-]+$/.test(u)) return u;
  try {
    return new URL(u).protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

interface AssistantPanelProps {
  projectName?: string;
  state: AppState;
  result: CalculationResult | null;
  /** Funciones del plan. Sin ellas, IA completa (comportamiento anterior). */
  features?: PlanFeatures;
  /** Abre el paywall (comparación de planes). */
  onUpgrade?: (reason: UpgradeReason) => void;
  /** Tras cada respuesta: preguntas de bienvenida restantes según el servidor (si las envía). */
  onAnswered?: (trialRemaining?: number) => void;
  /** Sincroniza el contador con el servidor (estado de la IA o error AI_TRIAL_USED). */
  onTrialSync?: (remaining: number) => void;
  /**
   * Calcula el sistema si aún no hay resultados y los devuelve (el motor de la aplicación hace TODOS los cálculos; la IA solo
   * lee lo que calculó). Sin esta función, el asistente responde sin resultados.
   */
  onEnsureResult?: () => Promise<CalculationResult | null>;
  /** Abre el análisis guiado: la IA lee los hallazgos del motor y propone cambios de parámetros que el usuario aplica. */
  onAnalyze?: () => void;
}

/** Por qué el plan Gratis no puede preguntar ahora (docs/ESTRATEGIA_CRECIMIENTO.md §9-§10). */
type BlockReason = 'trial_used' | 'capacity' | 'license';

const BLOCK_COPY: Record<BlockReason, { title: string; body: string }> = {
  trial_used: {
    title: `Usaste tus ${FREE_AI_TRIAL} preguntas de bienvenida`,
    body: 'Las preguntas gratuitas son una sola vez por cuenta. El resto de la app sigue siendo gratis.',
  },
  capacity: {
    title: 'El cupo gratuito de hoy está completo',
    body: 'Las preguntas gratuitas de hoy se agotaron para todos los usuarios del plan Gratis. Las tuyas no se han gastado: vuelve mañana o pasa a Pro.',
  },
  license: {
    title: 'El Ingeniero IA está incluido en Pro',
    body: 'Tu cuenta no tiene preguntas de bienvenida disponibles en este momento.',
  },
};

const BLOCK_BY_CODE: Record<string, BlockReason> = {
  AI_TRIAL_USED: 'trial_used',
  AI_FREE_CAPACITY: 'capacity',
  LICENSE_REQUIRED: 'license',
};

const SUGGESTIONS = [
  'Revisa mi diseño y dime los 3 mayores riesgos, con números.',
  '¿Qué delay y ganancia deben llevar mis torres de delay? Muestra el cálculo.',
  'Explica la alineación entre subwoofers y el sistema principal en este proyecto.',
  '¿El rigging y la distribución eléctrica son seguros? ¿Qué debo verificar?',
];

interface UiMessage extends ChatTurn {
  costUsd?: number;
  error?: boolean;
  sources?: ChatSource[];
}

/** Renderiza **negritas** y `código` sin HTML crudo. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i} className="text-white">{p.slice(2, -2)}</strong>
        ) : p.startsWith('`') && p.endsWith('`') ? (
          <code key={i} className="px-1 rounded bg-black/40 text-cyan-300 font-mono text-[0.9em]">{p.slice(1, -1)}</code>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </>
  );
}

const EMPTY_ANSWER = 'El asistente no devolvió respuesta. Inténtalo de nuevo.';

export const AssistantPanel: React.FC<AssistantPanelProps> = ({ projectName, state, result, features, onUpgrade, onAnswered, onTrialSync, onEnsureResult, onAnalyze }) => {
  const plan = features ?? featuresFor({ has_access: true });
  const isTrial = plan.ai === 'trial';
  const remaining = Math.max(0, plan.ai_trial_remaining);
  const [blocked, setBlocked] = useState<BlockReason | null>(null);
  // Sin preguntas de bienvenida: bloque de upgrade en lugar del campo de texto.
  const block: BlockReason | null = blocked ?? (isTrial && remaining <= 0 ? 'trial_used' : null);
  const { createCheckout, loading: checkoutLoading, error: checkoutError } = useStripe();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Lo último que se envió se recortó por tamaño (se avisa bajo los mensajes). */
  const [ctxTrimmed, setCtxTrimmed] = useState(false);
  /** El motor está calculando porque aún no había resultados. */
  const [calculating, setCalculating] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || status) return;
    api
      .aiStatus()
      .then((s) => {
        setStatus(s);
        if (!s.available) setNotice('El asistente de IA no está disponible en este momento.');
        if (s.ai === 'trial' && typeof s.trial_remaining === 'number') onTrialSync?.(s.trial_remaining);
      })
      .catch((e) => setNotice(e instanceof ApiError ? e.message : 'No se pudo conectar con el asistente.'));
  }, [open, status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  /**
   * Contexto que viaja a la IA: la configuración y el RESUMEN del motor (métricas y hallazgos), no el resultado crudo. Las
   * reglas del inventario se cargan bajo demanda para sumar sus avisos a los del motor.
   */
  const buildCtx = async (r: CalculationResult | null) => {
    let extras: Parameters<typeof buildProjectContext>[4] = {};
    if (r) {
      try {
        const kit = await loadRuleKit();
        extras = { issues: kit.run(state), rules: kit.specs };
      } catch {
        /* sin las reglas se envían solo los hallazgos del motor */
      }
    }
    return buildProjectContext(projectName, state, r, isTrial ? FREE_CONTEXT_CHARS : undefined, extras);
  };

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || busy || !status?.available || block) return;
    setNotice(null);
    // Plan Gratis: cada pregunta de bienvenida viaja sola (el servidor limita la conversación a
    // 12.000 caracteres y las respuestas previas podrían superarlo); Pro envía el historial.
    const history: ChatTurn[] = isTrial
      ? [{ role: 'user', content }]
      : [...messages.filter((m) => !m.error).map(({ role, content: c }) => ({ role, content: c })), { role: 'user', content }];
    setMessages((prev) => [...prev, { role: 'user', content }, { role: 'assistant', content: '' }]);
    setInput('');
    setProgress([]);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      // Si el sistema aún no se calculó, lo calcula el motor de la aplicación (no la IA) antes de preguntar.
      let current = result;
      if (!current && onEnsureResult) {
        setCalculating(true);
        try {
          current = await onEnsureResult();
        } catch {
          current = null;
        } finally {
          setCalculating(false);
        }
        if (controller.signal.aborted) return;
      }
      const ctx = await buildCtx(current);
      setCtxTrimmed(ctx.summarized);
      await streamAiChat(
        { messages: history, context: ctx.context },
        {
          onProgress: (e) => setProgress((prev) => [...prev, e]),
          onSources: (items) =>
            setMessages((prev) => {
              const next = [...prev];
              next[next.length - 1] = { ...next[next.length - 1], sources: items };
              return next;
            }),
          onDelta: (t) =>
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              next[next.length - 1] = { ...last, content: last.content + t };
              return next;
            }),
          onDone: (info) => {
            setMessages((prev) => {
              const next = [...prev];
              next[next.length - 1] = { ...next[next.length - 1], costUsd: info.cost_usd };
              return next;
            });
            setStatus((s) => (s ? { ...s, spent_today_usd: s.spent_today_usd + info.cost_usd } : s));
            // Plan Gratis: el servidor envía las preguntas que quedan; si no, se resta una en local.
            onAnswered?.(typeof info.trial_remaining === 'number' ? info.trial_remaining : undefined);
          },
        },
        controller.signal,
      );
      // El flujo terminó sin lanzar y sin una sola palabra (p. ej. cortado por el camino): se muestra como error.
      if (!controller.signal.aborted) {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (!last || last.role !== 'assistant' || last.content) return prev;
          return [...prev.slice(0, -1), { role: 'assistant', content: EMPTY_ANSWER, error: true }];
        });
      }
    } catch (e) {
      const reason = e instanceof ApiError ? BLOCK_BY_CODE[e.code] : undefined;
      if (reason) {
        // Límite del plan: se retira la pregunta (vuelve al campo de texto) y se muestra el bloque de Pro.
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          return last && last.role === 'assistant' && !last.content ? prev.slice(0, -2) : prev;
        });
        setInput(content);
        setBlocked(reason);
        if (reason === 'trial_used') onTrialSync?.(0);
        return;
      }
      const msg = e instanceof ApiError ? e.message : 'El asistente no está disponible en este momento.';
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        next[next.length - 1] = last.content
          ? { ...last, content: `${last.content}\n\n[${msg}]` }
          : { role: 'assistant', content: msg, error: true };
        return next;
      });
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const stop = () => abortRef.current?.abort();
  const reset = () => {
    stop();
    setMessages([]);
    setNotice(null);
    // El cupo diario puede haberse liberado; las preguntas agotadas siguen bloqueadas (derivado del plan).
    if (blocked === 'capacity') setBlocked(null);
  };

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-14 right-4 z-[90] flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-bold text-sm shadow-lg shadow-cyan-500/20 hover:scale-105 transition-transform"
          aria-label="Abrir asistente de ingeniería con IA"
        >
          <Sparkles size={18} /> <span className="hidden sm:inline">Ingeniero IA</span>
          {isTrial && (
            <span className="ml-1 px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-bold" title={aiTrialLabel(remaining)}>
              {remaining > 0 ? `${remaining} gratis` : 'Pro'}
            </span>
          )}
        </button>
      )}

      {open && (
        <aside
          className="fixed inset-0 sm:inset-auto sm:right-4 sm:bottom-14 sm:top-20 sm:w-[440px] z-[95] flex flex-col bg-[#0b0d12] border border-white/10 sm:rounded-2xl shadow-2xl"
          aria-label="Asistente de ingeniería con IA"
        >
          <header className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-cyan-400" />
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  Ingeniero de sistemas IA
                  {isTrial && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full border text-[9px] font-bold uppercase tracking-wider ${
                        remaining > 0 ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300' : 'bg-white/5 border-white/10 text-slate-400'
                      }`}
                    >
                      {aiTrialLabel(remaining)}
                    </span>
                  )}
                </h2>
                <p className="text-[10px] text-slate-500">
                  {projectName ? `Proyecto: ${projectName}` : 'Sin proyecto'} · {result ? 'con resultados' : 'sin calcular'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={reset} className="p-2 text-slate-500 hover:text-white" title="Nueva conversación" aria-label="Nueva conversación">
                <RotateCcw size={16} />
              </button>
              <button onClick={() => setOpen(false)} className="p-2 text-slate-500 hover:text-white" title="Cerrar" aria-label="Cerrar asistente">
                <X size={18} />
              </button>
            </div>
          </header>

          {status?.shares_data && (
            <p className="px-4 py-1.5 border-b border-white/5 text-[10px] text-amber-400/90">
              Tus preguntas y el resumen del proyecto pueden usarse para mejorar el modelo del asistente (
              <a href="/privacidad/" className="underline">privacidad</a>). No incluyas información confidencial del cliente.
            </p>
          )}

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 text-sm">
            {messages.length === 0 && !block && (
              <div className="space-y-3">
                <p className="text-slate-400 text-xs leading-relaxed">
                  Pregunta sobre tu diseño. Los cálculos los hace la aplicación: el asistente lee los resultados y hallazgos
                  del motor (y los calcula por ti si aún no lo hiciste) y te sugiere qué parámetros cambiar, con el manual y
                  las referencias. Verifica siempre las decisiones de seguridad (rigging, electricidad) con datos del
                  fabricante y una persona competente.
                </p>
                {isTrial && (
                  <p className="text-[11px] text-cyan-300/80 leading-relaxed">
                    Plan Gratis: te quedan {aiTrialLabel(remaining)} de bienvenida (una sola vez por cuenta). Aprovéchalas con preguntas concretas sobre este proyecto.
                  </p>
                )}
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    disabled={!status?.available || busy}
                    className="w-full text-left text-xs px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 disabled:opacity-40"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div
                  className={
                    m.role === 'user'
                      ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-cyan-500/15 border border-cyan-500/20 px-3 py-2 text-slate-100 whitespace-pre-wrap'
                      : `max-w-[95%] rounded-2xl rounded-bl-sm px-3 py-2 whitespace-pre-wrap leading-relaxed ${
                          m.error ? 'bg-red-500/10 border border-red-500/20 text-red-300' : 'bg-white/5 border border-white/10 text-slate-300'
                        }`
                  }
                >
                  {m.content ? (
                    <RichText text={m.content} />
                  ) : busy && i === messages.length - 1 ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin text-cyan-400" />
                      {calculating && <span className="text-[11px] text-slate-500">Calculando el sistema con el motor…</span>}
                    </span>
                  ) : (
                    // Una respuesta que terminó sin texto nunca muestra el indicador de carga (parecía «pensar» para siempre).
                    <span>{EMPTY_ANSWER}</span>
                  )}
                  {m.sources && m.sources.length > 0 && m.content && (
                    <details className="mt-2 text-[10px] text-slate-500">
                      <summary className="cursor-pointer select-none">Fuentes consultadas ({m.sources.length})</summary>
                      <ol className="mt-1 space-y-0.5 list-none">
                        {m.sources.map((src) => (
                          <li key={src.n}>
                            [{src.n}]{' '}
                            {safeHref(src.url) ? (
                              <a href={safeHref(src.url)!} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">
                                {src.title}
                              </a>
                            ) : (
                              <span className="text-slate-400">{src.title}</span>
                            )}
                            {src.citation ? ` — ${src.citation}` : ''}
                            {safeHref(src.source_url) && (
                              <>
                                {' · '}
                                <a href={safeHref(src.source_url)!} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-cyan-400 hover:underline">
                                  fuente original
                                </a>
                              </>
                            )}
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {m.costUsd !== undefined && !isTrial && (
                    <div className="mt-2 text-[9px] text-slate-600 text-right">costo ≈ US$ {m.costUsd.toFixed(4)}</div>
                  )}
                </div>
              </div>
            ))}
            {busy && progress.length > 0 && <ProgressTimeline events={progress} busy={busy} className="px-1" />}
            <div ref={endRef} />
          </div>

          {notice && (
            <div className="mx-4 mb-2 flex items-start gap-2 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {notice}
            </div>
          )}
          {ctxTrimmed && (
            <p className="mx-4 mb-1 text-[10px] text-slate-600">Se envían los hallazgos más graves del motor (el resto se recortó por tamaño).</p>
          )}

          {block && (
            <div className="m-3 rounded-xl border border-cyan-500/25 bg-gradient-to-br from-cyan-500/10 to-purple-500/10 p-4" role="region" aria-label="Ingeniero IA en Pro">
              <div className="flex items-start gap-2 mb-2">
                <Lock size={16} className="text-cyan-300 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-white">{BLOCK_COPY[block].title}</h3>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{BLOCK_COPY[block].body}</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed mb-3">
                <strong className="text-white">Pro incluye el Ingeniero IA completo:</strong> responde con el contexto de tu proyecto,
                cita sus fuentes del manual y de la base científica y trabaja con un presupuesto diario de uso.
              </p>
              {checkoutError && <p className="text-[11px] text-red-400 mb-2" role="alert">{checkoutError.message}</p>}
              <button
                onClick={() => createCheckout('core', 'month')}
                disabled={checkoutLoading}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {checkoutLoading ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
                Desbloquear Pro · {priceLabel('core', 'month')}
              </button>
              {onUpgrade && (
                <button onClick={() => onUpgrade('ai')} className="w-full mt-2 text-[11px] text-slate-400 hover:text-white">
                  Comparar Gratis y Pro
                </button>
              )}
            </div>
          )}

          {!block && onAnalyze && status?.available && (
            <div className="px-3 pt-2">
              <button
                type="button"
                onClick={() => { setOpen(false); onAnalyze(); }}
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40"
              >
                <ListChecks size={14} /> Analizar mi diseño y proponer cambios
              </button>
              <p className="mt-1 text-center text-[10px] text-slate-600">
                Calcula con el motor, lee los hallazgos y te propone cambios en los parámetros que tú decides aplicar.
                {isTrial ? ' Usa 1 de tus preguntas de bienvenida.' : ''}
              </p>
            </div>
          )}
          {!block && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="p-3 border-t border-white/10 flex items-end gap-2"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={2}
              maxLength={8000}
              placeholder="Escribe tu pregunta…"
              aria-label="Pregunta para el asistente"
              className="flex-1 resize-none bg-slate-900/60 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-cyan-500/50"
            />
            {busy ? (
              <button type="button" onClick={stop} className="p-3 rounded-xl bg-red-500/20 text-red-300 hover:bg-red-500/30" aria-label="Detener respuesta">
                <Square size={16} />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() || !status?.available}
                className="p-3 rounded-xl bg-cyan-500 text-black hover:bg-cyan-400 disabled:opacity-40"
                aria-label="Enviar pregunta"
              >
                <Send size={16} />
              </button>
            )}
          </form>
          )}
          {status && !isTrial && (
            <p className="px-4 pb-2 text-[9px] text-slate-600">
              Uso de hoy: US$ {status.spent_today_usd.toFixed(3)} de {status.daily_budget_usd.toFixed(2)}
            </p>
          )}
        </aside>
      )}
    </>
  );
};
