import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../utils/systemEngine';
import { compactForTransfer, runPhysicsTask } from '../../utils/physicsTasks';
import { REFERENCE_STATE } from '../fixtures/referenceProject';

/**
 * Transporte del resultado del motor desde el Web Worker (utils/physicsTasks.ts). La lista de
 * contribuidores por punto de los mapas de beamforming (~55 MB de JSON en el proyecto de referencia)
 * se sustituye por la coherencia de fase |Σ e^{jφ}|/N, lo único que lee la interfaz (PhaseCoherenceMap).
 */
describe('compactForTransfer', () => {
  it('conserva la coherencia de fase exacta y reduce el resultado a unos pocos MB', () => {
    const full = runSystemSimulation(REFERENCE_STATE);
    const maps = full.acousticAnalysis.beamformingAnalysis!.heatmaps;
    const expected = maps.map((m) =>
      m.points.map((p) => {
        let re = 0;
        let im = 0;
        for (const c of p.contributors) {
          re += Math.cos((c.phase * Math.PI) / 180);
          im += Math.sin((c.phase * Math.PI) / 180);
        }
        return p.contributors.length ? Math.hypot(re, im) / p.contributors.length : undefined;
      }),
    );
    const before = JSON.stringify(full).length;

    const compact = compactForTransfer(full);
    compact.acousticAnalysis.beamformingAnalysis!.heatmaps.forEach((m, i) =>
      m.points.forEach((p, j) => {
        expect(p.contributors).toEqual([]);
        if (expected[i][j] === undefined) expect(p.phaseCoherence).toBeUndefined();
        else expect(p.phaseCoherence).toBeCloseTo(expected[i][j]!, 12);
      }),
    );
    const after = JSON.stringify(compact).length;
    expect(before).toBeGreaterThan(20e6);
    expect(after).toBeLessThan(5e6);
  });

  it('la tarea "simulate" del Worker da los mismos resultados del motor salvo los contribuidores', async () => {
    const direct = compactForTransfer(runSystemSimulation(REFERENCE_STATE));
    const viaTask = await runPhysicsTask({ kind: 'simulate', state: REFERENCE_STATE });
    // computeTimeMs es el tiempo medido de cálculo: lo único que varía entre dos ejecuciones.
    const strip = (r: typeof direct) => JSON.stringify(r, (k, v) => (k === 'computeTimeMs' ? 0 : v));
    expect(strip(viaTask as typeof direct)).toBe(strip(direct));
  });
});
