import { FREQUENCIES, SAFETY_CONSTANTS, CABLE_RESISTANCE_OHMS_PER_M, AMP_DAMPING_FACTOR, MATERIAL_ABSORPTION, DIGITAL_AUDIO, DRIVE_PROCESSOR_CAPS, SNAKE_LIMITS, AMPLIFIER_MODELS, findSpeakerModel } from '../../constants';
import { LogisticsReport, AppState, AcousticAnalysis, SpeakerModel, DriftAnalysis, ArrayCouplingResult, PatchLine, FrequencyPoint, ImpulsePoint, FohValidation, PhaseAlignmentResult, RiggingVectorResult, RoomMode, ImageSourceReflection, WSTAnalysis, RefractionAnalysis, ElectricalDynamics, DelayTower, BillOfMaterials, EquipmentItem } from '../../types';

// --- SUB-MODULE IMPORTS ---
import { analyzeRoomModes, RoomModeAnalysis, calculateImageSourceReflections, analyzeWSTCriteria, calculateRefraction, calculateSystemSTI, DEFAULT_BACKGROUND_NOISE_DBA, calculateRoomAcoustics, calculateOccupancyCorrection, calculateGroundEffect, analyzeArrayCoupling, lineArrayGroundSourceHeight } from './acoustics';
import { calculateComplexAlignment, calculateSubMainAlignment, endFireDepthM, SUB_ACOUSTIC_CENTRE_HEIGHT_M } from './alignment';
import { calculateElectricalDynamics, generateElectricalDistribution, inrushMultiplierForTopology, amplifierMainsPower, estimateThirdHarmonicFraction, neutralCurrentWithHarmonics } from './electrical';
import { calculateRiggingVectors, calculateWindForce, speakerFrontAreaM2, calculateArrayMechanics, WIND_UNSAFE_MS, WIND_STOP_SHOW_MS } from './rigging';
import { RIGGING_CRITICAL_PCT, RIGGING_WARN_PCT, designWindGustMs } from '../../shared/schema/limits';
import { calculateLineSourceDirectivity, curvedArrayHfPenalty, getLayoutMultiplier, getZoneLabel, getElementHeight } from './helpers';
import { attenuationCoefficient, calculateAtmosphericLoss } from './atmospheric';
import { generateRoomEQCorrection } from './roomEQ';
import { getFilterTotalRotationDeg } from './crossoverFilters';
import { toMeters } from './units';
import { calculateCSAConfiguration, calculateEndFireDelays, bandAxialRejectionDb, PointSourceDrive } from './subwoofer/arrayModes';
import { calculateTowerDelayMs } from './delays';
import { buildSystemSources, systemLevelAtPoint, systemHeadroomLeq, DEFAULT_CREST_FACTOR_DB, coverageAreaExtents } from './splEngine';
import { calculateFrequencyDependentCoupling, analyzeGratingLobes, calculateCouplingEfficiency, generateBeamformingGrid } from './coupling';
import { buildArrayElements, collectDirectivityWarnings } from './arrayElements';
import { calculateBandHeatmaps } from './bandHeatmap';
import type { BeamformingAnalysis, BeamformingConfig } from '../../types';

// --- EXPORTS ---
export * from './acoustics';
export * from './alignment';
export * from './atmospheric';
export * from './electrical';
export * from './rigging';
export * from './helpers';
export * from './roomEQ';
export * from './coupling';
export * from './crossoverFilters';
export * from './delays';
export * from './splEngine';
export * from './units';
export * from './arrayGeometry';
export * from './elementDirectivity';
export * from './arrayElements';
export * from './bandHeatmap';
export * from './systemLevelMap';

// --- ORCHESTRATOR & ANALYTICS LOGIC ---

const KELVIN_C = 273.15;

