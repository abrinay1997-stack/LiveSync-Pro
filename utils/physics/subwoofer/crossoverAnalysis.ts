/**
 * CROSSOVER REGION ANALYSIS
 *
 * Análisis de la interacción entre subwoofers y PA principal
 * en la región de crossover. Crítico para:
 * - Coherencia de fase entre sistemas
 * - Respuesta en frecuencia sumada
 * - Time alignment óptimo
 *
 * El crossover es donde subs y tops "se encuentran" y deben sumar
 * coherentemente para evitar cancelaciones o picos.
 */

import { CrossoverAnalysis, SubwooferElement, Position3D } from './types';
import { ArrayElement } from '../../../types';

// ============================================================================
// CONSTANTS
// ============================================================================

const SPEED_OF_SOUND = 343;

// Tipos de filtro de crossover y sus características de fase
const CROSSOVER_PHASE_SHIFT: Record<string, number> = {
  'LR24': 360, // Linkwitz-Riley 24dB/oct - 360° de rotación (en fase a crossover)
  'LR48': 720, // Linkwitz-Riley 48dB/oct - 720° (en fase)
  'BW12': 90,  // Butterworth 12dB/oct - 90° por filtro
  'BW18': 135, // Butterworth 18dB/oct
  'BW24': 180, // Butterworth 24dB/oct - 180° (fuera de fase sin corrección)
};

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Analiza la región de crossover entre subwoofers y PA principal
 *
 * @param subElements - Elementos de subwoofer configurados
 * @param paElements - Elementos del PA principal
 * @param crossoverFrequency - Frecuencia de crossover (Hz)
 * @param filterType - Tipo de filtro de crossover
 * @param listenerPoint - Punto de escucha para análisis
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const analyzeCrossoverRegion = (
  subElements: SubwooferElement[],
  paElements: ArrayElement[],
  crossoverFrequency: number,
  filterType: string,
  listenerPoint: Position3D,
  speedOfSound: number = SPEED_OF_SOUND
): CrossoverAnalysis => {
  // ========================================================================
  // 1. CALCULAR TIEMPOS DE LLEGADA
  // ========================================================================

  // Tiempos de llegada de subwoofers al punto de escucha
  const subArrivalTimes = subElements.map(sub => {
    const distance = calculateDistance(sub.position, listenerPoint);
    const propagationTime = (distance / speedOfSound) * 1000; // ms
    const electronicDelay = sub.delay;
    return propagationTime + electronicDelay;
  });

  // Tiempos de llegada del PA al punto de escucha
  const paArrivalTimes = paElements.map(pa => {
    const paPos: Position3D = {
      x: pa.position.x,
      y: pa.position.y,
      z: pa.position.z || 0
    };
    const distance = calculateDistance(paPos, listenerPoint);
    const propagationTime = (distance / speedOfSound) * 1000; // ms
    const electronicDelay = pa.delay;
    return propagationTime + electronicDelay;
  });

  // Promedios ponderados (simplificado - en realidad debería ser suma vectorial)
  const avgSubArrival = subArrivalTimes.length > 0
    ? subArrivalTimes.reduce((a, b) => a + b, 0) / subArrivalTimes.length
    : 0;

  const avgPAArrival = paArrivalTimes.length > 0
    ? paArrivalTimes.reduce((a, b) => a + b, 0) / paArrivalTimes.length
    : 0;

  // Delta de tiempo entre sistemas
  const timeDelta = avgSubArrival - avgPAArrival; // Positivo = subs llegan después

  // ========================================================================
  // 2. CALCULAR FASE EN CROSSOVER
  // ========================================================================

  // Fase por diferencia de tiempo de llegada
  const phaseFromTimeDelta = (timeDelta / 1000) * crossoverFrequency * 360;

  // Fase inherente del tipo de filtro
  const filterPhaseShift = CROSSOVER_PHASE_SHIFT[filterType] || 0;

  // Considerar polaridad de subs
  const subPolarityPhase = subElements.some(s => s.polarity === 'inverted') ? 180 : 0;

  // Fase total en crossover
  let totalPhase = (phaseFromTimeDelta + filterPhaseShift + subPolarityPhase) % 360;
  if (totalPhase < 0) totalPhase += 360;

  // Normalizar a -180 a +180
  const phaseAtCrossover = totalPhase > 180 ? totalPhase - 360 : totalPhase;

  // ========================================================================
  // 3. CALCULAR COHERENCIA Y RESPUESTA SUMADA
  // ========================================================================

  // Desviación de fase de la suma perfecta (0° o ±360°)
  const phaseDeviation = Math.min(
    Math.abs(phaseAtCrossover),
    Math.abs(180 - Math.abs(phaseAtCrossover))
  );

  // Índice de coherencia: 1 = en fase perfecta, 0 = en contrafase
  const coherenceIndex = Math.cos((phaseDeviation * Math.PI) / 180);

  // Respuesta sumada en dB (relativa a un solo sistema)
  // En fase: +6dB, 90°: +3dB, 180°: cancelación
  const summedResponse = 20 * Math.log10(Math.max(0.01, 1 + coherenceIndex));

  // ========================================================================
  // 4. CALCULAR ALINEACIÓN RECOMENDADA
  // ========================================================================

  let alignmentDelay = 0;
  let alignmentPolarity: 'normal' | 'inverted' = 'normal';
  let delayTarget: 'subs' | 'tops' | 'none' = 'none';

  // Si la fase está cerca de 180° (contrafase), considerar invertir polaridad
  if (Math.abs(phaseAtCrossover) > 90 && Math.abs(phaseAtCrossover) < 270) {
    // Invertir polaridad y recalcular
    const newPhase = (phaseAtCrossover + 180) % 360;
    const normalizedNewPhase = newPhase > 180 ? newPhase - 360 : newPhase;

    if (Math.abs(normalizedNewPhase) < Math.abs(phaseAtCrossover)) {
      alignmentPolarity = 'inverted';
      // Calcular delay para alinear la nueva fase
      alignmentDelay = Math.abs(normalizedNewPhase / 360) * (1000 / crossoverFrequency);
    }
  } else {
    // Calcular delay directo para corregir fase
    alignmentDelay = Math.abs(phaseAtCrossover / 360) * (1000 / crossoverFrequency);
  }

  // Determinar a quién aplicar el delay
  if (alignmentDelay > 0.1) { // Solo si el delay es significativo (> 0.1ms)
    if (timeDelta > 0) {
      // Subs llegan después del PA - añadir delay al PA
      delayTarget = 'tops';
    } else {
      // PA llega después de subs - añadir delay a subs
      delayTarget = 'subs';
    }
  }

  // Limitar delay recomendado a valores prácticos
  alignmentDelay = Math.min(alignmentDelay, 10); // Max 10ms

  // ========================================================================
  // 5. ANÁLISIS DE FRECUENCIA EXTENDIDO
  // ========================================================================

  // Analizar frecuencias alrededor del crossover
  const frequencyResponse = calculateExtendedFrequencyResponse(
    subElements,
    paElements,
    crossoverFrequency,
    listenerPoint,
    speedOfSound
  );

  // ========================================================================
  // 6. DETERMINAR STATUS Y RECOMENDACIÓN
  // ========================================================================

  let status: CrossoverAnalysis['status'];
  let recommendation: string;

  if (coherenceIndex > 0.9) {
    status = 'optimal';
    recommendation = 'Excelente alineación. Subs y PA suman coherentemente en la región de crossover.';
  } else if (coherenceIndex > 0.7) {
    status = 'acceptable';
    recommendation = `Alineación aceptable. Para optimizar, ${
      delayTarget === 'subs'
        ? `añadir ${alignmentDelay.toFixed(2)}ms de delay a subwoofers`
        : delayTarget === 'tops'
          ? `añadir ${alignmentDelay.toFixed(2)}ms de delay al PA`
          : 'revisar configuración'
    }${alignmentPolarity === 'inverted' ? ' e invertir polaridad de subs' : ''}.`;
  } else if (coherenceIndex > 0.3) {
    status = 'problematic';
    recommendation = `ATENCIÓN: Cancelación parcial en crossover (${Math.round((1 - coherenceIndex) * 100)}% pérdida). ` +
      `${alignmentPolarity === 'inverted' ? 'Invertir polaridad de subs y ' : ''}` +
      `aplicar ${alignmentDelay.toFixed(2)}ms de delay a ${delayTarget === 'subs' ? 'subwoofers' : 'PA'}.`;
  } else {
    status = 'critical';
    recommendation = `CRÍTICO: Cancelación severa en crossover. El sistema está perdiendo hasta 6dB en la región de ${crossoverFrequency}Hz. ` +
      `Requiere corrección inmediata: ${alignmentPolarity === 'inverted' ? 'invertir polaridad de subs, ' : ''}` +
      `aplicar ${alignmentDelay.toFixed(2)}ms de delay a ${delayTarget === 'subs' ? 'subwoofers' : 'PA'}.`;
  }

  return {
    crossoverFrequency,
    filterType,
    phaseAtCrossover,
    summedResponseAtXover: summedResponse,
    alignmentDelay,
    delayTarget,
    alignmentPolarity,
    coherenceIndex,
    frequencyResponse,
    status,
    recommendation
  };
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Calcula distancia 3D entre dos puntos
 */
const calculateDistance = (p1: Position3D, p2: Position3D): number => {
  return Math.sqrt(
    Math.pow(p2.x - p1.x, 2) +
    Math.pow(p2.y - p1.y, 2) +
    Math.pow(p2.z - p1.z, 2)
  );
};

/**
 * Calcula respuesta en frecuencia extendida alrededor del crossover
 */
const calculateExtendedFrequencyResponse = (
  subElements: SubwooferElement[],
  paElements: ArrayElement[],
  crossoverFrequency: number,
  listenerPoint: Position3D,
  speedOfSound: number
): CrossoverAnalysis['frequencyResponse'] => {
  // Frecuencias a analizar: 1 octava abajo a 1 octava arriba del crossover
  const frequencies = [
    crossoverFrequency * 0.5,
    crossoverFrequency * 0.707, // -3dB point (half power)
    crossoverFrequency * 0.85,
    crossoverFrequency,
    crossoverFrequency * 1.18,
    crossoverFrequency * 1.414, // +3dB point
    crossoverFrequency * 2
  ];

  return frequencies.map(freq => {
    // SPL de subs (simplificado - asume rolloff por encima del crossover)
    const subRolloff = freq > crossoverFrequency
      ? -24 * Math.log2(freq / crossoverFrequency) // 24dB/oct rolloff
      : 0;
    const subsLevel = 100 + subRolloff; // SPL nominal

    // SPL de tops (simplificado - asume rolloff por debajo del crossover)
    const topsRolloff = freq < crossoverFrequency
      ? -24 * Math.log2(crossoverFrequency / freq) // 24dB/oct rolloff
      : 0;
    const topsLevel = 100 + topsRolloff;

    // Calcular fase relativa a esta frecuencia
    const subTime = subElements.length > 0
      ? subElements.reduce((sum, sub) => {
          const dist = calculateDistance(sub.position, listenerPoint);
          return sum + (dist / speedOfSound) * 1000 + sub.delay;
        }, 0) / subElements.length
      : 0;

    const paTime = paElements.length > 0
      ? paElements.reduce((sum, pa) => {
          const paPos: Position3D = { x: pa.position.x, y: pa.position.y, z: pa.position.z || 0 };
          const dist = calculateDistance(paPos, listenerPoint);
          return sum + (dist / speedOfSound) * 1000 + pa.delay;
        }, 0) / paElements.length
      : 0;

    const timeDelta = subTime - paTime;
    const phase = ((timeDelta / 1000) * freq * 360) % 360;

    // Calcular nivel sumado considerando fase
    const phaseRad = (phase * Math.PI) / 180;
    const subLinear = Math.pow(10, subsLevel / 20);
    const topsLinear = Math.pow(10, topsLevel / 20);
    const summedLinear = Math.sqrt(
      Math.pow(subLinear + topsLinear * Math.cos(phaseRad), 2) +
      Math.pow(topsLinear * Math.sin(phaseRad), 2)
    );
    const summedLevel = 20 * Math.log10(summedLinear);

    return {
      frequency: freq,
      subsLevel,
      topsLevel,
      summedLevel,
      phase: phase > 180 ? phase - 360 : phase
    };
  });
};

/**
 * Calcula el delay óptimo para alineación de crossover
 * usando búsqueda iterativa
 */
export const findOptimalCrossoverAlignment = (
  subElements: SubwooferElement[],
  paElements: ArrayElement[],
  crossoverFrequency: number,
  filterType: string,
  listenerPoint: Position3D,
  speedOfSound: number = SPEED_OF_SOUND
): {
  optimalSubDelay: number;
  optimalPolarity: 'normal' | 'inverted';
  resultingCoherence: number;
} => {
  let bestCoherence = -1;
  let bestDelay = 0;
  let bestPolarity: 'normal' | 'inverted' = 'normal';

  // Probar polaridades
  for (const polarity of ['normal', 'inverted'] as const) {
    // Crear copia de elementos con polaridad modificada
    const modifiedSubs = subElements.map(sub => ({
      ...sub,
      polarity
    }));

    // Probar diferentes delays (0 a 20ms en pasos de 0.1ms)
    for (let delay = 0; delay <= 20; delay += 0.1) {
      const delayedSubs = modifiedSubs.map(sub => ({
        ...sub,
        delay: sub.delay + delay
      }));

      const analysis = analyzeCrossoverRegion(
        delayedSubs,
        paElements,
        crossoverFrequency,
        filterType,
        listenerPoint,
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
    optimalSubDelay: bestDelay,
    optimalPolarity: bestPolarity,
    resultingCoherence: bestCoherence
  };
};

/**
 * Genera recomendaciones de procesador basadas en el análisis de crossover
 */
export const generateProcessorRecommendations = (
  analysis: CrossoverAnalysis
): string[] => {
  const recommendations: string[] = [];

  // Recomendación de delay
  if (analysis.alignmentDelay > 0.1) {
    recommendations.push(
      `Delay de ${analysis.delayTarget === 'subs' ? 'Subwoofers' : 'PA'}: ${analysis.alignmentDelay.toFixed(2)}ms`
    );
  }

  // Recomendación de polaridad
  if (analysis.alignmentPolarity === 'inverted') {
    recommendations.push('Polaridad de Subwoofers: INVERTIDA');
  }

  // Recomendación de tipo de crossover
  if (analysis.status === 'critical' || analysis.status === 'problematic') {
    if (analysis.filterType !== 'LR24') {
      recommendations.push(
        'Considerar cambiar a filtro Linkwitz-Riley 24dB/oct para mejor suma en crossover'
      );
    }
  }

  // Advertencias específicas
  if (Math.abs(analysis.phaseAtCrossover) > 45 && Math.abs(analysis.phaseAtCrossover) < 135) {
    recommendations.push(
      `Fase en crossover: ${analysis.phaseAtCrossover.toFixed(0)}° - Zona de suma parcial`
    );
  }

  return recommendations;
};
