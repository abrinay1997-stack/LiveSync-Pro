/**
 * SYSTEMLEVELMETRICS.TS — Métricas LAeq del sistema sobre el área del mapa, EN OPERACIÓN y a
 * plena potencia (auditoría física 2026-10, ronda 4B, hallazgo MED-1).
 *
 * Fuente única de las "Métricas SPL del sistema integrado" del panel de análisis
 * (unifiedAnalysis/resultIntegrator.ts) y del informe PDF (pdfGenerator.ts).
 *
 * Base de nivel (ronda 4, corrección 4): LAeq estimado =
 *   splEngine.systemLevelAtPoint(…, 'program', 'A') − C
 * (suma por bandas de 1/3 oct caja a caja con directividad, ponderación A de IEC 61672-1:2013
 * banda a banda, energía entre agrupaciones; C = factor de cresta, 12 dB) sobre la malla del
 * área del mapa por bandas (splEngine.buildCoverageAreaGrid).
 *
 * MED-1 (ronda 4B). Antes la "Cobertura −6 dB" contaba los puntos cuyo LAeq A PLENA POTENCIA
 * alcanzaba objetivo − 6 dB: medía CAPACIDAD, no la uniformidad con la que el público oye el
 * sistema en operación. En el proyecto de referencia daba 100 % para cualquier objetivo
 * ≤ 115.7 dB(A), aunque con el sistema ajustado a 105 dB(A) en el punto objetivo solo el 93.6 %
 * del área queda a menos de 6 dB por debajo. Ahora:
 *
 *   L_cap(p)  = LAeq a plena potencia en p (dB(A))
 *   L_obj     = L_cap(punto objetivo),  punto objetivo = (0, targetDistance, 1.7 m)
 *   drive     = min(0, objetivo − L_obj)            (dB; atenuación global del sistema)
 *   L_op(p)   = L_cap(p) + drive                    (LAeq en operación)
 *   cobertura = % de puntos con L_op(p) ≥ objetivo − 6 dB
 *   headroom  = L_obj − objetivo                    (= acousticAnalysis.systemHeadroom)
 *
 * Es la convención de operación de un sistema de refuerzo: el nivel se fija para dar el
 * objetivo en la posición de referencia y la cobertura se juzga por la variación de nivel
 * respecto a ella (McCarthy, "Sound Systems: Design and Optimization", Focal Press, 3.ª ed.
 * 2016: variación mínima respecto a la posición de referencia). Si el sistema no llega al
 * objetivo (headroom < 0), drive = 0: opera a plena potencia y la cobertura se mide contra el
 * objetivo con ese déficit. La capacidad (plena potencia) se entrega aparte (`fullPower`,
 * `headroomDb`).
 *
 * Unidades: dB(A) LAeq, m. Validez: la del motor de splEngine (espectro rosa ideal en las
 * bandas de catálogo, factor de cresta fijo, suma de energía entre agrupaciones, sin reflexión
 * de suelo de las cajas elevadas). El drive es un trim global único (todas las agrupaciones
 * juntas); no modela el reparto de ganancias entre PA, torres y fills.
 */

import type { AppState } from '../../types';
import { normalizeStateUnits } from './units';
import { calculateOccupancyCorrection } from './acoustics';
import {
    buildSystemSources,
    buildCoverageAreaGrid,
    coverageAreaExtents,
    systemLevelAtPoint,
    DEFAULT_CREST_FACTOR_DB,
    SplEnv
} from './splEngine';

/** Puntos por lado de la malla de las métricas (área del mapa por bandas): 25 × 25 = 625. */
export const SYSTEM_METRICS_GRID_POINTS_PER_SIDE = 25;

/** Altura de oído del punto objetivo y de la malla (m). */
export const SYSTEM_METRICS_EAR_HEIGHT_M = 1.7;

export interface LevelStats {
    /** dB(A) LAeq. */
    min: number;
    max: number;
    /** Promedio ENERGÉTICO (10·log10 de la media de 10^(L/10)). */
    avg: number;
    /** % de puntos con L ≥ objetivo − 6 dB. */
    coverage6dB: number;
}

