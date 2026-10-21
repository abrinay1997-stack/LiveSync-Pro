import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface SetupMethodChooserProps {
  projectName: string;
  onManual: () => void;
  onAssisted: () => void;
  /** Plan Gratis: las sugerencias de la IA gastan las preguntas de bienvenida (el asistente guiado funciona sin ellas). */
  freePlan?: boolean;
}

/**
 * Paso 2 de la creación de un proyecto: elegir cómo configurarlo. El proyecto ya existe (con los valores por
 * defecto); cerrar esta ventana equivale a "manual" y no pierde nada. Mismo estilo mínimo que el asistente.
 */
export const SetupMethodChooser: React.FC<SetupMethodChooserProps> = ({ projectName, onManual, onAssisted, freePlan }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onManual();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onManual]);

  const card =
    'group w-full rounded-2xl border border-white/10 px-5 py-5 text-left transition-colors hover:border-white/30 hover:bg-white/[0.03] outline-none focus-visible:ring-2 focus-visible:ring-white/40';

  return (
    <div className="fixed inset-0 z-[120] flex flex-col bg-[#0a0a0a] text-white" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <header className="flex justify-end px-4 py-3 sm:px-6">
        <button onClick={onManual} className="rounded-full p-2 text-neutral-500 transition-colors hover:bg-white/5 hover:text-white" aria-label="Cerrar y configurar manualmente">
          <X size={18} />
        </button>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 pb-16">
        <div className="w-full max-w-md text-center">
          <p className="mb-3 text-xs text-neutral-600">Proyecto creado</p>
          <h2 id="setup-title" className="mb-2 text-2xl font-semibold leading-snug tracking-tight sm:text-3xl">¿Cómo quieres configurar «{projectName}»?</h2>
          <p className="mb-8 text-sm text-neutral-500">Puedes cambiar de método cuando quieras.</p>

          <div className="space-y-3">
            <button onClick={onAssisted} className={card}>
              <h3 className="text-base font-semibold text-white">Configurar con asistencia de IA</h3>
              <p className="mt-1 text-sm leading-relaxed text-neutral-500">Una pregunta a la vez, con valores recomendados. Revisas todo antes de aplicar y puedes deshacerlo.</p>
            </button>
            <button onClick={onManual} className={card}>
              <h3 className="text-base font-semibold text-white">Configurar manualmente</h3>
              <p className="mt-1 text-sm leading-relaxed text-neutral-500">La pantalla de configuración de siempre, con todos los controles. Ideal si ya conoces el sistema.</p>
            </button>
          </div>

          {freePlan && <p className="mt-6 text-xs text-neutral-600">En el plan Gratis, las sugerencias de la IA usan tus preguntas de bienvenida; el asistente paso a paso funciona también sin ellas.</p>}
        </div>
      </main>
    </div>
  );
};
