/**
 * COHERENCE CALCULATOR
 *
 * Calcula mapas espaciales de coherencia entre subwoofers y PA
 * en la región de crossover.
 *
 * La coherencia determina qué tan bien suman subs y PA:
 * - Coherencia 1.0 = fase 0°, suma perfecta (+6dB)
 * - Coherencia 0.0 = fase 90°, suma parcial (+3dB)
 * - Coherencia -1.0 = fase 180°, cancelación total
 */

import {
  Position2D,
  Position3D,
  CrossoverSource,
  CrossoverFilterType,
  CoherenceStatus,
  PointCoherenceAnalysis,
  CoherenceMap,
  CoherenceMapStats,
  ProblemZone
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const SPEED_OF_SOUND_DEFAULT = 343; // m/s @ 20°C

/**
 * Fase inherente de diferentes tipos de filtro en crossover
 * Importante para suma correcta subs+tops
 */
const FILTER_PHASE_AT_CROSSOVER: Record<CrossoverFilterType, number> = {
  'LR12': 180,  // Linkwitz-Riley 12dB/oct - 180° (requiere inversión)
  'LR24': 360,  // Linkwitz-Riley 24dB/oct - 360° (en fase)
  'LR48': 720,  // Linkwitz-Riley 48dB/oct - 720° (en fase)
  'BW12': 90,   // Butterworth 12dB/oct - 90°
  'BW18': 135,  // Butterworth 18dB/oct - 135°
  'BW24': 180,  // Butterworth 24dB/oct - 180°
  'BW48': 360,  // Butterworth 48dB/oct - 360°
  'BESSEL': 90, // Bessel - aprox 90°
  'FIR': 0      // FIR linear phase - 0°
};

// ============================================================================
// DISTANCE AND TIME CALCULATIONS
// ============================================================================

/**
 * Calcula la distancia 3D entre dos puntos
 */
export const calculateDistance3D = (p1: Position3D, p2: Position3D): number => {
  return Math.sqrt(
    Math.pow(p2.x - p1.x, 2) +
    Math.pow(p2.y - p1.y, 2) +
    Math.pow(p2.z - p1.z, 2)
  );
};

/**
 * Calcula el tiempo de propagación en ms
 */
export const calculatePropagationTime = (
  distance: number,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): number => {
  return (distance / speedOfSound) * 1000; // ms
};

/**
 * Calcula el tiempo de llegada total (propagación + delay electrónico)
 */
export const calculateArrivalTime = (
  source: CrossoverSource,
  listenerPoint: Position3D,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): number => {
  const distance = calculateDistance3D(source.position, listenerPoint);
  const propagationTime = calculatePropagationTime(distance, speedOfSound);
  return propagationTime + source.delay;
};

// ============================================================================
// SPL CALCULATIONS
// ============================================================================

/**
 * Calcula SPL en un punto considerando distancia y directividad básica
 */
export const calculateSPLAtPoint = (
  source: CrossoverSource,
  listenerPoint: Position3D,
  frequency: number
): number => {
  const distance = calculateDistance3D(source.position, listenerPoint);

  // SPL con inverse square law
  const distanceLoss = 20 * Math.log10(Math.max(1, distance));
  let spl = source.nominalSPL - distanceLoss + source.gain;

  // Atenuación por filtro de crossover
  if (frequency < source.lowCutoff) {
    // Por debajo del HPF
    const octavesBelow = Math.log2(source.lowCutoff / frequency);
    spl -= octavesBelow * source.filterSlope;
  } else if (source.highCutoff && frequency > source.highCutoff) {
    // Por encima del LPF (para subs)
    const octavesAbove = Math.log2(frequency / source.highCutoff);
    spl -= octavesAbove * source.filterSlope;
  }

  return spl;
};

/**
 * Calcula SPL combinado de múltiples fuentes del mismo tipo
 */
export const calculateCombinedSPL = (
  sources: CrossoverSource[],
  listenerPoint: Position3D,
  frequency: number
): { spl: number; avgArrivalTime: number } => {
  if (sources.length === 0) {
    return { spl: -Infinity, avgArrivalTime: 0 };
  }

  // Calcular SPL y tiempo de cada fuente
  const contributions = sources.filter(s => s.enabled).map(source => ({
    spl: calculateSPLAtPoint(source, listenerPoint, frequency),
    arrivalTime: calculateArrivalTime(source, listenerPoint)
  }));

  if (contributions.length === 0) {
    return { spl: -Infinity, avgArrivalTime: 0 };
  }

  // Suma de potencias (incoherente entre elementos del mismo tipo)
  // Para suma coherente se necesitaría considerar fase entre elementos
  const totalPower = contributions.reduce(
    (sum, c) => sum + Math.pow(10, c.spl / 10),
    0
  );

  const combinedSPL = 10 * Math.log10(totalPower);

  // Tiempo promedio ponderado por potencia
  const totalWeight = contributions.reduce(
    (sum, c) => sum + Math.pow(10, c.spl / 20),
    0
  );
  const avgArrivalTime = contributions.reduce(
    (sum, c) => sum + c.arrivalTime * Math.pow(10, c.spl / 20),
    0
  ) / totalWeight;

  return { spl: combinedSPL, avgArrivalTime };
};

// ============================================================================
// PHASE AND COHERENCE CALCULATIONS
// ============================================================================

/**
 * Calcula la fase por diferencia de tiempo en una frecuencia
 */
export const calculatePhaseFromTimeDelta = (
  timeDeltaMs: number,
  frequency: number
): number => {
  // Fase = (tiempo_ms / período_ms) * 360°
  const periodMs = 1000 / frequency;
  let phase = (timeDeltaMs / periodMs) * 360;

  // Normalizar a -180 a +180
  phase = phase % 360;
  if (phase > 180) phase -= 360;
  if (phase < -180) phase += 360;

  return phase;
};

/**
 * Calcula la fase total considerando tiempo + filtro + polaridad
 */
export const calculateTotalPhase = (
  timeDeltaMs: number,
  frequency: number,
  filterType: CrossoverFilterType,
  subPolarity: 'normal' | 'inverted'
): number => {
  // Fase por tiempo
  const timePhase = calculatePhaseFromTimeDelta(timeDeltaMs, frequency);

  // Fase del filtro (normalizada a rango útil)
  const filterPhase = (FILTER_PHASE_AT_CROSSOVER[filterType] || 0) % 360;

  // Fase por polaridad
  const polarityPhase = subPolarity === 'inverted' ? 180 : 0;

  // Total
  let totalPhase = timePhase + filterPhase + polarityPhase;

  // Normalizar a -180 a +180
  totalPhase = totalPhase % 360;
  if (totalPhase > 180) totalPhase -= 360;
  if (totalPhase < -180) totalPhase += 360;

  return totalPhase;
};

/**
 * Calcula el índice de coherencia basado en la fase
 * 1.0 = en fase perfecta, 0 = 90°, -1.0 = contrafase
 */
export const calculateCoherenceIndex = (phaseDegreees: number): number => {
  return Math.cos((phaseDegreees * Math.PI) / 180);
};

/**
 * Calcula la ganancia de suma basada en coherencia
 * En fase: +6dB, 90°: +3dB, Contrafase: -∞ (limitado a -20dB)
 */
export const calculateSummationGain = (coherenceIndex: number): number => {
  // Suma vectorial: 2 fuentes iguales
  // Resultado = 20 * log10(1 + cos(fase))
  // En fase (cos=1): 20*log10(2) = +6.02dB
  // 90° (cos=0): 20*log10(1) = 0dB
  // Contrafase (cos=-1): 20*log10(0) = -∞

  const linearSum = Math.max(0.01, 1 + coherenceIndex); // Limitar a -40dB mínimo
  return 20 * Math.log10(linearSum);
};

/**
 * Determina el estado de coherencia basado en la fase
 */
export const determineCoherenceStatus = (phaseDegreees: number): CoherenceStatus => {
  const absPhase = Math.abs(phaseDegreees);

  if (absPhase <= 30) return 'optimal';
  if (absPhase <= 60) return 'good';
  if (absPhase <= 90) return 'acceptable';
  if (absPhase <= 120) return 'marginal';
  if (absPhase <= 150) return 'problematic';
  return 'critical';
};

// ============================================================================
// POINT ANALYSIS
// ============================================================================

/**
 * Analiza la coherencia en un punto específico
 */
export const analyzePointCoherence = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  position: Position2D,
  listenerHeight: number,
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): PointCoherenceAnalysis => {
  const listenerPoint: Position3D = { ...position, z: listenerHeight };

  // Calcular SPL y tiempo de llegada de subs
  const subResult = calculateCombinedSPL(subSources, listenerPoint, crossoverFrequency);

  // Calcular SPL y tiempo de llegada de PA
  const paResult = calculateCombinedSPL(paSources, listenerPoint, crossoverFrequency);

  // Delta de tiempo (positivo = subs llegan después)
  const timeDelta = subResult.avgArrivalTime - paResult.avgArrivalTime;

  // Determinar polaridad dominante de subs
  const subPolarity = subSources.filter(s => s.enabled).some(s => s.polarity === 'inverted')
    ? 'inverted'
    : 'normal';

  // Calcular fase total en crossover
  const phaseAtCrossover = calculateTotalPhase(
    timeDelta,
    crossoverFrequency,
    filterType,
    subPolarity
  );

  // Calcular coherencia
  const coherenceIndex = calculateCoherenceIndex(phaseAtCrossover);

  // Calcular ganancia de suma
  const summationGain = calculateSummationGain(coherenceIndex);

  // Calcular SPL sumado
  // Para suma considerando fase, usamos la fórmula de suma vectorial
  const subLinear = Math.pow(10, subResult.spl / 20);
  const paLinear = Math.pow(10, paResult.spl / 20);
  const phaseRad = (phaseAtCrossover * Math.PI) / 180;

  const summedLinear = Math.sqrt(
    Math.pow(subLinear + paLinear * Math.cos(phaseRad), 2) +
    Math.pow(paLinear * Math.sin(phaseRad), 2)
  );
  const summedSPL = 20 * Math.log10(Math.max(0.001, summedLinear));

  // Determinar estado
  const status = determineCoherenceStatus(phaseAtCrossover);

  return {
    position,
    listenerHeight,
    crossoverFrequency,
    subArrivalTime: subResult.avgArrivalTime,
    paArrivalTime: paResult.avgArrivalTime,
    timeDelta,
    phaseAtCrossover,
    subSPL: subResult.spl,
    paSPL: paResult.spl,
    summedSPL,
    summationGain,
    coherenceIndex,
    status
  };
};

