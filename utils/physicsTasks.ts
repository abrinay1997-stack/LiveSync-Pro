import type { AppState, CalculationResult } from '../types';
import type { UnifiedAnalysisResult } from './physics/unifiedAnalysis';
import type { SystemLeqGrid } from './physics/systemLevelMap';

/**
 * Cálculos pesados del motor, ejecutables en el Web Worker (workers/physics.worker.ts) o, si no hay
 * Worker, en el hilo principal (utils/physicsClient.ts). Entradas y salidas son datos planos
 * (structured clone): nada de funciones ni instancias del DOM.
 */
export type PhysicsTask =
  | { kind: 'simulate'; state: AppState }
  | { kind: 'unified'; state: AppState; result: CalculationResult }
  | { kind: 'leqGrid'; state: AppState; resolution: number; worldSizeM: number };

export interface PhysicsTaskOutput {
  simulate: CalculationResult;
  unified: UnifiedAnalysisResult;
  leqGrid: SystemLeqGrid;
}

/**
 * Transporte Worker → interfaz: cada punto de los mapas de beamforming guardaba la contribución de cada
 * caja (2500 puntos × 5 frecuencias × 40 cajas ≈ 55 MB de JSON en el proyecto de referencia), y lo único
 * que la interfaz lee de ella es la coherencia de fase |Σ e^{jφ}|/N (PhaseCoherenceMap). Se calcula aquí
 * con la misma fórmula y se vacía la lista: el mapa no cambia y el resultado pasa a pesar unos pocos MB.
 */
export function compactForTransfer(result: CalculationResult): CalculationResult {
  for (const map of result.acousticAnalysis?.beamformingAnalysis?.heatmaps ?? []) {
    for (const point of map.points) {
      const n = point.contributors?.length ?? 0;
      if (!n) continue;
      let re = 0;
      let im = 0;
      for (const c of point.contributors) {
        const phi = (c.phase * Math.PI) / 180;
        re += Math.cos(phi);
        im += Math.sin(phi);
      }
      point.phaseCoherence = Math.sqrt(re * re + im * im) / n;
      point.contributors = [];
    }
  }
  return result;
}

export async function runPhysicsTask(task: PhysicsTask): Promise<PhysicsTaskOutput[PhysicsTask['kind']]> {
  switch (task.kind) {
    case 'simulate': {
      const { runSystemSimulation } = await import('./systemEngine');
      return compactForTransfer(runSystemSimulation(task.state));
    }
    case 'unified': {
      const { analyzePA, appStateToSources, appStateToVenue, appStateToOptions, enrichAnalysisWithExistingData } = await import(
        './physics/unifiedAnalysis'
      );
      const base = await analyzePA(appStateToSources(task.state), appStateToVenue(task.state), [], appStateToOptions(task.state));
      return enrichAnalysisWithExistingData(base, task.result, task.state);
    }
    case 'leqGrid': {
      const [{ normalizeStateUnits }, { computeSystemLeqGrid }] = await Promise.all([
        import('./physics/units'),
        import('./physics/systemLevelMap'),
      ]);
      // Torres en ft → m una sola vez a la entrada.
      return computeSystemLeqGrid(normalizeStateUnits(task.state), task.resolution, task.worldSizeM);
    }
  }
}
