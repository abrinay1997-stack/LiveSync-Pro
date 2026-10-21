import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Calculator, Check, Loader2, Plus, RotateCcw, ShieldAlert, Sparkles, Trash2, X } from 'lucide-react';
import type { AppState, CalculationResult, DelayTower } from '../../types';
import type {
  AppInventory,
  Comparison,
  Finding,
  Issue,
  ParamSpec,
  ProgressEvent,
  ProgressStepId,
  RejectedProposal,
  ValidatedProposal,
} from '../../shared/schema/types';
import { progressEvent } from '../../shared/schema/progress';
import { appliesNow, diffStates, getByPath, getParamSpec, setByPath, validateValue, type StateLike } from '../../shared/schema/validate';
import { activeSteps, EVENT_PRESETS, type EventKind } from '../../lib/wizard/steps';
import type { WizardField, WizardServices, WizardStep } from '../../lib/wizard/types';
import { buildChangeSet, undoChangeSet } from '../../lib/wizard/history';
import { RunRecorder, runRecordToJson } from '../../lib/wizard/runRecord';
import { sizeMainArray, type SizingResult } from '../../lib/wizard/sizing';
import { splayPresetText, type SplayPreset } from '../../lib/splayPresets';
import { runCoherenceChecks } from '../../lib/audit/checks';
import { collectFindings, engineSummary } from '../../lib/audit/findings';
import { DEFAULT_SPEAKER_MODELS } from '../../constants';
import { FieldControl } from './FieldControl';
import { ProposalList, type ProposalState } from './ProposalList';
import { ProgressTimeline } from '../ai/ProgressTimeline';
import { FindingsPanel } from '../audit/FindingsPanel';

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
}

const REVIEW = 'review';
const draftKey = (projectId: string) => `livesync_wizard_draft:${projectId}`;

