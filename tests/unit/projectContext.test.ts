import { describe, expect, it } from 'vitest';
import { buildProjectContext, compact, MAX_CONTEXT_CHARS } from '../../components/ai/projectContext';
import { REFERENCE_STATE } from '../fixtures/referenceProject';
import { runSystemSimulation } from '../../utils/systemEngine';

describe('contexto del proyecto para el asistente de IA', () => {
  it('compact redondea, recorta y descarta valores no serializables', () => {
    expect(compact(1.23456789)).toBe(1.235);
    expect(compact(NaN)).toBeNull();
    expect(compact([1, 2, 3, 4], 2)).toEqual([1, 2, '… 2 elementos más omitidos']);
    expect(compact({ a: 1, f: () => 1, u: undefined })).toEqual({ a: 1 });
  });

  it('sin resultados indica que falta calcular', () => {
    const { context } = buildProjectContext('Demo', REFERENCE_STATE, null);
    expect(String(context.resultados)).toContain('Aún no se ha calculado');
  });

  it('no envía el historial de cambios del asistente (metadato del proyecto)', () => {
    const withHistory = {
      ...REFERENCE_STATE,
      configHistory: [{ id: 'h1', at: 1, label: 'x', changes: [{ path: 'targetSPL', before: 95, after: 100, source: 'wizard' as const }] }],
    };
    const { context } = buildProjectContext('Demo', withHistory, null);
    expect(JSON.stringify(context)).not.toContain('configHistory');
    expect(JSON.stringify(context)).not.toContain('"h1"');
    // el resto de la configuración sigue completa
    expect((context.configuracion as Record<string, unknown>).targetSPL).toBe(REFERENCE_STATE.targetSPL);
  });

  it('con resultados reales del motor envía el RESUMEN (métricas y hallazgos), no el resultado crudo, y respeta el límite', () => {
    const result = runSystemSimulation(REFERENCE_STATE);
    const { context, summarized } = buildProjectContext('Demo', REFERENCE_STATE, result);
    const text = JSON.stringify(context);
    expect(text.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(summarized).toBe(false);
    // El nombre del proyecto no sale hacia el modelo: suele llevar el del cliente o el del evento (auditoría 2026-10-21, M1).
    expect(context.proyecto).toBeUndefined();
    expect(text).not.toContain('Demo');
    // Resumen del motor: métricas escalares + hallazgos; nada de series ni mapas (la IA no recalcula).
    const res = context.resultados as { metricas: Record<string, unknown>; hallazgos: unknown[] };
    expect(res.metricas).toMatchObject({ systemHeadroomDb: expect.any(Number), sti: expect.any(Number) });
    expect(Array.isArray(res.hallazgos)).toBe(true);
    expect(text).not.toMatch(/frequencyResponse|impulseResponse|heatmap|beamforming"?:\{/i);
    // Mucho más pequeño que el resultado completo: la IA lee conclusiones, no cuentas.
    expect(JSON.stringify(res).length).toBeLessThan(6000);
  });

  it('con el límite del plan Gratis recorta los hallazgos menos graves y lo indica', () => {
    const result = runSystemSimulation(REFERENCE_STATE);
    const full = buildProjectContext('x', REFERENCE_STATE, result);
    const cfgOnly = JSON.stringify(buildProjectContext('x', REFERENCE_STATE, null).context).length;
    const tight = buildProjectContext('x', REFERENCE_STATE, result, cfgOnly + 700);
    expect(JSON.stringify(tight.context).length).toBeLessThanOrEqual(cfgOnly + 700);
    expect(tight.summarized).toBe(true);
    expect(tight.context.nota).toBeTruthy();
    expect(JSON.stringify(tight.context).length).toBeLessThan(JSON.stringify(full.context).length);
  });
});
