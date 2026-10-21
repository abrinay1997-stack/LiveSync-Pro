/**
 * Reglas deterministas del inventario cargadas bajo demanda (no pesan en la carga inicial de la aplicación) y compartidas por
 * el panel de hallazgos y el asistente de IA. Incluye el inventario para validar lo que se restituye al deshacer.
 */
import type { AppState } from '../../types';
import type { AppInventory, Issue, RuleSpec } from '../../shared/schema/types';

export type RuleKit = { run: (state: AppState) => Issue[]; specs: RuleSpec[]; inventory: AppInventory };
let ruleKit: Promise<RuleKit> | null = null;

export function loadRuleKit(): Promise<RuleKit> {
  ruleKit ??= Promise.all([import('../../shared/schema/rules'), import('../../shared/schema/inventory')]).then(([rules, inv]) => {
    const catalogs = inv.buildCatalogs();
    return { run: (s) => rules.runRules(s as unknown as Record<string, unknown>, { catalogs }), specs: rules.ruleSpecs(), inventory: inv.buildInventory() };
  });
  return ruleKit;
}
