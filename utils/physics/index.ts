import { FREQUENCIES, GROUND_ABSORPTION, SAFETY_CONSTANTS, CABLE_RESISTANCE_OHMS_PER_M, AMP_DAMPING_FACTOR, MATERIAL_ABSORPTION, DIGITAL_AUDIO, DRIVE_PROCESSOR_CAPS, SNAKE_LIMITS, SPEAKER_MODELS, MONITOR_MODELS, AMPLIFIER_MODELS } from '../../constants';
import { LogisticsReport, AppState, AcousticAnalysis, SpeakerModel, DriftAnalysis, ArrayCouplingResult, PatchLine, FrequencyPoint, ImpulsePoint, FohValidation, PhaseAlignmentResult, RiggingVectorResult, RoomMode, ImageSourceReflection, WSTAnalysis, RefractionAnalysis, ElectricalDynamics, DelayTower, BillOfMaterials, EquipmentItem } from '../../types';

// --- SUB-MODULE IMPORTS ---
import { calculateRoomModes, calculateImageSourceReflections, analyzeWSTCriteria, calculateRefraction, calculateSTI, calculateRoomAcoustics, calculateOccupancyCorrection } from './acoustics';
import { calculateComplexAlignment } from './alignment';
import { calculateElectricalDynamics, generateElectricalDistribution } from './electrical';
import { calculateRiggingVectors } from './rigging';
import { calculateLineSourceDirectivity, getLayoutMultiplier, getZoneLabel } from './helpers';
import { attenuationCoefficient, calculateAtmosphericLoss } from './atmospheric';
import { generateRoomEQCorrection } from './roomEQ';
import { calculateFrequencyDependentCoupling, analyzeGratingLobes, calculateCouplingEfficiency, generateBeamformingGrid, calculateHeatmap } from './coupling';
import type { ArrayElement, BeamformingAnalysis, BeamformingConfig, BeamformingPoint } from '../../types';

// --- EXPORTS ---
export * from './acoustics';
export * from './alignment';
export * from './atmospheric';
export * from './electrical';
export * from './rigging';
export * from './helpers';
export * from './roomEQ';
export * from './coupling';

// --- ORCHESTRATOR & ANALYTICS LOGIC ---

const KELVIN_C = 273.15;

// --- Improved Ground Effect (Comb Filtering) ---
export const calculateGroundEffect = (
    hs: number, // Source Height
    hr: number, // Receiver Height (typ 1.7m)
    d: number,  // Distance
    groundType: string,
    speedOfSound: number
) => {
    const r1 = Math.sqrt(d * d + Math.pow(hs - hr, 2)); // Direct Path
    const r2 = Math.sqrt(d * d + Math.pow(hs + hr, 2)); // Reflected Path
    const pathDiff = r2 - r1;

    if (pathDiff <= 0.01) return null; // Too far or same height

    const firstNotchFreq = speedOfSound / (2 * pathDiff);
    const R = 1 - (GROUND_ABSORPTION[groundType] || 0.5); // Reflection Coefficient

    const notches = [];
    // Calculate first 3 odd harmonics (1st, 3rd, 5th)
    for (let n = 1; n <= 5; n += 2) {
        const freq = firstNotchFreq * n;
        if (freq > 20000) break;

        const k = (2 * Math.PI * freq) / speedOfSound;
        const phaseDiff = k * pathDiff;
        // Interference Magnitude: sqrt(1 + R^2 + 2R*cos(delta))
        // Since we want the NOTCH (destructive), cos(delta) is -1.
        // Simplified depth calculation based on ideal cancellation offset by R
        const magnitude = Math.sqrt(1 + R * R + 2 * R * Math.cos(Math.PI)); // Max cancellation
        const depth = -20 * Math.log10(magnitude); // dB drop

        notches.push({ freq, depth: Math.min(depth, 30) }); // Cap at 30dB for realism
    }

    return { notches, reflectionCoeff: R };
};

// --- Array Fingerprint Analysis ---
export const analyzeArrayCoupling = (
    splayAnglesStr: string,
    boxCount: number,
    modelDispersion: number
): ArrayCouplingResult | null => {
    if (!splayAnglesStr || boxCount <= 0) return null;

    const angles = splayAnglesStr.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));

    if (angles.length === 0) return null;

    const segments = [];
    let score = 100;
    const issues: string[] = [];

    for (let i = 0; i < Math.min(angles.length, boxCount - 1); i++) {
        const angle = angles[i];
        let status: 'optimal' | 'gap' | 'overlap' = 'optimal';

        // Check for Broken Line Source (Gap > Dispersion)
        // Most line arrays allow splays up to their dispersion, but best coupling is < dispersion/2
        if (angle > modelDispersion) {
            status = 'gap';
            score -= 15;
            if (!issues.includes("Broken Line Source (Gap > Nominal Dispersion)")) {
                issues.push("Broken Line Source (Gap > Nominal Dispersion)");
            }
        }

        // Check for abrupt progression change (> 5 deg)
        if (i > 0) {
            const prev = angles[i - 1];
            if (Math.abs(angle - prev) > 5) {
                score -= 10;
                if (!issues.includes("Progresión de splay inconsistente (Cambio > 5°)")) {
                    issues.push("Progresión de splay inconsistente (Cambio > 5°)");
                }
            }
        }

        segments.push({ index: i, angle, status });
    }

    if (angles.length < boxCount - 1) {
        issues.push(`Faltan ángulos: ${boxCount - 1} requeridos, ${angles.length} definidos.`);
        score -= 20;
    }

    let recommendation = "Acoplamiento geométrico óptimo.";
    if (score < 60) recommendation = "CRÍTICO: El arreglo tiene 'roturas' (Broken Line). Revise los ángulos mayores a la dispersión nominal.";
    else if (score < 90) recommendation = "Aceptable, pero verifique la progresión suave de ángulos (J-Shape).";

    return {
        score: Math.max(0, score),
        issues,
        segmentMap: segments,
        recommendation
    };
};

// --- Automated Patch Generator ---
export const generatePatchList = (state: AppState, towers: AppState['towers']): PatchLine[] => {
    const patch: PatchLine[] = [];
    let ampCounter = 1;

    // Helper to distribute boxes to channels
    const addAmpLoad = (zoneName: string, boxType: string, totalBoxes: number, boxesPerChannel: number) => {
        let boxCursor = 1;
        let channelCursor = 0; // 0=A, 1=B, 2=C, 3=D
        const channels = ['A', 'B', 'C', 'D'];
        let currentAmp = ampCounter;

        if (totalBoxes <= 0) return;

        while (boxCursor <= totalBoxes) {
            const boxesInThisChannel = Math.min(boxesPerChannel, (totalBoxes - boxCursor) + 1);
            const endBox = boxCursor + boxesInThisChannel - 1;
            const deviceLabel = boxesInThisChannel > 1 ? `${boxType} #${boxCursor}-${endBox}` : `${boxType} #${boxCursor}`;

            patch.push({
                id: `patch-${patch.length}`,
                zone: zoneName,
                ampId: `AMP ${currentAmp}`,
                channel: channels[channelCursor],
                device: deviceLabel
            });

            boxCursor += boxesInThisChannel;
            channelCursor++;

            if (channelCursor > 3) {
                channelCursor = 0;
                currentAmp++;
                ampCounter++;
            }
        }
        if (channelCursor !== 0) ampCounter++;
    };

    const multiplier = getLayoutMultiplier(state.stageLayout);

    // 1. Main PA
    if (state.stageLayout === 'proscenium') {
        if (state.mainPASetup === 'stereo') {
            addAmpLoad('Main PA (Left)', state.paModel, state.paBoxCount, 2);
            addAmpLoad('Main PA (Right)', state.paModel, state.paBoxCount, 2);
        } else {
            addAmpLoad('Main PA (Mono)', state.paModel, state.paBoxCount, 2);
        }
    } else {
        // Multi-zone layouts
        for (let i = 0; i < multiplier; i++) {
            const zoneName = `Main PA (${getZoneLabel(state.stageLayout, i)})`;
            addAmpLoad(zoneName, state.paModel, state.paBoxCount, 2);
        }
    }

    // 2. Subs
    addAmpLoad('Sub Array', state.subModel, state.subBoxCount, 2);

    // 3. Fills (New)
    if (state.frontFill && state.frontFill.enabled) {
        addAmpLoad('Frontfill Zone', state.frontFill.model, state.frontFill.count, 4); // usually passive or small
    }
    if (state.outFill && state.outFill.enabled) {
        addAmpLoad('Outfill (Left)', state.outFill.model, state.outFill.count, 2);
        addAmpLoad('Outfill (Right)', state.outFill.model, state.outFill.count, 2);
    }

    // 4. Monitors (New)
    if (state.monitorConfig) {
        if (state.monitorConfig.wedges?.enabled) {
            // Treat wedges as individual mixes or pairs
            const count = state.monitorConfig.wedges.count;
            // Simplified patch: e.g. 2 wedges per channel or 1 per channel depending on mixes
            addAmpLoad('Stage Wedges', state.monitorConfig.wedges.model, count, 2);
        }
        if (state.monitorConfig.sidefills?.enabled) {
            addAmpLoad('Sidefill L', state.monitorConfig.sidefills.model, state.monitorConfig.sidefills.count / 2, 2);
            addAmpLoad('Sidefill R', state.monitorConfig.sidefills.model, state.monitorConfig.sidefills.count / 2, 2);
        }
    }

    // 5. Delays
    towers.forEach((t, i) => {
        const totalDelayBoxes = t.boxCount;

        if (state.stageLayout === 'proscenium') {
            if (t.count > 1) {
                addAmpLoad(`Delay ${t.id} (Left)`, t.model, totalDelayBoxes, 3);
                addAmpLoad(`Delay ${t.id} (Right)`, t.model, totalDelayBoxes, 3);
            } else {
                addAmpLoad(`Delay ${t.id} (Mono)`, t.model, totalDelayBoxes, 3);
            }
        } else {
            // For Arena/Thrust/Traverse, we use multiplier * towersPerZone
            for (let z = 0; z < multiplier; z++) {
                const zoneLabel = getZoneLabel(state.stageLayout, z);
                // We apply t.count per zone
                for (let c = 0; c < t.count; c++) {
                    addAmpLoad(`Delay ${t.id} ${zoneLabel} #${c + 1}`, t.model, totalDelayBoxes, 3);
                }
            }
        }
    });

    return patch;
};

