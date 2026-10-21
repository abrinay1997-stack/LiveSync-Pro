import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Check, Loader2, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { AppState, CalculationResult } from '../../types';
import type {
  AppInventory,
  ProgressEvent,
  ProgressStepId,
  RejectedProposal,
  ValidatedProposal,
} from '../../shared/schema/types';
import { progressEvent } from '../../shared/schema/progress';
import { stripPrivate } from '../../shared/schema/privacy';
import { appliesNow, confirmChanges as safetyChanges, diffStates, getByPath, getParamSpec, setByPath, validateValue, type StateLike } from '../../shared/schema/validate';
import { activeQuestions, EVENT_PRESETS, hasAdvanced, newTower, type EventKind } from '../../lib/wizard/steps';
import type { WizardQuestion, WizardServices } from '../../lib/wizard/types';
import { buildChangeSet, undoChangeSet } from '../../lib/wizard/history';
import { RunRecorder, runRecordToJson } from '../../lib/wizard/runRecord';
import { sizeMainArray, type SizingResult } from '../../lib/wizard/sizing';
import { splayPresetText, type SplayPreset } from '../../lib/splayPresets';
import { runCoherenceChecks } from '../../lib/audit/checks';
import { collectFindings, engineSummary } from '../../lib/audit/findings';
import { buildEngineDigest } from '../../lib/audit/digest';
import { FieldControl } from './FieldControl';
import { isSelected, Suggestions, type ProposalState } from './Suggestions';
import { ReviewScreen, type ReviewData } from './ReviewScreen';
import { Heading, Shell } from './Shell';
import { Field, GhostButton, PrimaryButton, Segmented, inputCls, cx } from './ui';
import { ProgressTimeline } from '../ai/ProgressTimeline';

export interface ConfigWizardProps {
  projectId: string;
  projectName: string;
  /** Estado actual del proyecto (el asistente trabaja sobre un borrador y lo aplica al final). */
  state: AppState;
  services: WizardServices;
  /** Aplica el estado resultante (con el historial de cambios incluido) al proyecto. */
  onApply: (next: AppState) => void;
  onClose: () => void;
  /** Tras aplicar: ir a calcular el sistema. */
  onCalculate?: () => void;
  /**
   * 'analyze' = sin preguntas: calcula con el motor, lee sus hallazgos y pide a la IA propuestas de cambio de parámetros
   * (decisión del dueño: el motor calcula, la IA lee y sugiere). Se abre directamente en la pantalla de revisión.
   */
  entry?: 'analyze';
}

/** Solicitud con la que el análisis guiado pide propuestas a la IA (los datos son los hallazgos del motor, no esta frase). */
const ANALYZE_REQUEST =
  'Analiza mi diseño a partir de los resultados y hallazgos que calculó el motor de la aplicación. Propón los cambios de parámetros que resuelvan los hallazgos más graves (seguridad del rigging y eléctrica, margen y cobertura, inteligibilidad), sin recalcular nada.';

const DESCRIBE = 'describe';
const SUGGESTIONS = 'suggestions';
const GATE = 'gate';
const REVIEW = 'review';
const draftKey = (projectId: string) => `livesync_wizard_draft:${projectId}`;

interface StoredDraft {
  draft: AppState;
  step?: string;
  fineTune?: boolean;
}

function loadDraft(projectId: string): StoredDraft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(projectId));
    if (!raw) return null;
    const j = JSON.parse(raw);
    return j && typeof j.draft === 'object' && j.draft ? j : null;
  } catch {
    return null;
  }
}
function saveDraft(projectId: string, value: StoredDraft) {
  try {
    // El borrador no guarda metadatos del proyecto (nombre del cliente) ni texto libre: se recomponen desde `state` al restaurar.
    const draft = stripPrivate(value.draft as unknown as Record<string, unknown>) as unknown as AppState;
    sessionStorage.setItem(draftKey(projectId), JSON.stringify({ ...value, draft, at: Date.now() }));
  } catch {
    /* sin almacenamiento: el borrador sigue en memoria */
  }
}
function clearDraft(projectId: string) {
  try {
    sessionStorage.removeItem(draftKey(projectId));
  } catch {
    /* noop */
  }
}

/** Valida todos los parámetros visibles del borrador; devuelve los errores por ruta. */
export function validateDraft(inv: AppInventory, draft: StateLike): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const spec of inv.params) {
    if (spec.kind === 'object' || (spec.aiAccess === 'readonly' && spec.section === 'internal')) continue;
    if (!appliesNow(spec, draft)) continue;
    if (spec.path.includes('[]')) {
      const [root] = spec.path.split('[]');
      const arr = getByPath(draft, root.replace(/\.$/, ''));
      if (!Array.isArray(arr)) continue;
      arr.forEach((_, i) => {
        const path = spec.path.replace('[]', `[${i}]`);
        const v = getByPath(draft, path);
        if (v === undefined) return;
        const c = validateValue(spec, v, inv);
        if (c.ok === false) errors[path] = c.message;
      });
      continue;
    }
    const v = getByPath(draft, spec.path);
    if (v === undefined) continue; // los opcionales sin dato no se validan
    const c = validateValue(spec, v, inv);
    if (c.ok === false) errors[spec.path] = c.message;
  }
  return errors;
}

type Busy = null | 'ai' | 'engine' | 'sizing';

