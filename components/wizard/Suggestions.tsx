import React, { useState } from 'react';
import { Check, Lock, Pencil } from 'lucide-react';
import type { AppInventory, ProposalBasis, RejectedProposal, ValidatedProposal } from '../../shared/schema/types';
import { getByPath, getParamSpec, validateValue, type StateLike } from '../../shared/schema/validate';
import { cx, inputCls } from './ui';

export type Decision = 'accepted' | 'rejected' | 'adjusted';
export interface ProposalState {
  decision?: Decision;
  /** Valor ajustado por el usuario (decision 'adjusted'). */
  value?: unknown;
  /** Confirmación explícita de una propuesta que afecta a seguridad o logística. */
  confirmed?: boolean;
}

interface SuggestionsProps {
  inventory: AppInventory;
  /** Borrador actual (para mostrar el valor de partida de cada propuesta). */
  draft: StateLike;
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
export const isSelected = (s?: ProposalState) => s?.decision === 'accepted' || s?.decision === 'adjusted';

/**
 * Sugerencias de la IA ya validadas por el sistema, una por fila: casilla para usarla, «valor actual → propuesto» y
 * su justificación. Las que afectan a seguridad o logística exigen una confirmación aparte; las descartadas por la
 * validación se listan con su motivo (nunca se aplican).
 */
export const Suggestions: React.FC<SuggestionsProps> = ({ inventory, draft, proposals, rejected, questions, state, onChange }) => {
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  return (
    <div className="space-y-5 text-left">
      <ul className="space-y-1">
        {proposals.map((p) => {
          const spec = getParamSpec(inventory, p.path);
          const st = state[p.id] ?? {};
          const current = getByPath(draft, p.path);
          const on = isSelected(st);
          const label = spec?.label ?? p.path;
          const same = JSON.stringify(current) === JSON.stringify(p.value);
          return (
            <li key={p.id} className="rounded-xl px-3 py-3 transition-colors hover:bg-white/[0.03]">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={`Usar: ${label}`}
                  onClick={() => onChange(p.id, { ...st, decision: on ? 'rejected' : 'accepted' })}
                  className={cx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/40', on ? 'border-neutral-100 bg-neutral-100 text-neutral-900' : 'border-white/20 text-transparent hover:border-white/40')}
                >
                  <Check size={13} strokeWidth={3} />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-sm font-semibold text-white">{label}</p>
                    <p className="font-mono text-xs">
                      <span className="text-neutral-500">{show(current, spec?.unit)}</span> <span className="text-neutral-600">→</span>{' '}
                      <span className="font-semibold text-white">{show(st.decision === 'adjusted' ? st.value : p.value, spec?.unit)}</span>
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-neutral-500">{p.rationale}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-600">
                    <span>{p.basis.map((b) => BASIS[b]).join(' · ')}</span>
                    <span>·</span>
                    <span>{CONF[p.confidence]}</span>
                    <button
                      type="button"
                      onClick={() => { setEditing(editing === p.id ? null : p.id); setText(String(st.value ?? p.value)); setEditError(null); }}
                      className="ml-auto inline-flex items-center gap-1 text-neutral-500 hover:text-white"
                      aria-label={`Ajustar ${label}`}
                    >
                      <Pencil size={11} /> Ajustar
                    </button>
                  </p>
                  {p.warnings.map((w, i) => <p key={i} className="mt-1 text-[11px] text-amber-400/90">{w}</p>)}

                  {p.requiresConfirmation && on && (
                    <label className="mt-2 flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-amber-300/90">
                      <input type="checkbox" checked={!!st.confirmed} onChange={(e) => onChange(p.id, { ...st, confirmed: e.target.checked })} className="mt-0.5" />
                      <span><Lock size={11} className="mr-1 inline" />Afecta a la seguridad o a la logística: confirmo que lo verifiqué con el recinto, el rigger o el fabricante.</span>
                    </label>
                  )}
                  {p.requiresConfirmation && !on && !same && <p className="mt-1 text-[11px] text-neutral-600"><Lock size={11} className="mr-1 inline" />Afecta a la seguridad: requiere tu confirmación.</p>}

                  {editing === p.id && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input aria-label={`Valor ajustado de ${label}`} value={text} onChange={(e) => { setText(e.target.value); setEditError(null); }} className={cx(inputCls, 'w-32 px-3 py-1.5 text-sm font-mono')} />
                      <button
                        type="button"
                        onClick={() => {
                          const raw = text.trim() === '' ? '' : Number.isFinite(Number(text)) && spec && ['number', 'integer', 'boolean'].includes(spec.kind) ? Number(text) : text;
                          const check = spec ? validateValue(spec, raw, inventory) : null;
                          if (!check || check.ok === false) { setEditError(check && check.ok === false ? check.message : 'Parámetro desconocido'); return; }
                          onChange(p.id, { ...st, decision: 'adjusted', value: check.value });
                          setEditing(null);
                        }}
                        className="rounded-lg bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-white"
                      >Guardar</button>
                      {editError && <span role="alert" className="text-xs text-red-400">{editError}</span>}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {questions.length > 0 && (
        <div className="rounded-xl border border-white/10 px-4 py-3">
          <p className="mb-1 text-xs font-semibold text-neutral-300">Para afinar, necesito saber</p>
          <ul className="ml-4 list-disc space-y-0.5 text-xs text-neutral-500">{questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
        </div>
      )}

      {rejected.length > 0 && (
        <details className="text-xs text-neutral-600">
          <summary className="cursor-pointer select-none">{rejected.length} sugerencia(s) descartada(s) por la validación</summary>
          <ul className="mt-2 space-y-1">
            {rejected.map((r, i) => <li key={i}><span className="font-mono text-neutral-400">{r.path}</span> — {r.message}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
};