// --- SIMULATION HELPERS ---

const calculateFrequencyResponse = (
    dist: number,
    tempK: number,
    humidity: number,
    pressure: number
): FrequencyPoint[] => {
    const points: FrequencyPoint[] = [];
    const freqs = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 10000, 12000, 16000];
    const distanceLoss = 20 * Math.log10(dist);

    freqs.forEach(f => {
        const alpha = attenuationCoefficient(pressure, tempK, humidity, f);
        const airLoss = alpha * dist;
        const totalLoss = distanceLoss + airLoss;
        points.push({
            freq: f,
            mainMag: -totalLoss,
            airLoss: -airLoss,
            distanceLoss: -distanceLoss
        });
    });
    return points;
};

const calculateImpulseResponse = (
    mainDist: number,
    subDist: number,
    delayTowerDist: number,
    speedOfSound: number
): ImpulsePoint[] => {
    const mainTimeMs = (mainDist / speedOfSound) * 1000;
    const subTimeMs = (subDist / speedOfSound) * 1000;
    const delayTimeMs = (delayTowerDist / speedOfSound) * 1000;

    const points: ImpulsePoint[] = [];
    const windowStart = Math.min(mainTimeMs, subTimeMs) - 10;
    const windowEnd = Math.max(mainTimeMs, subTimeMs, delayTimeMs) + 20;

    const gaussian = (t: number, peakTime: number, width: number) => {
        return Math.exp(-Math.pow(t - peakTime, 2) / (2 * Math.pow(width, 2)));
    };

    for (let t = windowStart; t <= windowEnd; t += 0.5) {
        const mainE = gaussian(t, mainTimeMs, 0.5);
        const subE = gaussian(t, subTimeMs, 1.5);
        const delayE = delayTowerDist > 0 ? gaussian(t, delayTimeMs, 0.5) : 0;

        points.push({
            timeMs: parseFloat(t.toFixed(1)),
            mainEnergy: parseFloat(mainE.toFixed(3)),
            subEnergy: parseFloat(subE.toFixed(3)),
            delayEnergy: parseFloat(delayE.toFixed(3))
        });
    }
    return points;
};

// ========================================================================
// BEAMFORMING ANALYSIS (Fase 1+2)
// ========================================================================

/**
 * Construye el array de elementos (ArrayElement[]) a partir del estado del sistema
 *
 * Cada elemento representa una caja individual del line array con su posición
 * y parámetros acústicos. Incluye PA main + delay towers.
 */
const buildArrayElements = (
    state: AppState,
    paModelData: SpeakerModel
): ArrayElement[] => {
    const elements: ArrayElement[] = [];
    const splayAngles = state.splayAngles
        .split(',')
        .map(s => parseFloat(s.trim()))
        .filter(n => !isNaN(n));

    // ========================================================================
    // 1. PA MAIN ARRAY
    // ========================================================================
    let currentY = state.paHeight; // Altura inicial
    let cumulativeAngle = 0; // Ángulo acumulado

    const elementHeight = paModelData.elementHeight || 0.3;
    const verticalDispersion = paModelData.verticalDispersion || 10;
    const horizontalDispersion = 80; // Asumimos 80° horizontal típico

    for (let i = 0; i < state.paBoxCount; i++) {
        const splayAngle = splayAngles[i] || 0;
        cumulativeAngle += splayAngle;

        // Posición del elemento (simplificada: array vertical)
        // En una implementación completa, esto consideraría la geometría real del rigging
        const position: BeamformingPoint = {
            x: 0, // Centro (stereo se manejará por separado)
            y: currentY - (i * elementHeight * Math.cos(cumulativeAngle * Math.PI / 180)),
            z: 0  // Posición del escenario
        };

        elements.push({
            index: i,
            position,
            splayAngle: cumulativeAngle,
            delay: 0, // Sin delay adicional (solo PA principal)
            gain: 0,  // Sin ajuste de nivel
            model: state.paModel,
            verticalDispersion,
            horizontalDispersion,
            nominalSPL: paModelData.spl // SPL nominal del PA @ 1m
        });
    }

    // ========================================================================
    // 2. DELAY TOWERS
    // ========================================================================
    if (state.towers && state.towers.length > 0) {
        console.log(`[Beamforming] Processing ${state.towers.length} delay tower(s)`);
        let elementIndex = state.paBoxCount; // Continuar índice después del PA

        state.towers.forEach((tower, towerIndex) => {
            // Obtener datos del modelo del speaker de la torre
            const towerModelData = Object.values(SPEAKER_MODELS)
                .flat()
                .find(m => tower.model.includes(m.name));

            if (!towerModelData) {
                console.warn(`[Beamforming] Tower ${towerIndex + 1} model not found: ${tower.model}`);
                return; // Skip this tower
            }

            const towerElementHeight = towerModelData.elementHeight || 0.3;
            const towerVerticalDispersion = towerModelData.verticalDispersion || 10;
            const towerHorizontalDispersion = 80;

            // ========================================================================
            // CÁLCULO DE DELAY ÓPTIMO (FOCUS POINT ALGORITHM - EASE Focus 5 Style)
            // ========================================================================
            // En vez de simplemente delay = distancia/velocidad (que causa desfase),
            // calculamos el delay para que torre y PA lleguen en fase al "focus point"

            const speedOfSound = 343; // m/s
            const towerDistance = tower.distance;

            // Focus Point: 2/3 de la distancia entre PA y torre (estándar de la industria)
            // Este es el punto donde queremos suma constructiva máxima
            const focusPointDistance = towerDistance * 0.67;

            // Distancia del PA al focus point
            const paToFocusDistance = Math.sqrt(
                Math.pow(focusPointDistance, 2) +
                Math.pow(state.paHeight - 1.7, 2) // Considerar altura del PA
            );

            // Distancia de la torre al focus point
            const towerToFocusDistance = Math.sqrt(
                Math.pow(towerDistance - focusPointDistance, 2) +
                Math.pow((tower.height || 0) - 1.7, 2) // Considerar altura de la torre
            );

            // Delay óptimo para sincronización en fase
            // Si la torre está más cerca del focus point, necesita delay
            const timeDelay = ((paToFocusDistance - towerToFocusDistance) / speedOfSound) * 1000;

            console.log(`[Beamforming] Tower ${towerIndex + 1}:`, {
                model: tower.model,
                distance: `${towerDistance}m`,
                height: `${tower.height}m`,
                boxCount: tower.boxCount,
                positions: tower.count,
                focusPoint: `${focusPointDistance.toFixed(1)}m`,
                delayMs: `${timeDelay.toFixed(1)}ms (optimized for coherent sum)`,
                spl: `${towerModelData.spl}dB`
            });

            // Crear elementos para cada caja en la torre
            // Si hay múltiples torres (tower.count), crearlas distribuidas en X
            for (let towerIdx = 0; towerIdx < tower.count; towerIdx++) {
                // Calcular posición X para múltiples torres
                // Si count=1: x=0 (centro)
                // Si count=2: x=-width/2 y +width/2
                // Si count=3: x=-width, 0, +width
                const xOffset = tower.count === 1
                    ? 0
                    : (towerIdx - (tower.count - 1) / 2) * tower.width;

                for (let boxIdx = 0; boxIdx < tower.boxCount; boxIdx++) {
                    const position: BeamformingPoint = {
                        x: xOffset,
                        y: tower.height - (boxIdx * towerElementHeight), // Stack vertical
                        z: towerDistance // Posición en profundidad
                    };

                    elements.push({
                        index: elementIndex++,
                        position,
                        splayAngle: 0, // Torres típicamente sin splay (apuntan recto)
                        delay: timeDelay, // Delay time calculado
                        gain: tower.level || 0, // Nivel de ganancia (si existe)
                        model: tower.model,
                        verticalDispersion: towerVerticalDispersion,
                        horizontalDispersion: towerHorizontalDispersion,
                        nominalSPL: towerModelData.spl // SPL nominal de la torre @ 1m
                    });
                }
            }
        });
    }

    console.log(`[Beamforming] Built ${elements.length} total elements (${state.paBoxCount} PA + ${elements.length - state.paBoxCount} delays)`);
    return elements;
};