export const ConfigWizard: React.FC<ConfigWizardProps> = ({ projectId, projectName, state, services, onApply, onClose, onCalculate, entry }) => {
  const analyze = entry === 'analyze';
  const { inventory } = services;
  const initialRef = useRef<AppState>(state);
  const restored = useMemo(() => (analyze ? null : loadDraft(projectId)), [projectId, analyze]);
  const [draft, setDraft] = useState<AppState>(() => (restored ? ({ ...state, ...restored.draft } as AppState) : state));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [fineTune, setFineTune] = useState<boolean>(restored?.fineTune ?? false);
  const [fromAi, setFromAi] = useState<Set<string>>(new Set());
  const sourceByPath = useRef<Record<string, string>>({}); // ruta → id de propuesta de la IA aceptada

  // --- Progreso, registro e IA ---
  const rec = useRef(new RunRecorder({ mode: 'wizard', projectId, engineVersion: services.engineVersion, initialConfig: state as unknown as Record<string, unknown> }));
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [aiMode, setAiMode] = useState<null | 'prefill' | 'review'>(null);
  const [aiText, setAiText] = useState('');
  const [aiSummary, setAiSummary] = useState<string | undefined>();
  const [aiProposals, setAiProposals] = useState<ValidatedProposal[]>([]);
  const [aiRejected, setAiRejected] = useState<RejectedProposal[]>([]);
  const [aiQuestions, setAiQuestions] = useState<string[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [propState, setPropState] = useState<Record<string, ProposalState>>({});
  const [suggestionsDone, setSuggestionsDone] = useState(false);
  const [sizing, setSizing] = useState<SizingResult | null>(null);
  const [review, setReview] = useState<ReviewData | null>(null);
  const [safetyAck, setSafetyAck] = useState(false);
  const [applied, setApplied] = useState<null | { next: AppState; setId: string; count: number; runSaved: boolean | null }>(null);
  const [showErrors, setShowErrors] = useState(false);
  const savedRun = useRef(false);

  const aiAvailable = !!services.configure;
  const hasSuggestions = aiMode === 'prefill' && !suggestionsDone && (!!aiSummary || aiProposals.length > 0 || aiRejected.length > 0 || aiQuestions.length > 0) && busy !== 'ai';

  // --- Secuencia de pantallas (se adapta a lo respondido) ---
  const questions = useMemo(
    () => activeQuestions(draft, fineTune).filter((q) => q.widget || q.fields.some((f) => { const s = getParamSpec(inventory, f.path); return s ? appliesNow(s, draft as StateLike) : q.widget !== undefined; })),
    [draft, fineTune, inventory],
  );
  const firstAdvanced = questions.findIndex((q) => q.advanced);
  const coreQuestions = firstAdvanced === -1 ? questions : questions.slice(0, firstAdvanced);
  const advancedQuestions = firstAdvanced === -1 ? [] : questions.slice(firstAdvanced);
  const gateOffered = hasAdvanced(draft);

  const screens: string[] = useMemo(
    () => analyze ? [REVIEW] : [
      ...(aiAvailable ? [DESCRIBE] : []),
      ...(hasSuggestions || (aiMode === 'prefill' && busy === 'ai') ? [SUGGESTIONS] : []),
      ...coreQuestions.map((q) => q.id),
      ...(gateOffered ? [GATE] : []),
      ...advancedQuestions.map((q) => q.id),
      REVIEW,
    ],
    [analyze, aiAvailable, hasSuggestions, aiMode, busy, coreQuestions, gateOffered, advancedQuestions],
  );

  const [currentId, setCurrentId] = useState<string>(() => {
    if (analyze) return REVIEW;
    const wanted = restored?.step;
    if (wanted && wanted !== SUGGESTIONS) return wanted;
    return aiAvailable ? DESCRIBE : (activeQuestions(restored ? ({ ...state, ...restored.draft } as AppState) : state, false)[0]?.id ?? REVIEW);
  });
  // Si la pantalla actual deja de existir (la secuencia se adaptó), se vuelve a la más cercana anterior.
  useEffect(() => {
    if (!screens.includes(currentId)) setCurrentId(screens[0]);
  }, [screens, currentId]);

  useEffect(() => {
    if (!applied && !analyze) saveDraft(projectId, { draft, step: currentId, fineTune });
  }, [draft, currentId, fineTune, projectId, applied, analyze]);

  // El progreso mostrado es el de la operación en curso de ESTA pantalla: al cambiar de pantalla no queda el de otra.
  useEffect(() => {
    if (busy === null) setProgress([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const idx = Math.max(0, screens.indexOf(currentId));
  const percent = applied ? 100 : Math.round((idx / Math.max(1, screens.length - 1)) * 100);
  const question: WizardQuestion | null = questions.find((q) => q.id === currentId) ?? null;

  const emit = useCallback((e: ProgressEvent) => {
    setProgress((p) => [...p, e]);
    rec.current.progress(e);
  }, []);

  /** Ejecuta una operación real y emite su paso de progreso con la duración medida. */
  const track = useCallback(
    async <T,>(step: ProgressStepId, fn: () => Promise<T> | T, describe?: (r: T) => { status?: 'ok' | 'warn'; detail?: string }): Promise<T> => {
      emit(progressEvent(step, 'start'));
      const t0 = performance.now();
      try {
        const r = await fn();
        const d = describe?.(r) ?? {};
        emit(progressEvent(step, d.status ?? 'ok', { detail: d.detail, ms: Math.round(performance.now() - t0) }));
        return r;
      } catch (e) {
        if ((e as Error).name !== 'AbortError') emit(progressEvent(step, 'fail', { detail: (e as Error).message, ms: Math.round(performance.now() - t0) }));
        throw e;
      }
    },
    [emit],
  );

  const setValue = useCallback((path: string, value: unknown, aiProposalId?: string) => {
    setDraft((d) => {
      try {
        if (value === undefined) {
          // Campo opcional vaciado: se elimina la clave del proyecto.
          const tokens = path.split('.');
          if (tokens.length === 1) {
            const { [path]: _drop, ...rest } = d as unknown as Record<string, unknown>;
            return rest as unknown as AppState;
          }
        }
        return setByPath(d as StateLike, path, value) as AppState;
      } catch {
        return d;
      }
    });
    setFromAi((s) => {
      const n = new Set(s);
      if (aiProposalId) n.add(path);
      else n.delete(path);
      return n;
    });
    if (aiProposalId) sourceByPath.current[path] = aiProposalId;
    else delete sourceByPath.current[path];
  }, []);

  // Reglas deterministas sobre el borrador (si hay valores inválidos no se ejecutan: se corrigen primero).
  const errors = useMemo(() => validateDraft(inventory, draft as StateLike), [inventory, draft]);
  const issues = useMemo(() => {
    if (Object.keys(errors).length > 0) return [];
    try {
      return services.runRules(draft as StateLike);
    } catch {
      return [];
    }
  }, [errors, draft, services]);

  const questionErrors = (q: WizardQuestion) => q.fields.flatMap((f) => (f.path === 'towers' ? Object.keys(errors).filter((p) => p.startsWith('towers[')) : errors[f.path] ? [f.path] : []));

  const goTo = (id: string) => {
    setShowErrors(false);
    setCurrentId(id);
  };
  const goNext = () => goTo(screens[Math.min(screens.length - 1, idx + 1)]);
  const goBack = () => goTo(screens[Math.max(0, idx - 1)]);

  // --- IA ---
  const resetAi = () => {
    setAiSummary(undefined);
    setAiProposals([]);
    setAiRejected([]);
    setAiQuestions([]);
    setAiError(null);
    setPropState({});
  };

  const runAi = async (mode: 'prefill' | 'review', request: string, extra?: { results?: Record<string, unknown>; issues?: unknown[] }) => {
    if (!services.configure || busy) return;
    resetAi();
    setAiMode(mode);
    setSuggestionsDone(false);
    setProgress([]);
    setBusy('ai');
    const controller = new AbortController();
    abortRef.current = controller;
    if (mode === 'prefill') rec.current.setRequest(request);
    const proposals: ValidatedProposal[] = [];
    const rejected: RejectedProposal[] = [];
    const questionsOut: string[] = [];
    let ms = 0;
    let tokens: { in?: number; out?: number } = {};
    try {
      // Solo entradas del motor: sin historial, nombre del cliente ni texto libre (shared/schema/privacy.ts).
      const cfg = JSON.parse(JSON.stringify(stripPrivate(draftRef.current as unknown as Record<string, unknown>)));
      await services.configure(
        { intent: mode, request, config: cfg, ...(extra?.results ? { results: extra.results } : {}), ...(extra?.issues ? { issues: extra.issues as never } : {}) },
        {
          onProgress: (e) => emit(e),
          onSummary: (t) => setAiSummary(t),
          onProposal: (p) => {
            proposals.push(p);
            setAiProposals((a) => [...a, p]);
            // Pre-selección: lo que cambia algo y no afecta a seguridad (el usuario puede desmarcar; nada se aplica sin su OK).
            const changes = JSON.stringify(getByPath(draftRef.current as StateLike, p.path)) !== JSON.stringify(p.value);
            if (changes && !p.requiresConfirmation) setPropState((s) => ({ ...s, [p.id]: { decision: 'accepted' } }));
          },
          onRejected: (r) => {
            rejected.push(r);
            // «La última gana»: una propuesta posterior sustituye a la ya enviada con ese id.
            if (r.reason === 'duplicate' && r.proposalId) {
              setAiProposals((a) => a.filter((p) => p.id !== r.proposalId));
              setPropState((s) => { const { [r.proposalId!]: _x, ...rest } = s; return rest; });
            } else setAiRejected((a) => [...a, r]);
          },
          onQuestion: (q) => { questionsOut.push(q); setAiQuestions((a) => [...a, q]); },
          onDone: (info) => { ms = info.ms; tokens = { in: info.input_tokens, out: info.output_tokens }; },
        },
        controller.signal,
      );
      rec.current.aiResult({ ms, proposals, rejected, questions: questionsOut, inputTokens: tokens.in, outputTokens: tokens.out });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        const msg = (e as { message?: string }).message ?? 'El asistente no pudo completar el análisis.';
        const code = (e as { code?: string }).code ?? 'AI_ERROR';
        setAiError(msg);
        rec.current.aiResult({ ms, proposals, rejected, questions: questionsOut, error: { code, message: msg } });
      }
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  /** Pasa al borrador las propuestas elegidas (con la confirmación cuando la exigen). */
  const useSelected = (): number => {
    let n = 0;
    for (const p of aiProposals) {
      const st = propState[p.id];
      if (!st?.decision || st.decision === 'rejected') {
        if (st?.decision === 'rejected') rec.current.decision(p, 'rejected');
        continue;
      }
      if (p.requiresConfirmation && !st.confirmed) continue;
      const value = st.decision === 'adjusted' ? st.value : p.value;
      setValue(p.path, value, p.id);
      rec.current.decision(p, st.decision, st.decision === 'adjusted' ? value : undefined);
      n++;
    }
    setPropState({});
    setAiProposals((list) => list.filter((p) => !(propState[p.id]?.decision && propState[p.id]?.decision !== 'rejected' && (!p.requiresConfirmation || propState[p.id]?.confirmed))));
    setReview(null); // los resultados anteriores ya no corresponden al borrador
    return n;
  };
  const selectedCount = aiProposals.filter((p) => isSelected(propState[p.id]) && (!p.requiresConfirmation || propState[p.id]?.confirmed)).length;

  // --- Dimensionado con el motor ---
  const runSizing = async () => {
    if (busy) return;
    setProgress([]);
    setBusy('sizing');
    setSizing(null);
    try {
      emit(progressEvent('engine', 'start', { detail: 'dimensionado del arreglo principal' }));
      const t0 = performance.now();
      const result = await sizeMainArray(draftRef.current, services.simulate, {
        onRun: (done, n) => setProgress((p) => [...p.filter((x) => !(x.step === 'engine' && x.status === 'start')), progressEvent('engine', 'start', { detail: `ejecución ${done} (${n} cajas)` })]),
      });
      emit(progressEvent('engine', result.recommended === null ? 'fail' : 'ok', {
        detail: result.recommended === null ? `ni con ${result.evaluated[result.evaluated.length - 1]?.boxCount ?? '—'} cajas se alcanza el objetivo` : `${result.runs} ejecuciones del motor`,
        ms: Math.round(performance.now() - t0),
      }));
      setSizing(result);
    } catch {
      /* el error ya se emitió como paso fallido */
    } finally {
      setBusy(null);
    }
  };

  // --- Revisión con el motor ---
  const runReview = async (): Promise<ReviewData | null> => {
    if (busy) return null;
    setProgress([]);
    setBusy('engine');
    setReview(null);
    try {
      const cur = draftRef.current;
      const ruleIssues = await track('rules', () => services.runRules(cur as StateLike), (r) => ({ status: r.length ? 'warn' : 'ok', detail: `${r.length} incidencia(s) en ${services.rules.length} reglas` }));
      rec.current.rules(services.rules, ruleIssues);
      const t0 = performance.now();
      const before = await track('engine', () => services.simulate(initialRef.current), () => ({ detail: 'configuración actual' }));
      const after = await track('engine', () => services.simulate(cur), () => ({ detail: 'configuración propuesta' }));
      rec.current.engine({ ran: true, ms: Math.round(performance.now() - t0), summary: engineSummary(after), warnings: after.acousticAnalysis?.structuralWarnings ?? [] });
      const a0 = before.acousticAnalysis;
      const a1 = after.acousticAnalysis;
      await track('compare', () => true, () => {
        // `safetyMargin` es el % de la capacidad del rigging que se usa. Avisa si empeora Y TAMBIÉN si mejora: un uso que baja
        // por un supuesto más favorable (viento, capacidad, consumo) parece una mejora pero no lo es (auditoría 2026-10-21, M2).
        const u0 = before.logistics?.riggingAnalysis?.safetyMargin;
        const u1 = after.logistics?.riggingAnalysis?.safetyMargin;
        const moved = u0 !== undefined && u1 !== undefined && Math.abs(u1 - u0) > 0.5;
        const worse = a1.systemHeadroom < a0.systemHeadroom - 0.05 || (moved && u1 > u0);
        const rigging = moved ? ` · uso del rigging ${u0.toFixed(0)} → ${u1.toFixed(0)} %${u1 < u0 ? ' (baja: comprueba que es un cambio real y no un supuesto más favorable)' : ''}` : '';
        return { status: worse || (moved && u1 < u0) ? 'warn' : 'ok', detail: `margen ${a0.systemHeadroom.toFixed(1)} → ${a1.systemHeadroom.toFixed(1)} dB${rigging}` };
      });
      const changedPaths = diffStates(initialRef.current as StateLike, cur as StateLike).map((c) => c.path);
      const limits = await track(
        'limits',
        () => {
          const l = inventory.params.filter((p) => p.limitations?.length && changedPaths.some((c) => c === p.path || c.replace(/\[\d+\]/g, '[]') === p.path)).flatMap((p) => p.limitations!.map((t) => `${p.label}: ${t}`));
          return [...l, ...ruleIssues.filter((i) => services.rules.find((r) => r.id === i.ruleId)?.kind === 'engine-limit').map((i) => i.message)];
        },
        (l) => ({ status: l.length ? 'warn' : 'ok', detail: `${l.length} limitación(es) relevantes` }),
      );
      rec.current.limitations(limits);
      const checks = runCoherenceChecks(cur, after);
      rec.current.comparisons(checks);
      const findings = collectFindings({ issues: ruleIssues, rules: services.rules, result: after, checks });
      rec.current.findings(findings);
      const data: ReviewData = { before, after: after as CalculationResult, findings, checks, issues: ruleIssues, limits };
      setReview(data);
      emit(progressEvent('done', 'ok'));
      return data;
    } catch {
      rec.current.engine({ ran: false, ms: 0, summary: {}, warnings: [], error: 'El motor no pudo evaluar la configuración' });
      return null;
    } finally {
      setBusy(null);
    }
  };

  // --- Análisis guiado (entry='analyze'): el motor calcula, la IA lee los hallazgos y propone cambios de parámetros ---
  const analyzedOnce = useRef(false);
  /** Tras aceptar sugerencias en el análisis, se vuelve a comprobar con el motor para mostrar el antes → después. */
  const [recheck, setRecheck] = useState(false);
  useEffect(() => {
    if (!analyze || analyzedOnce.current) return;
    analyzedOnce.current = true;
    void (async () => {
      const data = await runReview(); // el motor de la aplicación calcula (no la IA)
      if (!data || !services.configure) return;
      const digest = buildEngineDigest({ result: data.after, issues: data.issues, rules: services.rules, checks: data.checks }, { maxFindings: 15, detail: false });
      await runAi('review', ANALYZE_REQUEST, { results: digest as unknown as Record<string, unknown>, issues: data.issues });
    })();
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!recheck || busy) return;
    setRecheck(false);
    if (changes.length > 0) void runReview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recheck, busy, draft]);

  // --- Aplicar ---
  const changes = useMemo(() => diffStates(initialRef.current as StateLike, draft as StateLike, 'wizard'), [draft]);
  const confirmChanges = useMemo(() => safetyChanges(inventory, changes), [inventory, changes]);
  const hasErrors = Object.keys(errors).length > 0;

  const persistRun = async () => {
    if (savedRun.current) return null;
    savedRun.current = true;
    const record = rec.current.finish();
    try {
      await services.saveRun?.(record);
      return true;
    } catch {
      return false;
    }
  };

  const apply = async () => {
    if (hasErrors || (confirmChanges.length > 0 && !safetyAck)) return;
    const built = buildChangeSet(
      initialRef.current as StateLike,
      draftRef.current as StateLike,
      aiMode ? 'Asistente de configuración (con IA)' : 'Asistente de configuración',
      (p) => (sourceByPath.current[p] ? { source: 'ai', proposalId: sourceByPath.current[p] } : { source: 'wizard' }),
      rec.current.id,
    );
    if (!built) {
      clearDraft(projectId);
      onClose();
      return;
    }
    rec.current.applied(built.set.changes, built.next as unknown as Record<string, unknown>);
    onApply(built.next as AppState);
    clearDraft(projectId);
    const runSaved = await persistRun();
    setApplied({ next: built.next as AppState, setId: built.set.id, count: built.set.changes.length, runSaved });
  };

  const undo = () => {
    if (!applied) return;
    const u = undoChangeSet(applied.next as StateLike, applied.setId, inventory);
    if (!u) return;
    onApply(u.next as AppState);
    setApplied(null);
    setDraft(u.next as AppState);
    initialRef.current = u.next as AppState;
  };

  const close = () => {
    abortRef.current?.abort();
    // Una sesión con IA o motor que no llegó a aplicarse también se registra (sirve para evaluar el asistente).
    if (!applied && (aiMode || review)) void persistRun();
    onClose();
  };

  const discard = () => {
    clearDraft(projectId);
    setDraft(initialRef.current);
    setFromAi(new Set());
    sourceByPath.current = {};
    resetAi();
    setAiMode(null);
    setReview(null);
    setFineTune(false);
    setSuggestionsDone(false);
    goTo(screens[0]);
  };

  const exportRun = () => {
    const blob = new Blob([runRecordToJson(rec.current.finish())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `livesync-asistente-${rec.current.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Sale de la pantalla de sugerencias (usando las elegidas o descartándolas) hacia la primera pregunta. */
  const finishSuggestions = (use: boolean) => {
    const nextId = screens[idx + 1] ?? REVIEW;
    if (use) useSelected();
    else setPropState({});
    setSuggestionsDone(true);
    setCurrentId(nextId);
  };

  // Al terminar la consulta a la IA, se pasa solo a ver sus sugerencias.
  const prevBusy = useRef<Busy>(null);
  useEffect(() => {
    if (prevBusy.current === 'ai' && busy === null && aiMode === 'prefill' && !aiError && currentId === DESCRIBE && (aiSummary || aiProposals.length > 0 || aiRejected.length > 0 || aiQuestions.length > 0)) {
      setCurrentId(SUGGESTIONS);
    }
    prevBusy.current = busy;
  }, [busy, aiMode, aiError, currentId, aiSummary, aiProposals.length, aiRejected.length, aiQuestions.length]);

  // --- Acción principal de cada pantalla (también con Enter) ---
  const describeReady = aiText.trim().length >= 10;
  const primary = (): void => {
    if (applied || busy === 'engine' || busy === 'sizing') return;
    if (currentId === DESCRIBE) {
      if (busy === 'ai') return;
      if (describeReady) void runAi('prefill', aiText.trim());
      return;
    }
    if (currentId === SUGGESTIONS) {
      if (busy === 'ai') return;
      finishSuggestions(selectedCount > 0);
      return;
    }
    if (currentId === GATE) {
      goTo(REVIEW);
      return;
    }
    if (currentId === REVIEW) {
      void apply();
      return;
    }
    if (question && questionErrors(question).length > 0) {
      setShowErrors(true);
      return;
    }
    goNext();
  };
  const primaryRef = useRef(primary);
  primaryRef.current = primary;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === 'TEXTAREA' && !(e.metaKey || e.ctrlKey)) return;
      const role = t?.getAttribute?.('role');
      if (tag === 'BUTTON' && role !== 'radio') return; // los botones se activan solos con Enter
      if (tag === 'SUMMARY' || tag === 'A' || tag === 'SELECT') return;
      e.preventDefault();
      primaryRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // --- Pantallas ---
  const applyEventPreset = (k: EventKind) => {
    const v = EVENT_PRESETS[k].values;
    (Object.keys(v) as (keyof typeof v)[]).forEach((key) => setValue(key, v[key]));
  };

  const renderFields = (q: WizardQuestion) => {
    const visible = q.fields.filter((f) => {
      const spec = getParamSpec(inventory, f.path);
      return spec && appliesNow(spec, draft as StateLike);
    });
    return (
      <div className="space-y-5">
        {visible.map((f, i) => (
          <FieldControl
            key={f.path}
            spec={getParamSpec(inventory, f.path)!}
            value={getByPath(draft as StateLike, f.path)}
            inventory={inventory}
            label={visible.length > 1 ? f.label ?? getParamSpec(inventory, f.path)!.label : f.label}
            short={f.short}
            fromAi={fromAi.has(f.path)}
            optional={f.optional}
            autoFocus={i === 0}
            onChange={(v) => setValue(f.path, v)}
          />
        ))}
      </div>
    );
  };

  const renderEvent = () => {
    const keys = Object.keys(EVENT_PRESETS) as EventKind[];
    const current = keys.find((k) => {
      const v = EVENT_PRESETS[k].values;
      return v.targetSPL === draft.targetSPL && v.fohDistance === draft.fohDistance && v.precedenceMs === draft.precedenceMs;
    });
    const p = current ? EVENT_PRESETS[current] : null;
    return (
      <div className="space-y-4">
        <Segmented label="Tipo de evento" value={current} options={keys.map((k) => ({ value: k, label: EVENT_PRESETS[k].label }))} onChange={applyEventPreset} />
        <p className="min-h-[2.5rem] text-xs leading-relaxed text-neutral-500">
          {p ? (
            <>
              {p.description}
              <br />
              <span className="font-mono text-neutral-600">{p.values.targetSPL} dB(A) · FOH {p.values.fohDistance} m · {p.values.precedenceMs} ms</span>
            </>
          ) : (
            'Ahora mismo tienes valores personalizados; elegir un tipo los sustituye por los de partida del manual.'
          )}
        </p>
      </div>
    );
  };

  const renderToggle = (q: WizardQuestion) => {
    const t = q.toggle!;
    const on = t.isOn(draft);
    return (
      <Segmented
        label={q.title}
        value={on ? 'yes' : 'no'}
        options={[{ value: 'yes', label: t.yes ?? 'Sí' }, { value: 'no', label: t.no ?? 'No' }]}
        onChange={(v) => t.patches(v === 'yes', draft).forEach((p) => setValue(p.path, p.value))}
      />
    );
  };

  const renderSizing = (q: WizardQuestion) => (
    <div className="space-y-4">
      {renderFields(q)}
      <div className="space-y-2">
        <GhostButton onClick={runSizing} disabled={!!busy} className="inline-flex items-center gap-2 border border-white/10 text-neutral-300">
          {busy === 'sizing' ? <Loader2 size={14} className="animate-spin" /> : <Calculator size={14} />} Calcular con el motor
        </GhostButton>
        <p className="text-xs text-neutral-600">Mínimo de cajas que alcanza {draft.targetSPL} dB(A) a {draft.targetDistance} m.</p>
        {progress.length > 0 && busy === 'sizing' && <ProgressTimeline events={progress} busy className="mx-auto max-w-xs text-left" />}
        {sizing && busy !== 'sizing' && (
          <div className="space-y-1 text-sm text-neutral-300">
            {sizing.recommended === null ? (
              <p className="text-amber-400">Ni con {sizing.evaluated[sizing.evaluated.length - 1]?.boxCount ?? '—'} cajas se alcanza el objetivo: revisa el nivel o la distancia.</p>
            ) : (
              <p>
                El mínimo que cumple: <strong className="text-white">{sizing.recommended} cajas</strong>
                <button type="button" onClick={() => setValue('paBoxCount', sizing.recommended)} className="ml-3 rounded-lg bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-900 hover:bg-white">Usar</button>
              </p>
            )}
            <p className="font-mono text-[11px] text-neutral-600">{sizing.evaluated.map((e) => `${e.boxCount}: ${e.headroomDb >= 0 ? '+' : ''}${e.headroomDb.toFixed(1)} dB`).join(' · ')}</p>
            {!sizing.monotonic && <p className="text-xs text-amber-400">El margen no crece de forma regular con las cajas en este caso: toma la recomendación con cautela.</p>}
          </div>
        )}
      </div>
    </div>
  );

  const renderSplay = () => {
    const presets: { value: SplayPreset | 'auto'; label: string }[] = [
      { value: 'J', label: 'J (tiro largo)' },
      { value: 'Arc', label: 'Arco' },
      { value: 'Linear', label: 'Lineal' },
      { value: 'auto', label: 'Automático' },
    ];
    const text = (draft.splayAngles ?? '').trim();
    const current = text === '' ? 'auto' : (['J', 'Arc', 'Linear'] as SplayPreset[]).find((p) => splayPresetText(p, draft.paBoxCount) === text);
    return (
      <div className="space-y-4">
        <Segmented
          label="Curvatura del arreglo"
          value={current}
          options={presets}
          onChange={(v) => setValue('splayAngles', v === 'auto' ? '' : splayPresetText(v, draft.paBoxCount))}
        />
        {!current && <p className="text-xs text-neutral-600">Tienes ángulos personalizados: {text}</p>}
        <p className="text-xs text-neutral-600">Ángulos para {draft.paBoxCount} cajas; el primero es el ángulo de sitio. Puedes afinarlos luego en la configuración manual.</p>
      </div>
    );
  };

  const renderTowers = () => {
    const max = inventory.params.find((p) => p.path === 'towers')?.max ?? 8;
    return (
      <div className="space-y-4 text-left">
        {draft.towers.map((t, i) => (
          <div key={i} className="space-y-3 rounded-2xl border border-white/10 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white">{t.id}</p>
              <button type="button" onClick={() => setValue('towers', draft.towers.filter((_, k) => k !== i))} className="text-neutral-600 hover:text-red-400" aria-label={`Quitar ${t.id}`}><Trash2 size={14} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(['distance', 'height', 'boxCount', 'count'] as const).map((k) => {
                const spec = getParamSpec(inventory, `towers[].${k}`);
                if (!spec) return null;
                return <FieldControl key={k} spec={spec} inventory={inventory} label={spec.label} value={t[k]} onChange={(v) => setValue(`towers[${i}].${k}`, v)} />;
              })}
            </div>
          </div>
        ))}
        <div className="text-center">
          <GhostButton onClick={() => setValue('towers', [...draft.towers, newTower(draft)])} disabled={draft.towers.length >= max} className="inline-flex items-center gap-1.5 border border-white/10 text-neutral-300"><Plus size={13} /> Añadir torre</GhostButton>
        </div>
      </div>
    );
  };

  const renderQuestion = (q: WizardQuestion) => {
    switch (q.widget) {
      case 'eventType': return renderEvent();
      case 'toggle': return renderToggle(q);
      case 'sizing': return renderSizing(q);
      case 'splay': return renderSplay();
      case 'towers': return renderTowers();
      default: return renderFields(q);
    }
  };

  const questionIssues = (q: WizardQuestion) => {
    const paths = new Set(q.fields.map((f) => f.path));
    return issues.filter((i) => i.paths.some((p) => paths.has(p) || [...paths].some((x) => p.startsWith(`${x}.`) || p.startsWith(`${x}[`)))).slice(0, 2);
  };

  const footerKeys = <>Enter ↵ para continuar</>;

  let body: React.ReactNode;
  if (applied) {
    body = (
      <div className="space-y-6">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-900"><Check size={26} strokeWidth={3} /></div>
        <Heading title="Listo" hint={`${applied.count} cambio${applied.count === 1 ? '' : 's'} guardado${applied.count === 1 ? '' : 's'} en el proyecto. Puedes deshacerlos desde aquí o desde el panel de hallazgos.`} />
        {applied.runSaved === false && <p className="text-xs text-amber-500">No se pudo guardar el registro de la sesión en el servidor; puedes exportarlo.</p>}
        <div className="flex flex-col items-center gap-2">
          {onCalculate && <PrimaryButton onClick={() => { onClose(); onCalculate(); }} className="min-w-[14rem]"><Calculator size={15} /> Calcular el sistema</PrimaryButton>}
          <div className="flex flex-wrap items-center justify-center">
            <GhostButton onClick={undo} className="inline-flex items-center gap-1.5"><RotateCcw size={13} /> Deshacer</GhostButton>
            <GhostButton onClick={onClose}>Revisar manualmente</GhostButton>
            <GhostButton onClick={exportRun}>Exportar registro</GhostButton>
          </div>
        </div>
      </div>
    );
  } else if (currentId === DESCRIBE) {
    body = (
      <div>
        <Heading title="Cuéntame tu evento" hint="Con una frase basta. Propongo valores y tú decides cuáles usar; nada cambia sin tu aprobación." />
        <Field>
          <textarea
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            rows={3}
            maxLength={2000}
            autoFocus
            disabled={busy === 'ai'}
            aria-label="Describe tu evento"
            placeholder="Ej.: Concierto al aire libre para 8.000 personas, escenario de 14 m, público hasta 60 m."
            className={cx(inputCls, 'resize-none')}
          />
        </Field>
        {services.aiCostHint && <p className="mt-2 text-xs text-neutral-600">{services.aiCostHint}</p>}
        {busy === 'ai' && aiMode === 'prefill' && <ProgressTimeline events={progress} busy className="mx-auto mt-5 max-w-xs text-left" />}
        {aiError && (
          <p role="alert" className="mt-4 text-sm text-red-400">
            {aiError} <span className="text-neutral-500">Puedes reintentarlo o continuar paso a paso.</span>
          </p>
        )}
        <div className="mt-8 flex flex-col items-center gap-2">
          {busy === 'ai' ? (
            <PrimaryButton onClick={() => abortRef.current?.abort()} className="min-w-[14rem] bg-white/10 text-white hover:bg-white/20">Cancelar</PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => void runAi('prefill', aiText.trim())} disabled={!describeReady || !!busy} className="min-w-[14rem]"><Sparkles size={15} /> Pedir sugerencias</PrimaryButton>
          )}
          <GhostButton onClick={goNext} disabled={busy === 'ai'}>Prefiero responder paso a paso</GhostButton>
        </div>
      </div>
    );
  } else if (currentId === SUGGESTIONS) {
    body = (
      <div>
        <Heading title={aiSummary ? 'Esto es lo que entendí' : 'Sugerencias'} hint={aiSummary} />
        {busy === 'ai' && <ProgressTimeline events={progress} busy className="mx-auto mb-6 max-w-xs text-left" />}
        <Suggestions inventory={inventory} draft={draft as StateLike} proposals={aiProposals} rejected={aiRejected} questions={aiQuestions} state={propState} onChange={(id, s) => setPropState((p) => ({ ...p, [id]: s }))} />
        <div className="mt-8 flex flex-col items-center gap-2">
          <PrimaryButton onClick={primary} disabled={busy === 'ai'} className="min-w-[14rem]">
            {selectedCount > 0 ? `Usar ${selectedCount} sugerencia${selectedCount === 1 ? '' : 's'}` : 'Continuar sin sugerencias'}
          </PrimaryButton>
          {selectedCount > 0 && <GhostButton onClick={() => finishSuggestions(false)}>Descartarlas todas</GhostButton>}
        </div>
      </div>
    );
  } else if (currentId === GATE) {
    body = (
      <div>
        <Heading title="¿Quieres afinar más detalles?" hint="Clima, curvatura del arreglo, torres de delay, refuerzos, monitores y red de audio. Todas son opcionales." />
        <div className="flex flex-col items-center gap-2">
          <PrimaryButton onClick={() => goTo(REVIEW)} className="min-w-[14rem]">Revisar y aplicar</PrimaryButton>
          <GhostButton onClick={() => { setFineTune(true); const first = WIZARD_ADVANCED_FIRST(draft); goTo(first ?? REVIEW); }}>Afinar más detalles</GhostButton>
        </div>
      </div>
    );
  } else if (currentId === REVIEW) {
    body = (
      <ReviewScreen
        inventory={inventory}
        changes={changes}
        hasErrors={hasErrors}
        errors={errors}
        issues={issues}
        busy={busy}
        progress={progress}
        review={review}
        onRun={runReview}
        onAskAi={services.configure ? () => runAi('review', 'Revisa esta configuración y propón mejoras fundamentadas.', { results: review ? engineSummary(review.after) : undefined, issues }) : undefined}
        aiBusy={busy === 'ai'}
        costHint={services.aiCostHint}
        analyze={analyze}
        aiSection={
          aiMode === 'review' && (aiProposals.length > 0 || aiSummary || aiError || busy === 'ai') ? (
            <section aria-label="Revisión de la IA" className="space-y-4 rounded-2xl border border-white/10 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-neutral-600">Revisión de la IA</h3>
              {aiSummary && <p className="text-sm text-neutral-300">{aiSummary}</p>}
              {aiError && <p role="alert" className="text-sm text-red-400">{aiError}</p>}
              <Suggestions inventory={inventory} draft={draft as StateLike} proposals={aiProposals} rejected={aiRejected} questions={aiQuestions} state={propState} onChange={(id, s) => setPropState((p) => ({ ...p, [id]: s }))} />
              {aiProposals.length > 0 && (
                <div className="text-center">
                  <PrimaryButton onClick={() => { useSelected(); if (analyze) setRecheck(true); }} disabled={selectedCount === 0}>Usar {selectedCount} sugerencia{selectedCount === 1 ? '' : 's'}</PrimaryButton>
                </div>
              )}
            </section>
          ) : undefined
        }
        confirmChanges={confirmChanges.map((c) => getParamSpec(inventory, c.path)?.label ?? c.path)}
        safetyAck={safetyAck}
        onSafetyAck={setSafetyAck}
        fromAiPaths={fromAi}
        onApply={() => void apply()}
        onExport={exportRun}
        onDiscard={discard}
      />
    );
  } else if (question) {
    const qIssues = questionIssues(question);
    body = (
      <div key={question.id} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
        <Heading title={question.title} hint={question.hint} id="wizard-question" />
        {renderQuestion(question)}
        {qIssues.length > 0 && (
          <ul aria-label="Avisos de esta pregunta" className="mt-6 space-y-1 text-left">
            {qIssues.map((i, k) => <li key={k} className={cx('text-xs leading-relaxed', i.severity === 'error' ? 'text-red-400' : i.severity === 'warning' ? 'text-amber-400/90' : 'text-neutral-500')}>{i.message}</li>)}
          </ul>
        )}
        {showErrors && questionErrors(question).length > 0 && <p role="alert" className="mt-4 text-sm text-red-400">Corrige el valor marcado para continuar.</p>}
        <div className="mt-8 flex flex-col items-center gap-1">
          <PrimaryButton onClick={primary} disabled={!!busy} className="min-w-[14rem]">Continuar</PrimaryButton>
          {question.optional && <GhostButton onClick={goNext}>Omitir</GhostButton>}
        </div>
      </div>
    );
  } else {
    body = null;
  }

  const showFooter = !applied && (question !== null || currentId === GATE) ;

  return (
    <Shell percent={percent} hideProgress={analyze && !applied} title={projectName} canGoBack={!applied && idx > 0 && busy !== 'ai'} onBack={goBack} onClose={close} footer={showFooter ? footerKeys : undefined}>
      {body}
    </Shell>
  );
};

/** Id de la primera pregunta de detalle aplicable al borrador. */
const WIZARD_ADVANCED_FIRST = (draft: AppState): string | undefined => activeQuestions(draft, true).find((q) => q.advanced)?.id;
