import { AppState, DelayTower } from '../../types';
import { DEFAULT_STATE } from '../../lib/defaultState';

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
 * `distance`: la UI muestra altura y ancho en metros ("Alt. caja sup. (m)", "Ancho L/R (m)")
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
    const s = sanitizeStateInputs(normalizeTowerDistances(state));
    if (s.altitudeUnit === 'ft') {
        return { ...s, altitude: (s.altitude || 0) * FT_TO_M, altitudeUnit: 'm' };
    }
    return s;
};

// ============================================================================
// ENTRADAS INVÁLIDAS (auditoría del configurador, 2026-10, H-03 / H-04)
// ============================================================================
//
// Vaciar un campo numérico de la interfaz guarda `NaN` (parseFloat('')) y, tras el viaje por la nube, `null`. El motor lo
// propagaba a ~8.700 valores del resultado o lanzaba «Invalid array length» (towers[].boxCount). En la frontera del motor
// se sustituyen los valores no finitos por el valor por defecto del proyecto (el mismo que tenía el campo antes de
// vaciarlo): el cálculo sale siempre finito y la regla `invalid-number` del inventario avisa del campo vacío.
// Tampoco se admiten recuentos negativos. Idempotente y sin mutar la entrada (devuelve el mismo objeto si no hay nada que corregir).

const isBad = (v: unknown) => v === null || (typeof v === 'number' && !Number.isFinite(v));
/** Recuentos de elementos: un valor negativo rompe el cálculo (arrays de longitud negativa). */
const COUNT_KEYS = new Set(['paBoxCount', 'subBoxCount', 'boxCount', 'count']);

function fillNumbers<T extends object>(value: T, ref: T): T {
    let out: T = value;
    for (const key of Object.keys(ref) as (keyof T)[]) {
        const r = ref[key] as unknown;
        const v = value[key] as unknown;
        let next: unknown = v;
        if (typeof r === 'number') {
            if (v !== undefined && (isBad(v) || (COUNT_KEYS.has(String(key)) && typeof v === 'number' && v < 0))) next = r;
        } else if (r && typeof r === 'object' && !Array.isArray(r) && v && typeof v === 'object' && !Array.isArray(v)) {
            next = fillNumbers(v as object, r as object);
        }
        if (next !== v) {
            if (out === value) out = { ...value };
            (out as Record<string, unknown>)[key as string] = next;
        }
    }
    return out;
}

export const sanitizeStateInputs = (state: AppState): AppState => {
    let s = fillNumbers(state, DEFAULT_STATE);
    // Torres: cada una contra la torre por defecto (sus campos numéricos no están en DEFAULT_STATE más que en la primera).
    if (Array.isArray(s.towers)) {
        const ref = DEFAULT_STATE.towers[0];
        const towers = s.towers.map((t) => fillNumbers(t, ref));
        if (towers.some((t, i) => t !== s.towers[i])) s = { ...s, towers };
    }
    // «Split A/B» se guardaba sin el paréntesis de cierre (opción mal escrita en la interfaz).
    if ((s.fohConfig?.consoleMode as string) === 'Split (A/B') s = { ...s, fohConfig: { ...s.fohConfig, consoleMode: 'Split (A/B)' } };
    return s;
};
