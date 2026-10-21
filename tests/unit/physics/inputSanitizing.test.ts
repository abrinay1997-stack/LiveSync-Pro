import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { normalizeStateUnits, sanitizeStateInputs } from '../../../utils/physics/units';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import type { AppState } from '../../../types';

/**
 * Auditoría del inventario (H-03): vaciar un campo numérico guarda NaN (y null tras la nube). El motor lo propagaba a
 * ~8.700 valores o lanzaba una excepción. En la frontera del motor se sustituye por el valor por defecto.
 */
const nonFinite = (v: unknown, depth = 0): number => {
  if (depth > 9) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? 0 : 1;
  if (Array.isArray(v)) return v.reduce((n: number, x) => n + nonFinite(x, depth + 1), 0);
  if (v && typeof v === 'object') return Object.values(v).reduce((n: number, x) => n + nonFinite(x, depth + 1), 0);
  return 0;
};
// Valores no finitos que el motor devuelve a propósito (radio de curvatura infinito sin gradiente; caída de tensión sin conductor válido).
const unexpected = (r: ReturnType<typeof runSystemSimulation>) =>
  nonFinite({ ...r, acousticAnalysis: { ...r.acousticAnalysis, refraction: undefined }, logistics: { ...r.logistics, electricalDistribution: undefined } });

const base = DEFAULT_STATE as AppState;
const ref = runSystemSimulation(base);

describe('entradas inválidas en la frontera del motor', () => {
  it.each(['temperature', 'humidity', 'paHeight', 'stageWidth', 'targetDistance', 'fohDistance', 'paBoxCount', 'subBoxCount', 'crossoverFreq'] as const)(
    '%s = NaN o null se sustituye por el valor por defecto y el resultado es finito e idéntico al del proyecto por defecto',
    (key) => {
      for (const bad of [NaN, null as unknown as number, Infinity]) {
        const r = runSystemSimulation({ ...base, [key]: bad } as AppState);
        expect(unexpected(r), `${key}=${bad}`).toBe(0);
        expect(r.acousticAnalysis.systemHeadroom).toBeCloseTo(ref.acousticAnalysis.systemHeadroom, 6);
      }
    },
  );

  it('el campo «Cajas» de una torre con NaN o negativo ya no lanza una excepción', () => {
    for (const bad of [NaN, -3, null as unknown as number]) {
      const s = { ...base, towers: [{ ...base.towers[0], boxCount: bad }] } as AppState;
      expect(() => runSystemSimulation(s)).not.toThrow();
      expect(unexpected(runSystemSimulation(s))).toBe(0);
    }
  });

  it('un valor válido no se toca y el estado se devuelve sin copiar (idempotente)', () => {
    expect(sanitizeStateInputs(base)).toBe(base);
    const once = sanitizeStateInputs({ ...base, temperature: NaN });
    expect(once.temperature).toBe(base.temperature);
    expect(sanitizeStateInputs(once)).toBe(once);
    expect(normalizeStateUnits(base)).toBe(base);
  });

  it('un valor cero legítimo (viento 0, subgraves 0) se conserva', () => {
    const s = sanitizeStateInputs({ ...base, windSpeed: 0, subBoxCount: 0 });
    expect(s.windSpeed).toBe(0);
    expect(s.subBoxCount).toBe(0);
  });

  it('«Split A/B» guardado sin el paréntesis (opción mal escrita) se corrige al cargar', () => {
    const s = sanitizeStateInputs({ ...base, fohConfig: { ...base.fohConfig, consoleMode: 'Split (A/B' as never } });
    expect(s.fohConfig.consoleMode).toBe('Split (A/B)');
  });
});

describe('lista de materiales: recuento de arreglos coherente con la logística (H-07)', () => {
  const motors = (s: AppState) => {
    const r = runSystemSimulation(s);
    return r.logistics.billOfMaterials.rigging.find((i) => i.item === 'Motor 1 ton')!.quantity;
  };
  const noTowers = { ...base, towers: [], outFill: { ...base.outFill, enabled: false } } as AppState;

  it('proscenio estéreo = 2 arreglos (4 motores); mono = 1 (2 motores)', () => {
    expect(motors({ ...noTowers, stageLayout: 'proscenium', mainPASetup: 'stereo' })).toBe(4);
    expect(motors({ ...noTowers, stageLayout: 'proscenium', mainPASetup: 'mono' })).toBe(2);
  });

  it('360° = 4 arreglos (8 motores); antes salía igual que en proscenio', () => {
    expect(motors({ ...noTowers, stageLayout: 'arena_360' })).toBe(8);
    expect(motors({ ...noTowers, stageLayout: 'thrust' })).toBe(6);
    expect(motors({ ...noTowers, stageLayout: 'traverse' })).toBe(4);
  });

  it('las torres y los out fills suman arreglos con el multiplicador del layout', () => {
    const t = { ...base.towers[0], count: 2 };
    expect(motors({ ...noTowers, stageLayout: 'proscenium', mainPASetup: 'stereo', towers: [t] })).toBe((2 + 2) * 2);
    expect(motors({ ...noTowers, stageLayout: 'proscenium', mainPASetup: 'stereo', outFill: { ...base.outFill, enabled: true } })).toBe((2 + 2) * 2);
  });
});
