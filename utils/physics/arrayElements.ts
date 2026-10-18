/**
 * ARRAYELEMENTS.TS — Elementos (cajas) del PA y de las torres para el motor de
 * presión compleja (beamforming/heatmap) y para el trim de torres.
 *
 * Extraído de index.ts para que alignment.ts (trim de torres) use EXACTAMENTE los
 * mismos elementos que el mapa sin importar el índice (evita la dependencia
 * circular alignment → index).
 *
 * Convención de ejes: {x: ancho, y: profundidad (+ hacia el público), z: altura}.
 */

import { AppState, SpeakerModel, ArrayElement, BeamformingPoint } from '../../types';
import { findSpeakerModel } from '../../constants';
import { getElementHeight } from './helpers';
import { calculateTowerDelayMs } from './delays';
import { stageWindVector } from './atmospheric';
import { computeLineArrayChain } from './arrayGeometry';
import { resolveHorizontalDirectivity } from './elementDirectivity';

/**
 * Modelo genérico si el PA no está en el catálogo: el mismo respaldo que usa
 * systemEngine (140 dB, 10°); collectSpeakerModelWarnings ya avisa del fallo.
 */
export const GENERIC_PA_MODEL: SpeakerModel = {
    name: 'Unknown', category: 'top', type: 'point_source_single', spl: 140, weight: 50, verticalDispersion: 10
};

/** Separación por defecto entre posiciones de una misma torre (m), igual que splEngine.buildSystemSources. */
const DEFAULT_TOWER_SPACING_M = 16;

/** Distancia de la torre en metros (convierte pies si `distanceUnit === 'ft'`). */
export const towerDistanceM = (tower: AppState['towers'][number]): number =>
    tower.distanceUnit === 'ft' ? tower.distance * 0.3048 : tower.distance;

/**
 * Construye el array de elementos (ArrayElement[]) a partir del estado del sistema.
 *
 * Cada elemento representa una caja con su posición (centro de la cara frontal,
 * arrayGeometry.computeLineArrayChain), su inclinación y su directividad:
 * cobertura vertical de la guía de onda (catálogo), altura h de la caja y
 * cobertura horizontal publicada (elementDirectivity.HORIZONTAL_DIRECTIVITY_DATA;
 * si falta, respaldo declarado como estimación y aviso en collectDirectivityWarnings).
 * Incluye PA main + delay towers.
 */
