import { AppState } from '../types';
import { leqCoverageColor } from './physics/systemLevelMap';
import { computeLeqGrid } from './physicsClient';

/**
 * Textura del mapa de cobertura del visor 3D (plano de 120 × 120 m a la altura de
 * oído, centrado en el escenario).
 *
 * Auditoría física 2026-10 (MED heatmapEngine.ts:28-99): antes cada fuente tenía un
 * peso inventado (PA 70 + 20·log10 N, subs 115 + 18·log10 N, torres 126 + 20·log10 N,
 * front fill 105 dB) y atenuaciones a ojo; el PA quedaba ~40 dB por debajo de las
 * torres y la distancia en pies de las torres se tomaba como metros. Ahora el nivel de
 * cada celda es el LEQ estimado del sistema que calcula el motor
 * (physics/systemLevelMap.ts: cajas del PA y torres con directividad + subs y fills
 * de splEngine, − factor de cresta), y el color indica su diferencia con el objetivo
 * LEQ del proyecto (leqCoverageColor). Es una estimación: ver los límites en
 * systemLevelMap.ts.
 *
 * Orientación: la fila py del lienzo corresponde a y = py·L/res − L/2 (profundidad del
 * motor; el plano del visor se gira −90° en X, así que la fila 0 queda en z = −60 m),
 * y la columna px a x (ancho).
 */
export const generateHeatmapTexture = async (state: AppState): Promise<string> => {
    const RES = 128;
    const WORLD_SIZE = 120; // m, igual que la PlaneGeometry del visor
    // La malla (cientos de ms) se calcula en el Web Worker del motor; aquí solo se pinta.
    // Las torres en ft → m se normalizan dentro de la tarea (physicsTasks.ts).
    const grid = await computeLeqGrid(state, RES, WORLD_SIZE);

    const canvas = document.createElement('canvas');
    canvas.width = RES;
    canvas.height = RES;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const imgData = ctx.createImageData(RES, RES);
    const data = imgData.data;
    for (let i = 0; i < RES * RES; i++) {
        const [r, g, b, a] = leqCoverageColor(grid.leq[i], grid.targetLeq);
        const index = i * 4;
        data[index] = r;
        data[index + 1] = g;
        data[index + 2] = b;
        data[index + 3] = a;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL();
};
