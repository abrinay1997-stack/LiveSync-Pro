/**
 * FREQUENCY SWEEP ANALYZER
 *
 * Analiza la coherencia subs-PA a través de múltiples frecuencias
 * en la región de crossover para:
 * - Identificar la frecuencia de crossover óptima
 * - Detectar rangos problemáticos
 * - Generar curvas de respuesta en frecuencia
 */

import {
  Position2D,
  Position3D,
  CrossoverSource,
  CrossoverFilterType,
  FrequencySweepAnalysis
} from './types';

import {
  analyzePointCoherence,
  calculateCoherenceIndex,
  calculateTotalPhase,
  calculateCombinedSPL
} from './coherenceCalculator';

// ============================================================================
// FREQUENCY SWEEP ANALYSIS
// ============================================================================

/**
 * Frecuencias estándar para análisis de crossover (1/3 de octava)
 */
export const CROSSOVER_ANALYSIS_FREQUENCIES = [
  50, 63, 80, 100, 125, 160, 200, 250, 315
];

/**
 * Realiza un barrido de frecuencia para análisis de coherencia
 */
export const analyzeFrequencySweep = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  filterType: CrossoverFilterType,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  listenerHeight: number = 1.2,
  speedOfSound: number = 343,
  frequencies: number[] = CROSSOVER_ANALYSIS_FREQUENCIES,
  resolution: number = 4 // Resolución más gruesa para barrido rápido
): FrequencySweepAnalysis => {
  const byFrequency: FrequencySweepAnalysis['byFrequency'] = [];

  // Idoneidad de la frecuencia como CROSSOVER sub/top (F4.2). La coherencia
  // espacial crece monótonamente al bajar la frecuencia (la fase se encoge con
  // λ), así que maximizar coherencia a secas recomendaba SIEMPRE la frecuencia
  // más baja del barrido. Se pondera por una ventana física de crossover
  // (óptimo 70-110 Hz, donde subs y tops se solapan bien).
  const crossoverSuitability = (f: number): number => {
    if (f >= 70 && f <= 110) return 1.0;
    if (f < 70) return Math.max(0.3, f / 70);
    return Math.max(0.3, 110 / f);
  };

  let bestFrequency = frequencies[0];
  let bestWeighted = -2;

  for (const frequency of frequencies) {
    // Calcular coherencia promedio para esta frecuencia
    let totalCoherence = 0;
    let totalPhase = 0;
    let totalSummationGain = 0;
    let problemCount = 0;
    let pointCount = 0;

    for (let y = yMin; y <= yMax; y += resolution) {
      for (let x = xMin; x <= xMax; x += resolution) {
        const analysis = analyzePointCoherence(
          subSources,
          paSources,
          { x, y },
          listenerHeight,
          frequency,
          filterType,
          speedOfSound
        );

        totalCoherence += analysis.coherenceIndex;
        totalPhase += analysis.phaseAtCrossover;
        totalSummationGain += analysis.summationGain;

        if (analysis.coherenceIndex < 0.3) {
          problemCount++;
        }

        pointCount++;
      }
    }

    const avgCoherence = pointCount > 0 ? totalCoherence / pointCount : 0;
    const avgPhase = pointCount > 0 ? totalPhase / pointCount : 0;
    const avgSummationGain = pointCount > 0 ? totalSummationGain / pointCount : 0;
    const problemPercent = pointCount > 0 ? (problemCount / pointCount) * 100 : 0;

    byFrequency.push({
      frequency,
      avgCoherence,
      avgPhase,
      avgSummationGain,
      problemPercent
    });

    // Mejor frecuencia = coherencia ponderada por idoneidad de crossover
    const weighted = avgCoherence * crossoverSuitability(frequency);
    if (weighted > bestWeighted) {
      bestWeighted = weighted;
      bestFrequency = frequency;
    }
  }

  // Identificar rango problemático (coherencia < 0.5 consecutiva)
  let problematicRange: FrequencySweepAnalysis['problematicRange'] = null;

  const problematicFrequencies = byFrequency.filter(f => f.avgCoherence < 0.5);
  if (problematicFrequencies.length > 0) {
    const sortedProblematic = problematicFrequencies.sort((a, b) => a.frequency - b.frequency);
    problematicRange = {
      low: sortedProblematic[0].frequency,
      high: sortedProblematic[sortedProblematic.length - 1].frequency,
      reason: `Coherencia promedio < 0.5 en rango ${sortedProblematic[0].frequency}-${sortedProblematic[sortedProblematic.length - 1].frequency}Hz`
    };
  }

  return {
    frequencies,
    byFrequency,
    suggestedCrossover: bestFrequency,
    problematicRange
  };
};

// ============================================================================
// FREQUENCY RESPONSE CURVE
// ============================================================================

/**
 * Genera curva de respuesta en frecuencia para un punto específico
 */
