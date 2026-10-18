import type { AppState, CalculationResult } from '../types';
import type { PhysicsTask, PhysicsTaskOutput } from './physicsTasks';

/**
 * Cliente del Web Worker del motor (workers/physics.worker.ts). Si el navegador no puede crear el
 * Worker (o falla al cargarlo), el mismo cálculo corre en el hilo principal tras ceder un ciclo para
 * que se pinte el indicador de carga. El motor se importa bajo demanda en ambos casos: este módulo
 * no añade el motor al bundle de entrada.
 */
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void; task: PhysicsTask };

let worker: Worker | null | undefined;
let seq = 0;
const pending = new Map<number, Pending>();

async function runOnMainThread(task: PhysicsTask): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 0));
  const { runPhysicsTask } = await import('./physicsTasks');
  return runPhysicsTask(task);
}

/** El Worker dejó de ser utilizable: lo pendiente se completa en el hilo principal. */
function abandonWorker() {
  worker?.terminate();
  worker = null;
  const items = [...pending.values()];
  pending.clear();
  for (const p of items) runOnMainThread(p.task).then(p.resolve, p.reject);
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined') return (worker = null);
  try {
    const w = new Worker(new URL('../workers/physics.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (event: MessageEvent<{ id: number; ok: boolean; value?: unknown; error?: string }>) => {
      const { id, ok, value, error } = event.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (ok) p.resolve(value);
      else p.reject(new Error(error));
    };
    w.onerror = (event) => {
      event.preventDefault();
      abandonWorker();
    };
    w.onmessageerror = abandonWorker;
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

function dispatch<K extends PhysicsTask['kind']>(task: Extract<PhysicsTask, { kind: K }>): Promise<PhysicsTaskOutput[K]> {
  const w = getWorker();
  if (!w) return runOnMainThread(task) as Promise<PhysicsTaskOutput[K]>;
  return new Promise<PhysicsTaskOutput[K]>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject, task });
    try {
      w.postMessage({ id, task });
    } catch {
      // Datos no clonables (no debería ocurrir: el estado es JSON): mismo cálculo en el hilo principal.
      pending.delete(id);
      runOnMainThread(task).then(resolve as (value: unknown) => void, reject);
    }
  });
}

export const simulateSystem = (state: AppState) => dispatch<'simulate'>({ kind: 'simulate', state });

export const runUnifiedAnalysis = (state: AppState, result: CalculationResult) =>
  dispatch<'unified'>({ kind: 'unified', state, result });

export const computeLeqGrid = (state: AppState, resolution: number, worldSizeM: number) =>
  dispatch<'leqGrid'>({ kind: 'leqGrid', state, resolution, worldSizeM });
