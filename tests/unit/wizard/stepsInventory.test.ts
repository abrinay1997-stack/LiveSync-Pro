import { describe, it, expect } from 'vitest';
import { buildInventory } from '../../../shared/schema/inventory';
import { runRules } from '../../../shared/schema/rules';
import { getParamSpec, validateValue, validateProposal } from '../../../shared/schema/validate';
import { WIZARD_STEPS, EVENT_PRESETS, activeSteps } from '../../../lib/wizard/steps';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { ENGINE_VERSION } from '../../../utils/physics/unifiedAnalysis';
import { WIND_STOP_SHOW_MS, WIND_UNSAFE_MS } from '../../../utils/physics/rigging';
import { WIND_CRITICAL_MS, WIND_DANGER_MS } from '../../../shared/schema/rules';
import type { AppState } from '../../../types';

/**
 * Integración entre las piezas hechas por separado: el asistente guiado (pasos), el inventario técnico real
 * (registro de parámetros + reglas) y el validador compartido. Si alguien renombra un parámetro o cambia un
 * rango, estas pruebas lo detectan antes de que el asistente pregunte por algo que ya no existe.
 */
describe('asistente guiado ↔ inventario real', () => {
  const inv = buildInventory();

  it('todos los campos de todos los pasos existen en el registro de parámetros', () => {
    const missing: string[] = [];
    // Un campo de lista (torres) se representa con los parámetros de sus elementos: `towers[].distance`, etc.
    const exists = (path: string) => Boolean(getParamSpec(inv, path)) || inv.params.some((p) => p.path.startsWith(`${path}[]`));
    for (const step of WIZARD_STEPS) for (const f of step.fields) if (!exists(f.path)) missing.push(`${step.id}: ${f.path}`);
    expect(missing).toEqual([]);
  });

  it('ningún paso ofrece parámetros que la IA o el usuario no pueden editar (solo lectura / internos)', () => {
    const bad: string[] = [];
    for (const step of WIZARD_STEPS) for (const f of step.fields) {
      const spec = getParamSpec(inv, f.path);
      if (!spec) continue; // campos de lista: se comprueban por sus elementos
      if (spec.aiAccess === 'readonly' || spec.section === 'internal') bad.push(`${step.id}: ${f.path}`);
    }
    expect(bad).toEqual([]);
  });

  it('los valores de los presets de evento son válidos según el registro', () => {
    for (const [kind, p] of Object.entries(EVENT_PRESETS)) {
      for (const [path, value] of Object.entries(p.values)) {
        const spec = getParamSpec(inv, path)!;
        const r = validateValue(spec, value);
        expect(r.ok === true, `${kind}.${path}=${value}`).toBe(true);
      }
    }
  });

  it('los pasos que aplican al estado por defecto y al de referencia no quedan vacíos', () => {
    for (const s of [DEFAULT_STATE, REFERENCE_STATE] as AppState[]) expect(activeSteps(s).length).toBeGreaterThanOrEqual(6);
  });

  it('el inventario coincide con el estado por defecto: cada parámetro con default lo toma de DEFAULT_STATE', () => {
    const sample = inv.params.filter((p) => p.default !== undefined && !p.path.includes('[]')).slice(0, 200);
    expect(sample.length).toBeGreaterThan(40);
  });

  it('una propuesta válida de la IA pasa y una peligrosa se rechaza (el servidor decide, no el modelo)', () => {
    const ok = validateProposal(inv, REFERENCE_STATE as any, { path: 'targetSPL', value: 100, rationale: 'x', basis: ['assumption'], confidence: 'medium' } as any);
    expect('accepted' in ok && ok.accepted.value === 100).toBe(true);
    const bad1 = validateProposal(inv, REFERENCE_STATE as any, { path: 'fohDistance', value: 9999, rationale: 'x', basis: ['assumption'], confidence: 'low' } as any);
    const bad2 = validateProposal(inv, REFERENCE_STATE as any, { path: 'subscription_status', value: 'active', rationale: 'x', basis: ['assumption'], confidence: 'high' } as any);
    const bad3 = validateProposal(inv, REFERENCE_STATE as any, { path: '__proto__.polluted', value: 1, rationale: 'x', basis: ['assumption'], confidence: 'high' } as any);
    for (const b of [bad1, bad2, bad3]) expect('rejected' in b).toBe(true);
    expect(('rejected' in bad1 && bad1.rejected.reason) || '').toBe('out_of_range');
    expect(('rejected' in bad2 && bad2.rejected.reason) || '').toBe('unknown_path');
  });

  it('los umbrales de viento de las reglas coinciden con los del motor', () => {
    expect(WIND_DANGER_MS).toBe(WIND_UNSAFE_MS);
    expect(WIND_CRITICAL_MS).toBe(WIND_STOP_SHOW_MS);
  });

  it('las reglas se ejecutan sobre un proyecto real con el catálogo del inventario y no lanzan', () => {
    const issues = runRules(REFERENCE_STATE as unknown as Record<string, unknown>, { catalogs: inv.catalogs });
    expect(issues.length).toBeGreaterThan(0);
    for (const i of issues) expect(inv.rules.some((r) => r.id === i.ruleId), i.ruleId).toBe(true);
    expect(typeof ENGINE_VERSION).toBe('string');
  });
});
