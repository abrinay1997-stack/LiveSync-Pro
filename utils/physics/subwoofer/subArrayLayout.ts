/**
 * SUBARRAYLAYOUT.TS — Geometría y procesado del arreglo de subgraves CONFIGURADO
 * (fuente única; ronda 5A de la auditoría física 2026-10).
 *
 * Hasta la ronda 5A el motor de subgraves (subwoofer/index.ts) construía el arreglo con su
 * geometría (cardioide: fila frontal + fila trasera invertida y retardada; end-fire: columna
 * con delays progresivos), pero la suma del sistema (splEngine.ts), que alimenta el panel, el
 * mapa 3D y el PDF, sumaba siempre una línea omnidireccional sin delays ni polaridades. Este
 * módulo es la fuente única de esa geometría: lo usan el motor de subgraves y splEngine.
 *
 * Disposición (la del motor de subgraves desde la auditoría 2026-10; ejes {x: ancho,
 * y: profundidad, + hacia el público, z: altura}; la caja frontal en y = 0, splEngine la
 * desplaza a y = subDistance):
 *  - omni:      línea en x con paso `spacingM`, todas en y = 0.
 *  - cardioid:  CSA de dos filas: ⌈0.6·N⌉ cajas frontales en y = 0 y el resto en y = −spacingM
 *               (hacia el escenario), cada fila centrada en x con paso `spacingM`.
 *               Procesado (arrayModes.calculateCSAConfiguration): frontal 0 ms, normal, 0 dB;
 *               trasera retardo d/c, polaridad INVERTIDA, 0 dB.
 *  - end-fire:  columna en x = 0, caja i en y = −(N−1−i)·spacingM (i = 0 la más trasera), retardo
 *               i·d/c (arrayModes.calculateEndFireDelays): todas llegan en fase hacia +y.
 * Con d el paso entre filas (distancia entre los centroides de las filas, = spacingM).
 *
 * Referencias: superposición de monopolos (Kinsler et al., Fundamentals of Acoustics, 4.ª ed.,
 * §7.3–7.4; Olson, Acoustical Engineering, §1.8); retardo d/c e inversión de polaridad de la fila
 * trasera / retardos progresivos del end-fire: los de arrayModes.ts (y sus referencias).
 *
 * Límites (supuestos declarados): cada caja es un MONOPOLO (no se modela la directividad propia
 * de la caja trasera de un CSA, que mira al escenario: el rechazo real puede ser algo mayor); paso
 * fijo SUB_ARRAY_SPACING_M (1.5 m, = λ/4 a 57 Hz con c = 343 m/s) entre cajas y entre filas, porque
 * el estado del proyecto no guarda la geometría real; reparto 60/40 de las filas del CSA; sin DSP
 * propio del preset del fabricante (filtros, EQ de la caja trasera).
 */

import type { AppState, SpeakerModel } from '../../../types';
import type { SubwooferElement, SubArrayConfiguration, Position3D, SubArrayMode } from './types';
import { calculateBoundaryCoupling, resolveSplReferenceSpace } from './subwooferPhysics';
import { buildArrayConfiguration } from './arrayModes';

/** Paso entre subgraves y entre filas del arreglo (m): el del motor de subgraves (supuesto declarado). */
export const SUB_ARRAY_SPACING_M = 1.5;

/** Fracción de cajas en la fila frontal de un CSA (⌈0.6·N⌉), la del motor de subgraves. */
export const CSA_FRONT_FRACTION = 0.6;

/** Modo del estado → modo del motor de subgraves. */
export const mapStateToArrayMode = (stateMode: AppState['subArrayMode'] | string): SubArrayMode => {
    switch (stateMode) {
        case 'cardioid':
            return 'cardioid-front-back';
        case 'end-fire':
            return 'endfire';
        default:
            return 'omnidirectional';
    }
};

/** Crea un elemento de subgrave apoyado en el suelo (sin paredes conocidas). */
const createSubElement = (
    id: string,
    position: Position3D,
    modelData: SpeakerModel,
    role: SubwooferElement['role'],
    groupIndex: number,
    speedOfSound: number
): SubwooferElement => {
    // Contornos: sub apoyado en el suelo (imagen coincidente), sin paredes conocidas.
    // El suelo se modela como fuente imagen en la suma de presiones.
    const boundaryCoupling = calculateBoundaryCoupling(
        0, // En suelo
        null, // Sin pared trasera conocida
        null, // Sin pared lateral conocida
        80, // Frecuencia de referencia (solo para la ganancia informativa)
        speedOfSound
    );
    return {
        id,
        position,
        orientation: 0,
        model: modelData.name,
        nominalSPL: modelData.spl || 135,
        // Espacio de referencia del dato (semiespacio por defecto en subgraves):
        // evita sumar +6 dB de suelo a un SPL que ya lo incluye.
        splReferenceSpace: resolveSplReferenceSpace(modelData),
        delay: 0,
        polarity: 'normal',
        gain: 0,
        boundaryCoupling,
        mutualCouplingFactor: 1.0,
        role,
        groupIndex
    };
};