// NOTA: calculateGroundEffect y analyzeArrayCoupling viven en ./acoustics
// (antes estaban duplicados textualmente aqui). Se importan arriba y se
// re-exportan via `export * from './acoustics'`.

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
    delayArrivalsMs: number[], // F3.8: llegada de CADA torre (antes solo towers[0])
    speedOfSound: number
): ImpulsePoint[] => {
    const mainTimeMs = (mainDist / speedOfSound) * 1000;
    const subTimeMs = (subDist / speedOfSound) * 1000;

    const points: ImpulsePoint[] = [];
    const windowStart = Math.min(mainTimeMs, subTimeMs) - 10;
    const latestDelay = delayArrivalsMs.length > 0 ? Math.max(...delayArrivalsMs) : 0;
    const windowEnd = Math.max(mainTimeMs, subTimeMs, latestDelay) + 20;

    const gaussian = (t: number, peakTime: number, width: number) => {
        return Math.exp(-Math.pow(t - peakTime, 2) / (2 * Math.pow(width, 2)));
    };

    for (let t = windowStart; t <= windowEnd; t += 0.5) {
        const mainE = gaussian(t, mainTimeMs, 0.5);
        const subE = gaussian(t, subTimeMs, 1.5);
        // Suma de TODAS las torres (cada una con su llegada)
        let delayE = 0;
        for (const arr of delayArrivalsMs) delayE += gaussian(t, arr, 0.5);
        delayE = Math.min(1, delayE);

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

// buildArrayElements vive en ./arrayElements (lo comparten el mapa y el trim de torres).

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
    const elements = buildArrayElements(state, paModelData, speedOfSound);
    // Directividad horizontal sin dato publicado → se avisa que el mapa es una estimación.
    warnings.push(...collectDirectivityWarnings(state, paModelData));

    // 2. Definir grid de análisis: área única (splEngine.coverageAreaExtents), la misma
    // que usan las métricas del análisis unificado. Profundidad 5 m → 1.5·max(objetivo, FOH);
    // ancho max(3·escenario, 40 m) o el diámetro completo en arena 360°.
    const area = coverageAreaExtents(state);

    const grid = generateBeamformingGrid(
        area.depthMin,    // zMin: 5m desde el escenario
        area.depthMax,    // zMax: 1.5x distancia FOH
        -area.halfWidth,  // xMin: ancho del venue (no solo stage)
        area.halfWidth,   // xMax
        0,              // yMin: nivel del suelo
        state.paHeight * 1.5,   // yMax: 1.5x altura del PA
        config.gridResolution || 'medium'
    );

    // 3. Frecuencias de análisis
    const frequencies = config.frequencies || [1000, 2000, 4000, 8000, 16000];

    // 4. Mapas por banda de 1/3 de octava centrada en cada frecuencia (bandHeatmap.ts):
    // suma compleja en 5 subfrecuencias, promedio en potencia, nivel LEQ de banda =
    // pico de catálogo − factor de cresta (12 dB) − 10·log10(25 bandas). Antes:
    // suma coherente del pico de banda ancha a una sola frecuencia contra el
    // objetivo LEQ (auditoría 2026-10, HIGH coupling.ts:547/810, index.ts:423:
    // máx. 141 dB y 99.9 % de cobertura a 1 kHz en el proyecto de referencia).
    const heatmaps = calculateBandHeatmaps(
        elements,
        grid,
        frequencies,
        state.targetSPL,
        { temperature: state.temperature, humidity: state.humidity, altitude: state.altitude, speedOfSound }
    );

    // 5. Análisis de cobertura (contra el objetivo POR BANDA en ponderación A: targetSPL − 10·log10 Σ 10^(A_b/10))
    heatmaps.forEach(heatmap => {
        if (heatmap.coverage6dB < 60) {
            warnings.push(
                `COBERTURA BAJA @ ${heatmap.frequency}Hz (1/3 oct): Solo ${heatmap.coverage6dB.toFixed(0)}% del área alcanza el objetivo por banda ${(heatmap.bandTargetSPL ?? state.targetSPL).toFixed(1)} dB − 6 dB (nivel de banda de un programa rosa con ${state.targetSPL} dB(A) LEQ; estimación con factor de cresta ${heatmap.crestFactorDb ?? DEFAULT_CREST_FACTOR_DB} dB)`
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
    // Ángulo del oyente BAJO la horizontal de la caja superior (θ > 0 = abajo),
    // la convención de calculateFrequencyDependentCoupling (ronda 4).
    const dy = state.paHeight - 1.7; // Diferencia de altura PA - oído humano (1.7m)
    const offAxisAngleRad = Math.atan(dy / state.targetDistance);
    const offAxisAngleDeg = offAxisAngleRad * (180 / Math.PI);

    // === FREQUENCY-DEPENDENT COUPLING (ronda 4) ===
    // Ganancia de campo lejano hacia el oyente (dB re una caja en su eje), banda de
    // 1/3 de octava promediada en potencia, cadena de computeLineArrayChain y
    // directividad del elemento (elementDirectivity.ts) con la cobertura vertical
    // del modelo. Antes: cajas omnidireccionales en las bisagras.
    const couplingOptions = { nominalVerticalDeg: paModelData.verticalDispersion || 10 };
    // LF Coupling @ 1kHz
    const lfCouplingGain = totalPABoxes > 1
        ? calculateFrequencyDependentCoupling(
            totalPABoxes,
            state.splayAngles,
            getElementHeight(paModelData),
            offAxisAngleDeg,
            1000, // 1kHz para LF
            speedOfSound,
            couplingOptions
          )
        : 0;

    // HF Coupling @ 8kHz
    const hfCouplingGain = totalPABoxes > 1
        ? calculateFrequencyDependentCoupling(
            totalPABoxes,
            state.splayAngles,
            getElementHeight(paModelData),
            offAxisAngleDeg,
            8000, // 8kHz para HF
            speedOfSound,
            couplingOptions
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
        getElementHeight(paModelData),
        state.splayAngles,
        speedOfSound,
        { model: paModelData } // ronda 5A: criterio por vía con el factor de llenado WST del modelo
    );

    // Calcular eficiencia de coupling (qué tan bien mantiene coherencia)
    const lfCouplingEfficiency = calculateCouplingEfficiency(
        totalPABoxes,
        state.splayAngles,
        getElementHeight(paModelData),
        offAxisAngleDeg,
        1000,
        speedOfSound,
        couplingOptions
    );

    const hfCouplingEfficiency = calculateCouplingEfficiency(
        totalPABoxes,
        state.splayAngles,
        getElementHeight(paModelData),
        offAxisAngleDeg,
        8000,
        speedOfSound,
        couplingOptions
    );

    const distLoss = 20 * Math.log10(state.targetDistance);
    const paRequiredSPLAt1m = state.targetSPL + distLoss;

    // --- OCCUPANCY-CORRECTED ENVIRONMENT (C1) ---
    // La corrección por ocupación se calcula ANTES de la física para que la
    // temperatura/humedad efectivas alimenten la absorción y la suma del
    // sistema. Antes se computaba al final y solo se usaba en advertencias.
    const occupancyCorrection = calculateOccupancyCorrection(
        state.temperature, state.humidity, state.venueOccupancy || 0, state.venueType, 0
    );
    const splEnv = {
        temperature: occupancyCorrection.correctedTemperature,
        humidity: occupancyCorrection.correctedHumidity,
        altitude: state.altitude,
        speedOfSound
    };

    // --- SUMA DEL SISTEMA (splEngine): PA + subs + torres + fills juntos ---
    const systemSources = buildSystemSources(state, speedOfSound);
    const targetPoint = { x: 0, y: state.targetDistance, z: 1.7 };
    // 'program' = suma compleja caja a caja por bandas de 1/3 oct dentro de cada
    // agrupación y de energía entre agrupaciones (splEngine, ronda 4): es el PICO
    // que el sistema entrega en el punto (usa el SPL pico de datasheet).
    // Ponderación A (IEC 61672-1) banda a banda: el objetivo del proyecto es un LEQ
    // ponderado A ("SPL Objetivo (dB A-Weighted)" en Configuración) y el STI usa la voz en
    // dB(A). Antes se comparaba el nivel PLANO (Z) con el objetivo A (ronda 4, corrección 4):
    // con la suma coherente de los subs, el headroom lo fijaban los subgraves.
    const systemProgramAtTarget = systemLevelAtPoint(systemSources, targetPoint, splEnv, 'program', 'A');

    // «Power alley»: nivel pico en el EJE CENTRAL (x = 0) a la distancia objetivo, donde se suman los arreglos izquierdo y
    // derecho (y subs, torres y fills). Es el mismo valor con el que se calcula el margen. Antes se derivaba del SPL a 1 m
    // + 3/+6/+12 dB sin fuente según el layout, y cambiaba de forma no monótona con las cajas (auditoría del configurador, 2026-10).
    const powerAlleySPL = systemProgramAtTarget;

    // HEADROOM (LEQ, D1): el LEQ sostenible = pico entregado − factor de cresta.
    // Headroom = LEQ sostenible − objetivo LEQ. Conservador (usa 'program', no
    // el techo coherente). Antes se comparaba el pico de UN array contra LEQ
    // sin restar cresta (mezcla optimista de dominios).
    const crestFactor = DEFAULT_CREST_FACTOR_DB;
    const systemHeadroom = systemHeadroomLeq(systemProgramAtTarget, state.targetSPL, crestFactor);
    // LEQ realmente entregado en el punto objetivo (pico − cresta).
    const deliveredLeqAtTarget = systemProgramAtTarget - crestFactor;

    const arrayHeight = state.paBoxCount * getElementHeight(paModelData);
    const freqRef = 1000;
    const lineArrayTransitionDist = (Math.pow(arrayHeight, 2) * freqRef) / (2 * speedOfSound);

    const hs = state.paHeight;
    const hr = 1.7;

    // Efecto suelo en el punto objetivo: fuente puntual en el CENTRO ACÚSTICO de la cadena (la caja que
    // apunta al oyente), no en la caja superior (ronda 4B, LOW-3; acoustics.lineArrayGroundSourceHeight).
    const groundSourceHeight = state.paBoxCount > 0
        ? lineArrayGroundSourceHeight(
            state.paBoxCount,
            (state.splayAngles || '').split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n)),
            getElementHeight(paModelData),
            hs,
            state.targetDistance,
            hr
          )
        : hs;
    // Público: por debajo de ~250 Hz refleja el suelo de debajo (ronda 4B, LOW-4). En interior, el
    // material del suelo de la sala; en exterior, césped (estimación declarada en la tarjeta).
    const floorToGround: Record<string, string> = { concrete: 'concrete', tile: 'concrete', wood: 'wood', carpet: 'carpet' };
    const underlyingGroundType = state.venueType === 'indoor' && state.roomDimensions?.floorMaterial
        ? (floorToGround[state.roomDimensions.floorMaterial] ?? 'concrete')
        : 'grass';
    const groundEffectRaw = calculateGroundEffect(groundSourceHeight, hr, state.targetDistance, state.groundType, speedOfSound, { underlyingGroundType });
    const groundEffect = groundEffectRaw ? { ...groundEffectRaw, sourceHeightM: groundSourceHeight } : null;

    let splayTotalCoverage = 0;
    if (state.splayAngles && state.splayAngles.trim().length > 0) {
        const angles = state.splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        const sumAngles = angles.reduce((a, b) => a + b, 0);
        splayTotalCoverage = sumAngles + paModelData.verticalDispersion;
    } else {
        splayTotalCoverage = paModelData.verticalDispersion;
    }

    const structuralWarnings: string[] = [];

    // === AVISOS DE HF (ronda 4B de la auditoría física, MED-4) ===
    // Antes: "ALERTA HF CRÍTICA"/"ADVERTENCIA HF … Posibles grating lobes" si lf − hf > 15/10 dB y
    // "EFICIENCIA HF BAJA" si la ganancia de campo lejano a 8 kHz no llegaba al 50 % de 20·log10 N.
    // Las dos comparaban el patrón de CAMPO LEJANO hacia un único ángulo con el techo de un array
    // RECTO en su eje: en un J-array a 8 kHz solo 2–4 cajas apuntan a cada oyente, así que saltaban en
    // todo arreglo realista (referencia: 16 %), y con splays 0,1,…,8,8,8,8 aparecía un aviso de
    // "grating lobes" que es la curvatura de la J, no lóbulos de rejilla. Además, a 30 m un array de
    // 4.2 m está en su campo cercano a 8 kHz (L²f/2c ≈ 200 m). Se retiran: la cobertura HF real en la
    // audiencia la vigila el mapa por bandas (avisos "COBERTURA BAJA @ 8000Hz" y "VARIACIÓN EXCESIVA",
    // calculateBeamformingAnalysis), y hfCouplingEfficiency queda como dato informativo frente al
    // techo de las cajas que apuntan al oyente (calculateCouplingEfficiency, N_ef,D).

    // Alertas de grating lobes del análisis completo
    if (gratingLobeAnalysis.severity === 'severe' || gratingLobeAnalysis.severity === 'moderate') {
        structuralWarnings.push(`GRATING LOBES: ${gratingLobeAnalysis.recommendation}`);
    }

    // --- EXPERT ACOUSTIC ANALYSES (USING IMPORTS) ---
    const roomModes: RoomMode[] = [];
    let roomModeAnalysis: RoomModeAnalysis | null = null;
    const reflections: ImageSourceReflection[] = [];
    let sti = 0.5; // Default

    if (state.venueType === 'indoor' && state.roomDimensions) {
        state.towers.forEach(t => {
            const tDist = toMeters(t.distance, t.distanceUnit);
            if (tDist > state.roomDimensions!.length) {
                structuralWarnings.push(`ERROR GEOMÉTRICO: Torre "${t.id}" a ${tDist.toFixed(1)}m excede la longitud del recinto (${state.roomDimensions!.length}m).`);
            }
        });
        if (state.subArrayMode === 'omni') {
            structuralWarnings.push("ALERTA ACÚSTICA: Subs OMNIDIRECCIONALES en recinto cerrado causarán acumulación masiva de graves. Considere CARDIOIDE (CSA).");
        }

        // Modos solo por debajo de f_S = 2000·√(T/V) y aviso de cruce solo si
        // f_c ≤ f_S y un modo axial responde a < 3 dB en f_c (auditoría 2026-10,
        // MED; antes índices ≤ 4 y ±5 Hz también en régimen estadístico).
        roomModeAnalysis = analyzeRoomModes(state, state.crossoverFreq);
        if (roomModeAnalysis) roomModes.push(...roomModeAnalysis.modes);
        const problemMode = roomModeAnalysis?.crossoverCollision;
        if (problemMode && roomModeAnalysis) {
            structuralWarnings.push(`RESONANCIA CRÍTICA: Frecuencia de Crossover (${state.crossoverFreq}Hz) dentro del ancho de banda (±${(roomModeAnalysis.modalBandwidthHz / 2).toFixed(2)}Hz) del Modo ${problemMode.type} ${problemMode.axis.trim()} en ${problemMode.freq.toFixed(1)}Hz (f_Schroeder ${roomModeAnalysis.schroederFrequencyHz.toFixed(0)}Hz).`);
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
        // Los límites operativos se comparan con la RÁFAGA de diseño (designWindGustMs: máx(media, ráfaga)); la refracción, con la media.
        const gustMs = designWindGustMs(state);
        if (gustMs > WIND_UNSAFE_MS) structuralWarnings.push(`PELIGRO ESTRUCTURAL: Viento de ${(gustMs * 3.6).toFixed(0)} km/h excede límites de operación segura.`);
        if (gustMs > WIND_STOP_SHOW_MS) structuralWarnings.push(`CRÍTICO: DETENER SHOW. Viento de ${(gustMs * 3.6).toFixed(0)} km/h requiere bajar el PA inmediatamente.`);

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
    if (systemHeadroom < 0) structuralWarnings.push(`ALERTA HEADROOM: El sistema no alcanza ${state.targetSPL} dB(A) LEQ en el punto objetivo (headroom LAeq ${systemHeadroom.toFixed(1)}dB con cresta ${crestFactor}dB).`);

    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        structuralWarnings.push("ALERTA ACÚSTICA: 'Power Flower' central. Exceso masivo de graves (+12dB) en el centro.");
    }

    const criticalDistanceOutdoor = 25;
    const distanceRatio = Math.min(1, criticalDistanceOutdoor / state.targetDistance);
    const windFactor = Math.max(0, 1 - (state.windSpeed / 20));
    const predictedCoherence = parseFloat((distanceRatio * windFactor).toFixed(2));

    // Rechazo trasero de la topología recomendada (auditoría física 2026-10, MED):
    // antes eran constantes fijas (CSA 15 dB, end-fire 12 dB). Ahora es el factor de
    // array en campo lejano de esa topología, con spacing λ/4 a 63 Hz, delays y
    // polaridades de arrayModes y monopolos de igual ganancia por caja. Se promedia
    // en energía sobre la octava de 63 Hz (bandAxialRejectionDb). La directividad
    // propia de las cajas (p. ej. el rear mirando al escenario en un CSA) no se
    // modela: el rechazo real puede ser mayor.
    let subArrayStats: AcousticAnalysis['subArrayStats'] = null;
    const subFreq = 63;
    const lambda = speedOfSound / subFreq;
    const nSubs = Math.max(0, Math.round(state.subBoxCount || 0));

    if (state.subArrayMode === 'cardioid') {
        const spacing = lambda / 4;
        // "1 caja invertida por cada 2 frontales"
        const rearCount = Math.floor(nSubs / 3);
        const frontCount = nSubs - rearCount;
        const csa = calculateCSAConfiguration(frontCount, rearCount, spacing, subFreq, speedOfSound);
        const sources: PointSourceDrive[] = [
            ...csa.frontDelays.map((d, i) => ({ x: 0, y: 0, delayMs: d, gainDb: csa.frontGains[i], polarity: csa.frontPolarities[i] })),
            ...csa.rearDelays.map((d, i) => ({ x: 0, y: -spacing, delayMs: d, gainDb: csa.rearGains[i], polarity: csa.rearPolarities[i] }))
        ];
        const rejection = rearCount > 0 ? bandAxialRejectionDb(sources, subFreq, speedOfSound) : 0;
        subArrayStats = {
            rearRejectionDB: parseFloat(rejection.toFixed(1)),
            requiredSpacing: spacing,
            requiredDelay: (spacing / speedOfSound) * 1000,
            description: `Configuración CSA (Cardioid Subwoofer Array). 1 caja invertida por cada 2 frontales (${frontCount} + ${rearCount}). Rechazo calculado con monopolos de igual ganancia por caja (octava de 63 Hz, campo lejano): ${rejection.toFixed(1)} dB; con ${frontCount} frente a ${rearCount} el null queda limitado por el desbalance |N_f − N_r|.`
        };
    } else if (state.subArrayMode === 'end-fire') {
        const spacing = lambda / 4;
        const ef = calculateEndFireDelays(nSubs, spacing, subFreq, speedOfSound);
        const sources: PointSourceDrive[] = ef.delays.map((d, i) => ({ x: 0, y: i * spacing, delayMs: d, gainDb: 0, polarity: 'normal' }));
        const rejection = nSubs >= 2 ? bandAxialRejectionDb(sources, subFreq, speedOfSound) : 0;
        subArrayStats = {
            rearRejectionDB: parseFloat(rejection.toFixed(1)),
            requiredSpacing: spacing,
            requiredDelay: (spacing / speedOfSound) * 1000,
            description: `Configuración End-Fire. Línea de ${nSubs} subs espaciados λ/4. Rechazo calculado (octava de 63 Hz, campo lejano, monopolos): ${rejection.toFixed(1)} dB.`
        };
    }

    const { rt60, criticalDistance, rt60ByBand, directivityQ, volume } = calculateRoomAcoustics(state, state.paBoxCount, state.splayAngles);

    // STI en el oyente objetivo (IEC 60268-16:2011, método indirecto, ver
    // acoustics.calculateSystemSTI): campo directo + reverberante por banda,
    // voz al nivel de operación (LEQ objetivo, limitado por lo que el sistema
    // entrega en ese punto) y ruido de fondo explícito. Antes: campo difuso con
    // SNR fijo 105 − 85 = 20 dB (exterior → 1.00 siempre). Auditoría 2026-10, MED.
    const stiNoiseIsDefault = !(typeof state.backgroundNoiseDbA === 'number' && Number.isFinite(state.backgroundNoiseDbA));
    const stiNoiseDbA = stiNoiseIsDefault ? DEFAULT_BACKGROUND_NOISE_DBA[state.venueType] : state.backgroundNoiseDbA!;
    const stiSpeechDbA = Math.min(state.targetSPL, deliveredLeqAtTarget);
    const stiHalfW = state.stageLayout === 'proscenium' && state.mainPASetup === 'stereo' ? state.stageWidth / 2 : 0;
    const stiListenerDistance = Math.hypot(state.targetDistance, hs - hr, stiHalfW);
    const systemSti = calculateSystemSTI({
        venueType: state.venueType,
        rt60, rt60ByBand, volume, directivityQ,
        listenerDistanceM: stiListenerDistance,
        speechLevelDbA: stiSpeechDbA,
        backgroundNoiseDbA: stiNoiseDbA
    });
    sti = parseFloat(systemSti.sti.toFixed(2));
    const q1k = systemSti.directToReverberantByBand[1000];
    const stiDetails = {
        speechLevelDbA: stiSpeechDbA,
        backgroundNoiseDbA: stiNoiseDbA,
        noiseIsDefault: stiNoiseIsDefault,
        listenerDistanceM: stiListenerDistance,
        directToReverberant1k: Number.isFinite(q1k) ? q1k : null,
        mtiByBand: systemSti.mtiByBand
    };

    // Rotación total del filtro (display "DSP Phase Shift"). La tabla inline
    // anterior mezclaba convenciones (BW24: 180 era la fase de una rama, no la rotación).
    const phaseShiftAtXover = getFilterTotalRotationDeg(state.crossoverFilterType);

    const arrayCoupling = analyzeArrayCoupling(state.splayAngles, state.paBoxCount, paModelData.verticalDispersion);

    const tempK = state.temperature + KELVIN_C;
    const pressureKPa = 101.325 * Math.pow(1 - 2.25577e-5 * state.altitude, 5.25588);
    const frequencyResponse = calculateFrequencyResponse(state.targetDistance, tempK, state.humidity, pressureKPa);

    const mainSlant = Math.sqrt(Math.pow(state.targetDistance, 2) + Math.pow(hs - hr, 2));
    // subDistance = subs por DELANTE de la línea de PA (hacia el público, F2.6):
    // el sub está MÁS CERCA del punto de audiencia, no más lejos. La versión
    // anterior sumaba (targetDistance + subDistance), desplazando la llegada del
    // sub en el sentido opuesto al resto de módulos.
    // End-fire: llegada equivalente desde (N−1)·d detrás de la caja frontal (alignment.endFireDepthM).
    const subHorizontal = Math.max(0, state.targetDistance - (state.subDistance - endFireDepthM(state)));
    const subSlant = Math.sqrt(Math.pow(subHorizontal, 2) + Math.pow(SUB_ACOUSTIC_CENTRE_HEIGHT_M - hr, 2));

    // Llegada de TODAS las torres (F3.8, antes solo towers[0]). Cada torre se
    // alinea para llegar ~precedenceMs después del PA en su zona; se separan 2ms
    // en el impulso para distinguirlas visualmente cuando hay varias.
    const mainArrivalMs = (mainSlant / speedOfSound) * 1000;
    const delayArrivalsMs = state.towers.map((_, i) =>
        mainArrivalMs + (state.precedenceMs || 0) + i * 2
    );

    const impulseResponse = calculateImpulseResponse(mainSlant, subSlant, delayArrivalsMs, speedOfSound);

    // --- REALISTIC CAPACITY CALCULATION ---
    // Factor 1: SPL entregado real = suma energética del SISTEMA en el punto
    // objetivo, con absorción ISO 9613-1 real (C2/C3). Antes usaba el pico
    // coherente de UN array y una absorción fija de 0.5 dB/100m (½ de la real
    // tras el fix F1.1), restando además un −6 dB heurístico redundante.
    const splAtTarget = deliveredLeqAtTarget;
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

    // --- OCCUPANCY ACOUSTIC CORRECTION (calculada arriba, C1) ---
    // La corrección ya alimenta splEnv (absorción/suma del sistema). Aquí solo
    // se emiten las advertencias asociadas.
    if (occupancyCorrection.tempRise > 2) {
        structuralWarnings.push(`CORRECCIÓN DE OCUPACIÓN: +${occupancyCorrection.tempRise.toFixed(1)}°C por ${state.venueOccupancy}% de ocupación. Temperatura efectiva: ${occupancyCorrection.correctedTemperature.toFixed(1)}°C`);
    }
    if (occupancyCorrection.humidityRise > 5) {
        structuralWarnings.push(`CORRECCIÓN DE HUMEDAD: +${occupancyCorrection.humidityRise.toFixed(1)}% por ocupación. HF absorción aumentada.`);
    }
    if (occupancyCorrection.acousticImpact.hfAbsorptionImpact === 'significant') {
        structuralWarnings.push(`ABSORCIÓN CRÍTICA: Multitud densa añade ${occupancyCorrection.crowdAbsorption['4000Hz'].toFixed(2)} dB/m @ 4kHz (${(occupancyCorrection.crowdAbsorption['4000Hz'] * state.targetDistance).toFixed(1)} dB a ${state.targetDistance}m).`);
    }

    // Fase sub/main en fc con la diferencia de camino REAL en el oyente de
    // referencia (FOH o 2/3 de la profundidad), no con el offset horizontal
    // subDistance (auditoría física 2026-10, HIGH). Ver alignment.ts.
    const subMain = calculateSubMainAlignment(state, speedOfSound);
    const phaseAlignment = calculateComplexAlignment(subMain.mainPathM - subMain.subPathM, state.crossoverFreq, speedOfSound, state.crossoverFilterType);

    const wstAnalysis = analyzeWSTCriteria(state.paBoxCount, state.splayAngles, getElementHeight(paModelData), paModelData.driverSizeInches || 8);
    if (!wstAnalysis.isWSTCompliant) {
        structuralWarnings.push("FALLO WST: Splay angles excesivos rompen el acoplamiento de línea en HF.");
    }

    const refraction = calculateRefraction(state.temperature, state.showtimeTemperature, state.targetDistance);

    // --- Cobertura vertical HF del arreglo CURVO (8 kHz) ---
    // Antes: sinc de Olson de una línea RECTA de N·h con el ángulo respecto a la
    // horizontal → falso "41 dB de pérdida HF" en el J-array de referencia en
    // todo el rango 15–35 m (auditoría 2026-10, MED). Ahora: pérdida de la caja
    // mejor apuntada al oyente con la directividad de Olson de UNA caja (línea
    // isofásica de altura h) y la geometría de cadena (helpers.curvedArrayHfPenalty).
    const splayList = (state.splayAngles || '').split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
    const hfCoverage = curvedArrayHfPenalty({
        boxCount: state.paBoxCount,
        splayAnglesDeg: splayList,
        elementHeight: getElementHeight(paModelData),
        arrayCenterHeight: state.paHeight,
        listenerDistance: state.targetDistance,
        listenerHeight: hr,
        frequency: 8000,
        speedOfSound
    });
    const verticalCoveragePenalty = hfCoverage.penaltyDb;
    const offAxisColoration = verticalCoveragePenalty > 6;

    if (offAxisColoration) {
        structuralWarnings.push(`ALERTA DE COBERTURA: Ninguna caja del arreglo apunta al punto objetivo (depresión ${hfCoverage.listenerDepressionDeg.toFixed(1)}°; la caja ${hfCoverage.bestBoxIndex + 1} queda a ${hfCoverage.offAimDeg.toFixed(1)}° de su eje). Pérdida HF estimada @ 8 kHz: ${verticalCoveragePenalty.toFixed(1)} dB (cota superior). Revise los splays.`);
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
        roomModeAnalysis: roomModeAnalysis ? {
            schroederFrequencyHz: roomModeAnalysis.schroederFrequencyHz,
            analysisLimitHz: roomModeAnalysis.analysisLimitHz,
            modalBandwidthHz: roomModeAnalysis.modalBandwidthHz,
            modeCountTo200Hz: roomModeAnalysis.modeCountTo200Hz,
            weylEstimateTo200Hz: roomModeAnalysis.weylEstimateTo200Hz
        } : null,
        reflections,
        wstAnalysis,
        sti,
        stiDetails,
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
        // `m.name === modelo` nunca coincidía ("Kara II (SPL 142)" vs "L-Acoustics Kara II (SPL 142)").
        const ffModel = findSpeakerModel(state.frontFill.model, { category: 'top' })?.model;
        fillBoxes += state.frontFill.count;
        fillWeight += (ffModel?.weight || 20) * state.frontFill.count;
        fillChannels += 1;
        fillAmps += Math.ceil(state.frontFill.count / 4);
    }

    if (state.outFill && state.outFill.enabled) {
        const ofModel = findSpeakerModel(state.outFill.model, { category: 'top' })?.model;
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
            const wModel = findSpeakerModel(state.monitorConfig.wedges.model, { catalog: 'monitors' })?.model;
            const wCount = state.monitorConfig.wedges.count;
            monWeight += (wModel?.weight || 25) * wCount;
            monAmps += Math.ceil(wCount / 4);
        }
        if (state.monitorConfig.sidefills?.enabled) {
            const sModel = findSpeakerModel(state.monitorConfig.sidefills.model, { catalog: 'monitors' })?.model;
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

    // Formato grande según el TIPO del modelo resuelto en el catálogo. Antes se
    // buscaban subcadenas ('k1', 'k2', 'leo', 'gsl'): 'leo' marcaba Leopard (medio)
    // como grande y J8, Panther, KSL8, E15… no lo eran.
    const isLargeFormat = findSpeakerModel(state.paModel, { category: 'top' })?.model.type === 'line_array_large';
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

    // Viento sobre UN array principal (auditoría física 2026-10, HIGH). Antes:
    // 0.15 m² por caja sin fuente (12 × K2 → 1.8 m²; la cara real es 12 × 0.474 =
    // 5.68 m²). Ahora: A_ref = N × ancho × alto frontal de la hoja técnica
    // (speakerFrontAreaM2) o un respaldo conservador por tipo con aviso.
    // F = c_f · ½ρv² · A_ref (EN 1991-1-4 ec. 5.3 y 4.10; c_f = 1.80, ec. 7.7).
    const riggingWarnings: string[] = [];
    const paFace = speakerFrontAreaM2(findSpeakerModel(state.paModel, { category: 'top' })?.model);
    const arrayArea = state.paBoxCount * paFace.areaM2;
    // Rigging: ráfaga de DISEÑO (windGustMs) y, si no hay dato, la velocidad media como ráfaga (auditoría 29-nov, F2: la media sigue
    // gobernando la acústica; no se mezclan las dos magnitudes en un solo campo).
    const windSpeed = state.venueType === 'indoor' ? 0 : designWindGustMs(state);
    const gustGiven = Number.isFinite(state.windGustMs) && (state.windGustMs as number) > 0;
    const mainWind = calculateWindForce(windSpeed, arrayArea);
    if (windSpeed > 0) {
        if (paFace.source === 'fallback') {
            riggingWarnings.push(`ÁREA DE VIENTO ESTIMADA: ${paFace.note}. Verifique con la hoja técnica.`);
        }
        riggingWarnings.push(
            `VIENTO EN EL PA: ${Math.ceil(mainWind.forceKg)} kg por array (q = ${mainWind.pressurePa.toFixed(0)} Pa, c_f = ${mainWind.forceCoefficient}, A = ${arrayArea.toFixed(2)} m², EN 1991-1-4). ` +
            (gustGiven
                ? `Usa ${windSpeed} m/s como ráfaga de diseño a la altura del array.`
                : `Sin ráfaga de diseño indicada: usa la velocidad media (${windSpeed} m/s) como ráfaga; la ráfaga real suele ser 1.5–2 veces mayor y la carga, mucho más.`)
        );
    }

    // Carga por punto: la cadena se alinea con la resultante de peso (× factor
    // dinámico) y viento → |R| = √((W·f_d)² + F_w²), repartida entre los puntos.
    // Sin viento coincide con el cálculo anterior.
    const loadPerPoint = Math.hypot(singleArrayTotalWeight * DYNAMIC_LOAD_FACTOR, mainWind.forceKg) / state.riggingPointsPerArray;

    const capacity = state.riggingCapPerPoint || 1000;
    let usagePercent = (loadPerPoint / capacity) * 100;

    let safetyStatus: 'safe' | 'warning' | 'critical' = 'safe';
    // Umbrales 60/80 % (shared/schema/limits.ts, decisión H-05 del 2026-11-29): los del manual §11.3.1, los más prudentes.
    if (usagePercent > RIGGING_CRITICAL_PCT) safetyStatus = 'critical';
    else if (usagePercent > RIGGING_WARN_PCT) safetyStatus = 'warning';

    // Límites OPERATIVOS de viento (los mismos de los avisos de arriba: manual §5.2): son un criterio distinto de la
    // capacidad estructural por punto, pero la interfaz muestra ambos juntos; un estado de rigging "seguro" con el aviso
    // "DETENER SHOW" a la vista era incoherente (auditoría del configurador, 2026-10). Un aviso operativo eleva el estado.
    if (state.venueType === 'outdoor') {
        if (windSpeed > WIND_STOP_SHOW_MS) {
            safetyStatus = 'critical';
            riggingWarnings.push(`VIENTO SOBRE EL LÍMITE OPERATIVO: ${windSpeed} m/s supera ${WIND_STOP_SHOW_MS} m/s; el PA debe bajarse aunque la capacidad por punto alcance.`);
        } else if (windSpeed > WIND_UNSAFE_MS && safetyStatus === 'safe') {
            safetyStatus = 'warning';
        }
    }

    let bridleResult: RiggingVectorResult | undefined = undefined;
    if (state.bridleConfig && state.bridleConfig.enabled) {
        bridleResult = calculateRiggingVectors(singleArrayTotalWeight, state.bridleConfig, windSpeed, arrayArea);
        if (bridleResult?.safetyStatus === 'critical') safetyStatus = 'critical';
        else if (bridleResult?.safetyStatus === 'warning' && safetyStatus === 'safe') safetyStatus = 'warning';
        if (bridleResult) riggingWarnings.push(...bridleResult.alerts.map(a => `BRIDLE: ${a}`));
    }

    // CdG, pickpoint, reparto entre motores y carga por eslabón (ronda 5B, rigging.ts):
    // sólido rígido 2D con la cadena real (computeLineArrayChain). Necesita el alto
    // frontal y el fondo de la hoja técnica; sin fondo no se calcula (null).
    const rigModel = findSpeakerModel(state.paModel, { category: 'top' })?.model;
    const rigDims = rigModel?.dimensionsMm;
    const arrayMechanics = rigModel && rigDims?.depth && state.paBoxCount > 0
        ? calculateArrayMechanics({
            boxCount: state.paBoxCount,
            boxMassKg: rigModel.weight,
            splays: (state.splayAngles || '').split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n)),
            boxHeightM: rigDims.heightFront / 1000,
            boxDepthM: rigDims.depth / 1000,
            bumperMassKg: bumperWeight,
            extraMassKg: mainCableWeight,
            // Solo un par completo (los campos vacíos se guardan como NaN/null en el proyecto).
            pickPointsM: state.riggingPointsPerArray === 2
                && Number.isFinite(state.bumperPickPointsM?.front) && Number.isFinite(state.bumperPickPointsM?.rear)
                ? state.bumperPickPointsM : undefined,
            dynamicFactor: DYNAMIC_LOAD_FACTOR
        })
        : null;
    if (arrayMechanics) {
        riggingWarnings.push(...arrayMechanics.warnings.map(w => `ARRAY: ${w}`));
        const m = arrayMechanics.motors;
        if (m) {
            // El reparto igual (loadPerPoint) subestima el motor más cargado si el CdG no
            // está a mitad de camino entre los puntos: se comprueba el más cargado.
            const worst = Math.max(m.frontKg, m.rearKg);
            // El motor más cargado se juzga con los MISMOS umbrales 60/80 % que el reparto igual (auditoría 29-nov, F3: antes solo se
            // marcaba «crítico» por encima del 100 %, de modo que un motor al 99 % salía «seguro» mientras el manual dice «NO VOLAR» > 80 %)
            // y el margen que se muestra es el del peor punto, no el del reparto ideal.
            const worstPct = (worst / capacity) * 100;
            usagePercent = Math.max(usagePercent, worstPct);
            const side = m.frontKg >= m.rearKg ? 'delantero' : 'trasero';
            const detail = `motor ${side} con ${Math.ceil(worst)} kg (CdG y factor dinámico ${DYNAMIC_LOAD_FACTOR}) = ${worstPct.toFixed(0)} % de la capacidad por punto (${capacity} kg)`;
            if (worstPct > RIGGING_CRITICAL_PCT) {
                safetyStatus = 'critical';
                riggingWarnings.push(`ARRAY: ${detail}; supera el ${RIGGING_CRITICAL_PCT} % (${worst > capacity ? 'EXCEDE la capacidad' : 'sin reserva suficiente'}).`);
            } else if (worstPct > RIGGING_WARN_PCT) {
                if (safetyStatus === 'safe') safetyStatus = 'warning';
                riggingWarnings.push(`ARRAY: ${detail}; supera el ${RIGGING_WARN_PCT} %.`);
            }
            if (m.status !== 'ok') safetyStatus = 'critical';
        }
    }

    // --- POWER ANALYSIS (CONSERVATIVE) ---
    // SAFETY-FIRST APPROACH: Use real amplifier data when available, conservative estimates otherwise

    const volts = state.powerVoltage || 230;
    // avgWattsPerAmp = potencia ACTIVA DE RED por amplificador (W), no potencia de salida.
    // Sin modelo: 3500 W de consumo de red por amplificador — estimación genérica
    // conservadora heredada (sin fuente de fabricante); con un modelo seleccionado
    // se calcula desde sus datos (abajo).
    let avgWattsPerAmp = 3500;
    // Sin modelo de amplificador («Genérico (Estimación Conservadora)») el FP es el CONSERVADOR 0.70, sea cual sea la topología
    // guardada en el proyecto: un amplificador sin PFC (clase AB convencional) ronda 0.6–0.8 y 0.95 solo lo alcanzan los que
    // llevan corrección activa del factor de potencia (PFC). Antes: 0.95 salvo `legacy_ab` (que la interfaz no permitía elegir), de modo que la etiqueta
    // «conservadora» daba una corriente ≈ 26 % MENOR que el manual (§11.1.3: «FP conservador de 0.70»). Hallazgo H-06.
    let pf = 0.7;
    // Inrush sin modelo: ×4 (valor de la topología Class-D/SMPS, la más habitual hoy). A diferencia del PF y del neutro, NO es una cota
    // superior: una clase AB con toroidal llega a ×10 (inrushMultiplierForTopology). Se deja en ×4 a propósito (auditoría 29-nov, F6): con el
    // genérico el PF ya es el pesimista y subir también el pico solo agravaría el aviso de arranque (el veredicto «generador», siempre rojo,
    // se retiró: ver `inrushBreakerAdvice` en electrical.ts); el arranque escalonado de los amplificadores es la mitigación habitual.
    let inrushMultiplier = 4;
    let usingGenericAmp = true;
    const dutyProfile = state.ampDutyProfile ?? 'music';
    let dutyCycleUsed: number | null = null;

    // Try to load specific amplifier model data from constants
    if (state.amplifierBrand && state.amplifierModel && AMPLIFIER_MODELS) {
        const brandModels = AMPLIFIER_MODELS[state.amplifierBrand];
        if (brandModels) {
            const selectedAmp = brandModels.find((amp: any) => amp.name === state.amplifierModel);
            if (selectedAmp) {
                // Auditoría física 2026-10 (HIGH): antes maxPower × 1.15 como carga
                // continua (16 × PLM 20000Q → 368 kW). Ahora P_in = P_out·d/η + P_idle,
                // d = 1/8 (IEC 60065 §4.2.4 / IEC 62368-1 Anexo E) o 1/3 (programa
                // pesado). Ver amplifierMainsPower() en electrical.ts.
                const draw = amplifierMainsPower(selectedAmp.maxPower, {
                    profile: dutyProfile,
                    topology: selectedAmp.ampTopology
                });
                avgWattsPerAmp = draw.inputWatts;
                dutyCycleUsed = draw.dutyCycle;
                pf = selectedAmp.powerFactor;

                // Inrush por topología (fuente única: electrical.ts). Antes había
                // un switch aquí con valores distintos a los de constants.ts.
                inrushMultiplier = inrushMultiplierForTopology(selectedAmp.ampTopology);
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

    // Neutro = suma vectorial de las FUNDAMENTALES (fases a 120°) + suma ARITMÉTICA
    // del 3.er armónico (los triplen están en fase), en cuadratura. Auditoría física
    // 2026-10 (MED): antes solo la suma vectorial (≈ 0 A con fases equilibradas,
    // aunque las fuentes conmutadas inyectan 3.er armónico). IEC 60364-5-52 Anexo E.
    // h3: medido (`thirdHarmonicPct`) o cota superior por PF, h3 ≤ √(1 − PF²).
    const measuredH3 = typeof state.thirdHarmonicPct === 'number' && isFinite(state.thirdHarmonicPct) && state.thirdHarmonicPct >= 0
        ? Math.min(100, state.thirdHarmonicPct) / 100
        : null;
    const thirdHarmonicFraction = measuredH3 ?? estimateThirdHarmonicFraction(pf);
    const neutral = neutralCurrentWithHarmonics({ l1: currentL1, l2: currentL2, l3: currentL3 }, thirdHarmonicFraction);
    let neutralCurrent = neutral.totalA;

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

    // Potencia aparente S = P / cos φ (kVA). Antes se usaba kW como si fueran kVA.
    // Generador: S × 1.25 → carga ≤ 80 % de la potencia asignada (práctica habitual
    // para grupos electrógenos de potencia "prime", ISO 8528-1).
    const apparentPowerKVA = totalWatts / pf / 1000;
    const generatorKVA = Math.ceil(apparentPowerKVA * 1.25);
    if (state.powerPhase === 'three') {
        requiredAmps = Math.max(currentL1, currentL2, currentL3);
        generatorRecommend = `${generatorKVA} kVA Generator (3-Phase)`;
    } else {
        requiredAmps = totalWatts / (volts * pf);
        generatorRecommend = `${generatorKVA} kVA Generator (Single Phase)`;
        l1 = requiredAmps; l2 = 0; l3 = 0;
        // Monofásico: el neutro devuelve TODA la corriente de fase (fundamental + armónicos).
        neutralCurrent = requiredAmps;
    }

    // New Dynamics using Exponential Model
    const electricalDynamics = calculateElectricalDynamics(requiredAmps, 2, inrushMultiplier); // 2h show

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
        inrushMultiplier,
        thirdHarmonicFraction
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
            powerFactorUsed: pf,
            apparentPowerKVA: parseFloat(apparentPowerKVA.toFixed(2)),
            thirdHarmonicPct: parseFloat((thirdHarmonicFraction * 100).toFixed(1)),
            thirdHarmonicSource: measuredH3 === null ? 'estimated' : 'measured',
            neutralFundamentalA: parseFloat(neutral.fundamentalA.toFixed(1)),
            neutralTriplenA: parseFloat(neutral.triplenA.toFixed(1)),
            dutyCycle: dutyCycleUsed,
            usingGenericAmp
        },
        riggingAnalysis: {
            weightPerMainArray: Math.ceil(singleArrayTotalWeight),
            loadPerPoint: Math.ceil(loadPerPoint),
            capacityPerPoint: capacity,
            safetyStatus,
            safetyMargin: parseFloat(usagePercent.toFixed(1)),
            bridleDetails: bridleResult,
            windLoadKg: parseFloat(mainWind.forceKg.toFixed(1)),
            windAreaM2: parseFloat(arrayArea.toFixed(3)),
            windAreaSource: paFace.source,
            warnings: riggingWarnings,
            arrayMechanics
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

    // Delay Towers — modelo REAL de la torre (antes listaba state.paModel) y
    // multiplicador de layout coherente con el patch (antes usaba 2 si estéreo).
    const towerMultiplier = getLayoutMultiplier(state.stageLayout);
    towers.forEach((tower, idx) => {
        if (tower.boxCount > 0) {
            audio.push({
                category: 'Delay Towers',
                item: `${tower.model} (${tower.id})`,
                quantity: tower.boxCount * tower.count * towerMultiplier,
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
            const key = `${b.type} ${b.rating === null ? 'N/D' : `${b.rating}A`} ${b.curve}`;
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
        // Generador desde la potencia APARENTE de la carga (S = P/cos φ) con carga
        // ≤ 80 % (×1.25, ISO 8528-1 potencia prime). Antes: rating del breaker (A)
        // × 1.5 interpretado como kVA — dimensionalmente incorrecto — y, sin breaker
        // normalizado, un 250 kVA silencioso.
        const loadKVA = electricalDist?.loadKVA;
        const generatorSize = typeof loadKVA === 'number' && isFinite(loadKVA) && loadKVA > 0
            ? Math.ceil(loadKVA * 1.25 / 5) * 5
            : null;

        electrical.push({
            category: 'Generación',
            item: generatorSize === null ? 'Generador N/D (ver errores de dimensionamiento)' : `Generador ${generatorSize}kVA`,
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

    // Mismo recuento de arreglos que la logística (generateLogisticsReport): principales según el layout (estéreo = 2 en
    // proscenio, 4/3/2 en 360°/thrust/traverse), torres con el multiplicador del layout y los out fills. Antes el BOM
    // usaba «estéreo ? 2 : 1» y contaba otros motores y grilletes (auditoría del inventario, H-07).
    const layoutMultiplier = getLayoutMultiplier(state.stageLayout);
    const mainArrays = state.stageLayout === 'proscenium' ? (state.mainPASetup === 'stereo' ? 2 : 1) : layoutMultiplier;
    const totalArrays = mainArrays + towers.reduce((acc, t) => acc + (t.count * layoutMultiplier), 0) + (state.outFill?.enabled ? 2 : 0);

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
            quantity: tower.count * layoutMultiplier * 2,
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