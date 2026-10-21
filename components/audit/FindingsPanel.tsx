import React, { useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronDown, Download, Info, Lightbulb, RotateCcw, XCircle } from 'lucide-react';
import type { Comparison, ConfigChangeSet, Finding, FindingClass, FindingSeverity } from '../../shared/schema/types';
import { countBySeverity } from '../../lib/audit/findings';

interface FindingsPanelProps {
  findings: Finding[];
  /** Pruebas de coherencia ejecutadas (superadas, fallidas y no concluyentes). */
  checks?: Comparison[];
  /** Cambios aplicados con el asistente (los más recientes primero) y su reversión. */
  changes?: ConfigChangeSet[];
  onUndo?: (changeSetId: string) => void;
  /** Datos técnicos completos para la vista ampliada (p. ej. el registro de la ejecución). */
  technical?: unknown;
  onExport?: () => void;
  /** Estado del análisis ("Análisis completado", "Analizando…") */
  statusText?: string;
  className?: string;
}

const SEV: Record<FindingSeverity, { label: string; icon: React.ReactNode; box: string; chip: string }> = {
  critical: { label: 'Críticos', icon: <AlertOctagon size={14} className="text-red-400" />, box: 'border-red-500/30 bg-red-500/5', chip: 'bg-red-500/15 text-red-300 border-red-500/30' },
  warning: { label: 'Avisos', icon: <AlertTriangle size={14} className="text-amber-400" />, box: 'border-amber-500/25 bg-amber-500/5', chip: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  recommendation: { label: 'Recomendaciones', icon: <Lightbulb size={14} className="text-cyan-400" />, box: 'border-cyan-500/20 bg-cyan-500/5', chip: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
  info: { label: 'Información', icon: <Info size={14} className="text-slate-400" />, box: 'border-white/10 bg-white/[0.02]', chip: 'bg-white/5 text-slate-300 border-white/10' },
};

const CLASS_LABEL: Record<FindingClass, string> = {
  config: 'Configuración',
  ux: 'Experiencia de uso',
  defect: 'Posible defecto',
  engine_limit: 'Limitación del motor',
  ai_context: 'Contexto de la IA',
};

const SEVERITIES: FindingSeverity[] = ['critical', 'warning', 'recommendation', 'info'];
type Tab = 'findings' | 'tests' | 'changes';

const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/**
 * Panel de hallazgos y pruebas: jerarquía visual mínima (los críticos se distinguen de los avisos y de las
 * recomendaciones opcionales); el detalle de ingeniería queda plegado y en la vista ampliada.
 */
export const FindingsPanel: React.FC<FindingsPanelProps> = ({ findings, checks = [], changes = [], onUndo, technical, onExport, statusText, className = '' }) => {
  const [tab, setTab] = useState<Tab>('findings');
  const [hidden, setHidden] = useState<Set<FindingSeverity>>(new Set(['info']));
  const counts = useMemo(() => countBySeverity(findings), [findings]);
  const visible = findings.filter((f) => !hidden.has(f.severity));
  const passed = checks.filter((c) => c.pass === true).length;
  const failed = checks.filter((c) => c.pass === false).length;
  const inconclusive = checks.filter((c) => c.pass === null).length;

  const toggle = (s: FindingSeverity) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  const tabBtn = (id: Tab, label: string, badge?: number) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${tab === id ? 'bg-white/10 text-white' : 'text-slate-500 hover:text-slate-300'}`}
    >
      {label}
      {badge !== undefined && badge > 0 && <span className="ml-1.5 text-[10px] text-slate-400">{badge}</span>}
    </button>
  );

  return (
    <section className={`rounded-2xl border border-white/10 bg-slate-950/50 p-4 md:p-5 ${className}`} aria-label="Hallazgos y pruebas">
      <header className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-bold text-white">Hallazgos y pruebas</h3>
          {statusText && <p className="text-[11px] text-slate-500" role="status">{statusText}</p>}
        </div>
        <div className="flex items-center gap-1">
          {tabBtn('findings', 'Hallazgos', counts.critical + counts.warning)}
          {tabBtn('tests', 'Pruebas', failed)}
          {tabBtn('changes', 'Cambios', changes.length)}
        </div>
      </header>

      {tab === 'findings' && (
        <>
          <div className="flex flex-wrap gap-1.5 mb-3" role="group" aria-label="Filtrar por gravedad">
            {SEVERITIES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggle(s)}
                aria-pressed={!hidden.has(s)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold transition-opacity ${SEV[s].chip} ${hidden.has(s) ? 'opacity-40' : ''}`}
              >
                {SEV[s].icon} {SEV[s].label} <span className="opacity-80">{counts[s]}</span>
              </button>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="flex items-center gap-2 text-xs text-slate-400 py-3">
              <CheckCircle2 size={14} className="text-emerald-400" />
              {findings.length === 0 ? 'No se detectaron hallazgos con la configuración actual.' : 'No hay hallazgos en los niveles seleccionados.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {visible.map((f) => (
                <li key={f.id} className={`rounded-xl border ${SEV[f.severity].box}`}>
                  <details className="group">
                    <summary className="list-none cursor-pointer flex items-start gap-2 px-3 py-2.5">
                      <span className="mt-0.5 shrink-0">{SEV[f.severity].icon}</span>
                      <span className="flex-1 text-xs text-slate-200 leading-snug">{f.title}</span>
                      <span className="shrink-0 text-[10px] text-slate-500 hidden sm:inline">{CLASS_LABEL[f.class]}</span>
                      <ChevronDown size={14} className="shrink-0 text-slate-600 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="px-3 pb-3 pl-8 space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
                      {f.detail && f.detail !== f.title && <p>{f.detail}</p>}
                      {f.action && <p><strong className="text-slate-300">Qué hacer:</strong> {f.action}</p>}
                      {(f.expected !== undefined || f.obtained !== undefined) && (
                        <p className="font-mono text-[10px]">esperado {show(f.expected)} · obtenido {show(f.obtained)}</p>
                      )}
                      {f.paths && f.paths.length > 0 && <p className="font-mono text-[10px] text-slate-500">parámetros: {f.paths.join(', ')}</p>}
                      {f.reference && f.reference !== 'none' && <p className="text-[10px] text-slate-500">Referencia: {f.reference}</p>}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'tests' && (
        <>
          <p className="text-[11px] text-slate-500 mb-2">
            Pruebas de coherencia con fórmulas independientes: {passed} superadas, {failed} fallidas, {inconclusive} no concluyentes.
            No sustituyen la validación contra mediciones de campo.
          </p>
          {checks.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">Calcula el sistema para ejecutar las pruebas.</p>
          ) : (
            <ul className="space-y-1.5">
              {checks.map((c) => (
                <li key={c.id} className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px]">
                  <div className="flex items-start gap-2">
                    {c.pass === true ? <CheckCircle2 size={14} className="text-emerald-400 mt-0.5 shrink-0" /> : c.pass === false ? <XCircle size={14} className="text-red-400 mt-0.5 shrink-0" /> : <Info size={14} className="text-slate-500 mt-0.5 shrink-0" />}
                    <div className="flex-1">
                      <p className="text-slate-200">{c.title}</p>
                      <p className="text-slate-500 font-mono text-[10px]">
                        esperado {show(c.expected)}{c.unit ? ` ${c.unit}` : ''} · obtenido {show(c.obtained)}{c.unit ? ` ${c.unit}` : ''} · {c.criterion}
                      </p>
                      {c.pass === null && <p className="text-slate-500">No concluyente: {c.note ?? 'sin referencia fiable.'}</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'changes' && (
        <>
          {changes.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">Aún no se han aplicado cambios con el asistente.</p>
          ) : (
            <ul className="space-y-2">
              {changes.map((cs) => (
                <li key={cs.id} className={`rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 ${cs.undone ? 'opacity-50' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-200">{cs.label}{cs.undone ? ' (deshecho)' : ''}</p>
                      <p className="text-[10px] text-slate-500">{new Date(cs.at).toLocaleString()} · {cs.changes.length} cambio(s)</p>
                    </div>
                    {onUndo && !cs.undone && (
                      <button type="button" onClick={() => onUndo(cs.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300">
                        <RotateCcw size={12} /> Deshacer
                      </button>
                    )}
                  </div>
                  <ul className="mt-1.5 space-y-0.5">
                    {cs.changes.map((c, i) => (
                      <li key={i} className="font-mono text-[10px] text-slate-500">
                        {c.path}: {show(c.before)} → <span className="text-slate-300">{show(c.after)}</span> <span className="text-slate-600">({c.source})</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {(technical !== undefined || onExport) && (
        <details className="mt-3 text-[11px] text-slate-500">
          <summary className="cursor-pointer select-none">Detalle técnico</summary>
          <div className="mt-2 space-y-2">
            {onExport && (
              <button type="button" onClick={onExport} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300">
                <Download size={12} /> Exportar registro (JSON)
              </button>
            )}
            {technical !== undefined && (
              <pre className="max-h-64 overflow-auto rounded-lg bg-black/40 border border-white/5 p-2 text-[10px] text-slate-400">{JSON.stringify(technical, null, 1)}</pre>
            )}
          </div>
        </details>
      )}
    </section>
  );
};
