import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X, Send, Square, RotateCcw, AlertTriangle, Loader2 } from 'lucide-react';
import type { AppState, CalculationResult } from '../../types';
import { api, ApiError, streamAiChat, type AiStatus, type ChatSource, type ChatTurn } from '../../lib/api';
import { buildProjectContext } from './projectContext';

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
}

const PROVIDER_LABEL: Record<string, string> = {
  anthropic: 'Claude (Anthropic)',
  openai: 'OpenAI',
  meta: 'Llama (Meta)',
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

export const AssistantPanel: React.FC<AssistantPanelProps> = ({ projectName, state, result }) => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || status) return;
    api
      .aiStatus()
      .then((s) => {
        setStatus(s);
        setProvider(s.default_provider ?? s.providers[0]?.id ?? null);
        if (s.providers.length === 0) setNotice('El asistente aún no está configurado en el servidor.');
      })
      .catch((e) => setNotice(e instanceof ApiError ? e.message : 'No se pudo conectar con el asistente.'));
  }, [open, status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const ctx = useMemo(() => buildProjectContext(projectName, state, result), [projectName, state, result]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || busy || !provider) return;
    setNotice(null);
    const history: ChatTurn[] = [
      ...messages.filter((m) => !m.error).map(({ role, content: c }) => ({ role, content: c })),
      { role: 'user', content },
    ];
    setMessages((prev) => [...prev, { role: 'user', content }, { role: 'assistant', content: '' }]);
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamAiChat(
        { messages: history, provider, context: ctx.context },
        {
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
          },
        },
        controller.signal,
      );
    } catch (e) {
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
                <h2 className="text-sm font-bold text-white">Ingeniero de sistemas IA</h2>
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

          {status && status.providers.length > 1 && (
            <div className="px-4 py-2 border-b border-white/5 flex items-center gap-2 text-[11px] text-slate-400">
              <label htmlFor="ai-provider">Modelo:</label>
              <select
                id="ai-provider"
                value={provider ?? ''}
                onChange={(e) => setProvider(e.target.value)}
                disabled={busy}
                className="bg-slate-900 border border-white/10 rounded px-2 py-1 text-white"
              >
                {status.providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {PROVIDER_LABEL[p.id] ?? p.id}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 text-sm">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-slate-400 text-xs leading-relaxed">
                  Pregunta sobre tu diseño. El asistente recibe la configuración y los resultados de este proyecto y
                  responde con cálculos y referencias. Verifica siempre las decisiones de seguridad (rigging,
                  electricidad) con datos del fabricante y una persona competente.
                </p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    disabled={!provider || busy}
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
                  {m.content ? <RichText text={m.content} /> : <Loader2 size={16} className="animate-spin text-cyan-400" />}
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
                  {m.costUsd !== undefined && (
                    <div className="mt-2 text-[9px] text-slate-600 text-right">costo ≈ US$ {m.costUsd.toFixed(4)}</div>
                  )}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          {notice && (
            <div className="mx-4 mb-2 flex items-start gap-2 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {notice}
            </div>
          )}
          {ctx.summarized && (
            <p className="mx-4 mb-1 text-[10px] text-slate-600">Los resultados se envían resumidos por tamaño.</p>
          )}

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
                disabled={!input.trim() || !provider}
                className="p-3 rounded-xl bg-cyan-500 text-black hover:bg-cyan-400 disabled:opacity-40"
                aria-label="Enviar pregunta"
              >
                <Send size={16} />
              </button>
            )}
          </form>
          {status && (
            <p className="px-4 pb-2 text-[9px] text-slate-600">
              Uso de hoy: US$ {status.spent_today_usd.toFixed(3)} de {status.daily_budget_usd.toFixed(2)}
            </p>
          )}
        </aside>
      )}
    </>
  );
};