/**
 * Calcula el análisis completo de beamforming para el sistema
 *
 * Genera heatmaps SPL en múltiples frecuencias y detecta problemas de cobertura
 */
export const calculateBeamformingAnalysis = (
    state: AppState,
    paModelData: SpeakerModel,
    speedOfSound: number
): BeamformingAnalysis | null => {
    // Configuración por defecto (migration para proyectos viejos)
    const defaultConfig = {
        enabled: true,
        gridResolution: 'medium' as const,
        frequencies: [1000, 2000, 4000, 8000, 16000],
        includeGratingLobes: true,
        useWebWorker: false
    };

    // Usar config del estado o fallback a default
    const config = state.beamformingConfig || defaultConfig;

    // Solo retornar null si explícitamente está deshabilitado
    if (config.enabled === false) {
        return null;
    }

    const startTime = performance.now();
    const warnings: string[] = [];

    // 1. Construir elementos del array
    const elements = buildArrayElements(state, paModelData);

    // 2. Definir grid de análisis
    const maxDistance = Math.max(state.targetDistance, state.fohDistance) * 1.5;

    // Calcular ancho del venue apropiado (no solo stageWidth)
    // - Arena 360°: Coverage circular completo
    // - Otros venues: Mínimo 40m para festivales/estadios grandes
    const venueWidth = state.stageLayout === 'arena_360'
        ? maxDistance * 2  // Coverage circular completo
        : Math.max(state.stageWidth * 3, 40);  // Mínimo 40m o 3x stageWidth

    const grid = generateBeamformingGrid(
        5,              // zMin: 5m desde el escenario
        maxDistance,    // zMax: 1.5x distancia FOH
        -venueWidth / 2,  // xMin: ancho del venue (no solo stage)
        venueWidth / 2,   // xMax
        0,              // yMin: nivel del suelo
        state.paHeight * 1.5,   // yMax: 1.5x altura del PA
        config.gridResolution || 'medium'
    );

    // 3. Frecuencias de análisis
    const frequencies = config.frequencies || [1000, 2000, 4000, 8000, 16000];

    // 4. Calcular heatmaps para cada frecuencia (con absorción atmosférica ISO 9613-1)
    // Cada elemento ya tiene su nominalSPL, por lo que no necesitamos pasarlo aquí
    const heatmaps = frequencies.map(freq => {
        return calculateHeatmap(
            elements,
            grid,
            freq,
            state.targetSPL,
            state.temperature,
            state.humidity,
            state.altitude,
            speedOfSound
        );
    });

    // 5. Análisis de cobertura
    heatmaps.forEach(heatmap => {
        if (heatmap.coverage6dB < 60) {
            warnings.push(
                `COBERTURA BAJA @ ${heatmap.frequency}Hz: Solo ${heatmap.coverage6dB.toFixed(0)}% del área alcanza target SPL-6dB`
            );
        }

        if (heatmap.maxSPL - heatmap.minSPL > 30) {
            warnings.push(
                `VARIACIÓN EXCESIVA @ ${heatmap.frequency}Hz: ${(heatmap.maxSPL - heatmap.minSPL).toFixed(1)}dB de diferencia (max: ${heatmap.maxSPL.toFixed(1)}dB, min: ${heatmap.minSPL.toFixed(1)}dB)`
            );
        }
    });

    const computeTimeMs = performance.now() - startTime;

    return {
        enabled: true,
        elements,
        heatmaps,
        frequencies,
        targetSPL: state.targetSPL,
        computeTimeMs,
        warnings
    };
};

// --- Advanced Acoustic Analysis (AGGREGATOR) ---