/**
 * Elementos del arreglo de subgraves del proyecto (posición y rol; delay/polaridad aún sin
 * asignar: los fija buildArrayConfiguration). Ver la disposición en el encabezado.
 */
export const buildSubwooferElements = (
    state: Pick<AppState, 'subBoxCount' | 'subArrayMode'>,
    subModelData: SpeakerModel,
    speedOfSound: number,
    spacingM: number = SUB_ARRAY_SPACING_M
): SubwooferElement[] => {
    const elements: SubwooferElement[] = [];
    const count = Math.max(0, Math.floor(state.subBoxCount || 0));
    const spacing = spacingM;
    const baseY = 0;

    if (state.subArrayMode === 'cardioid') {
        // CSA: fila frontal + fila trasera (invertida y retardada por buildArrayConfiguration)
        const frontCount = Math.ceil(count * CSA_FRONT_FRACTION);
        const rearCount = count - frontCount;
        for (let i = 0; i < frontCount; i++) {
            const x = (i - (frontCount - 1) / 2) * spacing;
            elements.push(createSubElement(`SUB-F${i + 1}`, { x, y: baseY, z: 0 }, subModelData, 'front', i, speedOfSound));
        }
        for (let i = 0; i < rearCount; i++) {
            const x = (i - (rearCount - 1) / 2) * spacing;
            elements.push(createSubElement(`SUB-R${i + 1}`, { x, y: baseY - spacing, z: 0 }, subModelData, 'rear', i, speedOfSound));
        }
    } else if (state.subArrayMode === 'end-fire') {
        // End-fire: columna perpendicular al público (público en +y).
        // calculateEndFireDelays asigna delay = índice·(spacing/c): el ÍNDICE 0 dispara primero.
        // Para radiar HACIA ADELANTE (+y), el índice 0 es el sub MÁS TRASERO: su frente de onda
        // viaja hacia +y y llega al siguiente justo cuando este dispara. (Antes de la auditoría
        // el índice 0 iba al frente → el arreglo disparaba hacia el escenario: rechazo invertido.)
        for (let i = 0; i < count; i++) {
            const y = baseY - (count - 1 - i) * spacing; // i = 0 → más atrás; i = count − 1 → frente (y = 0)
            elements.push(createSubElement(`SUB-EF${i + 1}`, { x: 0, y, z: 0 }, subModelData, 'front', i, speedOfSound));
        }
    } else {
        // Omnidireccional: línea horizontal
        for (let i = 0; i < count; i++) {
            const x = (i - (count - 1) / 2) * spacing;
            elements.push(createSubElement(`SUB-${i + 1}`, { x, y: baseY, z: 0 }, subModelData, 'single', i, speedOfSound));
        }
    }
    return elements;
};

/** Una caja del arreglo configurado con su procesado. */
export interface DrivenSubElement {
    id: string;
    role: SubwooferElement['role'];
    /** Centro acústico (m), caja frontal en y = 0 (y < 0 hacia el escenario). */
    position: Position3D;
    /** Retardo electrónico (ms). */
    delayMs: number;
    polarity: 'normal' | 'inverted';
    /** Ganancia relativa (dB). */
    gainDb: number;
}

export interface ConfiguredSubArray {
    /** Configuración del motor de subgraves (delayMatrix, rechazo teórico, ancho de haz…). */
    configuration: SubArrayConfiguration;
    /** Cajas con posición, retardo, polaridad y ganancia (mismo orden que configuration.elements). */
    elements: DrivenSubElement[];
    /** Paso entre cajas / filas usado (m). */
    spacingM: number;
}

/**
 * Arreglo de subgraves del proyecto con su procesado: buildSubwooferElements +
 * buildArrayConfiguration (frecuencia objetivo = cruce, como el motor de subgraves; los retardos
 * d/c no dependen de ella). Cada caja recibe el retardo, la polaridad y la ganancia de
 * `delayMatrix` (las que no figuran, p. ej. en omni, quedan a 0 ms / normal / 0 dB).
 */
export const buildConfiguredSubArray = (
    state: Pick<AppState, 'subBoxCount' | 'subArrayMode' | 'crossoverFreq'>,
    subModelData: SpeakerModel,
    speedOfSound: number,
    options: { spacingM?: number } = {}
): ConfiguredSubArray => {
    const spacingM = options.spacingM ?? SUB_ARRAY_SPACING_M;
    const elements = buildSubwooferElements(state, subModelData, speedOfSound, spacingM);
    const configuration = buildArrayConfiguration(elements, mapStateToArrayMode(state.subArrayMode), state.crossoverFreq || 100, speedOfSound);
    const dm = configuration.delayMatrix;
    const byId = new Map(dm.elementIds.map((id, i) => [id, i] as const));
    return {
        configuration,
        spacingM,
        elements: elements.map(e => {
            const i = byId.get(e.id);
            return {
                id: e.id,
                role: e.role,
                position: { ...e.position },
                delayMs: i !== undefined ? dm.delays[i] ?? 0 : e.delay,
                polarity: i !== undefined ? dm.polarities[i] ?? 'normal' : e.polarity,
                gainDb: i !== undefined ? dm.gains[i] ?? 0 : e.gain
            };
        })
    };
};