export const generateFrequencyResponse = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  position: Position2D,
  listenerHeight: number,
  filterType: CrossoverFilterType,
  speedOfSound: number = 343,
  frequencies: number[] = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500]
): {
  frequency: number;
  subSPL: number;
  paSPL: number;
  summedSPL: number;
  phase: number;
  coherence: number;
}[] => {
  const listenerPoint: Position3D = { ...position, z: listenerHeight };

  return frequencies.map(frequency => {
    const analysis = analyzePointCoherence(
      subSources,
      paSources,
      position,
      listenerHeight,
      frequency,
      filterType,
      speedOfSound
    );

    return {
      frequency,
      subSPL: analysis.subSPL,
      paSPL: analysis.paSPL,
      summedSPL: analysis.summedSPL,
      phase: analysis.phaseAtCrossover,
      coherence: analysis.coherenceIndex
    };
  });
};

/**
 * Genera curvas de respuesta para múltiples puntos de la audiencia
 */
export const generateMultiPointFrequencyResponse = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  positions: { name: string; position: Position2D }[],
  listenerHeight: number,
  filterType: CrossoverFilterType,
  speedOfSound: number = 343,
  frequencies: number[] = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500]
): Map<string, ReturnType<typeof generateFrequencyResponse>> => {
  const results = new Map<string, ReturnType<typeof generateFrequencyResponse>>();

  for (const { name, position } of positions) {
    results.set(name, generateFrequencyResponse(
      subSources,
      paSources,
      position,
      listenerHeight,
      filterType,
      speedOfSound,
      frequencies
    ));
  }

  return results;
};

// ============================================================================
// CROSSOVER FREQUENCY OPTIMIZATION
// ============================================================================

/**
 * Busca la frecuencia de crossover óptima
 * que maximiza la coherencia promedio
 */
export const findOptimalCrossoverFrequency = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  filterType: CrossoverFilterType,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  listenerHeight: number = 1.2,
  speedOfSound: number = 343,
  frequencyRange: { low: number; high: number } = { low: 60, high: 200 },
  step: number = 5
): {
  optimalFrequency: number;
  coherenceAtOptimal: number;
  analysisResults: { frequency: number; avgCoherence: number }[];
} => {
  const frequencies: number[] = [];
  for (let f = frequencyRange.low; f <= frequencyRange.high; f += step) {
    frequencies.push(f);
  }

  const sweep = analyzeFrequencySweep(
    subSources,
    paSources,
    filterType,
    xMin,
    xMax,
    yMin,
    yMax,
    listenerHeight,
    speedOfSound,
    frequencies,
    4 // Resolución gruesa para velocidad
  );

  // Usar el crossover sugerido por el barrido (ya ponderado por idoneidad de
  // banda, F4.2), no un re-max de coherencia cruda (que sesgaba hacia la baja).
  const suggested = sweep.byFrequency.find(f => f.frequency === sweep.suggestedCrossover)
    || sweep.byFrequency[0];

  return {
    optimalFrequency: suggested.frequency,
    coherenceAtOptimal: suggested.avgCoherence,
    analysisResults: sweep.byFrequency.map(f => ({
      frequency: f.frequency,
      avgCoherence: f.avgCoherence
    }))
  };
};

// ============================================================================
// PHASE RESPONSE ANALYSIS
// ============================================================================

/**
 * Analiza la respuesta de fase en la región de crossover
 */
export const analyzePhaseResponse = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  position: Position2D,
  listenerHeight: number,
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  speedOfSound: number = 343
): {
  frequencies: number[];
  subPhase: number[];
  paPhase: number[];
  relativePhase: number[];
  groupDelay: number[];
} => {
  // Analizar frecuencias alrededor del crossover (2 octavas)
  const frequencies: number[] = [];
  for (let f = crossoverFrequency / 4; f <= crossoverFrequency * 4; f *= Math.pow(2, 1 / 12)) {
    frequencies.push(Math.round(f));
  }

  const listenerPoint: Position3D = { ...position, z: listenerHeight };

  const subPhase: number[] = [];
  const paPhase: number[] = [];
  const relativePhase: number[] = [];
  const groupDelay: number[] = [];

  let prevPhase = 0;
  let prevFreq = frequencies[0];

  for (const frequency of frequencies) {
    // Calcular tiempos de llegada
    const subResult = calculateCombinedSPL(subSources, listenerPoint, frequency);
    const paResult = calculateCombinedSPL(paSources, listenerPoint, frequency);

    // Fase de subs (basada en tiempo de llegada)
    const subPhaseDeg = (subResult.avgArrivalTime / 1000) * frequency * 360;
    subPhase.push(subPhaseDeg % 360);

    // Fase de PA
    const paPhaseDeg = (paResult.avgArrivalTime / 1000) * frequency * 360;
    paPhase.push(paPhaseDeg % 360);

    // Fase relativa
    const timeDelta = subResult.avgArrivalTime - paResult.avgArrivalTime;
    const subPolarity = subSources.some(s => s.polarity === 'inverted') ? 'inverted' : 'normal';
    const totalPhaseDeg = calculateTotalPhase(timeDelta, frequency, filterType, subPolarity);
    relativePhase.push(totalPhaseDeg);

    // Group delay (derivada de la fase respecto a frecuencia)
    if (frequencies.indexOf(frequency) > 0) {
      const dPhase = totalPhaseDeg - prevPhase;
      const dFreq = frequency - prevFreq;
      const gd = -dPhase / (360 * dFreq) * 1000; // ms
      groupDelay.push(gd);
    } else {
      groupDelay.push(0);
    }

    prevPhase = totalPhaseDeg;
    prevFreq = frequency;
  }

  return {
    frequencies,
    subPhase,
    paPhase,
    relativePhase,
    groupDelay
  };
};

