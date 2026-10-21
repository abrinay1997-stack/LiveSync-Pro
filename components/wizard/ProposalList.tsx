import React, { useState } from 'react';
import { AlertTriangle, Check, HelpCircle, Pencil, ShieldAlert, X } from 'lucide-react';
import type { AppInventory, ProposalBasis, RejectedProposal, ValidatedProposal } from '../../shared/schema/types';
import { getByPath, getParamSpec, validateValue, type StateLike } from '../../shared/schema/validate';

export type Decision = 'accepted' | 'rejected' | 'adjusted';
export interface ProposalState {
  decision?: Decision;
  /** Valor ajustado por el usuario (decision 'adjusted'). */
  value?: unknown;
  /** Confirmación explícita de una propuesta que afecta a seguridad o logística. */
  confirmed?: boolean;
}

interface ProposalListProps {
  inventory: AppInventory;
  /** Borrador actual (para mostrar el valor de partida de cada propuesta). */
  draft: StateLike;
  summary?: string;
  proposals: ValidatedProposal[];
  rejected: RejectedProposal[];
  questions: string[];
  state: Record<string, ProposalState>;
  onChange: (id: string, next: ProposalState) => void;
}

const BASIS: Record<ProposalBasis, string> = {
  user_request: 'Tu solicitud',
  project_state: 'Tu proyecto',
  engine_rule: 'Regla del motor',
  documentation: 'Documentación',
  assumption: 'Supuesto',
};
const CONF: Record<ValidatedProposal['confidence'], string> = { high: 'Confianza alta', medium: 'Confianza media', low: 'Confianza baja' };

const show = (v: unknown, unit?: string) => `${typeof v === 'string' ? v : JSON.stringify(v)}${unit ? ` ${unit}` : ''}`;

/**
 * Propuestas de la IA ya validadas por el sistema. Muestra "valor actual → propuesto" con su justificación y permite
 * aceptar, rechazar o ajustar cada una; las que afectan a seguridad o logística exigen una confirmación aparte.
 * Las descartadas por la validación se listan con su motivo (nunca se aplican).
 */
export const ProposalList: React.FC<ProposalListProps> = ({ inventory, draft, summary, proposals, rejected, questions, state, onChange }) => {
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [adjustText, setAdjustText] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);

  const acceptable = proposals.filter((p) => !p.requiresConfirmation && state[p.id]?.decision === undefined);
  const decided = (p: ValidatedProposal) => state[p.id]?.decision;

  return (
    <div className="space-y-3">
      {summary && <p className="text-sm text-slate-300 leading-relaxed">{summary}</p>}

      {proposals.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-500">{proposals.length} propuesta(s) validadas por el sistema.</span>
          {acceptable.length > 0 && (
            <button type="button" onClick={() => acceptable.forEach((p) => onChange(p.id, { decision: 'accepted' }))} className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300">
              Aceptar las que no afectan a seguridad ({acceptable.length})
            </button>
          )}
        </div>
      )}

      <ul className="space-y-2">
        {proposals.map((p) => {
          const spec = getParamSpec(inventory, p.path);
          const st = state[p.id] ?? {};
          const current = getByPath(draft, p.path);
          const d = decided(p);
          return (
            <li key={p.id} className={`rounded-xl border px-3.5 py-3 ${d === 'accepted' || d === 'adjusted' ? 'border-emerald-500/30 bg-emerald-500/5' : d === 'rejected' ? 'border-white/5 bg-white/[0.01] opacity-60' : 'border-cyan-500/20 bg-cyan-500/[0.04]'}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-bold text-white">{spec?.label ?? p.path}</p>
                <p className="font-mono text-xs">
                  <span className="text-slate-500">{show(current, spec?.unit)}</span> <span className="text-slate-600">→</span>{' '}
                  <span className="text-cyan-300 font-bold">{show(st.decision === 'adjusted' ? st.value : p.value, spec?.unit)}</span>
                </p>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed mt-1">{p.rationale}</p>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {p.basis.map((b) => <span key={b} className="px-1.5 py-0.5 rounded-md bg-white/5 text-[10px] text-slate-400">{BASIS[b]}</span>)}
                <span className="px-1.5 py-0.5 rounded-md bg-white/5 text-[10px] text-slate-400">{CONF[p.confidence]}</span>
              </div>
              {p.warnings.map((w, i) => <p key={i} className="text-[11px] text-amber-300/90 mt-1 flex items-center gap-1"><AlertTriangle size={11} /> {w}</p>)}

              {p.requiresConfirmation && (
                <label className="mt-2 flex items-start gap-2 text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-2 cursor-pointer">
                  <input type="checkbox" checked={!!st.confirmed} onChange={(e) => onChange(p.id, { ...st, confirmed: e.target.checked })} className="mt-0.5" />
                  <span><ShieldAlert size={12} className="inline mr-1" />Afecta a la seguridad o a la logística. Confirmo que he verificado este valor con el recinto, el rigger o el fabricante.</span>
                </label>
              )}

              {adjusting === p.id ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    aria-label={`Valor ajustado de ${spec?.label ?? p.path}`}
                    value={adjustText}
                    onChange={(e) => { setAdjustText(e.target.value); setAdjustError(null); }}
                    className="bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono w-32 outline-none focus:border-cyan-500/60"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const check = spec ? validateValue(spec, adjustText.trim() === '' ? '' : Number.isFinite(Number(adjustText)) && spec.kind !== 'string' && spec.kind !== 'catalog' && spec.kind !== 'enum' ? Number(adjustText) : adjustText, inventory) : null;
                      if (!check || check.ok === false) { setAdjustError(check && check.ok === false ? check.message : 'Parámetro desconocido'); return; }
                      onChange(p.id, { ...st, decision: 'adjusted', value: check.value });
                      setAdjusting(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500 text-black text-xs font-bold hover:bg-cyan-400"
                  >Guardar ajuste</button>
                  <button type="button" onClick={() => setAdjusting(null)} className="px-2 py-1.5 text-xs text-slate-400 hover:text-white">Cancelar</button>
                  {adjustError && <span role="alert" className="text-[11px] text-red-400">{adjustError}</span>}
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => onChange(p.id, { ...st, decision: 'accepted' })} aria-pressed={d === 'accepted'} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold ${d === 'accepted' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200' : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'}`}><Check size={12} /> Aceptar</button>
                  <button type="button" onClick={() => { setAdjusting(p.id); setAdjustText(String(st.value ?? p.value)); setAdjustError(null); }} aria-pressed={d === 'adjusted'} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold ${d === 'adjusted' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200' : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'}`}><Pencil size={12} /> Ajustar</button>
                  <button type="button" onClick={() => onChange(p.id, { ...st, decision: 'rejected' })} aria-pressed={d === 'rejected'} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold ${d === 'rejected' ? 'bg-white/10 border-white/20 text-white' : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'}`}><X size={12} /> Rechazar</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {questions.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-200 mb-1"><HelpCircle size={13} className="text-cyan-300" /> Para afinar, la IA necesita saber:</p>
          <ul className="list-disc ml-5 space-y-0.5 text-xs text-slate-400">{questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
        </div>
      )}

      {rejected.length > 0 && (
        <details className="text-[11px] text-slate-500">
          <summary className="cursor-pointer select-none">{rejected.length} propuesta(s) descartada(s) por la validación</summary>
          <ul className="mt-1.5 space-y-1">
            {rejected.map((r, i) => <li key={i}><span className="font-mono text-slate-400">{r.path}</span> — {r.message}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
};