export const calculateAcousticAnalysis = (
    state: AppState,
    speedOfSound: number,
    totalPABoxes: number,
    paModelData: SpeakerModel,
    subModelData: SpeakerModel
): AcousticAnalysis => {

    // === CALCULATE OFF-AXIS ANGLE FIRST (needed for frequency-dependent coupling) ===
    // Ángulo vertical del oyente respecto al eje del array
    const dy = state.paHeight - 1.7; // Diferencia de altura PA - oído humano (1.7m)
    const offAxisAngleRad = Math.atan(dy / state.targetDistance);
    const offAxisAngleDeg = offAxisAngleRad * (180 / Math.PI);

    // === FREQUENCY-DEPENDENT COUPLING (NEW - Fase 3) ===
    // Reemplaza la suma energética simple por suma vectorial compleja
    // LF Coupling @ 1kHz (bajas frecuencias tienen coherencia casi perfecta)
    const lfCouplingGain = totalPABoxes > 1
        ? calculateFrequencyDependentCoupling(
            totalPABoxes,
            state.splayAngles,
            paModelData.elementHeight || 0.3,
            offAxisAngleDeg,
            1000, // 1kHz para LF
            speedOfSound
          )
        : 0;

    // HF Coupling @ 8kHz (altas frecuencias sufren más interferencia)
    const hfCouplingGain = totalPABoxes > 1
        ? calculateFrequencyDependentCoupling(
            totalPABoxes,
            state.splayAngles,
            paModelData.elementHeight || 0.3,
            offAxisAngleDeg,
            8000, // 8kHz para HF
            speedOfSound
          )
        : 0;

    // Usar LF coupling para SPL máximo (conservador)
    const maxTheoreticalSPL = paModelData.spl + lfCouplingGain;

    // Subs: mantener suma energética simple (frecuencias muy bajas, λ >> espaciado)
    const subCouplingGain = state.subBoxCount > 1 ? 20 * Math.log10(state.subBoxCount) : 0;
    const maxSubSPL = subModelData.spl + subCouplingGain;

    // === GRATING LOBE ANALYSIS (NEW - Fase 3) ===
    const gratingLobeAnalysis = analyzeGratingLobes(
        totalPABoxes,
        paModelData.elementHeight || 0.3,
        state.splayAngles,
        speedOfSound
    );

    // Calcular eficiencia de coupling (qué tan bien mantiene coherencia)
    const lfCouplingEfficiency = calculateCouplingEfficiency(
        totalPABoxes,
        state.splayAngles,
        paModelData.elementHeight || 0.3,
        offAxisAngleDeg,
        1000,
        speedOfSound
    );

    const hfCouplingEfficiency = calculateCouplingEfficiency(
        totalPABoxes,
        state.splayAngles,
        paModelData.elementHeight || 0.3,
        offAxisAngleDeg,
        8000,
        speedOfSound
    );

    // Power Alley Logic
    let powerAlleySPL = maxTheoreticalSPL;
    if (state.mainPASetup === 'stereo' && state.stageLayout === 'proscenium') {
        powerAlleySPL = (maxTheoreticalSPL - 3) + 6; // +6dB summation on center axis
    } else if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        powerAlleySPL = maxTheoreticalSPL + 12;
    }

    const distLoss = 20 * Math.log10(state.targetDistance);
    const paRequiredSPLAt1m = state.targetSPL + distLoss;

    // HEADROOM CALCULATION
    const systemHeadroom = maxTheoreticalSPL - paRequiredSPLAt1m;
    const crestFactor = 18;

    const arrayHeight = state.paBoxCount * 0.35;
    const freqRef = 1000;
    const lineArrayTransitionDist = (Math.pow(arrayHeight, 2) * freqRef) / (2 * speedOfSound);

    const hs = state.paHeight;
    const hr = 1.7;

    // New Ground Effect Calculation
    const groundEffect = calculateGroundEffect(hs, hr, state.targetDistance, state.groundType, speedOfSound);

    let splayTotalCoverage = 0;
    if (state.splayAngles && state.splayAngles.trim().length > 0) {
        const angles = state.splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        const sumAngles = angles.reduce((a, b) => a + b, 0);
        splayTotalCoverage = sumAngles + paModelData.verticalDispersion;
    } else {
        splayTotalCoverage = paModelData.verticalDispersion;
    }

    const structuralWarnings: string[] = [];

    // === GRATING LOBE WARNINGS (NEW - Fase 3) ===
    // Detectar degradación de coherencia HF vs LF
    const couplingDegradation = lfCouplingGain - hfCouplingGain;
    if (couplingDegradation > 15) {
        structuralWarnings.push(
            `ALERTA HF CRÍTICA: Coupling a 8kHz (${hfCouplingGain.toFixed(1)}dB) es ${couplingDegradation.toFixed(1)}dB menor que LF (${lfCouplingGain.toFixed(1)}dB). Grating lobes severos detectados.`
        );
    } else if (couplingDegradation > 10) {
        structuralWarnings.push(
            `ADVERTENCIA HF: Coupling a 8kHz degradado en ${couplingDegradation.toFixed(1)}dB respecto a LF. Posibles grating lobes en cobertura off-axis.`
        );
    }

    // Alertas de eficiencia de coupling
    if (hfCouplingEfficiency < 50) {
        structuralWarnings.push(
            `EFICIENCIA HF BAJA: El array mantiene solo ${hfCouplingEfficiency.toFixed(0)}% de su coupling teórico a 8kHz. Coherencia comprometida fuera del eje.`
        );
    }

    // Alertas de grating lobes del análisis completo
    if (gratingLobeAnalysis.severity === 'severe' || gratingLobeAnalysis.severity === 'moderate') {
        structuralWarnings.push(`GRATING LOBES: ${gratingLobeAnalysis.recommendation}`);
    }

    // --- EXPERT ACOUSTIC ANALYSES (USING IMPORTS) ---
    const roomModes: RoomMode[] = [];
    const reflections: ImageSourceReflection[] = [];
    let sti = 0.5; // Default

    if (state.venueType === 'indoor' && state.roomDimensions) {
        state.towers.forEach(t => {
            const tDist = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
            if (tDist > state.roomDimensions!.length) {
                structuralWarnings.push(`ERROR GEOMÉTRICO: Torre "${t.id}" a ${tDist.toFixed(1)}m excede la longitud del recinto (${state.roomDimensions!.length}m).`);
            }
        });
        if (state.subArrayMode === 'omni') {
            structuralWarnings.push("ALERTA ACÚSTICA: Subs OMNIDIRECCIONALES en recinto cerrado causarán acumulación masiva de graves. Considere CARDIOIDE (CSA).");
        }

        // Calculate Modes
        const modes = calculateRoomModes(state.roomDimensions.length, state.roomDimensions.width, state.roomDimensions.height);
        roomModes.push(...modes);

        // Check XOver collision
        const problemMode = modes.find(m => Math.abs(m.freq - state.crossoverFreq) < 5);
        if (problemMode) {
            structuralWarnings.push(`RESONANCIA CRÍTICA: Frecuencia de Crossover (${state.crossoverFreq}Hz) coincide con Modo ${problemMode.type} en ${problemMode.freq.toFixed(1)}Hz.`);
        }

        // Calculate Reflections
        const refs = calculateImageSourceReflections(state.roomDimensions.length, state.roomDimensions.width, state.roomDimensions.height, state.paHeight, state.targetDistance);
        reflections.push(...refs);

        const highImpactRef = refs.filter(r => r.intelligibilityImpact === 'High');
        if (highImpactRef.length > 0) {
            structuralWarnings.push(`${highImpactRef.length} Reflexiones tempranas fuertes detectadas. Inteligibilidad (STI) degradada.`);
        }
    }

    // --- SAFETY WARNINGS (WIND & FOH) ---
    if (state.venueType === 'outdoor') {
        if (state.windSpeed > 10) structuralWarnings.push(`PELIGRO ESTRUCTURAL: Viento de ${(state.windSpeed * 3.6).toFixed(0)} km/h excede límites de operación segura.`);
        if (state.windSpeed > 15) structuralWarnings.push(`CRÍTICO: DETENER SHOW. Viento de ${(state.windSpeed * 3.6).toFixed(0)} km/h requiere bajar el PA inmediatamente.`);

        const isHeadwind = state.windDirection > 135 && state.windDirection < 225;
        const isCrosswind = (state.windDirection > 45 && state.windDirection < 135) || (state.windDirection > 225 && state.windDirection < 315);
        const acousticThreshold = 5.5;

        if (state.windSpeed > acousticThreshold) {
            if (isHeadwind) structuralWarnings.push("CRÍTICO: REFRACCIÓN ASCENDENTE (Headwind). El viento está curvando el sonido hacia arriba.");
            else if (isCrosswind) structuralWarnings.push("VIENTO CRUZADO CRÍTICO: La alineación de fase en HF será imposible/inestable.");
        }
    }

    // --- FOH POSITION & TARGET SPL WARNINGS ---
    const minSafeFoh = Math.max(15, state.paHeight * 1.2);
    const maxSafeFoh = 50;

    if (state.fohDistance < minSafeFoh) {
        structuralWarnings.push(`FOH DEMASIADO CERCA: A ${state.fohDistance}m estás debajo del PA. Mínimo recomendado: ${minSafeFoh.toFixed(0)}m.`);
    } else if (state.fohDistance > maxSafeFoh) {
        structuralWarnings.push(`FOH DEMASIADO LEJOS: A ${state.fohDistance}m la absorción de HF es crítica.`);
    }

    if (state.targetSPL > 108) {
        structuralWarnings.push(`OBJETIVO SPL PELIGROSO: ${state.targetSPL}dB LEQ sostenido causará daño auditivo.`);
    }

    if (state.paBoxCount > 16) structuralWarnings.push(`Warning: Longitud de arreglo (${state.paBoxCount} cajas) extrema. Verifique rigging.`);
    if (maxTheoreticalSPL < paRequiredSPLAt1m) structuralWarnings.push(`ALERTA HEADROOM: El PA Principal no alcanza el objetivo de ${state.targetSPL}dB.`);

    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        structuralWarnings.push("ALERTA ACÚSTICA: 'Power Flower' central. Exceso masivo de graves (+12dB) en el centro.");
    }

    const criticalDistanceOutdoor = 25;
    const distanceRatio = Math.min(1, criticalDistanceOutdoor / state.targetDistance);
    const windFactor = Math.max(0, 1 - (state.windSpeed / 20));
    const predictedCoherence = parseFloat((distanceRatio * windFactor).toFixed(2));

    let subArrayStats = null;
    const subFreq = 63;
    const lambda = speedOfSound / subFreq;

    if (state.subArrayMode === 'cardioid') {
        const spacing = lambda / 4;
        const delayMs = (spacing / speedOfSound) * 1000;
        subArrayStats = {
            rearRejectionDB: 15,
            requiredSpacing: spacing,
            requiredDelay: delayMs,
            description: "Configuración CSA (Cardioid Subwoofer Array). 1 caja invertida por cada 2 frontales."
        };
    } else if (state.subArrayMode === 'end-fire') {
        const spacing = lambda / 4;
        const delayMs = (spacing / speedOfSound) * 1000;
        subArrayStats = {
            rearRejectionDB: 12,
            requiredSpacing: spacing,
            requiredDelay: delayMs,
            description: "Configuración End-Fire. Línea de subs espaciados λ/4."
        };
    }

    const { rt60, criticalDistance } = calculateRoomAcoustics(state, state.paBoxCount, state.splayAngles);

    sti = calculateSTI(rt60, 105 - 85);

    let phaseShiftAtXover = 0;
    if (state.crossoverFilterType.includes('LR24')) phaseShiftAtXover = 360;
    else if (state.crossoverFilterType.includes('BW24')) phaseShiftAtXover = 180;
    else if (state.crossoverFilterType.includes('BW12')) phaseShiftAtXover = 90;
    else if (state.crossoverFilterType.includes('LR48')) phaseShiftAtXover = 720;

    const arrayCoupling = analyzeArrayCoupling(state.splayAngles, state.paBoxCount, paModelData.verticalDispersion);

    const tempK = state.temperature + KELVIN_C;
    const pressureKPa = 101.325 * Math.pow(1 - 2.25577e-5 * state.altitude, 5.25588);
    const frequencyResponse = calculateFrequencyResponse(state.targetDistance, tempK, state.humidity, pressureKPa);

    const mainSlant = Math.sqrt(Math.pow(state.targetDistance, 2) + Math.pow(hs - hr, 2));
    const subSlant = Math.sqrt(Math.pow(state.targetDistance + state.subDistance, 2) + Math.pow(0.5 - hr, 2));

    let delaySlant = 0;
    if (state.towers.length > 0) {
        const t = state.towers[0];
        const hM = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
        delaySlant = Math.sqrt(Math.pow(hM, 2) + Math.pow(t.height || 0, 2));
    }

    const impulseResponse = calculateImpulseResponse(mainSlant, subSlant, delaySlant, speedOfSound);

    // --- REALISTIC CAPACITY CALCULATION ---
    // Factor 1: SPL Coverage Real (hasta donde realmente llega el audio con calidad)
    // Estimar pérdida atmosférica aproximada (ISO 9613: ~0.5dB/100m @ 2kHz en condiciones típicas)
    const estimatedAtmosphericLoss = (state.targetDistance / 100) * 0.5;
    const splAtTarget = maxTheoreticalSPL - (20 * Math.log10(state.targetDistance)) - estimatedAtmosphericLoss - 6; // -6dB safety margin
    const effectiveCoverageDistance = splAtTarget >= state.targetSPL ? state.targetDistance : state.targetDistance * 0.75;

    // Factor 2: Geometric Area (base calculation)
    const geometricArea = state.stageWidth * effectiveCoverageDistance * (state.stageLayout === 'arena_360' ? 4 : 1);

    // Factor 3: Usable Area Factor (descuenta pasillos, FOH, backstage, zonas técnicas)
    let usableAreaFactor = 1.0;
    if (state.venueType === 'outdoor') {
        usableAreaFactor = 0.75; // 25% para pasillos, FOH, barricadas, accesos
    } else if (state.venueType === 'indoor') {
        usableAreaFactor = state.groundType === 'crowd' ? 0.70 : 0.65; // Indoor tiene más restricciones
    }

    // Factor 4: Densidad realista por tipo de configuración
    let density = 1.0;
    if (state.venueType === 'outdoor') {
        // Outdoor: generalmente standing
        if (state.groundType === 'crowd') {
            density = 2.2; // Festival/Concert standing (reducido de 2.5 por realismo)
        } else {
            density = 1.0; // Seated outdoor (raro, pero posible)
        }
    } else {
        // Indoor
        if (state.groundType === 'crowd') {
            density = 2.0; // Club/venue standing (más conservador)
        } else {
            // Determinar tipo de asientos
            const hasRoomDimensions = state.roomDimensions?.length && state.roomDimensions?.width;
            if (hasRoomDimensions) {
                // Si tiene dimensiones de sala, asumir teatro/corporativo
                density = 1.2; // Theater seating con pasillos
            } else {
                density = 0.9; // Corporate tables/chairs
            }
        }
    }

    // Factor 5: Ajuste por layout
    let layoutFactor = 1.0;
    if (state.stageLayout === 'arena_360') {
        layoutFactor = 0.85; // Arena 360 tiene más pasillos radiales y zonas técnicas
    } else if (state.stageLayout === 'thrust') {
        layoutFactor = 0.90; // Thrust tiene pasillos laterales
    }

    // Cálculo final de capacidad acústica
    const usableArea = geometricArea * usableAreaFactor * layoutFactor;
    let acousticCapacity = Math.floor(usableArea * density);

    // Factor 6: Validación por normativa de seguridad (estimación)
    // Capacidad máxima basada en salidas de emergencia y distancia de evacuación
    const assumedExits = state.venueType === 'outdoor' ? Math.ceil(geometricArea / 500) : Math.ceil(geometricArea / 300);
    const exitCapacity = assumedExits * 250; // 250 personas por salida (estándar NFPA)

    // Factor 7: Limitación por SPL coverage (validación técnica)
    // Si el SPL cae más de -6dB antes de targetDistance, reducir capacidad
    if (splAtTarget < state.targetSPL) {
        const splPenalty = 0.7; // Reducir 30% si no llegamos al SPL objetivo
        acousticCapacity = Math.floor(acousticCapacity * splPenalty);
    }

    // Capacidad final: mínimo entre acústica y normativa
    let estimatedCapacity = Math.min(acousticCapacity, exitCapacity);

    // Override with user-defined expected attendees if specified
    if (state.expectedAttendees && state.expectedAttendees > 0) {
        estimatedCapacity = state.expectedAttendees;
    }

    const coverageDepth = effectiveCoverageDistance;

    // --- OCCUPANCY ACOUSTIC CORRECTION ---
    // Apply corrections based on venue occupancy percentage
    const occupancyCorrection = calculateOccupancyCorrection(
        state.temperature,
        state.humidity,
        state.venueOccupancy || 0,
        state.venueType,
        estimatedCapacity
    );

    // Apply occupancy correction warnings if significant
    if (occupancyCorrection.tempRise > 2) {
        structuralWarnings.push(`CORRECCIÓN DE OCUPACIÓN: +${occupancyCorrection.tempRise.toFixed(1)}°C por ${state.venueOccupancy}% de ocupación. Temperatura efectiva: ${occupancyCorrection.correctedTemperature.toFixed(1)}°C`);
    }
    if (occupancyCorrection.humidityRise > 5) {
        structuralWarnings.push(`CORRECCIÓN DE HUMEDAD: +${occupancyCorrection.humidityRise.toFixed(1)}% por ocupación. HF absorción aumentada.`);
    }
    if (occupancyCorrection.acousticImpact.hfAbsorptionImpact === 'significant') {
        structuralWarnings.push(`ABSORCIÓN CRÍTICA: Multitud densa bloqueará ${(occupancyCorrection.crowdAbsorption['4000Hz'] * 100).toFixed(1)} dB/100m adicionales @ 4kHz.`);
    }

    const phaseAlignment = calculateComplexAlignment(state.subDistance, state.crossoverFreq, speedOfSound, state.crossoverFilterType);

    const wstAnalysis = analyzeWSTCriteria(state.paBoxCount, state.splayAngles);
    if (!wstAnalysis.isWSTCompliant) {
        structuralWarnings.push("FALLO WST: Splay angles excesivos rompen el acoplamiento de línea en HF.");
    }

    const refraction = calculateRefraction(state.temperature, state.showtimeTemperature, state.targetDistance);

    // --- Harry Olson Line Directivity Penalty ---
    // (offAxisAngleDeg ya calculado al inicio de la función)
    const length = state.paBoxCount * (paModelData.elementHeight || 0.3);
    const verticalCoveragePenalty = calculateLineSourceDirectivity(length, 8000, offAxisAngleDeg, speedOfSound);
    const offAxisColoration = verticalCoveragePenalty > 6;

    if (offAxisColoration) {
        structuralWarnings.push(`ALERTA DE COBERTURA: El punto objetivo está fuera del eje vertical (${offAxisAngleDeg.toFixed(1)}°). Pérdida HF: ${verticalCoveragePenalty.toFixed(1)}dB.`);
    }

    // --- ROOM EQ CORRECTION (Indoor Only) ---
    const roomEQCorrection = generateRoomEQCorrection(
        state,
        rt60,
        roomModes,
        reflections,
        groundEffect,
        criticalDistance
    );

    // --- BEAMFORMING ANALYSIS (NEW - Fase 1+2) ---
    const beamformingAnalysis = calculateBeamformingAnalysis(state, paModelData, speedOfSound);

    // Agregar warnings de beamforming a structural warnings
    if (beamformingAnalysis && beamformingAnalysis.warnings.length > 0) {
        structuralWarnings.push(...beamformingAnalysis.warnings);
    }

    return {
        maxTheoreticalSPL,
        maxSubSPL,
        powerAlleySPL,
        paRequiredSPLAt1m,
        lineArrayTransitionDist,
        groundEffect,
        splayTotalCoverage,
        structuralWarnings,
        predictedCoherence,
        subArrayStats,
        rt60,
        criticalDistance,
        phaseShiftAtXover,
        systemHeadroom,
        crestFactor,
        arrayCoupling,
        frequencyResponse,
        impulseResponse,
        estimatedCapacity,
        coverageDepth,
        phaseAlignment,
        roomModes,
        reflections,
        wstAnalysis,
        sti,
        refraction,
        verticalCoveragePenalty,
        offAxisColoration,
        roomEQCorrection,
        // NEW - Fase 3: Coupling Analysis
        lfCouplingGain,
        hfCouplingGain,
        lfCouplingEfficiency,
        hfCouplingEfficiency,
        gratingLobeAnalysis,
        // NEW - Fase 1+2: Beamforming Analysis
        beamformingAnalysis
    };
};

