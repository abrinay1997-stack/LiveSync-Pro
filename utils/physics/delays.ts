/**
 * DELAYS — FUENTE ÚNICA DE VERDAD PARA ALINEACIÓN DE TORRES (F1.5)
 *
 * Antes coexistían dos cálculos contradictorios para la misma torre:
 * - systemEngine (tabla de delays): slant/c + precedencia  ✓ (aprox. correcta)
 * - buildArrayElements/autoOptimize (beamforming): "focus point" a 2/3 de la
 *   distancia ENTRE el PA y la torre — un punto que la torre no cubre. Para
 *   una torre a 100 m producía ~100 ms donde lo físico es ~292 ms: la torre
 *   llegaba ~200 ms ANTES que el PA en toda su zona real de cobertura.
 *
 * Método correcto (el de arrivalTimeCalculator): alinear en un punto DENTRO
 * de la cobertura de la torre (torre + 30 % hacia el fondo del venue):
 *
 *   delay = t_PA(ref) + precedencia − t_torre(ref)
 *
 * La torre llega 'precedencia' ms después del PA en su zona → se preserva
 * la localización hacia el escenario (efecto Haas).
 */

import { travelTimeMs, WindVector } from './atmospheric';

export interface TowerDelayParams {
    /** Altura acústica del PA principal (m) */
    paHeight: number;
    /** Distancia horizontal de la torre a la línea de escenario (m) */
    towerDistance: number;
    /** Altura de la torre (m) */
    towerHeight: number;
    /** Profundidad total del venue desde el escenario (m) */
    venueDepth: number;
    /** Margen de precedencia Haas (ms). La torre llega este margen DESPUÉS del PA */
    precedenceMs?: number;
    /** Velocidad del sonido (m/s) */
    speedOfSound?: number;
    /** Altura de oído del oyente (m) */
    listenerHeight?: number;
    /**
     * Viento en ejes del escenario (m/s), atmospheric.stageWindVector. Se aplica
     * por trayecto: c_eff = c + v·û (Ostashev & Wilson 2015). Sin viento si falta.
     * Los trayectos van en el plano x = 0 (eje de la torre), así que solo cuenta
     * la componente v_y (a favor/en contra); el viento cruzado no cambia el delay.
     */
    wind?: WindVector;
}

export interface TowerDelayResult {
    /** Delay electrónico a aplicar a la torre (ms), nunca negativo */
    delayMs: number;
    /** Profundidad del punto de referencia usado (m desde el escenario) */
    referenceDepth: number;
    /** Tiempo de vuelo del PA al punto de referencia (ms) */
    paTimeMs: number;
    /** Tiempo de vuelo de la torre al punto de referencia (ms) */
    towerTimeMs: number;
}

export const calculateTowerDelayMs = ({
    paHeight,
    towerDistance,
    towerHeight,
    venueDepth,
    precedenceMs = 0,
    speedOfSound = 343,
    listenerHeight = 1.7,
    wind
}: TowerDelayParams): TowerDelayResult => {
    // Punto de referencia: 30 % del tramo torre→fondo, mínimo 3 m detrás de la
    // torre para no alinear en el plano de la propia torre.
    const coverageSpan = Math.max(venueDepth - towerDistance, 10);
    const referenceDepth = towerDistance + Math.max(3, 0.3 * coverageSpan);

    const ref = { x: 0, y: referenceDepth, z: listenerHeight };
    const paTimeMs = travelTimeMs(speedOfSound, wind, { x: 0, y: 0, z: paHeight }, ref);
    const towerTimeMs = travelTimeMs(speedOfSound, wind, { x: 0, y: towerDistance, z: towerHeight }, ref);

    const delayMs = Math.max(0, paTimeMs + precedenceMs - towerTimeMs);

    return { delayMs, referenceDepth, paTimeMs, towerTimeMs };
};
