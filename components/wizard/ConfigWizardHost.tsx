import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AppState, PlanFeatures } from '../../types';
import { api, streamConfigure } from '../../lib/api';
import type { WizardServices } from '../../lib/wizard/types';
import { ConfigWizard } from './ConfigWizard';

interface HostProps {
  projectId: string;
  projectName: string;
  state: AppState;
  features: PlanFeatures;
  onApply: (next: AppState) => void;
  onClose: () => void;
  onCalculate?: () => void;
  /** 'analyze': sin preguntas, directo al análisis de los hallazgos del motor con propuestas de la IA. */
  entry?: 'analyze';
  /** Sincroniza las preguntas de bienvenida del plan Gratis tras una consulta a la IA. */
  onTrialSync?: (remaining?: number) => void;
}

/**
 * Prepara los servicios reales del asistente guiado: inventario técnico y reglas (generados desde el código), motor de
 * cálculo en el Web Worker, y el cliente de IA si el servidor tiene asistente disponible. Todo se carga al abrirlo
 * (no pesa en la carga inicial de la aplicación).
 */
export const ConfigWizardHost: React.FC<HostProps> = ({ projectId, projectName, state, features, onApply, onClose, onCalculate, onTrialSync, entry }) => {
  const [services, setServices] = useState<WizardServices | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [{ buildInventory }, { runRules, ruleSpecs }, physics, { ENGINE_VERSION }, status] = await Promise.all([
          import('../../shared/schema/inventory'),
          import('../../shared/schema/rules'),
          import('../../utils/physicsClient'),
          import('../../utils/physics/unifiedAnalysis'),
          // Si el estado de la IA no se puede consultar, el asistente sigue funcionando sin los pasos con IA.
          api.aiStatus().catch(() => null),
        ]);
        const inventory = buildInventory();
        const trial = features.ai === 'trial';
        const hints: string[] = [];
        if (trial) hints.push(`Usa 1 de tus ${features.ai_trial_remaining} preguntas de bienvenida.`);
        if (status?.shares_data) hints.push('Lo que escribas puede usarse para mejorar el modelo del asistente: no incluyas datos confidenciales.');
        const aiAvailable = Boolean(status?.available) && (!trial || features.ai_trial_remaining > 0);
        const next: WizardServices = {
          inventory,
          rules: ruleSpecs(),
          runRules: (s) => runRules(s as Record<string, unknown>, { catalogs: inventory.catalogs }),
          simulate: physics.simulateSystem,
          configure: aiAvailable
            ? (req, handlers, signal) =>
                streamConfigure(
                  req,
                  { ...handlers, onDone: (info) => { if (typeof info.trial_remaining === 'number') onTrialSync?.(info.trial_remaining); handlers.onDone?.(info as any); } },
                  signal,
                )
            : undefined,
          saveRun: (record) => api.saveConfigRun(record),
          engineVersion: ENGINE_VERSION,
          aiCostHint: hints.length ? hints.join(' ') : undefined,
        };
        if (alive) setServices(next);
      } catch (e) {
        console.error('No se pudo preparar el asistente guiado', e);
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
    // Los servicios se preparan una vez por apertura; el plan puede cambiar mientras tanto sin reiniciar el asistente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return (
      <div className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4" role="alert">
        <div className="bg-slate-950 border border-white/10 rounded-2xl p-6 max-w-sm text-center">
          <p className="text-sm text-slate-200 mb-4">No se pudo cargar el asistente guiado. Puedes seguir con la configuración manual.</p>
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-cyan-500 text-black font-bold text-sm">Configurar manualmente</button>
        </div>
      </div>
    );
  }
  if (!services) {
    return (
      <div className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center" role="status" aria-label="Preparando el asistente">
        <Loader2 className="animate-spin text-cyan-400" size={28} />
      </div>
    );
  }
  return (
    <ConfigWizard projectId={projectId} projectName={projectName} state={state} services={services} onApply={onApply} onClose={onClose} onCalculate={onCalculate} entry={entry} />
  );
};