// --- Logistics Generator (AGGREGATOR) ---

export const generateLogisticsReport = (
    state: AppState,
    towers: AppState['towers'],
    rawWeightOfBoxes: number,
    totalBoxes: number,
    mainArraySingleWeight: number
): LogisticsReport => {

    const multiplier = getLayoutMultiplier(state.stageLayout);

    const mainChannels = state.stageLayout === 'proscenium' ? (state.mainPASetup === 'stereo' ? 2 : 1) : multiplier;
    const subChannels = 1;

    let fillChannels = 0;
    let fillAmps = 0;
    let fillWeight = 0;
    let fillBoxes = 0;

    if (state.frontFill && state.frontFill.enabled) {
        const ffModel = Object.values(SPEAKER_MODELS).flat().find(m => m.name === state.frontFill.model);
        fillBoxes += state.frontFill.count;
        fillWeight += (ffModel?.weight || 20) * state.frontFill.count;
        fillChannels += 1;
        fillAmps += Math.ceil(state.frontFill.count / 4);
    }

    if (state.outFill && state.outFill.enabled) {
        const ofModel = Object.values(SPEAKER_MODELS).flat().find(m => m.name === state.outFill.model);
        const totalOutfills = state.outFill.count * 2;
        fillBoxes += totalOutfills;
        fillWeight += (ofModel?.weight || 30) * totalOutfills;
        fillChannels += 2;
        fillAmps += Math.ceil(totalOutfills / 4);
    }

    let monAmps = 0;
    let monWeight = 0;
    if (state.monitorConfig) {
        if (state.monitorConfig.wedges?.enabled) {
            const wModel = Object.values(MONITOR_MODELS).flat().find(m => m.name === state.monitorConfig.wedges.model);
            const wCount = state.monitorConfig.wedges.count;
            monWeight += (wModel?.weight || 25) * wCount;
            monAmps += Math.ceil(wCount / 4);
        }
        if (state.monitorConfig.sidefills?.enabled) {
            const sModel = Object.values(MONITOR_MODELS).flat().find(m => m.name === state.monitorConfig.sidefills.model);
            const sCount = state.monitorConfig.sidefills.count;
            monWeight += (sModel?.weight || 30) * sCount;
            monAmps += Math.ceil(sCount / 2);
        }
    }

    const delayChannels = towers.reduce((acc, t) => acc + (t.count * multiplier * 2), 0);
    const dspChannels = mainChannels + subChannels + fillChannels + delayChannels;

    const mainAmps = Math.ceil((state.paBoxCount * mainChannels) / 4);
    const subAmps = Math.ceil(state.subBoxCount / 2);

    const delayAmps = towers.reduce((acc, t) => acc + Math.ceil((t.boxCount * t.count * multiplier) / 4), 0);

    const amplifiers = mainAmps + subAmps + fillAmps + delayAmps + monAmps;
    const finalTotalBoxes = totalBoxes + fillBoxes;
    const finalTotalWeight = rawWeightOfBoxes + fillWeight + monWeight;

    const isDistributed = ['arena_360', 'circular', 'thrust', 'traverse'].includes(state.stageLayout);
    const fohRunLength = Math.ceil((state.fohDistance + state.stageWidth / 2) * 1.2);

    const xlrMainRuns = [];
    if (isDistributed) {
        xlrMainRuns.push({ count: 2, length: fohRunLength, type: "Fiber Backbone / Redundant Ring" });
        xlrMainRuns.push({ count: multiplier, length: 50, type: "Zone Interconnects (CAT6/AES)" });
    } else {
        xlrMainRuns.push({ count: mainChannels + subChannels + fillChannels, length: fohRunLength, type: "Main Snake / Drive Lines" });
    }

    const xlrInterconnects: any[] = [];
    towers.forEach((t, i) => {
        const cableSlack = t.height ? t.height * 1.5 : 0;
        const baseRun = isDistributed ? 30 : t.distance * 1.1 + 20;
        const run = Math.ceil(baseRun + cableSlack);
        xlrInterconnects.push({ count: t.count * multiplier, length: run, type: `Delay Zone ${i + 1} (${t.id})` });
    });

    const isLargeFormat = state.paModel.toLowerCase().includes('k1') || state.paModel.toLowerCase().includes('k2') || state.paModel.toLowerCase().includes('leo') || state.paModel.toLowerCase().includes('gsl');
    const bumperWeight = isLargeFormat ? SAFETY_CONSTANTS.BUMPER_WEIGHT_LARGE : SAFETY_CONSTANTS.BUMPER_WEIGHT_MEDIUM;

    const numMainArrays = mainChannels;
    const numDelayArrays = towers.reduce((acc, t) => acc + (t.count * multiplier), 0);
    const totalArrays = numMainArrays + numDelayArrays + (state.outFill?.enabled ? 2 : 0);

    const totalBumperWeight = totalArrays * bumperWeight;
    const verticalRuns = (state.paBoxCount * 0.4 * numMainArrays) + towers.reduce((acc, t) => acc + (t.boxCount * 0.3 * t.count * multiplier), 0);
    const totalCableWeight = (verticalRuns + (finalTotalBoxes * 2)) * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M;

    const safeTotalWeight = finalTotalWeight + totalBumperWeight + totalCableWeight;

    // --- RIGGING ANALYSIS (Basic + Expert) ---
    const DYNAMIC_LOAD_FACTOR = 1.25;
    const mainCableWeight = (state.paBoxCount * 0.4) * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M;
    const singleArrayTotalWeight = mainArraySingleWeight + bumperWeight + mainCableWeight;
    const loadPerPoint = (singleArrayTotalWeight * DYNAMIC_LOAD_FACTOR) / state.riggingPointsPerArray;

    const capacity = state.riggingCapPerPoint || 1000;
    const usagePercent = (loadPerPoint / capacity) * 100;

    let safetyStatus: 'safe' | 'warning' | 'critical' = 'safe';
    if (usagePercent > 90) safetyStatus = 'critical';
    else if (usagePercent > 75) safetyStatus = 'warning';

    const arrayArea = state.paBoxCount * 0.15;

    let bridleResult: RiggingVectorResult | undefined = undefined;
    if (state.bridleConfig && state.bridleConfig.enabled) {
        bridleResult = calculateRiggingVectors(singleArrayTotalWeight, state.bridleConfig, state.windSpeed, arrayArea);
        if (bridleResult?.safetyStatus === 'critical') safetyStatus = 'critical';
    }

    // --- POWER ANALYSIS (CONSERVATIVE) ---
    // SAFETY-FIRST APPROACH: Use real amplifier data when available, conservative estimates otherwise

    const volts = state.powerVoltage || 230;
    let avgWattsPerAmp = 3500; // Fallback generic value
    let pf = state.ampTopology === 'legacy_ab' ? 0.7 : 0.95; // Fallback PF
    let inrushMultiplier = 4; // Conservative default
    let usingGenericAmp = true;

    // Try to load specific amplifier model data from constants
    if (state.amplifierBrand && state.amplifierModel && AMPLIFIER_MODELS) {
        const brandModels = AMPLIFIER_MODELS[state.amplifierBrand];
        if (brandModels) {
            const selectedAmp = brandModels.find((amp: any) => amp.name === state.amplifierModel);
            if (selectedAmp) {
                // CONSERVATIVE SAFETY FACTOR: Assume continuous operation at MAX power (not average)
                // Add 15% safety margin for voltage fluctuations and THD
                avgWattsPerAmp = selectedAmp.maxPower * 1.15;
                pf = selectedAmp.powerFactor;

                // Inrush multipliers based on topology
                switch (selectedAmp.ampTopology) {
                    case 'modern_pfc': inrushMultiplier = 1.2; break;
                    case 'modern_d': inrushMultiplier = 4; break;
                    case 'legacy_ab': inrushMultiplier = 10; break;
                    default: inrushMultiplier = 4;
                }
                usingGenericAmp = false;
            }
        }
    }

    const totalWatts = amplifiers * avgWattsPerAmp;
    let requiredAmps = 0;
    let generatorRecommend = "";

    let l1 = 0, l2 = 0, l3 = 0;
    const ampsPerPhase = Math.floor(amplifiers / 3);
    const remainder = amplifiers % 3;
    l1 = ampsPerPhase + (remainder > 0 ? 1 : 0);
    l2 = ampsPerPhase + (remainder > 1 ? 1 : 0);
    l3 = ampsPerPhase;

    const currentL1 = (l1 * avgWattsPerAmp) / (volts * pf);
    const currentL2 = (l2 * avgWattsPerAmp) / (volts * pf);
    const currentL3 = (l3 * avgWattsPerAmp) / (volts * pf);

    // CRITICAL FIX: Neutral current calculation using VECTORIAL SUM (IEC 60038)
    // In 3-phase systems, phases are 120° apart. Neutral = vector sum of L1+L2+L3
    // L1 = I∠0°, L2 = I∠120°, L3 = I∠240°
    const deg120 = (120 * Math.PI) / 180;
    const deg240 = (240 * Math.PI) / 180;

    const I_L1_x = currentL1;
    const I_L1_y = 0;
    const I_L2_x = currentL2 * Math.cos(deg120);
    const I_L2_y = currentL2 * Math.sin(deg120);
    const I_L3_x = currentL3 * Math.cos(deg240);
    const I_L3_y = currentL3 * Math.sin(deg240);

    const I_neutral_x = I_L1_x + I_L2_x + I_L3_x;
    const I_neutral_y = I_L1_y + I_L2_y + I_L3_y;
    const neutralCurrent = Math.sqrt(I_neutral_x ** 2 + I_neutral_y ** 2);

    // CRITICAL FIX: Phase balance criterion using PERCENTAGE DEVIATION (IEC 60364-5-52)
    // Balanced system: max deviation from average < 10%
    const avgCurrent = (currentL1 + currentL2 + currentL3) / 3;
    const maxDeviation = Math.max(
        Math.abs(currentL1 - avgCurrent),
        Math.abs(currentL2 - avgCurrent),
        Math.abs(currentL3 - avgCurrent)
    );
    const deviationPercent = avgCurrent > 0 ? (maxDeviation / avgCurrent) * 100 : 0;
    const isPhaseBalanced = deviationPercent < 10; // IEC limit: <10% deviation

    if (state.powerPhase === 'three') {
        requiredAmps = Math.max(currentL1, currentL2, currentL3);
        generatorRecommend = `${Math.ceil(totalWatts / 1000 * 1.25)} kVA Generator (3-Phase)`;
    } else {
        requiredAmps = totalWatts / (volts * pf);
        generatorRecommend = `${Math.ceil(totalWatts / 1000 * 1.25)} kVA Generator (Single Phase)`;
        l1 = requiredAmps; l2 = 0; l3 = 0;
    }

    // New Dynamics using Exponential Model
    const electricalDynamics = calculateElectricalDynamics(requiredAmps, 2); // Assume 2h show

    // --- ELECTRICAL CABLE ---
    const speakerImpedance = 4;
    const cableLength = state.cableLengthMeters || 25;
    const resistancePerM = CABLE_RESISTANCE_OHMS_PER_M[state.speakerCableGauge];
    const totalCableResistance = resistancePerM * cableLength * 2;
    const voltageDropPct = (totalCableResistance / (totalCableResistance + speakerImpedance)) * 100;
    const ampOutputZ = speakerImpedance / AMP_DAMPING_FACTOR;
    const totalSourceZ = ampOutputZ + totalCableResistance;
    const effectiveDampingFactor = speakerImpedance / totalSourceZ;

    let electricalStatus: 'excellent' | 'good' | 'poor' | 'critical' = 'excellent';
    let electricalAdvice = "Sistema eléctrico optimizado.";

    if (effectiveDampingFactor < 20) {
        electricalStatus = 'critical';
        electricalAdvice = "CRÍTICO: Damping Factor < 20. Graves sin control. Sube a cable 8AWG.";
    }
    else if (effectiveDampingFactor < 50) {
        electricalStatus = 'poor';
        electricalAdvice = "PRECAUCIÓN: Damping Factor bajo (<50). Pérdida de definición.";
    }
    else if (effectiveDampingFactor < 100) electricalStatus = 'good';

    // --- NETWORK ANALYSIS ---
    const { sampleRate, bitDepth, channelCount, protocol } = state.networkConfig || { sampleRate: 48000, bitDepth: 24, channelCount: 64, protocol: 'dante' };
    const protocolMultiplier = protocol === 'dante' ? DIGITAL_AUDIO.DANTE_OVERHEAD : DIGITAL_AUDIO.AVB_OVERHEAD;

    const rawMbps = (sampleRate * bitDepth * channelCount) / 1000000;
    const totalMbps = rawMbps * protocolMultiplier;

    let linkStatus: '100Mbps OK' | '1Gbps Required' | 'Critical' = '100Mbps OK';
    if (totalMbps > 90) linkStatus = '1Gbps Required';
    if (totalMbps > 900) linkStatus = 'Critical';

    // --- FOH AUDIT ---
    const fohMessages: string[] = [];
    let fohStatus: 'safe' | 'warning' | 'critical' = 'safe';

    let matrixOutputsNeeded = 0;
    if (state.stageLayout === 'proscenium') {
        matrixOutputsNeeded += state.mainPASetup === 'stereo' ? 2 : 1;
    } else {
        matrixOutputsNeeded += multiplier;
    }
    matrixOutputsNeeded += 1; // Subs
    matrixOutputsNeeded += towers.length;
    if (state.frontFill?.enabled) matrixOutputsNeeded += 1;
    if (state.outFill?.enabled) matrixOutputsNeeded += 2;

    const processorName = state.fohConfig.driveProcessor || 'Lake LM44';
    const processorCaps = DRIVE_PROCESSOR_CAPS[processorName] || { inputs: 4, outputs: 4 };

    if (matrixOutputsNeeded > processorCaps.outputs) {
        fohStatus = 'critical';
        fohMessages.push(`FOH ALERT: Se requieren ${matrixOutputsNeeded} salidas, ${processorName} solo tiene ${processorCaps.outputs}.`);
    }

    const snakeType = state.fohConfig.snakeType;
    if (snakeType === 'analog_copper' && state.fohDistance > SNAKE_LIMITS.ANALOG_COPPER_MAX_M) {
        fohStatus = 'warning';
        fohMessages.push(`SNAKE ALERT: Manguera analógica de ${state.fohDistance}m causará pérdida HF.`);
    } else if (snakeType === 'digital_cat6' && state.fohDistance > SNAKE_LIMITS.DIGITAL_CAT6_MAX_M) {
        fohStatus = 'critical';
        fohMessages.push(`DATA ALERT: Manguera CAT6 de ${state.fohDistance}m excede límite Ethernet.`);
    }

    const crew: string[] = ["1x FOH Engineer", "1x System Engineer (SE)"];
    if (finalTotalBoxes > 16) crew.push("1x Monitor Engineer");
    if (finalTotalBoxes > 24 || towers.length > 2) crew.push("1x RF/Comms Tech");
    const totalMotors = totalArrays * 2;
    crew.push("1x Head Rigger");
    if (totalMotors > 4) {
        const upRiggers = Math.ceil(totalMotors / 6);
        const downRiggers = Math.ceil(upRiggers * 1.5);
        crew.push(`${upRiggers}x Up Riggers`);
        crew.push(`${downRiggers}x Down Riggers`);
    } else {
        crew.push("2x General Riggers");
    }
    const paTechs = Math.ceil(totalArrays / 2);
    crew.push(`${Math.max(2, paTechs)}x PA Fly Techs`);
    const hands = Math.ceil(finalTotalBoxes / 6) + 4;
    crew.push(`${hands}x Stagehands (Load/Unload)`);

    const patchList = generatePatchList(state, towers);

    // Generate professional electrical distribution
    const electricalDistribution = generateElectricalDistribution(
        state,
        patchList,
        amplifiers,
        avgWattsPerAmp,
        { l1: currentL1, l2: currentL2, l3: currentL3 },
        pf,
        inrushMultiplier
    );

    return {
        totalWeight: Math.ceil(safeTotalWeight),
        totalBoxes: finalTotalBoxes,
        dspChannels,
        amplifiers,
        cabling: {
            xlrMainRuns,
            xlrInterconnects,
            speakerRuns: finalTotalBoxes
        },
        crew,
        powerAnalysis: {
            totalWatts,
            totalAmps: Math.ceil(requiredAmps),
            voltage: volts,
            phase: state.powerPhase,
            generatorRecommend,
            groundWarning: !state.powerGroundCheck,
            phaseLoad: { l1: Math.ceil(currentL1), l2: Math.ceil(currentL2), l3: Math.ceil(currentL3), neutral: Math.ceil(neutralCurrent) },
            phaseBalanced: isPhaseBalanced,
            powerFactorUsed: pf
        },
        riggingAnalysis: {
            weightPerMainArray: Math.ceil(singleArrayTotalWeight),
            loadPerPoint: Math.ceil(loadPerPoint),
            capacityPerPoint: capacity,
            safetyStatus,
            safetyMargin: parseFloat(usagePercent.toFixed(1)),
            bridleDetails: bridleResult
        },
        electricalAnalysis: {
            cableResistance: totalCableResistance,
            voltageDropPct,
            effectiveDampingFactor,
            status: electricalStatus,
            advice: electricalAdvice
        },
        powerDynamics: electricalDynamics,
        networkAnalysis: {
            bandwidthMbps: parseFloat(totalMbps.toFixed(2)),
            linkStatus,
            description: `Using ${protocol.toUpperCase()} @ ${sampleRate / 1000}kHz/${bitDepth}bit.`
        },
        fohValidation: {
            status: fohStatus,
            matrixOutputsNeeded,
            matrixOutputsAvailable: processorCaps.outputs,
            messages: fohMessages
        },
        powerRequirements: `${(totalWatts / 1000).toFixed(1)}kW @ ${volts}V (${state.powerPhase === 'three' ? '3-Phase' : '1-Phase'})`,
        patchList,
        electricalDistribution,
        billOfMaterials: generateBillOfMaterials(
            state,
            amplifiers,
            mainAmps,
            subAmps,
            delayAmps,
            monAmps,
            fillAmps,
            finalTotalBoxes,
            towers,
            electricalDistribution,
            totalMbps
        )
    };
};