// ============================================================================
// VISUALIZATION DATA GENERATION
// ============================================================================

/**
 * Genera datos para visualización de coherencia en el crossover
 */
export const generateCrossoverVisualizationData = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  listenerHeight: number = 1.2,
  speedOfSound: number = 343,
  resolution: number = 2
): {
  grid: { xMin: number; xMax: number; yMin: number; yMax: number; xPoints: number; yPoints: number };
  coherenceHeatmap: number[][];
  phaseHeatmap: number[][];
  summationGainHeatmap: number[][];
  summedSPLHeatmap: number[][];
  colorScale: { coherence: { min: number; max: number }; phase: { min: number; max: number } };
} => {
  const xPoints = Math.ceil((xMax - xMin) / resolution) + 1;
  const yPoints = Math.ceil((yMax - yMin) / resolution) + 1;

  const coherenceHeatmap: number[][] = [];
  const phaseHeatmap: number[][] = [];
  const summationGainHeatmap: number[][] = [];
  const summedSPLHeatmap: number[][] = [];

  let minCoherence = 1;
  let maxCoherence = -1;
  let minPhase = 180;
  let maxPhase = -180;

  for (let yi = 0; yi < yPoints; yi++) {
    const coherenceRow: number[] = [];
    const phaseRow: number[] = [];
    const summationRow: number[] = [];
    const splRow: number[] = [];

    const y = yMin + yi * resolution;

    for (let xi = 0; xi < xPoints; xi++) {
      const x = xMin + xi * resolution;

      const analysis = analyzePointCoherence(
        subSources,
        paSources,
        { x, y },
        listenerHeight,
        crossoverFrequency,
        filterType,
        speedOfSound
      );

      coherenceRow.push(analysis.coherenceIndex);
      phaseRow.push(analysis.phaseAtCrossover);
      summationRow.push(analysis.summationGain);
      splRow.push(analysis.summedSPL);

      minCoherence = Math.min(minCoherence, analysis.coherenceIndex);
      maxCoherence = Math.max(maxCoherence, analysis.coherenceIndex);
      minPhase = Math.min(minPhase, analysis.phaseAtCrossover);
      maxPhase = Math.max(maxPhase, analysis.phaseAtCrossover);
    }

    coherenceHeatmap.push(coherenceRow);
    phaseHeatmap.push(phaseRow);
    summationGainHeatmap.push(summationRow);
    summedSPLHeatmap.push(splRow);
  }

  return {
    grid: { xMin, xMax, yMin, yMax, xPoints, yPoints },
    coherenceHeatmap,
    phaseHeatmap,
    summationGainHeatmap,
    summedSPLHeatmap,
    colorScale: {
      coherence: { min: minCoherence, max: maxCoherence },
      phase: { min: minPhase, max: maxPhase }
    }
  };
};

/**
 * Genera líneas de iso-coherencia para visualización
 */
export const generateCoherenceContours = (
  coherenceHeatmap: number[][],
  grid: { xMin: number; xMax: number; yMin: number; yMax: number; xPoints: number; yPoints: number },
  levels: number[] = [-0.5, 0, 0.5, 0.7, 0.9]
): {
  level: number;
  points: Position2D[];
}[] => {
  const resolution = (grid.xMax - grid.xMin) / (grid.xPoints - 1);
  const contours: { level: number; points: Position2D[] }[] = [];

  for (const level of levels) {
    const points: Position2D[] = [];

    // Marching squares simplificado
    for (let yi = 0; yi < grid.yPoints - 1; yi++) {
      for (let xi = 0; xi < grid.xPoints - 1; xi++) {
        const v00 = coherenceHeatmap[yi][xi];
        const v10 = coherenceHeatmap[yi][xi + 1];
        const v01 = coherenceHeatmap[yi + 1][xi];
        const v11 = coherenceHeatmap[yi + 1][xi + 1];

        // Verificar si el contorno cruza esta celda
        const above00 = v00 >= level;
        const above10 = v10 >= level;
        const above01 = v01 >= level;
        const above11 = v11 >= level;

        // Si no todos están del mismo lado, hay un cruce
        if (!(above00 === above10 && above10 === above01 && above01 === above11)) {
          // Añadir punto interpolado del centro de la celda
          const x = grid.xMin + (xi + 0.5) * resolution;
          const y = grid.yMin + (yi + 0.5) * resolution;
          points.push({ x, y });
        }
      }
    }

    if (points.length > 0) {
      contours.push({ level, points });
    }
  }

  return contours;
};
