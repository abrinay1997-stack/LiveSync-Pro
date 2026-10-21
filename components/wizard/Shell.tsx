import React from 'react';
import { ArrowLeft, X } from 'lucide-react';

interface ShellProps {
  /** 0–100. */
  percent: number;
  title: string;
  canGoBack: boolean;
  onBack: () => void;
  onClose: () => void;
  /** Mensaje bajo la pantalla (p. ej. «Enter para continuar»). */
  footer?: React.ReactNode;
  /** Sin barra ni porcentaje (el análisis guiado no tiene pasos). */
  hideProgress?: boolean;
  children: React.ReactNode;
}

/**
 * Marco del asistente: lienzo casi negro, barra de porcentaje de 2 px arriba, atrás/cerrar en las esquinas y el
 * contenido centrado. Nada más: una pregunta por pantalla.
 */
export const Shell: React.FC<ShellProps> = ({ percent, title, canGoBack, onBack, onClose, footer, hideProgress, children }) => (
  <div className="fixed inset-0 z-[130] flex flex-col bg-[#0a0a0a] text-white" role="dialog" aria-modal="true" aria-label={`Asistente de configuración: ${title}`}>
    {hideProgress ? (
      <div className="h-[2px] w-full" aria-hidden />
    ) : (
      <div className="h-[2px] w-full bg-white/10" role="progressbar" aria-label="Progreso del asistente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="h-full bg-white transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} />
      </div>
    )}
    <header className="flex items-center justify-between px-4 py-3 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        disabled={!canGoBack}
        aria-label="Atrás"
        className="rounded-full p-2 text-neutral-500 transition-colors hover:bg-white/5 hover:text-white disabled:pointer-events-none disabled:opacity-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      >
        <ArrowLeft size={18} />
      </button>
      <p className="max-w-[50%] truncate text-xs text-neutral-600" title={title}>{title}</p>
      <div className="flex items-center gap-2">
        {!hideProgress && <span className="text-xs tabular-nums text-neutral-500" aria-hidden>{percent} %</span>}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar el asistente (se conserva el borrador)"
          className="rounded-full p-2 text-neutral-500 transition-colors hover:bg-white/5 hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <X size={18} />
        </button>
      </div>
    </header>
    {/* m-auto centra el contenido y, si es más alto que la pantalla, lo deja desplazable desde arriba (items-center lo cortaría). */}
    <main className="flex flex-1 overflow-y-auto px-6 pb-10">
      <div className="m-auto w-full max-w-md py-6 text-center">{children}</div>
    </main>
    {footer && <footer className="px-6 pb-5 text-center text-xs text-neutral-600">{footer}</footer>}
  </div>
);

/** Título y línea de ayuda de una pantalla. */
export const Heading: React.FC<{ title: string; hint?: string; id?: string }> = ({ title, hint, id }) => (
  <div className="mb-8 space-y-2">
    <h2 id={id} className="text-2xl font-semibold leading-snug tracking-tight text-white sm:text-3xl">{title}</h2>
    {hint && <p className="mx-auto max-w-sm text-sm leading-relaxed text-neutral-500">{hint}</p>}
  </div>
);
