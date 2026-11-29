/**
 * H-05 (2026-11-29): umbrales de uso de la capacidad por punto de rigging — verde < 60 %, advertencia 60–80 %, crítico > 80 %
 * (los del manual §11.3.1, los más prudentes). Antes el motor aplicaba 75/90 %: entre el 80 y el 90 % el manual decía «no volar»
 * y la aplicación mostraba una advertencia. Una única fuente (shared/schema/limits.ts) alimenta el motor, la regla del
 * inventario y los textos.
 */
import { describe, expect, it } from 'vitest';
import { RIGGING_CRITICAL_PCT, RIGGING_WARN_PCT } from '../../../shared/schema/limits';
import { runRules } from '../../../shared/schema/rules';
import { buildCatalogs } from '../../../shared/schema/inventory';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

const base = { ...REFERENCE_STATE, venueType: 'outdoor', windSpeed: 0 } as AppState;

/** Carga por punto (kg) del motor con una capacidad enorme; después se elige la capacidad para obtener el uso deseado. */
const loadPerPoint = (() => {
  const r = runSystemSimulation({ ...base, riggingCapPerPoint: 100000 } as AppState).logistics.riggingAnalysis;
  return r.loadPerPoint;
})();
const withUsage = (pct: number) => ({ ...base, riggingCapPerPoint: loadPerPoint / (pct / 100) }) as AppState;

describe('umbrales de rigging 60/80 %', () => {
  it('constantes del manual', () => {
    expect(RIGGING_WARN_PCT).toBe(60);
    expect(RIGGING_CRITICAL_PCT).toBe(80);
  });

  it.each([
    [50, 'safe'],
    [59, 'safe'],
    [61, 'warning'],
    [70, 'warning'], // antes «safe» (umbral 75)
    [79, 'warning'],
    [81, 'critical'], // antes «warning» (umbral 90): el manual dice «NO VOLAR» desde el 80 %
    [85, 'critical'],
    [120, 'critical'],
  ])('uso del %i %% de la capacidad → %s', (pct, expected) => {
    const r = runSystemSimulation(withUsage(pct)).logistics.riggingAnalysis;
    expect(r.safetyMargin).toBeCloseTo(pct, 0);
    expect(r.safetyStatus).toBe(expected);
  });

  it('la regla del inventario coincide con el motor: error por encima del 80 %, advertencia entre 60 y 80 %, nada por debajo', () => {
    const ruleFor = (cap: number) => runRules({ ...REFERENCE_STATE, riggingCapPerPoint: cap } as Record<string, any>, { catalogs: buildCatalogs() }).find((i) => i.ruleId === 'rigging-capacity-estimate');
    // busca capacidades que dan ≈ 70 %, ≈ 85 % y ≈ 40 % con el modelo de la regla
    const pctOf = (cap: number) => Number(/\((\d+) % de/.exec(ruleFor(cap)?.message ?? '')?.[1] ?? NaN);
    const caps = [250, 300, 350, 400, 450, 500, 600, 800, 1000, 1500, 2500];
    const hits = caps.map((c) => ({ c, i: ruleFor(c) })).filter((x) => x.i);
    expect(hits.length).toBeGreaterThan(0);
    for (const { c, i } of hits) {
      const pct = pctOf(c);
      if (pct > 80) expect(i!.severity).toBe('error');
      else expect(i!.severity).toBe('warning');
      expect(pct).toBeGreaterThan(60);
      expect(i!.message).toContain(pct > 80 ? 'CRÍTICO (> 80 %)' : 'Advertencia (> 60 %)');
    }
    // con una capacidad holgada la regla calla
    expect(ruleFor(100000)).toBeUndefined();
  });
});

describe('motor más cargado: mismos umbrales 60/80 % (auditoría independiente 29-nov, F3)', () => {
  // Proyecto de referencia con los puntos del bumper en 0 y 1.2 m: reparto igual 484 kg por punto, pero el motor delantero real
  // lleva 575.78 kg (tests/unit/physics/arrayMechanics.test.ts). Con capacidad C: igual = 484/C, peor = 575.78/C.
  const WORST_KG = 575.7792;
  const EQUAL_KG = 484;
  const run = (cap: number) => runSystemSimulation({ ...base, venueType: 'indoor', bumperPickPointsM: { front: 0, rear: 1.2 }, riggingCapPerPoint: cap } as AppState).logistics.riggingAnalysis;

  it('C = 850 kg: reparto igual 56.9 % (verde) pero el motor delantero 67.7 % → advertencia, y el margen mostrado es el del PEOR punto', () => {
    const rig = run(850);
    expect((EQUAL_KG / 850) * 100).toBeLessThan(RIGGING_WARN_PCT);
    expect((WORST_KG / 850) * 100).toBeGreaterThan(RIGGING_WARN_PCT);
    expect(rig.safetyStatus).toBe('warning');
    expect(rig.safetyMargin).toBeCloseTo((WORST_KG / 850) * 100, 1);
    expect(rig.warnings!.some((w) => w.includes('motor delantero') && w.includes('68 %'))).toBe(true);
  });

  it('C = 700 kg: reparto igual 69.1 % (advertencia) pero el motor delantero 82.3 % → CRÍTICO aunque no supere la capacidad', () => {
    const rig = run(700);
    expect((EQUAL_KG / 700) * 100).toBeLessThanOrEqual(RIGGING_CRITICAL_PCT);
    expect(WORST_KG).toBeLessThan(700); // no excede el 100 %: antes salía «warning» (solo > 100 % era crítico)
    expect(rig.safetyStatus).toBe('critical');
    expect(rig.safetyMargin).toBeCloseTo((WORST_KG / 700) * 100, 1);
  });

  it('C = 1000 kg: peor punto 57.6 % → verde, y el margen es 57.6 (no el 48.4 del reparto ideal)', () => {
    const rig = run(1000);
    expect(rig.safetyStatus).toBe('safe');
    expect(rig.safetyMargin).toBeCloseTo(57.6, 1);
    expect(rig.warnings!.some((w) => w.startsWith('ARRAY: motor'))).toBe(false);
  });

  it('un motor sobre la capacidad sigue siendo crítico y lo dice (C = 500 kg)', () => {
    const rig = run(500);
    expect(rig.safetyStatus).toBe('critical');
    expect(rig.warnings!.some((w) => w.includes('motor delantero con 576 kg') && w.includes('EXCEDE la capacidad'))).toBe(true);
  });
});
