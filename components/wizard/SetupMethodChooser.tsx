import React, { useEffect } from 'react';
import { SlidersHorizontal, Sparkles, X } from 'lucide-react';

interface SetupMethodChooserProps {
  projectName: string;
  onManual: () => void;
  onAssisted: () => void;
  /** Plan Gratis: las sugerencias de la IA gastan las preguntas de bienvenida (el asistente guiado funciona sin ellas). */
  freePlan?: boolean;
}

/**
 * Paso 2 de la creación de un proyecto: elegir cómo configurarlo. El proyecto ya existe (con los valores por
 * defecto); cerrar esta ventana equivale a "manual" y no pierde nada.
 */
export const SetupMethodChooser: React.FC<SetupMethodChooserProps> = ({ projectName, onManual, onAssisted, freePlan }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onManual();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onManual]);

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-white/10 rounded-2xl p-6 md:p-8 shadow-2xl animate-in zoom-in-95 duration-200">
        <button onClick={onManual} className="absolute top-4 right-4 p-2 rounded-full text-slate-500 hover:text-white hover:bg-white/10" aria-label="Cerrar y configurar manualmente">
          <X size={20} />
        </button>
        <p className="text-[11px] uppercase tracking-widest font-bold text-emerald-400 mb-1">Proyecto creado</p>
        <h2 id="setup-title" className="text-2xl font-bold text-white mb-1">¿Cómo quieres configurar «{projectName}»?</h2>
        <p className="text-sm text-slate-400 mb-6">Puedes cambiar de método cuando quieras: el asistente también está disponible dentro del proyecto.</p>

        <div className="grid md:grid-cols-2 gap-4">
          <button
            onClick={onManual}
            className="text-left rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/25 p-5 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-3 text-slate-300"><SlidersHorizontal size={20} /></div>
            <h3 className="text-white font-bold mb-1">Configurar manualmente</h3>
            <p className="text-xs text-slate-400 leading-relaxed">La pantalla de configuración de siempre, con todos los controles avanzados. Ideal si ya conoces el sistema.</p>
          </button>

          <button
            onClick={onAssisted}
            className="text-left rounded-2xl border border-cyan-500/40 bg-gradient-to-br from-cyan-500/10 to-purple-500/10 hover:from-cyan-500/20 hover:to-purple-500/20 hover:border-cyan-400/70 p-5 transition-all shadow-[0_0_30px_rgba(6,182,212,0.08)]"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center mb-3 text-cyan-300"><Sparkles size={20} /></div>
            <h3 className="text-white font-bold mb-1">Configurar con asistencia de IA</h3>
            <p className="text-xs text-slate-300 leading-relaxed">Te acompaña paso a paso con preguntas sencillas, propone valores recomendados y te deja revisar y deshacer cada cambio.</p>
          </button>
        </div>

        {freePlan && (
          <p className="mt-4 text-[11px] text-slate-500">
            En el plan Gratis, las sugerencias de la IA usan tus preguntas de bienvenida; el asistente paso a paso funciona también sin ellas.
          </p>
        )}
      </div>
    </div>
  );
};