// ============================================================================
// COHERENCE MAP CALCULATION
// ============================================================================

/**
 * Genera el grid para el mapa de coherencia
 */
export const generateCoherenceGrid = (
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  resolution: number
): CoherenceMap['grid'] => {
  const xPoints = Math.ceil((xMax - xMin) / resolution) + 1;
  const yPoints = Math.ceil((yMax - yMin) / resolution) + 1;

  return {
    xMin,
    xMax,
    yMin,
    yMax,
    resolution,
    xPoints,
    yPoints
  };
};

/**
 * Calcula el mapa completo de coherencia espacial
 */
export const calculateCoherenceMap = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  resolution: number = 2,
  listenerHeight: number = 1.2,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT
): CoherenceMap => {
  // Generar grid
  const grid = generateCoherenceGrid(xMin, xMax, yMin, yMax, resolution);

  // Matrices de datos
  const data: PointCoherenceAnalysis[][] = [];
  const coherenceValues: number[][] = [];
  const summationGain: number[][] = [];
  const phaseValues: number[][] = [];
  const summedSPL: number[][] = [];

  // Tracking para estadísticas
  let totalCoherence = 0;
  let minCoherence = 1;
  let maxCoherence = -1;
  let goodCount = 0;
  let cancellationCount = 0;
  let totalSummationGain = 0;
  let worstCancellation = 0;
  let totalSummedSPL = 0;
  let summedSPLSquaredSum = 0;
  let pointCount = 0;

  // Tracking para zonas problemáticas
  const problemPoints: { position: Position2D; coherence: number; splLoss: number }[] = [];

  // Calcular para cada punto del grid
  for (let yi = 0; yi < grid.yPoints; yi++) {
    const dataRow: PointCoherenceAnalysis[] = [];
    const coherenceRow: number[] = [];
    const summationRow: number[] = [];
    const phaseRow: number[] = [];
    const splRow: number[] = [];

    const y = yMin + yi * resolution;

    for (let xi = 0; xi < grid.xPoints; xi++) {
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

      dataRow.push(analysis);
      coherenceRow.push(analysis.coherenceIndex);
      summationRow.push(analysis.summationGain);
      phaseRow.push(analysis.phaseAtCrossover);
      splRow.push(analysis.summedSPL);

      // Actualizar estadísticas
      totalCoherence += analysis.coherenceIndex;
      minCoherence = Math.min(minCoherence, analysis.coherenceIndex);
      maxCoherence = Math.max(maxCoherence, analysis.coherenceIndex);

      if (analysis.coherenceIndex > 0.7) goodCount++;
      if (analysis.coherenceIndex < 0.3) cancellationCount++;

      totalSummationGain += analysis.summationGain;
      worstCancellation = Math.min(worstCancellation, analysis.summationGain);

      totalSummedSPL += analysis.summedSPL;
      summedSPLSquaredSum += analysis.summedSPL * analysis.summedSPL;

      pointCount++;

      // Detectar puntos problemáticos
      if (analysis.coherenceIndex < 0.3) {
        problemPoints.push({
          position: { x, y },
          coherence: analysis.coherenceIndex,
          splLoss: analysis.summationGain
        });
      }
    }

    data.push(dataRow);
    coherenceValues.push(coherenceRow);
    summationGain.push(summationRow);
    phaseValues.push(phaseRow);
    summedSPL.push(splRow);
  }

  // Calcular estadísticas finales
  const avgCoherence = pointCount > 0 ? totalCoherence / pointCount : 0;
  const goodCoveragePercent = pointCount > 0 ? (goodCount / pointCount) * 100 : 0;
  const cancellationPercent = pointCount > 0 ? (cancellationCount / pointCount) * 100 : 0;
  const avgSummationGain = pointCount > 0 ? totalSummationGain / pointCount : 0;
  const avgSummedSPL = pointCount > 0 ? totalSummedSPL / pointCount : 0;

  const variance = pointCount > 0
    ? (summedSPLSquaredSum / pointCount) - (avgSummedSPL * avgSummedSPL)
    : 0;
  const summedSPLUniformity = Math.sqrt(Math.max(0, variance));

  const stats: CoherenceMapStats = {
    avgCoherence,
    minCoherence,
    maxCoherence,
    goodCoveragePercent,
    cancellationPercent,
    avgSummationGain,
    worstCancellation,
    avgSummedSPL,
    summedSPLUniformity
  };

  // Identificar zonas problemáticas
  const problemZones = identifyProblemZones(problemPoints, resolution);

  return {
    grid,
    crossoverFrequency,
    data,
    visualizationData: {
      coherenceValues,
      summationGain,
      phaseValues,
      summedSPL
    },
    stats,
    problemZones
  };
};