/**
 * Generate comprehensive Bill of Materials (Equipment List)
 * Lists all equipment needed for the event without prices
 */
export const generateBillOfMaterials = (
    state: AppState,
    totalAmplifiers: number,
    mainAmps: number,
    subAmps: number,
    delayAmps: number,
    monAmps: number,
    fillAmps: number,
    totalBoxes: number,
    towers: DelayTower[],
    electricalDist: any,
    networkMbps: number
): BillOfMaterials => {
    const audio: EquipmentItem[] = [];
    const electrical: EquipmentItem[] = [];
    const network: EquipmentItem[] = [];
    const rigging: EquipmentItem[] = [];
    const cabling: EquipmentItem[] = [];

    // === AUDIO EQUIPMENT ===

    // Main PA
    if (state.paBoxCount > 0) {
        audio.push({
            category: 'Main PA',
            item: state.paModel,
            quantity: state.paBoxCount * (state.mainPASetup === 'stereo' ? 2 : 1),
            unit: 'pcs',
            notes: state.mainPASetup === 'stereo' ? 'Sistema estéreo (L+R)' : 'Sistema mono'
        });
    }

    // Subs
    if (state.subBoxCount > 0) {
        audio.push({
            category: 'Subwoofers',
            item: state.subModel,
            quantity: state.subBoxCount,
            unit: 'pcs',
            notes: 'Subwoofers'
        });
    }

    // Front Fill
    if (state.frontFill?.enabled && state.frontFill.count > 0) {
        audio.push({
            category: 'Front Fill',
            item: state.frontFill.model,
            quantity: state.frontFill.count,
            unit: 'pcs',
            notes: 'Sistema de relleno frontal'
        });
    }

    // Out Fill
    if (state.outFill?.enabled && state.outFill.count > 0) {
        audio.push({
            category: 'Out Fill',
            item: state.outFill.model,
            quantity: state.outFill.count * 2, // L+R
            unit: 'pcs',
            notes: 'Sistema de relleno lateral (L+R)'
        });
    }

    // Delay Towers
    towers.forEach((tower, idx) => {
        if (tower.boxCount > 0) {
            const multiplier = state.mainPASetup === 'stereo' ? 2 : 1;
            audio.push({
                category: 'Delay Towers',
                item: `${state.paModel} (${tower.id})`,
                quantity: tower.boxCount * tower.count * multiplier,
                unit: 'pcs',
                notes: `${tower.count} torre(s) a ${tower.distance}m`
            });
        }
    });

    // Monitors
    if (state.monitorConfig.wedges?.enabled && state.monitorConfig.wedges.count > 0) {
        audio.push({
            category: 'Monitores',
            item: state.monitorConfig.wedges.model,
            quantity: state.monitorConfig.wedges.count,
            unit: 'pcs',
            notes: 'Cuñas de piso'
        });
    }

    if (state.monitorConfig.sidefills?.enabled && state.monitorConfig.sidefills.count > 0) {
        audio.push({
            category: 'Monitores',
            item: state.monitorConfig.sidefills.model,
            quantity: state.monitorConfig.sidefills.count,
            unit: 'pcs',
            notes: 'Side fills'
        });
    }

    // Amplifiers
    const ampBrand = state.amplifierBrand || 'Genérico';
    const ampModel = state.amplifierModel || 'Estimación conservadora';

    if (mainAmps > 0) {
        audio.push({
            category: 'Amplificación',
            item: `${ampBrand} ${ampModel}`,
            quantity: mainAmps,
            unit: 'pcs',
            notes: 'Main PA'
        });
    }

    if (subAmps > 0) {
        audio.push({
            category: 'Amplificación',
            item: `${ampBrand} ${ampModel}`,
            quantity: subAmps,
            unit: 'pcs',
            notes: 'Subwoofers'
        });
    }

    if (delayAmps > 0) {
        audio.push({
            category: 'Amplificación',
            item: `${ampBrand} ${ampModel}`,
            quantity: delayAmps,
            unit: 'pcs',
            notes: 'Delay Towers'
        });
    }

    if (fillAmps > 0) {
        audio.push({
            category: 'Amplificación',
            item: `${ampBrand} ${ampModel}`,
            quantity: fillAmps,
            unit: 'pcs',
            notes: 'Front/Out Fill'
        });
    }

    if (monAmps > 0) {
        audio.push({
            category: 'Amplificación',
            item: `${ampBrand} ${ampModel}`,
            quantity: monAmps,
            unit: 'pcs',
            notes: 'Monitores'
        });
    }

    // DSP / Processor
    audio.push({
        category: 'Procesamiento',
        item: state.fohConfig.driveProcessor || 'Lake LM44',
        quantity: 1,
        unit: 'pcs',
        notes: 'Procesador de sistema'
    });

    // Console
    audio.push({
        category: 'Consola',
        item: state.fohConfig.consoleModel || 'DiGiCo SD12',
        quantity: 1,
        unit: 'pcs',
        notes: 'Consola FOH'
    });

    // === ELECTRICAL EQUIPMENT ===

    // Breakers from electrical distribution
    if (electricalDist && electricalDist.breakers) {
        const breakerGroups = new Map<string, number>();

        electricalDist.breakers.forEach((b: any) => {
            const key = `${b.type} ${b.rating}A ${b.curve}`;
            breakerGroups.set(key, (breakerGroups.get(key) || 0) + 1);
        });

        breakerGroups.forEach((count, spec) => {
            electrical.push({
                category: 'Protecciones',
                item: `Breaker ${spec}`,
                quantity: count,
                unit: 'pcs',
                notes: 'Protección de circuito'
            });
        });
    }

    // Power cables
    if (electricalDist && electricalDist.cableSpecs) {
        // Main feeder
        const mainFeeder = electricalDist.cableSpecs.mainFeeder;
        electrical.push({
            category: 'Cables de Potencia',
            item: `Cable ${mainFeeder.size} ${mainFeeder.type}`,
            quantity: mainFeeder.length,
            unit: 'm',
            notes: 'Feeder principal (generador → panel)'
        });

        // Sub-feeders
        const cableGroups = new Map<string, number>();
        electricalDist.cableSpecs.subFeeders.forEach((sf: any) => {
            cableGroups.set(sf.size, (cableGroups.get(sf.size) || 0) + sf.length);
        });

        cableGroups.forEach((length, size) => {
            electrical.push({
                category: 'Cables de Potencia',
                item: `Cable ${size}`,
                quantity: length,
                unit: 'm',
                notes: 'Feeders a racks de amplificación'
            });
        });
    }

    // Distribution boxes
    const distroCount = Math.ceil(totalAmplifiers / 4); // Estimate 4 amps per distro
    if (distroCount > 0) {
        electrical.push({
            category: 'Distribución',
            item: `Distro ${state.powerPhase === 'three' ? 'Trifásico' : 'Monofásico'}`,
            quantity: distroCount,
            unit: 'pcs',
            notes: 'Cajas de distribución eléctrica'
        });
    }

    // PowerCon connectors (estimate 2 per amp)
    electrical.push({
        category: 'Conectores',
        item: 'PowerCon TRUE1',
        quantity: totalAmplifiers * 2,
        unit: 'pcs',
        notes: 'Conectores de potencia para amplificadores'
    });

    // Generator (if outdoor or large system)
    if (state.venueType === 'outdoor' || totalAmplifiers > 6) {
        const generatorSize = electricalDist?.mainBreaker?.rating
            ? Math.ceil(electricalDist.mainBreaker.rating * 1.5 / 100) * 100
            : 250;

        electrical.push({
            category: 'Generación',
            item: `Generador ${generatorSize}kVA`,
            quantity: 1,
            unit: 'pcs',
            notes: `${state.powerPhase === 'three' ? 'Trifásico' : 'Monofásico'} ${state.powerVoltage}V`
        });
    }

    // === NETWORK EQUIPMENT ===

    // Network switch
    const switchType = networkMbps > 100 ? 'Gigabit (1Gbps)' : 'Fast Ethernet (100Mbps)';
    network.push({
        category: 'Infraestructura',
        item: `Switch ${switchType} ${state.networkConfig.protocol.toUpperCase()}`,
        quantity: 1,
        unit: 'pcs',
        notes: `Ancho de banda: ${networkMbps.toFixed(0)} Mbps`
    });

    // Ethernet cables
    const ethernetLength = Math.ceil(state.fohDistance * 1.2) + 50; // FOH + slack
    network.push({
        category: 'Cableado',
        item: 'Cable CAT6',
        quantity: ethernetLength,
        unit: 'm',
        notes: 'Red de audio digital'
    });

    // === RIGGING EQUIPMENT ===

    const multiplier = state.mainPASetup === 'stereo' ? 2 : 1;
    const totalArrays = multiplier + towers.reduce((acc, t) => acc + (t.count * multiplier), 0);

    // Motors
    rigging.push({
        category: 'Motores',
        item: `Motor 1 ton`,
        quantity: totalArrays * 2, // 2 motors per array
        unit: 'pcs',
        notes: 'Motores de cadena para line arrays'
    });

    // Shackles
    rigging.push({
        category: 'Herrajes',
        item: 'Shackles 1 ton',
        quantity: totalArrays * 4, // 4 shackles per array (conservative)
        unit: 'pcs',
        notes: 'Grilletes de seguridad'
    });

    // Bridles (if configured)
    if (state.bridleConfig?.enabled) {
        rigging.push({
            category: 'Bridles',
            item: `Bridle personalizado`,
            quantity: totalArrays,
            unit: 'sets',
            notes: `Beam span: ${state.bridleConfig.beamSpan}m, Leg: ${state.bridleConfig.legLength}m`
        });
    }

    // === CABLING (Signal) ===

    // Speaker cables
    cabling.push({
        category: 'Altavoces',
        item: `Cable Speakon ${state.speakerCableGauge}AWG`,
        quantity: totalBoxes * (state.cableLengthMeters || 20),
        unit: 'm',
        notes: 'Cableado de altavoces'
    });

    // XLR cables - Main runs
    const totalXLRMain = state.networkConfig?.channelCount || 32;
    const xlrMainLength = Math.ceil(state.fohDistance * 1.2);
    cabling.push({
        category: 'Señal',
        item: 'Cable XLR',
        quantity: totalXLRMain,
        unit: 'pcs',
        notes: `${xlrMainLength}m FOH Snake`
    });

    // XLR cables - Delay interconnects
    towers.forEach((tower, idx) => {
        const cableSlack = tower.height ? tower.height * 1.5 : 0;
        const run = Math.ceil(tower.distance * 1.1 + 20 + cableSlack);
        cabling.push({
            category: 'Señal',
            item: 'Cable XLR',
            quantity: tower.count * multiplier * 2,
            unit: 'pcs',
            notes: `${run}m para ${tower.id}`
        });
    });

    return {
        audio,
        electrical,
        network,
        rigging,
        cabling
    };
};