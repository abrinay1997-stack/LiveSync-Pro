/**
 * Resumen del motor para la IA: la IA lee métricas y hallazgos, no el resultado crudo, y no recalcula (decisión del dueño,
 * 2026-10-21). Debe ser pequeño, ordenado por gravedad y llevar, por hallazgo, los parámetros implicados y la acción que la
 * propia aplicación ya recomienda.
 */
import { describe, expect, it } from 'vitest';
import { buildEngineDigest } from '../../../lib/audit/digest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { runRules } from '../../../shared/schema/rules';
import { buildCatalogs } from '../../../shared/schema/inventory';

const heavy = { ...REFERENCE_STATE, paBoxCount: 24, riggingCapPerPoint: 200, windSpeed: 14, targetSPL: 125, targetDistance: 80 };

describe('resumen del motor (buildEngineDigest)', () => {
  it('lleva las métricas del motor y los hallazgos, ordenados de más a menos grave', () => {
    const result = runSystemSimulation(heavy);
    const issues = runRules(heavy as unknown as Record<string, unknown>, { catalogs: buildCatalogs() });
    const d = buildEngineDigest({ result, issues });
    expect(d.metricas).toMatchObject({ systemHeadroomDb: expect.any(Number), riggingStatus: expect.any(String) });
    expect(d.hallazgos.length).toBeGreaterThan(0);
    const rank = { crítico: 0, aviso: 1, recomendación: 2, información: 3 } as Record<string, number>;
    const ranks = d.hallazgos.map((h) => rank[h.gravedad]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(d.hallazgos.some((h) => h.gravedad === 'crítico')).toBe(true);
    // Cada hallazgo señala a qué parámetros apunta (rutas del inventario) cuando el motor lo sabe
    expect(d.hallazgos.some((h) => (h.parametros?.length ?? 0) > 0)).toBe(true);
  });

  it('es pequeño: no arrastra series, mapas ni el resultado completo', () => {
    const result = runSystemSimulation(heavy);
    const d = buildEngineDigest({ result });
    expect(JSON.stringify(result).length).toBeGreaterThan(50 * JSON.stringify(d).length);
    expect(JSON.stringify(d).length).toBeLessThan(6000);
  });

  it('maxFindings recorta conservando los más graves y totalHallazgos dice cuántos había', () => {
    const result = runSystemSimulation(heavy);
    const all = buildEngineDigest({ result }, { maxFindings: 50 });
    const few = buildEngineDigest({ result }, { maxFindings: 2 });
    expect(few.hallazgos).toHaveLength(Math.min(2, all.hallazgos.length));
    expect(few.hallazgos.map((h) => h.titulo)).toEqual(all.hallazgos.slice(0, few.hallazgos.length).map((h) => h.titulo));
    expect(few.totalHallazgos).toBe(all.totalHallazgos);
  });

  it('detail:false quita los textos largos', () => {
    const result = runSystemSimulation(heavy);
    const d = buildEngineDigest({ result }, { detail: false });
    expect(d.hallazgos.every((h) => h.detalle === undefined && h.referencia === undefined)).toBe(true);
  });

  it('no incluye «sin referencia fiable» ni pruebas informativas de la auditoría como hallazgos del diseño', () => {
    const result = runSystemSimulation(REFERENCE_STATE);
    const d = buildEngineDigest({ result, checks: [{ id: 'x', title: 'algo', criterion: 'c', expected: 1, obtained: 1, pass: null, reference: 'n/a' }] });
    expect(d.hallazgos.some((h) => /Sin referencia fiable/.test(h.titulo))).toBe(false);
  });
});