// ============================================================================
// PROBLEM ZONE DETECTION
// ============================================================================

/**
 * Agrupa puntos problemáticos en zonas
 */
const identifyProblemZones = (
  problemPoints: { position: Position2D; coherence: number; splLoss: number }[],
  gridResolution: number
): ProblemZone[] => {
  if (problemPoints.length === 0) return [];

  const zones: ProblemZone[] = [];
  const visited = new Set<number>();
  const clusterRadius = gridResolution * 3; // Agrupar puntos cercanos

  for (let i = 0; i < problemPoints.length; i++) {
    if (visited.has(i)) continue;

    // Iniciar nuevo cluster
    const cluster: typeof problemPoints = [problemPoints[i]];
    visited.add(i);

    // Buscar puntos cercanos
    for (let j = i + 1; j < problemPoints.length; j++) {
      if (visited.has(j)) continue;

      const dist = Math.sqrt(
        Math.pow(problemPoints[j].position.x - problemPoints[i].position.x, 2) +
        Math.pow(problemPoints[j].position.y - problemPoints[i].position.y, 2)
      );

      if (dist < clusterRadius) {
        cluster.push(problemPoints[j]);
        visited.add(j);
      }
    }

    // Solo crear zona si tiene suficientes puntos
    if (cluster.length >= 2) {
      // Calcular centro y radio
      const centerX = cluster.reduce((s, p) => s + p.position.x, 0) / cluster.length;
      const centerY = cluster.reduce((s, p) => s + p.position.y, 0) / cluster.length;

      const maxDist = Math.max(...cluster.map(p =>
        Math.sqrt(Math.pow(p.position.x - centerX, 2) + Math.pow(p.position.y - centerY, 2))
      ));

      const avgCoherence = cluster.reduce((s, p) => s + p.coherence, 0) / cluster.length;
      const avgSplLoss = cluster.reduce((s, p) => s + p.splLoss, 0) / cluster.length;

      // Determinar tipo de problema
      let type: ProblemZone['type'] = 'cancellation';
      let description = '';

      if (avgCoherence < -0.5) {
        type = 'cancellation';
        description = `Zona de cancelación severa: subs y PA en contrafase (${avgSplLoss.toFixed(1)}dB de pérdida)`;
      } else if (avgCoherence < 0) {
        type = 'comb-filtering';
        description = `Zona de comb filtering: interferencia destructiva parcial`;
      } else {
        type = 'timing-mismatch';
        description = `Zona de desalineación temporal: coherencia reducida`;
      }

      zones.push({
        center: { x: centerX, y: centerY },
        radius: maxDist + gridResolution,
        avgCoherence,
        splLoss: avgSplLoss,
        description,
        type
      });
    }
  }

  return zones;
};

