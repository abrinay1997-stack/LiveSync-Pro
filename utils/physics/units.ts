import { AppState, DelayTower } from '../../types';

// ============================================================================
// NORMALIZACIÓN DE UNIDADES (auditoría física 2026-10, MED)
// ============================================================================
//
// Antes `tower.distanceUnit === 'ft'` solo se respetaba en algunos módulos
// (systemEngine, alignment, splEngine). El beamforming (index.ts), la logística,
// el BOM, el heatmap 3D (heatmapEngine.ts), el DXF y el visor 3D usaban
// `tower.distance` tal cual: una torre a 200 ft quedaba a 200 m en esos cálculos
// y a 61 m en los demás. Ahora la conversión se hace UNA vez, al ingresar los datos:
//  - en la UI, al cargar un proyecto (useProjectManager) y al crear torres (App.tsx);
//  - en las entradas del motor (runSystemSimulation, generateHeatmapTexture), para
//    estados que no pasan por la UI (tests, API, proyectos antiguos).
// El resto del motor trabaja siempre en metros.

/** 1 ft = 0.3048 m exactos (International Yard and Pound Agreement, 1959; NIST SP 811, Apéndice B). */
export const FT_TO_M = 0.3048;

/** Convierte una longitud a metros según su unidad ('m' o 'ft'). */
export const toMeters = (value: number, unit: 'm' | 'ft' | undefined): number =>
    unit === 'ft' ? value * FT_TO_M : value;

/**
 * Torre con la distancia en metros. `distanceUnit` solo declara la unidad de
 * `distance`: la UI muestra altura y ancho en metros ("Alt. Rel. (m)", "Ancho L/R (m)")
 * y el motor siempre los trató así, por eso no se convierten.
 */
export const normalizeTowerUnits = (t: DelayTower): DelayTower =>
    t.distanceUnit === 'ft'
        ? { ...t, distance: t.distance * FT_TO_M, distanceUnit: 'm' }
        : t;

/**
 * Normalización para la UI: torres en metros y `distanceUnit` global en 'm' (la UI
 * etiqueta las distancias de torre en metros). La altitud NO se toca, porque su
 * unidad es una preferencia de visualización que el usuario elige en la UI.
 * Idempotente y sin mutar la entrada.
 */
export const normalizeTowerDistances = (state: AppState): AppState => {
    const towers = (state.towers || []).map(normalizeTowerUnits);
    const changed = towers.some((t, i) => t !== state.towers[i]) || state.distanceUnit === 'ft';
    return changed ? { ...state, towers, distanceUnit: 'm' } : state;
};

/**
 * Normalización para el MOTOR: todas las longitudes en metros (torres y altitud).
 * Idempotente y sin mutar la entrada.
 */
export const normalizeStateUnits = (state: AppState): AppState => {
    const s = normalizeTowerDistances(state);
    if (s.altitudeUnit === 'ft') {
        return { ...s, altitude: (s.altitude || 0) * FT_TO_M, altitudeUnit: 'm' };
    }
    return s;
};
