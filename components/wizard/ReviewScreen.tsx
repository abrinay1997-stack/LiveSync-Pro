import React, { useMemo } from 'react';
import { Calculator, Loader2, ShieldAlert, Sparkles } from 'lucide-react';
import type { CalculationResult } from '../../types';
import type { AppInventory, Comparison, Finding, Issue, ParamSpec, ProgressEvent } from '../../shared/schema/types';
import { getParamSpec, type diffStates } from '../../shared/schema/validate';
import { engineSummary } from '../../lib/audit/findings';
import { ProgressTimeline } from '../ai/ProgressTimeline';
import { FindingsPanel } from '../audit/FindingsPanel';
import { Heading } from './Shell';
import { GhostButton, PrimaryButton } from './ui';

export interface ReviewData {
  before: CalculationResult;
  after: CalculationResult;
  findings: Finding[];
  checks: Comparison[];
  issues: Issue[];
  limits: string[];
}

interface ReviewScreenProps {
  inventory: AppInventory;
  changes: ReturnType<typeof diffStates>;
  hasErrors: boolean;
  errors: Record<string, string>;
  issues: Issue[];
  busy: null | 'ai' | 'engine' | 'sizing';
  progress: ProgressEvent[];
  review: ReviewData | null;
  onRun: () => void;
  onAskAi?: () => void;
  aiBusy: boolean;
  /** Sugerencias de la revisión con IA (ya renderizadas por el contenedor). */
  aiSection?: React.ReactNode;
  confirmChanges: string[];
  safetyAck: boolean;
  onSafetyAck: (v: boolean) => void;
  fromAiPaths: Set<string>;
  onApply: () => void;
  onExport: () => void;
  onDiscard: () => void;
  costHint?: string;
  /** Análisis guiado: textos propios (no hay preguntas respondidas, sino hallazgos del motor y propuestas de la IA). */
  analyze?: boolean;
}

const fmt = (v: unknown, unit?: string) => (v === undefined ? '—' : `${typeof v === 'string' ? v : JSON.stringify(v)}${unit ? ` ${unit}` : ''}`);