// ============================================================================
// OPTIMAL DELAY FINDER
// ============================================================================

/**
 * Encuentra el delay óptimo para maximizar coherencia en un punto
 */
export const findOptimalDelayForPoint = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  position: Position2D,
  listenerHeight: number,
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT,
  maxDelayMs: number = 30
): { optimalDelay: number; optimalPolarity: 'normal' | 'inverted'; coherence: number } => {
  let bestDelay = 0;
  let bestPolarity: 'normal' | 'inverted' = 'normal';
  let bestCoherence = -2;

  // Probar ambas polaridades
  for (const polarity of ['normal', 'inverted'] as const) {
    // Crear copia de subs con polaridad modificada
    const modifiedSubs = subSources.map(s => ({
      ...s,
      polarity
    }));

    // Probar diferentes delays (0.1ms de resolución)
    for (let delay = 0; delay <= maxDelayMs; delay += 0.1) {
      const delayedSubs = modifiedSubs.map(s => ({
        ...s,
        delay: s.delay + delay
      }));

      const analysis = analyzePointCoherence(
        delayedSubs,
        paSources,
        position,
        listenerHeight,
        crossoverFrequency,
        filterType,
        speedOfSound
      );

      if (analysis.coherenceIndex > bestCoherence) {
        bestCoherence = analysis.coherenceIndex;
        bestDelay = delay;
        bestPolarity = polarity;
      }
    }
  }

  return {
    optimalDelay: bestDelay,
    optimalPolarity: bestPolarity,
    coherence: bestCoherence
  };
};