export interface SystemLevelMetrics {
    /** Estadísticas EN OPERACIÓN (L_cap + drive). */
    operating: LevelStats;
    /** Estadísticas a PLENA POTENCIA (capacidad). */
    fullPower: LevelStats;
    /** LAeq a plena potencia en el punto objetivo (dB(A)). */
    capacityAtTargetDbA: number;
    /** L_obj − objetivo (dB). Igual a acousticAnalysis.systemHeadroom. */
    headroomDb: number;
    /** drive = min(0, objetivo − L_obj) (dB, ≤ 0): trim global aplicado para operar al objetivo. */
    operatingOffsetDb: number;
    targetLeqDbA: number;
    crestFactorDb: number;
    sampleCount: number;
    targetPoint: { x: number; y: number; z: number };
    area: { depthMinM: number; depthMaxM: number; widthM: number };
}

/** Entorno de splEngine con T/HR corregidas por ocupación (igual que calculateAcousticAnalysis). */
export const systemMetricsEnv = (state: AppState, speedOfSound: number): SplEnv => {
    const s = normalizeStateUnits(state);
    const occ = calculateOccupancyCorrection(s.temperature, s.humidity, s.venueOccupancy || 0, s.venueType, 0);
    return {
        temperature: occ.correctedTemperature,
        humidity: occ.correctedHumidity,
        altitude: s.altitude,
        speedOfSound
    };
};

const statsOf = (levels: number[], offsetDb: number, targetLeq: number): LevelStats => {
    let min = Infinity, max = -Infinity, power = 0, covered = 0;
    for (const l0 of levels) {
        const l = l0 + offsetDb;
        if (l < min) min = l;
        if (l > max) max = l;
        power += Math.pow(10, l / 10);
        if (l >= targetLeq - 6) covered++;
    }
    const n = levels.length;
    return n === 0
        ? { min: -Infinity, max: -Infinity, avg: -Infinity, coverage6dB: 0 }
        : { min, max, avg: 10 * Math.log10(power / n), coverage6dB: (covered / n) * 100 };
};

/**
 * Métricas LAeq del sistema (PA + subs + torres + fills) sobre el área del mapa, en operación
 * y a plena potencia. `speedOfSound` = la del motor (CalculationResult.soundSpeed).
 */
export const computeSystemLevelMetrics = (
    state: AppState,
    speedOfSound: number,
    options: { gridPointsPerSide?: number; crestFactorDb?: number } = {}
): SystemLevelMetrics => {
    const s = normalizeStateUnits(state);
    const env = systemMetricsEnv(s, speedOfSound);
    const crest = options.crestFactorDb ?? DEFAULT_CREST_FACTOR_DB;
    const sources = buildSystemSources(s, speedOfSound);
    const grid = buildCoverageAreaGrid(s, options.gridPointsPerSide ?? SYSTEM_METRICS_GRID_POINTS_PER_SIDE, SYSTEM_METRICS_EAR_HEIGHT_M);
    const target = s.targetSPL;

    const capacity = grid.map(p => systemLevelAtPoint(sources, p, env, 'program', 'A') - crest);
    const targetPoint = { x: 0, y: s.targetDistance, z: SYSTEM_METRICS_EAR_HEIGHT_M };
    const capacityAtTarget = sources.length > 0
        ? systemLevelAtPoint(sources, targetPoint, env, 'program', 'A') - crest
        : -Infinity;
    const drive = Number.isFinite(capacityAtTarget) ? Math.min(0, target - capacityAtTarget) : 0;
    const a = coverageAreaExtents(s);

    return {
        operating: statsOf(capacity, drive, target),
        fullPower: statsOf(capacity, 0, target),
        capacityAtTargetDbA: capacityAtTarget,
        headroomDb: capacityAtTarget - target,
        operatingOffsetDb: drive,
        targetLeqDbA: target,
        crestFactorDb: crest,
        sampleCount: grid.length,
        targetPoint,
        area: { depthMinM: a.depthMin, depthMaxM: a.depthMax, widthM: a.halfWidth * 2 }
    };
};
