/**
 * Dimensionado del arreglo principal CON EL MOTOR: busca el menor número de cajas cuyo margen (headroom) del sistema
 * respecto al objetivo de nivel sea ≥ `minHeadroomDb`. No es una regla del pulgar: cada punto es una ejecución real
 * del motor (utils/systemEngine) con la configuración del borrador, así que el resultado hereda sus supuestos y
 * límites. Se asume que el margen no decrece al añadir cajas (verificado en el proyecto de referencia); si el motor
 * mostrara lo contrario en algún caso, `monotonic` lo indica y la recomendación debe tomarse con cautela.
 */
import type { AppState, CalculationResult } from '../../types';

export type SimulateFn = (state: AppState) => Promise<CalculationResult>;

export interface SizingPoint {
  boxCount: number;
  headroomDb: number;
}

export interface SizingResult {
  /** Menor número de cajas que cumple el margen pedido; null si ni el máximo lo cumple. */
  recommended: number | null;
  /** Puntos evaluados (ordenados por número de cajas). */
  evaluated: SizingPoint[];
  minHeadroomDb: number;
  /** false si los puntos evaluados contradicen "más cajas ⇒ más margen". */
  monotonic: boolean;
  /** Número de ejecuciones del motor realizadas. */
  runs: number;
}

export const SIZING_RANGE = { min: 2, max: 24 } as const;

/**
 * Bisección entre SIZING_RANGE.min y .max. `onRun(done, boxCount)` avisa de cada ejecución real (progreso verificable).
 * Los ángulos de splay se vacían en la evaluación para que el motor use los suyos por defecto con cada número de cajas.
 */
export async function sizeMainArray(
  draft: AppState,
  simulate: SimulateFn,
  opts: { minHeadroomDb?: number; onRun?: (done: number, boxCount: number) => void; signal?: AbortSignal } = {},
): Promise<SizingResult> {
  const minHeadroomDb = opts.minHeadroomDb ?? 0;
  const evaluated = new Map<number, number>();
  let runs = 0;
  const headroomAt = async (n: number): Promise<number> => {
    if (opts.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    const known = evaluated.get(n);
    if (known !== undefined) return known;
    const r = await simulate({ ...draft, paBoxCount: n, splayAngles: '' });
    runs++;
    opts.onRun?.(runs, n);
    const h = r.acousticAnalysis.systemHeadroom;
    evaluated.set(n, h);
    return h;
  };

  let lo: number = SIZING_RANGE.min;
  let hi: number = SIZING_RANGE.max;
  let recommended: number | null = null;
  if ((await headroomAt(hi)) >= minHeadroomDb) {
    if ((await headroomAt(lo)) >= minHeadroomDb) recommended = lo;
    else {
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if ((await headroomAt(mid)) >= minHeadroomDb) hi = mid;
        else lo = mid;
      }
      recommended = hi;
    }
  }
  const points = [...evaluated.entries()].map(([boxCount, headroomDb]) => ({ boxCount, headroomDb })).sort((a, b) => a.boxCount - b.boxCount);
  const monotonic = points.every((p, i) => i === 0 || p.headroomDb >= points[i - 1].headroomDb - 0.05);
  return { recommended, evaluated: points, minHeadroomDb, monotonic, runs };
}
