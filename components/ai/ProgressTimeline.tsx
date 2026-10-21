import React from 'react';
import { AlertTriangle, Check, Loader2, X } from 'lucide-react';
import type { ProgressEvent, ProgressStepId } from '../../shared/schema/types';

interface ProgressTimelineProps {
  events: ProgressEvent[];
  /** El análisis sigue en curso: el último paso iniciado se muestra con el indicador de actividad. */
  busy: boolean;
  className?: string;
}

/** Último evento de cada paso, en el orden en que aparecieron. */
export function foldProgress(events: ProgressEvent[]): ProgressEvent[] {
  const order: ProgressStepId[] = [];
  const last = new Map<ProgressStepId, ProgressEvent>();
  for (const e of events) {
    if (!last.has(e.step)) order.push(e.step);
    last.set(e.step, e);
  }
  return order.map((s) => last.get(s)!);
}

/**
 * Línea de tiempo de lo que está haciendo el asistente. Cada fila corresponde a una operación realmente ejecutada
 * (el Worker o el cliente la emiten al ejecutarla y con su duración medida): nunca se rellena con pasos supuestos.
 */
export const ProgressTimeline: React.FC<ProgressTimelineProps> = ({ events, busy, className = '' }) => {
  const rows = foldProgress(events);
  if (rows.length === 0) return null;
  return (
    <ol className={`space-y-1 text-[11px] ${className}`} aria-live="polite" aria-label="Progreso del análisis">
      {rows.map((e) => {
        const running = e.status === 'start' && busy;
        return (
          <li key={e.step} className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0" aria-hidden>
              {running ? (
                <Loader2 size={12} className="animate-spin text-cyan-400" />
              ) : e.status === 'ok' ? (
                <Check size={12} className="text-emerald-400" />
              ) : e.status === 'warn' ? (
                <AlertTriangle size={12} className="text-amber-400" />
              ) : e.status === 'fail' ? (
                <X size={12} className="text-red-400" />
              ) : (
                <span className="inline-block w-3 text-center text-slate-600">·</span>
              )}
            </span>
            <span className={running ? 'text-slate-200' : e.status === 'fail' ? 'text-red-300' : e.status === 'warn' ? 'text-amber-200/90' : 'text-slate-400'}>
              {e.label}
              {e.detail ? <span className="text-slate-500"> · {e.detail}</span> : null}
              {typeof e.ms === 'number' && !running ? <span className="text-slate-600"> · {e.ms < 1000 ? `${Math.round(e.ms)} ms` : `${(e.ms / 1000).toFixed(1)} s`}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
