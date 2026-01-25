/**
 * C1: Web Worker para Cálculos de Beamforming en Background
 *
 * Ejecuta los cálculos de heatmap en un thread separado
 * para no bloquear el UI principal.
 *
 * NOTA: Este archivo define la lógica del worker.
 * El worker real se carga desde un blob URL para evitar problemas de bundling.
 */

import { ArrayElement, BeamformingPoint, BeamformingGrid, HeatmapData } from '../../types';

// ============================================================================
// WORKER MESSAGE TYPES
// ============================================================================

export interface WorkerInput {
  type: 'calculate';
  id: string;
  elements: ArrayElement[];
  grid: BeamformingGrid;
  frequency: number;
  targetSPL: number;
  temperature: number;
  humidity: number;
  altitude: number;
  speedOfSound: number;
}

export interface WorkerOutput {
  type: 'result' | 'progress' | 'error';
  id: string;
  data?: HeatmapData;
  progress?: number;
  error?: string;
}

// ============================================================================
// WORKER MANAGER
// ============================================================================

type WorkerCallback = (result: WorkerOutput) => void;

class BeamformingWorkerManager {
  private worker: Worker | null = null;
  private callbacks: Map<string, WorkerCallback> = new Map();
  private isSupported: boolean;

  constructor() {
    this.isSupported = typeof Worker !== 'undefined';
  }

  /**
   * Inicializa el Web Worker
   */
  private initWorker(): Worker | null {
    if (!this.isSupported) {
      console.warn('[BeamformingWorker] Web Workers not supported');
      return null;
    }

    if (this.worker) {
      return this.worker;
    }

    try {
      // Crear worker inline usando Blob
      const workerCode = this.getWorkerCode();
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);

      this.worker = new Worker(workerUrl);

      this.worker.onmessage = (event: MessageEvent<WorkerOutput>) => {
        const { id } = event.data;
        const callback = this.callbacks.get(id);

        if (callback) {
          callback(event.data);

          if (event.data.type === 'result' || event.data.type === 'error') {
            this.callbacks.delete(id);
          }
        }
      };

      this.worker.onerror = (error) => {
        console.error('[BeamformingWorker] Error:', error);
      };

      return this.worker;
    } catch (error) {
      console.error('[BeamformingWorker] Failed to create worker:', error);
      return null;
    }
  }

  /**
   * Código del worker como string (para crear blob)
   */
  private getWorkerCode(): string {
    return `
      // Worker inline para cálculos de beamforming

      // Funciones de cálculo simplificadas (versión worker)
      const calculateDistance3D = (p1, p2) => {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dz = p2.z - p1.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
      };

      const calculateElementContribution = (element, observerPoint, frequency, speedOfSound) => {
        const distance = calculateDistance3D(element.position, observerPoint);
        const nominalPressure = Math.pow(10, element.nominalSPL / 20);
        const pressureBase = nominalPressure / Math.max(distance, 0.1);

        // Fase
        const timeDelay = (distance / speedOfSound) + (element.delay / 1000);
        const phaseShift = (2 * Math.PI * frequency * timeDelay) % (2 * Math.PI);

        return {
          real: pressureBase * Math.cos(phaseShift),
          imag: pressureBase * Math.sin(phaseShift),
          magnitude: pressureBase,
          phase: phaseShift * (180 / Math.PI),
          distance
        };
      };

      const calculateHeatmapWorker = (input) => {
        const { elements, grid, frequency, targetSPL, speedOfSound } = input;

        const splMatrix = [];
        const points = [];

        const zStep = (grid.zMax - grid.zMin) / (grid.xResolution - 1);
        const xStep = (grid.xMax - grid.xMin) / (grid.yResolution - 1);
        const yValue = 1.7;

        let minSPL = Infinity;
        let maxSPL = -Infinity;
        let sumSPL = 0;
        let pointsAboveTarget = 0;

        const totalPoints = grid.xResolution * grid.yResolution;
        let processedPoints = 0;

        for (let iz = 0; iz < grid.xResolution; iz++) {
          const xRow = [];

          for (let ix = 0; ix < grid.yResolution; ix++) {
            const z = grid.zMin + iz * zStep;
            const x = grid.xMin + ix * xStep;
            const observerPoint = { x, y: yValue, z };

            let realSum = 0;
            let imagSum = 0;

            elements.forEach(element => {
              const contrib = calculateElementContribution(element, observerPoint, frequency, speedOfSound);
              realSum += contrib.real;
              imagSum += contrib.imag;
            });

            const magnitude = Math.sqrt(realSum * realSum + imagSum * imagSum);
            const spl = 20 * Math.log10(Math.max(magnitude, 1e-10));

            xRow.push(spl);
            points.push({ position: observerPoint, spl, phase: 0, magnitude, contributors: [] });

            minSPL = Math.min(minSPL, spl);
            maxSPL = Math.max(maxSPL, spl);
            sumSPL += spl;

            if (spl >= targetSPL - 6) {
              pointsAboveTarget++;
            }

            processedPoints++;
          }

          splMatrix.push(xRow);

          // Reportar progreso cada 10%
          const progress = Math.floor((processedPoints / totalPoints) * 100);
          if (progress % 10 === 0) {
            self.postMessage({ type: 'progress', id: input.id, progress });
          }
        }

        return {
          frequency,
          grid,
          points,
          splMatrix,
          minSPL,
          maxSPL,
          avgSPL: sumSPL / totalPoints,
          coverage6dB: (pointsAboveTarget / totalPoints) * 100
        };
      };

      // Message handler
      self.onmessage = (event) => {
        const input = event.data;

        if (input.type === 'calculate') {
          try {
            const result = calculateHeatmapWorker(input);
            self.postMessage({ type: 'result', id: input.id, data: result });
          } catch (error) {
            self.postMessage({ type: 'error', id: input.id, error: error.message });
          }
        }
      };
    `;
  }

  /**
   * Ejecuta un cálculo de heatmap en el worker
   */
  calculate(
    elements: ArrayElement[],
    grid: BeamformingGrid,
    frequency: number,
    targetSPL: number,
    temperature: number,
    humidity: number,
    altitude: number,
    speedOfSound: number,
    onProgress?: (progress: number) => void
  ): Promise<HeatmapData> {
    return new Promise((resolve, reject) => {
      const worker = this.initWorker();

      if (!worker) {
        reject(new Error('Web Worker not available'));
        return;
      }

      const id = `calc-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      this.callbacks.set(id, (result) => {
        if (result.type === 'result' && result.data) {
          resolve(result.data);
        } else if (result.type === 'error') {
          reject(new Error(result.error || 'Unknown worker error'));
        } else if (result.type === 'progress' && onProgress) {
          onProgress(result.progress || 0);
        }
      });

      const input: WorkerInput = {
        type: 'calculate',
        id,
        elements,
        grid,
        frequency,
        targetSPL,
        temperature,
        humidity,
        altitude,
        speedOfSound
      };

      worker.postMessage(input);
    });
  }

  /**
   * Termina el worker
   */
  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.callbacks.clear();
  }

  /**
   * Verifica si Web Workers están soportados
   */
  isWorkerSupported(): boolean {
    return this.isSupported;
  }
}

// Instancia singleton
export const beamformingWorker = new BeamformingWorkerManager();
