import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppState, CalculationResult } from '../../types';
import type { UnifiedAnalysisResult } from '../../utils/physics/unifiedAnalysis/types';
import type { AppInventory, Issue, RuleSpec } from '../../shared/schema/types';
import { collectFindings, engineSummary } from '../../lib/audit/findings';
import { runCoherenceChecks } from '../../lib/audit/checks';
import { undoChangeSet } from '../../lib/wizard/history';
import { FindingsPanel } from './FindingsPanel';

type RuleKit = { run: (state: AppState) => Issue[]; specs: RuleSpec[]; inventory: AppInventory };
let ruleKit: Promise<RuleKit> | null = null;

/** Reglas deterministas del inventario: se cargan una vez, bajo demanda (no pesan en la carga inicial). */
function loadRuleKit(): Promise<RuleKit> {
  ruleKit ??= Promise.all([import('../../shared/schema/rules'), import('../../shared/schema/inventory')]).then(([rules, inv]) => {
    const catalogs = inv.buildCatalogs();
    return { run: (s) => rules.runRules(s as unknown as Record<string, unknown>, { catalogs }), specs: rules.ruleSpecs(), inventory: inv.buildInventory() };
  });
  return ruleKit;
}

interface ResultsFindingsProps {
  state: AppState;
  result: CalculationResult | null;
  /** Análisis unificado (puede llegar después: el panel se actualiza solo). */
  unified: UnifiedAnalysisResult | null;
  analyzing: boolean;
  /** Incidencias de las reglas deterministas sobre la configuración actual. */
  issues?: Issue[];
  rules?: Pick<RuleSpec, 'id' | 'kind'>[];
  /** Aplica un estado completo al proyecto (para deshacer cambios del asistente). */
  onUpdateState?: (next: Partial<AppState>) => void;
}

/**
 * Hallazgos de la vista de resultados: reúne reglas, motor, análisis unificado y pruebas de coherencia en un solo
 * panel (críticos, avisos y recomendaciones) y muestra el historial de cambios del asistente con "Deshacer".
 */
export const ResultsFindings: React.FC<ResultsFindingsProps> = ({ state, result, unified, analyzing, issues: issuesProp, rules: rulesProp, onUpdateState }) => {
  const [kit, setKit] = useState<RuleKit | null>(null);
  useEffect(() => {
    if (issuesProp) return;
    let alive = true;
    loadRuleKit().then((k) => alive && setKit(k)).catch((e) => console.error('No se pudieron cargar las reglas', e));
    return () => { alive = false; };
  }, [issuesProp]);
  const issues = useMemo(() => issuesProp ?? (kit ? kit.run(state) : undefined), [issuesProp, kit, state]);
  const rules = rulesProp ?? kit?.specs;
  const checks = useMemo(() => (result ? runCoherenceChecks(state, result) : []), [state, result]);
  const findings = useMemo(
    () => collectFindings({ issues, rules, result, unified, checks }),
    [issues, rules, result, unified, checks],
  );
  const changes = useMemo(() => [...(state.configHistory ?? [])].sort((a, b) => b.at - a.at), [state.configHistory]);

  const onUndo = useCallback(
    async (id: string) => {
      try {
        // El inventario valida lo que se restituye (el historial viaja en el proyecto y no es de fiar): si aún no está, se espera.
        const { inventory } = kit ?? (await loadRuleKit());
        const undone = undoChangeSet(state as unknown as Record<string, unknown>, id, inventory);
        if (undone && onUpdateState) onUpdateState(undone.next as unknown as AppState);
      } catch (e) {
        console.error('No se pudo deshacer el cambio', e);
      }
    },
    [state, onUpdateState, kit],
  );

  const technical = useMemo(() => ({ engine: engineSummary(result), checks, findings }), [result, checks, findings]);
  const onExport = useCallback(() => {
    const blob = new Blob([JSON.stringify({ generatedAt: new Date().toISOString(), ...technical }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hallazgos-livesync.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [technical]);

  if (!result) return null;
  return (
    <FindingsPanel
      className="mb-8"
      findings={findings}
      checks={checks}
      changes={changes}
      onUndo={onUpdateState ? onUndo : undefined}
      technical={technical}
      onExport={onExport}
      statusText={analyzing ? 'Analizando el sistema…' : 'Análisis completado'}
    />
  );
};