function loadDraft(projectId: string): { draft: AppState; step?: string } | null {
  try {
    const raw = sessionStorage.getItem(draftKey(projectId));
    if (!raw) return null;
    const j = JSON.parse(raw);
    return j && typeof j.draft === 'object' && j.draft ? j : null;
  } catch {
    return null;
  }
}
function saveDraft(projectId: string, draft: AppState, step: string) {
  try {
    sessionStorage.setItem(draftKey(projectId), JSON.stringify({ draft, step, at: Date.now() }));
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
    if (spec.kind === 'object' || spec.aiAccess === 'readonly' && spec.section === 'internal') continue;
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

const fmt = (v: unknown, unit?: string) => (v === undefined ? '—' : `${typeof v === 'string' ? v : JSON.stringify(v)}${unit ? ` ${unit}` : ''}`);

export const ConfigWizard: React.FC<ConfigWizardProps> = ({ projectId, projectName, state, services, onApply, onClose, onCalculate }) => {
  const { inventory } = services;
  const initialRef = useRef<AppState>(state);
  const restored = useMemo(() => loadDraft(projectId), [projectId]);
  const [draft, setDraft] = useState<AppState>(() => (restored ? ({ ...state, ...restored.draft } as AppState) : state));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const steps = useMemo(() => activeSteps(draft), [draft]);
  const ids = useMemo(() => [...steps.map((s) => s.id), REVIEW], [steps]);
  const [currentId, setCurrentId] = useState<string>(() => (restored?.step && restored.step !== REVIEW ? restored.step : steps[0].id));
  const [visited, setVisited] = useState<Set<string>>(new Set([currentId]));
  const [showErrors, setShowErrors] = useState(false);
  const [fromAi, setFromAi] = useState<Set<string>>(new Set());
  const sourceByPath = useRef<Record<string, string>>({}); // ruta → id de propuesta de la IA aceptada

  // --- Progreso, registro e IA ---
  const rec = useRef(
    new RunRecorder({ mode: 'wizard', projectId, engineVersion: services.engineVersion, initialConfig: state as unknown as Record<string, unknown> }),
  );
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [busy, setBusy] = useState<null | 'ai' | 'engine' | 'sizing'>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [aiMode, setAiMode] = useState<null | 'prefill' | 'review'>(null);
  const [aiText, setAiText] = useState('');
  const [aiSummary, setAiSummary] = useState<string | undefined>();
  const [aiProposals, setAiProposals] = useState<ValidatedProposal[]>([]);
  const [aiRejected, setAiRejected] = useState<RejectedProposal[]>([]);
  const [aiQuestions, setAiQuestions] = useState<string[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [propState, setPropState] = useState<Record<string, ProposalState>>({});
  const [sizing, setSizing] = useState<SizingResult | null>(null);
  const [review, setReview] = useState<null | { before: CalculationResult; after: CalculationResult; findings: Finding[]; checks: Comparison[]; issues: Issue[]; limits: string[] }>(null);
  const [safetyAck, setSafetyAck] = useState(false);
  const [applied, setApplied] = useState<null | { next: AppState; setId: string; count: number; runSaved: boolean | null }>(null);
  const savedRun = useRef(false);

  useEffect(() => {
    if (!applied) saveDraft(projectId, draft, currentId);
  }, [draft, currentId, projectId, applied]);

  // La secuencia se adapta: si el paso actual deja de existir, se vuelve al primero.
  useEffect(() => {
    if (!ids.includes(currentId)) setCurrentId(ids[0]);
  }, [ids, currentId]);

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

  const stepIdx = Math.max(0, ids.indexOf(currentId));
  const step: WizardStep | null = currentId === REVIEW ? null : steps.find((s) => s.id === currentId) ?? null;

  // Reglas deterministas sobre el borrador (si hay valores inválidos no se ejecutan: se corrigen primero).
  const errors = useMemo(() => validateDraft(inventory, draft as StateLike), [inventory, draft]);
  const issues: Issue[] = useMemo(() => {
    if (Object.keys(errors).length > 0) return [];
    try {
      return services.runRules(draft as StateLike);
    } catch {
      return [];
    }
  }, [errors, draft, services]);

  const goTo = (id: string) => {
    setShowErrors(false);
    setCurrentId(id);
    setVisited((v) => new Set(v).add(id));
    window.scrollTo?.({ top: 0 });
  };

  const stepErrorPaths = (s: WizardStep) =>
    s.fields.flatMap((f) => (f.widget === 'towers' ? Object.keys(errors).filter((p) => p.startsWith('towers[')) : errors[f.path] ? [f.path] : []));

  const next = () => {
    if (step && stepErrorPaths(step).length > 0) {
      setShowErrors(true);
      return;
    }
    goTo(ids[Math.min(ids.length - 1, stepIdx + 1)]);
  };
  const back = () => goTo(ids[Math.max(0, stepIdx - 1)]);

  // --- IA ---
  const resetAi = () => {
    setAiSummary(undefined);
    setAiProposals([]);
    setAiRejected([]);
    setAiQuestions([]);
    setAiError(null);
    setPropState({});
  };

  const runAi = async (mode: 'prefill' | 'review', request: string, extra?: { results?: Record<string, unknown>; issues?: Issue[] }) => {
    if (!services.configure || busy) return;
    resetAi();
    setAiMode(mode);
    setProgress([]);
    setBusy('ai');
    const controller = new AbortController();
    abortRef.current = controller;
    if (mode === 'prefill') rec.current.setRequest(request);
    const proposals: ValidatedProposal[] = [];
    const rejected: RejectedProposal[] = [];
    const questions: string[] = [];
    let ms = 0;
    let tokens: { in?: number; out?: number } = {};
    try {
      const cfg = JSON.parse(JSON.stringify(draftRef.current));
      delete cfg.configHistory;
      await services.configure(
        { intent: mode, request, config: cfg, ...(extra?.results ? { results: extra.results } : {}), ...(extra?.issues ? { issues: extra.issues } : {}) },
        {
          onProgress: (e) => emit(e),
          onSummary: (t) => setAiSummary(t),
          onProposal: (p) => { proposals.push(p); setAiProposals((a) => [...a, p]); },
          onRejected: (r) => { rejected.push(r); setAiRejected((a) => [...a, r]); },
          onQuestion: (q) => { questions.push(q); setAiQuestions((a) => [...a, q]); },
          onDone: (info) => { ms = info.ms; tokens = { in: info.input_tokens, out: info.output_tokens }; },
        },
        controller.signal,
      );
      rec.current.aiResult({ ms, proposals, rejected, questions, inputTokens: tokens.in, outputTokens: tokens.out });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        const msg = (e as { message?: string }).message ?? 'El asistente no pudo completar el análisis.';
        const code = (e as { code?: string }).code ?? 'AI_ERROR';
        setAiError(msg);
        rec.current.aiResult({ ms, proposals, rejected, questions, error: { code, message: msg } });
      }
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  /** Pasa al borrador las propuestas aceptadas o ajustadas (con la confirmación cuando la exigen). */
  const applyAccepted = () => {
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
    setAiProposals((list) => list.filter((p) => !(propState[p.id]?.decision && (!p.requiresConfirmation || propState[p.id]?.confirmed))));
    setReview(null); // los resultados anteriores ya no corresponden al borrador
    return n;
  };

  // --- Dimensionado con el motor ---
  const runSizing = async () => {
    if (busy) return;
    setProgress([]);
    setBusy('sizing');
    setSizing(null);
    try {
      let result: SizingResult | null = null;
      emit(progressEvent('engine', 'start', { detail: 'dimensionado del arreglo principal' }));
      const t0 = performance.now();
      result = await sizeMainArray(draftRef.current, services.simulate, { onRun: (done, n) => setProgress((p) => [...p.filter((x) => !(x.step === 'engine' && x.status === 'start')), progressEvent('engine', 'start', { detail: `ejecución ${done} (${n} cajas)` })]) });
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
  const runReview = async () => {
    if (busy) return;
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
        const worse = a1.systemHeadroom < a0.systemHeadroom - 0.05 || (after.logistics?.riggingAnalysis?.safetyMargin ?? 0) > (before.logistics?.riggingAnalysis?.safetyMargin ?? 0) + 0.5;
        return { status: worse ? 'warn' : 'ok', detail: `margen ${a0.systemHeadroom.toFixed(1)} → ${a1.systemHeadroom.toFixed(1)} dB` };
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
      setReview({ before, after, findings, checks, issues: ruleIssues, limits });
      emit(progressEvent('done', 'ok'));
    } catch {
      rec.current.engine({ ran: false, ms: 0, summary: {}, warnings: [], error: 'El motor no pudo evaluar la configuración' });
    } finally {
      setBusy(null);
    }
  };

  // --- Aplicar ---
  const changes = useMemo(() => diffStates(initialRef.current as StateLike, draft as StateLike, 'wizard'), [draft]);
  const confirmChanges = changes.filter((c) => getParamSpec(inventory, c.path)?.aiAccess === 'confirm');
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
    const u = undoChangeSet(applied.next as StateLike, applied.setId);
    if (!u) return;
    onApply(u.next as AppState);
    setApplied(null);
    setDraft(u.next as AppState);
    initialRef.current = u.next as AppState;
  };

  const close = async () => {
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
    setReview(null);
    goTo(ids[0]);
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

  // --- Render de campos ---
  const renderField = (f: WizardField) => {
    if (f.widget === 'towers') return renderTowers();
    if (f.widget === 'eventType') return <EventTypeField key={f.path} draft={draft} onPick={(k) => applyEventPreset(k)} />;
    const spec = getParamSpec(inventory, f.path);
    if (!spec || !appliesNow(spec, draft as StateLike)) return null;
    const value = getByPath(draft as StateLike, f.path);
    return (
      <div key={f.path} className="space-y-2">
        <FieldControl
          spec={spec}
          value={value}
          inventory={inventory}
          label={f.label}
          help={f.help}
          fromAi={fromAi.has(f.path)}
          optional={f.path === 'expectedAttendees' || f.path === 'backgroundNoiseDbA'}
          onChange={(v) => setValue(f.path, v)}
        />
        {f.widget === 'sizing' && renderSizing()}
        {f.widget === 'splay' && renderSplay()}
      </div>
    );
  };

  const applyEventPreset = (k: EventKind) => {
    const v = EVENT_PRESETS[k].values;
    (Object.keys(v) as (keyof typeof v)[]).forEach((key) => setValue(key, v[key]));
  };

  const renderSizing = () => (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
      <p className="text-[11px] text-slate-400">Calcula con el motor el número mínimo de cajas que alcanza el objetivo de {draft.targetSPL} dB(A) a {draft.targetDistance} m.</p>
      <button type="button" onClick={runSizing} disabled={!!busy} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-xs font-bold hover:bg-cyan-500/25 disabled:opacity-50">
        {busy === 'sizing' ? <Loader2 size={13} className="animate-spin" /> : <Calculator size={13} />} Dimensionar con el motor
      </button>
      {sizing && (
        <div className="text-[11px] text-slate-300 space-y-1.5">
          {sizing.recommended === null ? (
            <p className="text-amber-300">Con {SIZING_MAX_LABEL(sizing)} cajas el sistema no alcanza el objetivo: revisa el nivel o la distancia.</p>
          ) : (
            <p>
              Con el motor, el mínimo que cumple es <strong className="text-white">{sizing.recommended} cajas</strong>
              <button type="button" onClick={() => setValue('paBoxCount', sizing.recommended)} className="ml-2 px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/25">Usar</button>
            </p>
          )}
          <p className="font-mono text-[10px] text-slate-500">{sizing.evaluated.map((p) => `${p.boxCount}: ${p.headroomDb >= 0 ? '+' : ''}${p.headroomDb.toFixed(1)} dB`).join(' · ')}</p>
          {!sizing.monotonic && <p className="text-amber-300">El margen no crece de forma regular con las cajas en este caso: toma la recomendación con cautela.</p>}
        </div>
      )}
    </div>
  );

  const renderSplay = () => (
    <div className="flex flex-wrap gap-2 items-center text-[11px]">
      <span className="text-slate-500">Presets:</span>
      {(['J', 'Arc', 'Linear'] as SplayPreset[]).map((p) => (
        <button key={p} type="button" onClick={() => setValue('splayAngles', splayPresetText(p, draft.paBoxCount))} className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10">
          {p === 'J' ? 'J (tiro largo)' : p === 'Arc' ? 'Arco' : 'Lineal'}
        </button>
      ))}
      <button type="button" onClick={() => setValue('splayAngles', '')} className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10">Automático</button>
    </div>
  );

  const addTower = () => {
    const w = Math.round((draft.stageWidth || 12) * 1.3);
    const t: DelayTower = { id: `Delay ${draft.towers.length + 1}`, distance: 40, height: 0, model: DEFAULT_SPEAKER_MODELS.tower, boxCount: 4, count: 1, width: w, distanceUnit: 'm' };
    setValue('towers', [...draft.towers, t]);
  };
  const renderTowers = () => {
    const max = inventory.params.find((p) => p.path === 'towers')?.max ?? 8;
    return (
      <div key="towers" className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-slate-200">Torres de delay <span className="font-normal text-slate-500">({draft.towers.length})</span></p>
          <button type="button" onClick={addTower} disabled={draft.towers.length >= max} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300 text-xs hover:bg-white/10 disabled:opacity-40"><Plus size={12} /> Añadir torre</button>
        </div>
        {draft.towers.length === 0 && <p className="text-[11px] text-slate-500">Sin torres de delay. Añádelas si el público llega más lejos de lo que cubre el sistema principal.</p>}
        {draft.towers.map((t, i) => (
          <div key={i} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-white">{t.id}</p>
              <button type="button" onClick={() => setValue('towers', draft.towers.filter((_, k) => k !== i))} className="text-slate-500 hover:text-red-400" aria-label={`Quitar ${t.id}`}><Trash2 size={14} /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {(['distance', 'height', 'boxCount', 'count'] as const).map((k) => {
                const spec = getParamSpec(inventory, `towers[].${k}`);
                if (!spec) return null;
                return <FieldControl key={k} spec={spec} inventory={inventory} value={t[k]} onChange={(v) => setValue(`towers[${i}].${k}`, v)} />;
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // --- Render ---
  const stepNumber = stepIdx + 1;
  const remaining = ids.length - stepNumber;
  const isReview = currentId === REVIEW;

  return (
    <div className="fixed inset-0 z-[130] bg-[#07090d]/95 backdrop-blur-sm overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="wizard-title">
      <div className="min-h-full max-w-5xl mx-auto px-4 py-6 md:py-10">
        <header className="flex items-start justify-between gap-3 mb-6">
          <div>
            <p className="text-[11px] uppercase tracking-widest font-bold text-cyan-400 flex items-center gap-1.5"><Sparkles size={13} /> Asistente de configuración</p>
            <h2 id="wizard-title" className="text-xl md:text-2xl font-bold text-white">{projectName}</h2>
          </div>
          <button onClick={close} className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10" aria-label="Cerrar el asistente (se conserva el borrador)"><X size={20} /></button>
        </header>

        <div className="mb-6" aria-label="Progreso del asistente">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
            <span>Paso {stepNumber} de {ids.length}</span>
            <span>{remaining === 0 ? 'Último paso' : `Quedan ${remaining} ${remaining === 1 ? 'paso' : 'pasos'}`}</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-gradient-to-r from-cyan-500 to-purple-500 transition-all" style={{ width: `${(stepNumber / ids.length) * 100}%` }} /></div>
        </div>

        <div className="grid md:grid-cols-[210px_1fr] gap-6">
          <nav className="hidden md:block" aria-label="Pasos">
            <ol className="space-y-1">
              {ids.map((id, i) => {
                const label = id === REVIEW ? 'Revisión y aplicar' : steps.find((s) => s.id === id)?.title ?? id;
                const done = visited.has(id) && id !== currentId;
                const reachable = visited.has(id) || i <= stepIdx;
                return (
                  <li key={id}>
                    <button type="button" disabled={!reachable} onClick={() => goTo(id)} aria-current={id === currentId ? 'step' : undefined}
                      className={`w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${id === currentId ? 'bg-white/10 text-white font-bold' : reachable ? 'text-slate-400 hover:text-white hover:bg-white/5' : 'text-slate-600'}`}>
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${done ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'border-white/15 text-[9px]'}`}>{done ? <Check size={10} /> : i + 1}</span>
                      <span className="truncate">{label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <main className="rounded-2xl border border-white/10 bg-slate-950/60 p-5 md:p-7 min-w-0">
            {applied ? (
              <div className="text-center py-6 space-y-3">
                <div className="mx-auto w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300"><Check size={24} /></div>
                <h3 className="text-lg font-bold text-white">Configuración aplicada</h3>
                <p className="text-sm text-slate-400">{applied.count} cambio(s) guardados en el proyecto. Puedes deshacerlos desde aquí o más adelante desde el panel de hallazgos.</p>
                {applied.runSaved === false && <p className="text-[11px] text-amber-300">No se pudo guardar el registro de la sesión en el servidor; puedes exportarlo.</p>}
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <button onClick={undo} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-sm hover:bg-white/10"><RotateCcw size={14} /> Deshacer</button>
                  <button onClick={exportRun} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-sm hover:bg-white/10">Exportar registro</button>
                  <button onClick={onClose} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-sm hover:bg-white/10">Revisar manualmente</button>
                  {onCalculate && <button onClick={() => { onClose(); onCalculate(); }} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-black text-sm font-bold hover:bg-cyan-400"><Calculator size={14} /> Calcular el sistema</button>}
                </div>
              </div>
            ) : step ? (
              <>
                <h3 className="text-lg md:text-xl font-bold text-white mb-1">{step.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed mb-5">{step.intro}</p>

                {step.id === 'event' && services.configure && (
                  <AiPrefill
                    value={aiText}
                    onChange={setAiText}
                    busy={busy === 'ai' && aiMode === 'prefill'}
                    disabled={!!busy}
                    costHint={services.aiCostHint}
                    onRun={() => runAi('prefill', aiText.trim())}
                    onCancel={() => abortRef.current?.abort()}
                  />
                )}
                {aiMode === 'prefill' && (progress.length > 0 || aiProposals.length > 0 || aiError) && step.id === 'event' && (
                  <AiResult
                    inventory={inventory}
                    draft={draft}
                    busy={busy === 'ai'}
                    progress={progress}
                    error={aiError}
                    summary={aiSummary}
                    proposals={aiProposals}
                    rejected={aiRejected}
                    questions={aiQuestions}
                    state={propState}
                    onChange={(id, s) => setPropState((p) => ({ ...p, [id]: s }))}
                    onApply={applyAccepted}
                  />
                )}

                <div className="space-y-5">{step.fields.map(renderField)}</div>

                <StepIssues issues={issues} step={step} />
                {showErrors && stepErrorPaths(step).length > 0 && (
                  <p role="alert" className="mt-4 text-xs text-red-300 flex items-center gap-1.5"><AlertTriangle size={13} /> Corrige los valores marcados para continuar.</p>
                )}
                {progress.length > 0 && step.id === 'main' && <ProgressTimeline events={progress} busy={busy === 'sizing'} className="mt-4" />}
              </>
            ) : (
              <ReviewPanel
                inventory={inventory}
                changes={changes}
                hasErrors={hasErrors}
                errors={errors}
                issues={issues}
                busy={busy}
                progress={progress}
                review={review}
                onRun={runReview}
                configure={services.configure ? { costHint: services.aiCostHint, onAsk: () => runAi('review', 'Revisa esta configuración y propón mejoras fundamentadas.', { results: review ? engineSummary(review.after) : undefined, issues }) } : undefined}
                aiMode={aiMode}
                aiBusy={busy === 'ai'}
                aiProps={{ draft, summary: aiSummary, proposals: aiProposals, rejected: aiRejected, questions: aiQuestions, state: propState, error: aiError, onChange: (id, s) => setPropState((p) => ({ ...p, [id]: s })), onApply: applyAccepted }}
                confirmChanges={confirmChanges.map((c) => getParamSpec(inventory, c.path)?.label ?? c.path)}
                safetyAck={safetyAck}
                onSafetyAck={setSafetyAck}
                fromAiPaths={fromAi}
                onExport={exportRun}
                onDiscard={discard}
              />
            )}
          </main>
        </div>

        {!applied && (
          <footer className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button onClick={back} disabled={stepIdx === 0} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-sm hover:bg-white/10 disabled:opacity-30"><ArrowLeft size={15} /> Atrás</button>
            <div className="flex items-center gap-2">
              {step?.optional && <button onClick={() => goTo(ids[stepIdx + 1])} className="px-3 py-2.5 text-sm text-slate-400 hover:text-white">Omitir este paso</button>}
              {isReview ? (
                <button onClick={apply} disabled={hasErrors || (confirmChanges.length > 0 && !safetyAck) || !!busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-bold hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed">
                  <Check size={15} /> {changes.length === 0 ? 'Terminar sin cambios' : `Aplicar ${changes.length} cambio(s)`}
                </button>
              ) : (
                <button onClick={next} className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-cyan-500 text-black text-sm font-bold hover:bg-cyan-400">Siguiente <ArrowRight size={15} /></button>
              )}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};

const SIZING_MAX_LABEL = (s: SizingResult) => s.evaluated[s.evaluated.length - 1]?.boxCount ?? '—';

// ---------------------------------------------------------------------------
// Piezas del asistente
// ---------------------------------------------------------------------------

const EventTypeField: React.FC<{ draft: AppState; onPick: (k: EventKind) => void }> = ({ draft, onPick }) => {
  const current = (Object.keys(EVENT_PRESETS) as EventKind[]).find((k) => {
    const v = EVENT_PRESETS[k].values;
    return v.targetSPL === draft.targetSPL && v.fohDistance === draft.fohDistance && v.precedenceMs === draft.precedenceMs;
  });
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-slate-200" id="event-kind">Tipo de evento</p>
      <div role="radiogroup" aria-labelledby="event-kind" className="grid sm:grid-cols-3 gap-2">
        {(Object.keys(EVENT_PRESETS) as EventKind[]).map((k) => {
          const p = EVENT_PRESETS[k];
          const on = current === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onPick(k)}
              className={`text-left rounded-xl border px-3 py-2.5 transition-colors ${on ? 'border-cyan-500/60 bg-cyan-500/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.06]'}`}>
              <span className="block text-sm font-bold text-white">{p.label}</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">{p.description}</span>
              <span className="block font-mono text-[10px] text-slate-500 mt-1">{p.values.targetSPL} dB(A) · FOH {p.values.fohDistance} m · {p.values.precedenceMs} ms</span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500">Son los valores de partida del manual de la app para cada tipo de evento (nivel objetivo, distancia de FOH y margen de precedencia); los puedes ajustar en los pasos siguientes.{!current && ' Ahora mismo tienes valores personalizados.'}</p>
    </div>
  );
};

const StepIssues: React.FC<{ issues: Issue[]; step: WizardStep }> = ({ issues, step }) => {
  const paths = new Set(step.fields.map((f) => f.path));
  const mine = issues.filter((i) => i.paths.some((p) => paths.has(p) || [...paths].some((q) => p.startsWith(q + '.') || p.startsWith(q + '['))));
  if (mine.length === 0) return null;
  return (
    <ul className="mt-5 space-y-1.5" aria-label="Avisos de este paso">
      {mine.map((i, k) => (
        <li key={k} className={`text-xs rounded-lg border px-3 py-2 flex items-start gap-2 ${i.severity === 'error' ? 'border-red-500/30 bg-red-500/5 text-red-200' : i.severity === 'warning' ? 'border-amber-500/25 bg-amber-500/5 text-amber-200' : 'border-white/10 bg-white/[0.02] text-slate-300'}`}>
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );
};

const AiPrefill: React.FC<{ value: string; onChange: (v: string) => void; busy: boolean; disabled: boolean; costHint?: string; onRun: () => void; onCancel: () => void }> = ({ value, onChange, busy, disabled, costHint, onRun, onCancel }) => (
  <div className="mb-6 rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-500/[0.07] to-purple-500/[0.05] p-4">
    <p className="text-sm font-bold text-white flex items-center gap-1.5"><Sparkles size={14} className="text-cyan-300" /> ¿Prefieres contarlo con tus palabras? <span className="font-normal text-slate-500">(opcional)</span></p>
    <p className="text-[11px] text-slate-400 mt-1 mb-2">Describe el evento y la IA propondrá valores. Verás cada propuesta con su justificación y decidirás cuáles aplicar; nada se cambia sin tu aprobación.</p>
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={3}
      maxLength={2000}
      aria-label="Describe tu evento"
      placeholder="Ej.: Concierto al aire libre para unas 8.000 personas, escenario de 14 m, público hasta 60 m, ambiente de verano."
      className="w-full resize-none bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-cyan-500/60"
    />
    <div className="mt-2 flex flex-wrap items-center gap-3">
      {busy ? (
        <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-200 text-xs font-bold">Cancelar</button>
      ) : (
        <button type="button" onClick={onRun} disabled={disabled || value.trim().length < 10} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 text-black text-xs font-bold hover:bg-cyan-400 disabled:opacity-40"><Sparkles size={13} /> Pedir sugerencias</button>
      )}
      {costHint && <span className="text-[10px] text-slate-500">{costHint}</span>}
    </div>
  </div>
);

interface AiResultProps {
  inventory: AppInventory;
  draft: AppState;
  busy: boolean;
  progress: ProgressEvent[];
  error: string | null;
  summary?: string;
  proposals: ValidatedProposal[];
  rejected: RejectedProposal[];
  questions: string[];
  state: Record<string, ProposalState>;
  onChange: (id: string, s: ProposalState) => void;
  onApply: () => number;
}
const AiResult: React.FC<AiResultProps> = ({ inventory, draft, busy, progress, error, summary, proposals, rejected, questions, state, onChange, onApply }) => {
  const [appliedN, setAppliedN] = useState<number | null>(null);
  const pending = proposals.filter((p) => state[p.id]?.decision && state[p.id]?.decision !== 'rejected' && (!p.requiresConfirmation || state[p.id]?.confirmed)).length;
  return (
    <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3" aria-live="polite">
      <ProgressTimeline events={progress} busy={busy} />
      {error && (
        <div role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
          {error} <span className="text-red-200/70">Puedes reintentarlo o continuar con los pasos manuales.</span>
        </div>
      )}
      {!busy && (proposals.length > 0 || summary || questions.length > 0 || rejected.length > 0) && (
        <ProposalList inventory={inventory} draft={draft as StateLike} summary={summary} proposals={proposals} rejected={rejected} questions={questions} state={state} onChange={onChange} />
      )}
      {!busy && proposals.length > 0 && (
        <div className="flex items-center gap-3">
          <button type="button" disabled={pending === 0} onClick={() => setAppliedN(onApply())} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-bold hover:bg-emerald-400 disabled:opacity-40">
            <Check size={13} /> Pasar al borrador ({pending})
          </button>
          {appliedN !== null && <span className="text-[11px] text-emerald-300">{appliedN} valor(es) pasados al borrador; verás su marca «IA» en los pasos.</span>}
        </div>
      )}
    </div>
  );
};

interface ReviewPanelProps {
  inventory: AppInventory;
  changes: ReturnType<typeof diffStates>;
  hasErrors: boolean;
  errors: Record<string, string>;
  issues: Issue[];
  busy: null | 'ai' | 'engine' | 'sizing';
  progress: ProgressEvent[];
  review: null | { before: CalculationResult; after: CalculationResult; findings: Finding[]; checks: Comparison[]; issues: Issue[]; limits: string[] };
  onRun: () => void;
  configure?: { costHint?: string; onAsk: () => void };
  aiMode: null | 'prefill' | 'review';
  aiBusy: boolean;
  aiProps: Omit<AiResultProps, 'inventory' | 'busy' | 'progress'>;
  confirmChanges: string[];
  safetyAck: boolean;
  onSafetyAck: (v: boolean) => void;
  fromAiPaths: Set<string>;
  onExport: () => void;
  onDiscard: () => void;
}

const SECTION_LABEL: Record<string, string> = {
  env: 'Entorno', venue: 'Recinto', main: 'Sistema principal y subgraves', monitors: 'Monitores', control: 'Consola y red', targets: 'Objetivos', delays: 'Torres de delay', infra: 'Rigging, electricidad y red', beamforming: 'Beamforming', internal: 'Otros',
};

const ReviewPanel: React.FC<ReviewPanelProps> = ({ inventory, changes, hasErrors, errors, issues, busy, progress, review, onRun, configure, aiMode, aiBusy, aiProps, confirmChanges, safetyAck, onSafetyAck, fromAiPaths, onExport, onDiscard }) => {
  const grouped = useMemo(() => {
    const g = new Map<string, { spec?: ParamSpec; c: (typeof changes)[number] }[]>();
    for (const c of changes) {
      const spec = getParamSpec(inventory, c.path);
      const sec = spec?.section ?? 'internal';
      g.set(sec, [...(g.get(sec) ?? []), { spec, c }]);
    }
    return [...g.entries()];
  }, [changes, inventory]);

  const row = (label: string, a: string, b: string) => (
    <tr key={label} className="border-t border-white/5"><td className="py-1.5 pr-3 text-slate-400">{label}</td><td className="py-1.5 pr-3 font-mono text-slate-300">{a}</td><td className="py-1.5 font-mono text-white">{b}</td></tr>
  );

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg md:text-xl font-bold text-white mb-1">Revisión de la configuración</h3>
        <p className="text-sm text-slate-400">Revisa lo que cambiará antes de aplicarlo. Puedes volver a cualquier paso, comprobar el resultado con el motor y deshacer después.</p>
      </div>

      {hasErrors && (
        <div role="alert" className="text-xs text-red-200 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
          Hay valores no válidos que impiden aplicar: {Object.entries(errors).slice(0, 4).map(([p, m]) => `${getParamSpec(inventory, p)?.label ?? p} (${m})`).join('; ')}.
        </div>
      )}

      <section aria-label="Cambios">
        <h4 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Cambios respecto al proyecto actual ({changes.length})</h4>
        {changes.length === 0 ? (
          <p className="text-sm text-slate-500">No has cambiado ningún valor. Puedes comprobar el proyecto con el motor o terminar.</p>
        ) : (
          <div className="space-y-3">
            {grouped.map(([sec, items]) => (
              <div key={sec}>
                <p className="text-[11px] font-bold text-slate-400 mb-1">{SECTION_LABEL[sec] ?? sec}</p>
                <ul className="space-y-0.5">
                  {items.map(({ spec, c }) => (
                    <li key={c.path} className="font-mono text-[11px] text-slate-500">
                      <span className="text-slate-300 font-sans">{spec?.label ?? c.path}</span>: {fmt(c.before, spec?.unit)} → <span className="text-cyan-300">{fmt(c.after, spec?.unit)}</span>
                      {fromAiPaths.has(c.path) && <span className="ml-1.5 text-cyan-300 font-sans">· sugerido por la IA</span>}
                      {spec?.aiAccess === 'confirm' && <span className="ml-1.5 text-amber-400 font-sans">· verificar</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Comprobación con el motor" className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onRun} disabled={!!busy || hasErrors} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white text-sm font-bold hover:bg-white/15 disabled:opacity-40">
            {busy === 'engine' ? <Loader2 size={14} className="animate-spin" /> : <Calculator size={14} />} Comprobar con el motor
          </button>
          {configure && (
            <button type="button" onClick={configure.onAsk} disabled={!!busy || hasErrors} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-sm font-bold hover:bg-cyan-500/25 disabled:opacity-40">
              {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Pedir revisión a la IA
            </button>
          )}
          {configure?.costHint && <span className="text-[10px] text-slate-500">{configure.costHint}</span>}
        </div>
        {progress.length > 0 && <ProgressTimeline events={progress} busy={!!busy} />}

        {review && (
          <>
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[10px] uppercase tracking-wider text-slate-500"><th className="pb-1 font-bold">Resultado del motor</th><th className="pb-1 font-bold">Antes</th><th className="pb-1 font-bold">Con los cambios</th></tr></thead>
              <tbody>
                {row('Margen sobre el objetivo', `${review.before.acousticAnalysis.systemHeadroom.toFixed(1)} dB`, `${review.after.acousticAnalysis.systemHeadroom.toFixed(1)} dB`)}
                {row('Cobertura (−6 dB)', `${review.before.acousticAnalysis.coverageDepth.toFixed(0)} m`, `${review.after.acousticAnalysis.coverageDepth.toFixed(0)} m`)}
                {row('STI', review.before.acousticAnalysis.sti.toFixed(2), review.after.acousticAnalysis.sti.toFixed(2))}
                {row('Rigging (carga por punto)', `${review.before.logistics.riggingAnalysis.loadPerPoint} kg`, `${review.after.logistics.riggingAnalysis.loadPerPoint} kg`)}
                {row('Peso total', `${review.before.logistics.totalWeight} kg`, `${review.after.logistics.totalWeight} kg`)}
                {row('Corriente total', `${review.before.logistics.powerAnalysis.totalAmps} A`, `${review.after.logistics.powerAnalysis.totalAmps} A`)}
              </tbody>
            </table>
            <FindingsPanel findings={review.findings} checks={review.checks} statusText="Análisis completado" technical={{ limitations: review.limits, engine: engineSummary(review.after) }} />
          </>
        )}
      </section>

      {aiMode === 'review' && (aiProps.proposals.length > 0 || aiProps.summary || aiProps.error || aiBusy) && (
        <section aria-label="Revisión de la IA" className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <h4 className="text-xs font-bold uppercase tracking-widest text-slate-500">Revisión de la IA</h4>
          <AiResult inventory={inventory} busy={aiBusy} progress={progress} {...aiProps} />
        </section>
      )}

      {issues.length > 0 && !review && (
        <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5"><AlertTriangle size={12} /> {issues.length} incidencia(s) detectadas por las reglas; compruébalas con el motor.</p>
      )}

      {confirmChanges.length > 0 && (
        <label className="flex items-start gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2.5 cursor-pointer">
          <input type="checkbox" checked={safetyAck} onChange={(e) => onSafetyAck(e.target.checked)} className="mt-0.5" />
          <span><ShieldAlert size={13} className="inline mr-1" />Has cambiado datos de seguridad o logística ({confirmChanges.join(', ')}). Confirmo que los he verificado con el recinto, el rigger o el fabricante.</span>
        </label>
      )}

      <div className="flex flex-wrap gap-3 text-[11px]">
        <button type="button" onClick={onExport} className="text-slate-500 hover:text-white underline">Exportar registro de la sesión (JSON)</button>
        <button type="button" onClick={onDiscard} className="text-slate-500 hover:text-red-300 underline">Descartar el borrador y empezar de nuevo</button>
      </div>
    </div>
  );
};