export const buildArrayElements = (
    state: AppState,
    paModelData: SpeakerModel,
    speedOfSound: number = 343
): ArrayElement[] => {
    const elements: ArrayElement[] = [];
    const splayAngles = state.splayAngles
        .split(',')
        .map(s => parseFloat(s.trim()))
        .filter(n => !isNaN(n));

    // ========================================================================
    // 1. PA MAIN ARRAY
    // ========================================================================
    const elementHeight = getElementHeight(paModelData);
    const verticalDispersion = paModelData.verticalDispersion || 10;
    // Cobertura horizontal publicada por modelo (antes: 80° fijos para todos).
    const paHorizontal = resolveHorizontalDirectivity(paModelData);

    // Posiciones horizontales de los hangs del PA (F2.3): en estéreo proscenio
    // se modelan DOS hangs (L/R) en x = ±stageWidth/2.
    const isStereo = state.stageLayout === 'proscenium' && state.mainPASetup === 'stereo';
    const hangs: Array<{ x: number; group: string }> = isStereo
        ? [{ x: -state.stageWidth / 2, group: 'pa-L' }, { x: state.stageWidth / 2, group: 'pa-R' }]
        : [{ x: 0, group: 'pa-C' }];

    // Geometría de cadena (arrayGeometry.ts): centro de la cara frontal de cada
    // caja acumulando h·u(θ) con pivote frontal; la caja superior a (y = 0,
    // z = paHeight). Antes: z = top − i·h·cos(θ_i), y = 0 (auditoría 2026-10,
    // MED index.ts:229-275): en 12×K2 con splays 1…6 la caja inferior quedaba
    // 0.51 m demasiado alta y sin su retroceso de 1.05 m.
    const chain = computeLineArrayChain(state.paBoxCount, splayAngles, elementHeight, { y: 0, z: state.paHeight });

    for (const hang of hangs) {
        for (let i = 0; i < state.paBoxCount; i++) {
            const position: BeamformingPoint = {
                x: hang.x,
                y: chain.centres[i].y, // ≤ 0: las cajas inferiores retroceden hacia el escenario
                z: chain.centres[i].z
            };

            elements.push({
                index: elements.length,
                position,
                splayAngle: chain.tilts[i],
                delay: 0, // Sin delay adicional (solo PA principal)
                gain: 0,  // Sin ajuste de nivel
                model: state.paModel,
                verticalDispersion,
                horizontalDispersion: paHorizontal.deg,
                nominalSPL: paModelData.spl, // SPL nominal del PA @ 1m
                elementHeight,
                horizontalControlHz: paHorizontal.controlHz,
                group: hang.group
            });
        }
    }

    // ========================================================================
    // 2. DELAY TOWERS
    // ========================================================================
    (state.towers || []).forEach((tower, towerIndex) => {
        // Resolvedor único (constants.findSpeakerModel).
        const towerModelData = findSpeakerModel(tower.model, { category: 'top' })?.model;

        if (!towerModelData) {
            // Sin datos del modelo no se inventa una directividad: la torre se
            // excluye del mapa y collectSpeakerModelWarnings lo avisa en resultados.
            console.warn(`[Beamforming] Tower ${towerIndex + 1} model not found: ${tower.model}`);
            return;
        }

        const towerElementHeight = getElementHeight(towerModelData);
        const towerVerticalDispersion = towerModelData.verticalDispersion || 10;
        const towerHorizontal = resolveHorizontalDirectivity(towerModelData);

        // Distancia en metros (antes se usaba tower.distance aunque viniera en pies;
        // auditoría 2026-10, MED index.ts:298). Misma conversión que splEngine/systemEngine.
        const towerDistance = towerDistanceM(tower);

        // Delay unificado (delays.ts): la torre se alinea en su zona de
        // cobertura real (torre + 30% hacia el fondo) y llega 'precedenceMs'
        // después del PA.
        const { delayMs: timeDelay } = calculateTowerDelayMs({
            paHeight: state.paHeight,
            towerDistance,
            towerHeight: tower.height || 0,
            venueDepth: Math.max(state.targetDistance, towerDistance + 20),
            precedenceMs: state.precedenceMs || 0,
            speedOfSound,
            // Mismo viento por trayecto que la tabla de delays (systemEngine): sin él, el mapa
            // usaba aire en calma y la tabla no (ronda 3C).
            wind: stageWindVector(state)
        });

        // Si hay varias posiciones (tower.count), se reparten en X igual que en splEngine.
        for (let towerIdx = 0; towerIdx < tower.count; towerIdx++) {
            const xOffset = tower.count === 1
                ? 0
                : (towerIdx - (tower.count - 1) / 2) * (tower.width || DEFAULT_TOWER_SPACING_M);

            for (let boxIdx = 0; boxIdx < tower.boxCount; boxIdx++) {
                const position: BeamformingPoint = {
                    x: xOffset,
                    y: towerDistance, // Profundidad de la torre
                    z: (tower.height || 0) - (boxIdx * towerElementHeight) // Columna recta
                };

                elements.push({
                    index: elements.length,
                    position,
                    splayAngle: 0, // Columna recta sin inclinación (no hay campo de sitio para torres)
                    delay: timeDelay,
                    gain: tower.level || 0,
                    model: tower.model,
                    verticalDispersion: towerVerticalDispersion,
                    horizontalDispersion: towerHorizontal.deg,
                    nominalSPL: towerModelData.spl, // SPL nominal de la torre @ 1m
                    elementHeight: towerElementHeight,
                    horizontalControlHz: towerHorizontal.controlHz,
                    group: `tower-${towerIndex}-${towerIdx}`
                });
            }
        }
    });

    return elements;
};

/**
 * Avisos de directividad estimada: modelos del PA o de las torres sin cobertura
 * horizontal publicada en HORIZONTAL_DIRECTIVITY_DATA (se usa el respaldo).
 */
export const collectDirectivityWarnings = (state: AppState, paModelData: SpeakerModel): string[] => {
    const warnings: string[] = [];
    const seen = new Set<string>();
    const check = (label: string, model: SpeakerModel | undefined) => {
        if (!model) return;
        const key = model.id || model.name;
        if (seen.has(key)) return;
        seen.add(key);
        const h = resolveHorizontalDirectivity(model);
        if (h.estimated) {
            warnings.push(
                `DIRECTIVIDAD ESTIMADA (${label}): ${model.name} no tiene cobertura horizontal publicada en el catálogo; ` +
                `el mapa usa ${h.deg}° con control de patrón hasta ${h.controlHz} Hz (mediana de los modelos verificados). Verifique con la hoja de datos.`
            );
        }
    };
    if (state.paBoxCount > 0) check('PA', paModelData);
    (state.towers || []).forEach(t => check(`torre ${t.id}`, findSpeakerModel(t.model, { category: 'top' })?.model));
    return warnings;
};
