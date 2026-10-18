/**
 * Web Worker del motor físico: ejecuta fuera del hilo principal la simulación del sistema, el análisis
 * unificado y la malla LEQ del mapa 3D (cientos de ms cada uno), para que la interfaz no se congele.
 * Protocolo: { id, task } → { id, ok: true, value } | { id, ok: false, error }.
 */
import { runPhysicsTask, type PhysicsTask } from '../utils/physicsTasks';

// El proyecto compila con la lib DOM (incompatible con la lib "webworker" en el mismo programa):
// se tipa solo lo que usa este archivo.
const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<{ id: number; task: PhysicsTask }>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

ctx.onmessage = async (event) => {
  const { id, task } = event.data;
  try {
    const value = await runPhysicsTask(task);
    // La malla LEQ viaja sin copia (transferencia del ArrayBuffer).
    const transfer = task.kind === 'leqGrid' ? [(value as { leq: Float32Array }).leq.buffer] : [];
    ctx.postMessage({ id, ok: true, value }, transfer);
  } catch (error) {
    ctx.postMessage({ id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