/** Última pantalla: lo que cambiará (antes → después), la comprobación con el motor y el botón de aplicar. */
export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  inventory, changes, hasErrors, errors, issues, busy, progress, review, onRun, onAskAi, aiBusy, aiSection, confirmChanges, safetyAck, onSafetyAck, fromAiPaths, onApply, onExport, onDiscard, costHint, analyze,
}) => {
  const rows = useMemo(() => changes.map((c) => ({ c, spec: getParamSpec(inventory, c.path) as ParamSpec | undefined })), [changes, inventory]);
  const row = (label: string, a: string, b: string) => (
    <tr key={label} className="border-t border-white/5">
      <td className="py-2 pr-3 text-left text-neutral-400">{label}</td>
      <td className="py-2 pr-3 text-right font-mono text-neutral-500">{a}</td>
      <td className="py-2 text-right font-mono text-white">{b}</td>
    </tr>
  );

  // En el análisis guiado el progreso real (con duraciones) va arriba mientras trabaja y, al terminar, queda plegado.
  const progressNode =
    progress.length === 0 ? null : analyze && !busy ? (
      <details className="text-xs text-neutral-500">
        <summary className="cursor-pointer select-none text-center">Cómo se hizo este análisis</summary>
        <div className="mt-3"><ProgressTimeline events={progress} busy={false} className="mx-auto max-w-sm" /></div>
      </details>
    ) : (
      <ProgressTimeline events={progress} busy={!!busy} className="mx-auto max-w-sm" />
    );

  return (
    <div className="space-y-8 text-left">
      <div className="text-center">
        {analyze ? (
          <Heading title="Análisis de tu diseño" hint="El motor calculó tu sistema y la IA leyó sus hallazgos. Abajo están los cambios que propone en tus parámetros: tú decides cuáles aplicar, y puedes deshacerlos después." />
        ) : (
          <Heading title="Revisemos los cambios" hint="Esto es lo que cambiará en tu proyecto. Puedes comprobarlo con el motor antes de aplicar, y deshacerlo después." />
        )}
      </div>

      {hasErrors && (
        <div role="alert" className="rounded-xl border border-red-500/30 px-4 py-3 text-xs text-red-300">
          Hay valores no válidos que impiden aplicar: {Object.entries(errors).slice(0, 4).map(([p, m]) => `${getParamSpec(inventory, p)?.label ?? p} (${m})`).join('; ')}.
        </div>
      )}

      {analyze && (
        <>
          {progressNode}
          {aiSection}
        </>
      )}

      <section aria-label="Cambios">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-neutral-600">Cambios respecto al proyecto actual ({changes.length})</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-neutral-500">{analyze ? 'Aún no hay cambios. Elige las sugerencias de la IA que quieras usar y aparecerán aquí.' : 'No cambiaste ningún valor. Puedes comprobar el proyecto con el motor o terminar.'}</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {rows.map(({ c, spec }) => (
              <li key={c.path} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-sm">
                <span className="text-neutral-300">
                  {spec?.label ?? c.path}
                  {fromAiPaths.has(c.path) && <span className="ml-2 text-[11px] text-neutral-600">sugerido por la IA</span>}
                  {spec?.aiAccess === 'confirm' && <span className="ml-2 text-[11px] text-amber-500/90">verificar</span>}
                </span>
                <span className="font-mono text-xs">
                  <span className="text-neutral-500">{fmt(c.before, spec?.unit)}</span> <span className="text-neutral-700">→</span> <span className="text-white">{fmt(c.after, spec?.unit)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Comprobación con el motor" className="space-y-4">
        <div className="flex flex-wrap items-center justify-center gap-1">
          <GhostButton onClick={onRun} disabled={!!busy || hasErrors} className="inline-flex items-center gap-2 border border-white/10 text-neutral-300">
            {busy === 'engine' ? <Loader2 size={14} className="animate-spin" /> : <Calculator size={14} />} Comprobar con el motor
          </GhostButton>
          {onAskAi && (
            <GhostButton onClick={onAskAi} disabled={!!busy || hasErrors} className="inline-flex items-center gap-2 border border-white/10 text-neutral-300">
              {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Pedir revisión a la IA
            </GhostButton>
          )}
        </div>
        {costHint && onAskAi && <p className="text-center text-[11px] text-neutral-600">{costHint}</p>}
        {!analyze && progressNode}

        {review && (
          <>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-neutral-600">
                  <th className="pb-1 text-left font-semibold">Resultado del motor</th>
                  <th className="pb-1 text-right font-semibold">Antes</th>
                  <th className="pb-1 text-right font-semibold">Con los cambios</th>
                </tr>
              </thead>
              <tbody>
                {row('Margen sobre el objetivo', `${review.before.acousticAnalysis.systemHeadroom.toFixed(1)} dB`, `${review.after.acousticAnalysis.systemHeadroom.toFixed(1)} dB`)}
                {row('Cobertura (−6 dB)', `${review.before.acousticAnalysis.coverageDepth.toFixed(0)} m`, `${review.after.acousticAnalysis.coverageDepth.toFixed(0)} m`)}
                {row('STI', review.before.acousticAnalysis.sti.toFixed(2), review.after.acousticAnalysis.sti.toFixed(2))}
                {row('Rigging (carga por punto)', `${review.before.logistics.riggingAnalysis.loadPerPoint} kg`, `${review.after.logistics.riggingAnalysis.loadPerPoint} kg`)}
                {row('Peso total', `${review.before.logistics.totalWeight} kg`, `${review.after.logistics.totalWeight} kg`)}
                {row('Corriente total', `${review.before.logistics.powerAnalysis.totalAmps} A`, `${review.after.logistics.powerAnalysis.totalAmps} A`)}
              </tbody>
            </table>
            <details className="text-xs text-neutral-500">
              <summary className="cursor-pointer select-none text-center">Ver hallazgos y pruebas ({review.findings.length})</summary>
              <div className="mt-3">
                <FindingsPanel findings={review.findings} checks={review.checks} statusText="Análisis completado" technical={{ limitations: review.limits, engine: engineSummary(review.after) }} />
              </div>
            </details>
          </>
        )}
        {!review && issues.length > 0 && <p className="text-center text-xs text-amber-500/90">{issues.length} aviso(s) de las reglas; compruébalos con el motor.</p>}
      </section>

      {!analyze && aiSection}

      {confirmChanges.length > 0 && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-500/30 px-4 py-3 text-xs leading-relaxed text-amber-200/90">
          <input type="checkbox" checked={safetyAck} onChange={(e) => onSafetyAck(e.target.checked)} className="mt-0.5" />
          <span><ShieldAlert size={13} className="mr-1 inline" />Cambiaste datos de seguridad o logística ({confirmChanges.join(', ')}). Confirmo que los verifiqué con el recinto, el rigger o el fabricante.</span>
        </label>
      )}

      <div className="space-y-3 text-center">
        <PrimaryButton onClick={onApply} disabled={hasErrors || (confirmChanges.length > 0 && !safetyAck) || !!busy} className="w-full sm:w-auto sm:min-w-[14rem]">
          {changes.length === 0 ? (analyze ? 'Cerrar sin cambios' : 'Terminar sin cambios') : `Aplicar ${changes.length} cambio${changes.length === 1 ? '' : 's'}`}
        </PrimaryButton>
        <p className="space-x-3 text-[11px]">
          <button type="button" onClick={onExport} className="text-neutral-600 underline hover:text-white">Exportar registro (JSON)</button>
          <button type="button" onClick={onDiscard} className="text-neutral-600 underline hover:text-red-300">Descartar el borrador</button>
        </p>
      </div>
    </div>
  );
};