/**
 * Encuentra el delay óptimo para maximizar coherencia promedio en el mapa
 */
export const findOptimalDelayForMap = (
  subSources: CrossoverSource[],
  paSources: CrossoverSource[],
  crossoverFrequency: number,
  filterType: CrossoverFilterType,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  resolution: number = 4, // Resolución más gruesa para optimización
  listenerHeight: number = 1.2,
  speedOfSound: number = SPEED_OF_SOUND_DEFAULT,
  maxDelayMs: number = 30
): { optimalDelay: number; optimalPolarity: 'normal' | 'inverted'; avgCoherence: number } => {
  let bestDelay = 0;
  let bestPolarity: 'normal' | 'inverted' = 'normal';
  let bestAvgCoherence = -2;

  // Probar ambas polaridades
  for (const polarity of ['normal', 'inverted'] as const) {
    const modifiedSubs = subSources.map(s => ({ ...s, polarity }));

    // Probar delays en pasos de 0.5ms para optimización rápida
    for (let delay = 0; delay <= maxDelayMs; delay += 0.5) {
      const delayedSubs = modifiedSubs.map(s => ({
        ...s,
        delay: s.delay + delay
      }));

      // Calcular coherencia promedio en grid reducido
      let totalCoherence = 0;
      let pointCount = 0;

      for (let y = yMin; y <= yMax; y += resolution) {
        for (let x = xMin; x <= xMax; x += resolution) {
          const analysis = analyzePointCoherence(
            delayedSubs,
            paSources,
            { x, y },
            listenerHeight,
            crossoverFrequency,
            filterType,
            speedOfSound
          );

          totalCoherence += analysis.coherenceIndex;
          pointCount++;
        }
      }

      const avgCoherence = pointCount > 0 ? totalCoherence / pointCount : 0;

      if (avgCoherence > bestAvgCoherence) {
        bestAvgCoherence = avgCoherence;
        bestDelay = delay;
        bestPolarity = polarity;
      }
    }
  }

  // Refinamiento fino alrededor del mejor resultado
  const fineStart = Math.max(0, bestDelay - 1);
  const fineEnd = Math.min(maxDelayMs, bestDelay + 1);

  for (let delay = fineStart; delay <= fineEnd; delay += 0.1) {
    const delayedSubs = subSources.map(s => ({
      ...s,
      polarity: bestPolarity,
      delay: s.delay + delay
    }));

    let totalCoherence = 0;
    let pointCount = 0;

    for (let y = yMin; y <= yMax; y += resolution) {
      for (let x = xMin; x <= xMax; x += resolution) {
        const analysis = analyzePointCoherence(
          delayedSubs,
          paSources,
          { x, y },
          listenerHeight,
          crossoverFrequency,
          filterType,
          speedOfSound
        );

        totalCoherence += analysis.coherenceIndex;
        pointCount++;
      }
    }

    const avgCoherence = pointCount > 0 ? totalCoherence / pointCount : 0;

    if (avgCoherence > bestAvgCoherence) {
      bestAvgCoherence = avgCoherence;
      bestDelay = delay;
    }
  }

  return {
    optimalDelay: Math.round(bestDelay * 100) / 100,
    optimalPolarity: bestPolarity,
    avgCoherence: bestAvgCoherence
  };
};
