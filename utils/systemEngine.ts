
  // --- Este archivo toma las fórmulas de physics.ts y las aplica a tus datos (cuántas cajas hay, qué modelos son, etc.). Orquesta la simulación completa. Si quieres cambiar cómo se calcula el reporte final o agregar una nueva sección de análisis, este es el lugar. ---

import { AppState, CalculationResult, SpeakerModel } from '../types';
import { findSpeakerModel, collectSpeakerModelWarnings } from '../constants';
import {
  calculatePhysics,
  calculateSubMainAlignment,
  calculateTowerGainTrim,
  calculateOccupancyCorrection,
  calculateAtmosphericLoss,
  getLayoutMultiplier,
  calculateAcousticAnalysis,
  generateLogisticsReport,
  calculateTemporalDrift,
  calculateTowerDelayMs
} from './physics';
import { normalizeStateUnits, toMeters } from './physics/units';

export const runSystemSimulation = (inputState: AppState): CalculationResult => {
    // Unidades normalizadas UNA vez a la entrada (torres en ft → m, altitud en ft → m;
    // auditoría física 2026-10, MED). Todo lo que sigue trabaja en metros.
    const currentState = normalizeStateUnits(inputState);
    const altM = toMeters(currentState.altitude, currentState.altitudeUnit);
    // c en aire en reposo (Cramer 1993) + vector de viento por trayecto (nulo en
    // interior). Antes el viento se sumaba como w·cos(dir) a TODOS los trayectos.
    const physics = calculatePhysics(currentState.temperature, currentState.humidity, altM, currentState.windSpeed, currentState.windDirection, currentState.venueType);
    const resultsTowers: CalculationResult['towers'] = [];
    let rawBoxWeight = 0;
    let totalBoxes = 0;

    // Resolvedor único de modelos (constants.findSpeakerModel). Si no se encuentra,
    // se usa el genérico de siempre PERO se avisa en los resultados
    // (collectSpeakerModelWarnings), en lugar de caer en silencio.
    const paModelData: SpeakerModel = findSpeakerModel(currentState.paModel, { category: 'top' })?.model || { name: "Unknown", category: 'top', type: "point_source_single", spl: 140, weight: 50, verticalDispersion: 10 };
    const subModelData: SpeakerModel = findSpeakerModel(currentState.subModel, { category: 'sub' })?.model || { name: "Unknown", category: 'sub', type: "subwoofer", spl: 135, weight: 60, verticalDispersion: 0 };

    let mainArraysCount = 1;
    if (currentState.stageLayout === 'proscenium') {
        mainArraysCount = currentState.mainPASetup === 'stereo' ? 2 : 1;
    } else {
        mainArraysCount = getLayoutMultiplier(currentState.stageLayout);
    }
    
    const mainSingleArrayWeight = (paModelData.weight * currentState.paBoxCount);
    const mainTotalWeight = mainSingleArrayWeight * mainArraysCount;
    rawBoxWeight += mainTotalWeight;
    totalBoxes += (currentState.paBoxCount * mainArraysCount);

    const subWeight = (subModelData.weight * currentState.subBoxCount);
    rawBoxWeight += subWeight;
    totalBoxes += currentState.subBoxCount;

    // Alineación sub↔main con geometría real en el oyente de referencia (FOH o
    // 2/3 de la profundidad): Δt = (|P_main − L| − |P_sub − L|)/c. Antes era
    // subDistance/c, que ignoraba la altura del PA y la posición del oyente
    // (auditoría física 2026-10, HIGH). La polaridad es la que acompaña a ESE
    // delay (fase del filtro en fc), no la que convendría sin delay.
    const subMainAlignment = calculateSubMainAlignment(currentState, physics.speedOfSound);
    const subAlignmentDelay = subMainAlignment.subDelayMs;
    const subPolarityInvert = subMainAlignment.polarityInvert;


    resultsTowers.push({
      id: `Main PA (${currentState.stageLayout === 'proscenium' ? (currentState.mainPASetup === 'stereo' ? 'L/R' : 'Mono') : currentState.stageLayout.toUpperCase()})`,
      delayTime: 0, distanceMeters: 0, slantDistanceMeters: 0, splAtTarget: 0, headroomWarning: false, atmosphericLoss: {}, gainTrim: 0
    });

    if (currentState.frontFill?.enabled) {
        const listenerDist = 3;
        const mainDx = listenerDist;
        const mainDy = currentState.paHeight - 1.7; 
        const mainPath = Math.sqrt(mainDx*mainDx + mainDy*mainDy);
        
        const ffDx = listenerDist - 0.2;
        const ffDy = Math.abs(1.5 - 1.7);
        const ffPath = Math.sqrt(ffDx*ffDx + ffDy*ffDy);
        
        const delayMs = Math.max(0, ((mainPath - ffPath) / physics.speedOfSound) * 1000);
        
        const ffModel = findSpeakerModel(currentState.frontFill.model, { category: 'top' })?.model;
        const predictedSpl = (ffModel?.spl || 130) - (20 * Math.log10(listenerDist));

        resultsTowers.push({
            id: 'Frontfill Zone',
            delayTime: delayMs + (currentState.precedenceMs || 0), 
            distanceMeters: listenerDist,
            slantDistanceMeters: ffPath,
            splAtTarget: predictedSpl,
            headroomWarning: false,
            atmosphericLoss: {}, 
            gainTrim: 0
        });
    }

    // Outfills: antes se añadía una fila con valores fijos (delay 0.5 ms + precedencia,
    // 10/12 m, SPL = máximo del main − 3 dB, trim −3 dB) sin geometría ni modelo
    // (auditoría física 2026-10, MED). El estado no guarda la posición ni el ángulo
    // de los outfills, así que no hay base para calcular su delay, su nivel ni su
    // trim: la fila se elimina. Siguen contando en logística, patch y BOM.

    const towerMultiplier = getLayoutMultiplier(currentState.stageLayout);

    // Entorno de la suma del sistema para el trim de torres: misma corrección por
    // ocupación (T/HR) que usa calculateAcousticAnalysis para splEngine.
    const occupancy = calculateOccupancyCorrection(
      currentState.temperature, currentState.humidity, currentState.venueOccupancy || 0, currentState.venueType, 0
    );
    const splEnv = {
      temperature: occupancy.correctedTemperature,
      humidity: occupancy.correctedHumidity,
      altitude: altM,
      speedOfSound: physics.speedOfSound
    };

    currentState.towers.forEach((t, towerIndex) => {
      const horizontalDistM = toMeters(t.distance, t.distanceUnit);
      const heightM = t.height || 0;

      const slantDistM = Math.sqrt(Math.pow(horizontalDistM, 2) + Math.pow(heightM, 2));
      // Delay unificado (delays.ts): alineación en la zona de cobertura de la
      // torre + margen de precedencia. Mismo cálculo que usa el beamforming.
      const { delayMs: delayTime, referenceDepth: refDepthM } = calculateTowerDelayMs({
        paHeight: currentState.paHeight,
        towerDistance: horizontalDistM,
        towerHeight: heightM,
        venueDepth: Math.max(currentState.targetDistance, horizontalDistM + 20),
        precedenceMs: currentState.precedenceMs,
        speedOfSound: physics.speedOfSound,
        wind: physics.wind
      });

      const towerModel = findSpeakerModel(t.model, { category: 'top' })?.model;
      const effectiveCount = t.count * towerMultiplier;

      const towerWeight = (towerModel?.weight || 30) * t.boxCount * effectiveCount;
      rawBoxWeight += towerWeight;
      totalBoxes += (t.boxCount * effectiveCount);
      
      // Trim = L_main(ref) + Δ − L_tower(ref) en el MISMO punto de referencia que
      // el delay (calculateTowerDelayMs). Antes: nivel del main en la torre contra
      // el de la torre a 1 m (+3 dB) → −24.1 dB en el proyecto de referencia, la
      // torre quedaba ~20 dB por debajo del main en su zona (auditoría 2026-10).
      const trim = calculateTowerGainTrim(currentState, towerIndex, physics.speedOfSound, splEnv);
      const gainTrim = trim ? trim.trimDb : 0;

      // SPL de la torre en SU zona (auditoría física 2026-10, MED). Antes:
      // máximo a 1 m − 20·log10(distancia escenario→torre), es decir, el nivel de la
      // torre evaluado a 60 m de sí misma. Ahora: el nivel de la torre sin trim en el
      // punto de referencia del delay y del trim (calculateTowerDelayMs: torre + 30 %
      // del tramo hasta el fondo, mínimo 3 m), con el mismo motor que el trim
      // (splEngine, todas las posiciones de la torre, aire ISO 9613-1).
      // Respaldo sin trim: SPL a 1 m + 20·log10(N) − 20·log10(r_ref), con r_ref la
      // distancia torre→punto de referencia.
      const towerToRefM = Math.max(1, Math.hypot(refDepthM - horizontalDistM, heightM - 1.7));
      const predictedSplAtTarget = trim
        ? trim.towerLevelAtRefDb
        : (towerModel?.spl || 130) + 20 * Math.log10(Math.max(1, t.boxCount)) - 20 * Math.log10(towerToRefM);
      const loss = calculateAtmosphericLoss(towerToRefM, physics.tempK, currentState.humidity, physics.pressure);

      resultsTowers.push({
        id: t.id, delayTime: delayTime, distanceMeters: horizontalDistM, slantDistanceMeters: slantDistM, splAtTarget: predictedSplAtTarget, headroomWarning: predictedSplAtTarget < currentState.targetSPL, atmosphericLoss: loss, gainTrim,
        gainTrimReference: trim ? {
          depthM: trim.referencePoint.y,
          mainLevelDb: trim.mainLevelAtRefDb,
          towerLevelDb: trim.towerLevelAtRefDb,
          levelOffsetDb: trim.levelOffsetDb
        } : undefined
      });
    });
    const acousticAnalysis = calculateAcousticAnalysis(currentState, physics.speedOfSound, currentState.paBoxCount, paModelData, subModelData);
    // Avisos de modelos no encontrados o resueltos por alias, al principio de la lista.
    const modelWarnings = collectSpeakerModelWarnings(currentState);
    if (modelWarnings.length > 0) acousticAnalysis.structuralWarnings.unshift(...modelWarnings);
    
    // Pass the calculated physics/acoustics to logistics to ensure thermal dynamics uses updated formulas internally
    const logistics = generateLogisticsReport(currentState, currentState.towers, rawBoxWeight, totalBoxes, mainSingleArrayWeight);
    
    const driftAnalysis = calculateTemporalDrift(physics, currentState, currentState.towers);

    return { 
        soundSpeed: physics.speedOfSound, 
        localTemp: physics.localTemp, 
        subAlignmentDelay, 
        subPolarityInvert, 
        subMainAlignment,
        modelWarnings,
        towers: resultsTowers, 
        acousticAnalysis, 
        logistics, 
        driftAnalysis 
    };
};
