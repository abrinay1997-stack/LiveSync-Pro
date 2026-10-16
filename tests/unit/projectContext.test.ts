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
    expect(String(context.resultados)).toContain('Calcular Sistema');
  });

  it('con resultados reales del motor respeta el límite del servidor', () => {
    const result = runSystemSimulation(REFERENCE_STATE);
    const { context } = buildProjectContext('Demo', REFERENCE_STATE, result);
    expect(JSON.stringify(context).length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(context.proyecto).toBe('Demo');
  });
});
