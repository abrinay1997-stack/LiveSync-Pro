/**
 * PRECEDENCE EFFECT (HAAS) ANALYSIS
 *
 * Análisis del efecto de precedencia, también conocido como efecto Haas.
 *
 * El efecto de precedencia es fundamental para:
 * - Frontfills: Deben llegar ANTES del PA pero a nivel más bajo
 * - Delays: Deben llegar DESPUÉS del PA para mantener localización
 * - Cualquier sistema de refuerzo
 *
 * Rangos de tiempo y efectos perceptuales:
 * - 0-1ms: Suma coherente, puede causar comb filtering
 * - 1-5ms: Fusión completa, localización hacia la fuente más temprana
 * - 5-15ms: Buena fusión, ligero ensanchamiento del espacio
 * - 15-30ms: Empezando a percibirse como eco separado
 * - 30-50ms: Echo claro, reduce inteligibilidad
 * - >50ms: Fuentes percibidas como distintas
 */

import {
  Position3D,
  SoundSource,
  ArrivalTime,
  PrecedenceAnalysis,
  PrecedenceStatus,
  FrontfillAlignment
} from './types';
import {
  calculateArrivalTime,
  calculateDistance3D
} from './arrivalTimeCalculator';

// ============================================================================
// PRECEDENCE STATUS DETERMINATION
// ============================================================================

/**
 * Determina el estado de precedencia basado en la diferencia de tiempo
 *
 * @param timeDifferenceMs - Diferencia en ms (positivo = secundaria llega después)
 * @returns Estado de precedencia
 */
export const determinePrecedenceStatus = (
  timeDifferenceMs: number
): PrecedenceStatus => {
  const absTime = Math.abs(timeDifferenceMs);

  if (timeDifferenceMs < 0) {
    // La fuente "secundaria" llega primero - esto es un problema si es un delay
    // pero correcto si es un frontfill
    return 'reversed';
  }

  if (absTime <= 5) {
    return 'optimal';
  } else if (absTime <= 15) {
    return 'acceptable';
  } else if (absTime <= 30) {
    return 'marginal';
  } else if (absTime <= 50) {
    return 'echo';
  } else {
    return 'distinct';
  }
};

/**
 * Genera una descripción del efecto perceptual
 */
export const describePerceptualEffect = (
  status: PrecedenceStatus,
  timeDifferenceMs: number,
  levelDifferenceDb: number,
  isPrimaryMain: boolean // true si la primaria es el PA principal
): string => {
  switch (status) {
    case 'optimal':
      return `Fusión óptima. Localización hacia ${isPrimaryMain ? 'PA principal' : 'fuente primaria'}. Refuerzo natural de la secundaria.`;

    case 'acceptable':
      return `Buena fusión con ligero ensanchamiento espacial. ${Math.abs(timeDifferenceMs).toFixed(1)}ms de separación es aceptable.`;

    case 'marginal':
      return `Fusión marginal. Algunos oyentes pueden percibir una ligera separación o coloración.`;

    case 'echo':
      return `ATENCIÓN: ${Math.abs(timeDifferenceMs).toFixed(1)}ms causa eco perceptible. Reduce inteligibilidad.`;

    case 'distinct':
      return `CRÍTICO: ${Math.abs(timeDifferenceMs).toFixed(1)}ms. Las fuentes se perciben completamente separadas.`;

    case 'reversed':
      if (isPrimaryMain) {
        return `PROBLEMA: La fuente secundaria llega ${Math.abs(timeDifferenceMs).toFixed(1)}ms ANTES del PA. Esto invierte la localización.`;
      } else {
        return `La fuente secundaria llega primero (${Math.abs(timeDifferenceMs).toFixed(1)}ms antes).`;
      }

    default:
      return 'Estado de precedencia desconocido.';
  }
};

// ============================================================================
// PRECEDENCE ANALYSIS
// ============================================================================

/**
 * Analiza la relación de precedencia entre dos fuentes
 *
 * @param primary - Fuente primaria (típicamente PA principal)
 * @param secondary - Fuente secundaria (delay, frontfill, etc.)
 * @param listenerPoint - Punto de escucha
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const analyzePrecedence = (
  primary: SoundSource,
  secondary: SoundSource,
  listenerPoint: Position3D,
  speedOfSound: number = 343
): PrecedenceAnalysis => {
  // Calcular llegadas
  const primaryArrival = calculateArrivalTime(primary, listenerPoint, speedOfSound);
  const secondaryArrival = calculateArrivalTime(secondary, listenerPoint, speedOfSound);

  // Diferencia de tiempo (positivo = secundaria llega después)
  const timeDifference = secondaryArrival.totalArrivalTime - primaryArrival.totalArrivalTime;

  // Diferencia de nivel (positivo = primaria más fuerte)
  const levelDifference = primaryArrival.splAtPoint - secondaryArrival.splAtPoint;

  // Determinar estado
  const status = determinePrecedenceStatus(timeDifference);

  // Generar descripción
  const isPrimaryMain = primary.type === 'main-pa';
  const perceptualEffect = describePerceptualEffect(status, timeDifference, levelDifference, isPrimaryMain);

  // Calcular recomendaciones
  let recommendedDelay = secondary.delay;
  let recommendedGain = 0;

  // Para delays: deben llegar 5-15ms después del PA
  if (secondary.type === 'delay-tower') {
    const targetMargin = 10; // ms después del PA
    const currentMargin = timeDifference;
    const delayAdjustment = targetMargin - currentMargin;
    recommendedDelay = Math.max(0, secondary.delay + delayAdjustment);
  }

  // Para frontfills (D2/F3.8): SINCRONIZADOS al main, con precedencia al PA.
  // Deben llegar CON el PA o ligeramente después (~+2ms) para que la imagen se
  // localice hacia el escenario, no hacia el borde. Antes se les daba −8ms
  // (Haas invertido), lo que tiraba la imagen hacia el frontfill.
  if (secondary.type === 'frontfill') {
    const targetMargin = 2; // 2ms DESPUÉS del PA (precedencia al main)
    const currentMargin = timeDifference;
    const delayAdjustment = targetMargin - currentMargin;
    recommendedDelay = Math.max(0, secondary.delay + delayAdjustment);

    // También ajustar ganancia para que frontfill sea ~6-10dB más bajo que PA
    const targetLevelDiff = 8; // PA 8dB más fuerte que frontfill
    if (levelDifference < targetLevelDiff) {
      recommendedGain = levelDifference - targetLevelDiff;
    }
  }

  return {
    primarySource: primaryArrival,
    secondarySource: secondaryArrival,
    timeDifference,
    levelDifference,
    status,
    perceptualEffect,
    recommendedDelay,
    recommendedGain
  };
};

// ============================================================================
// FRONTFILL ANALYSIS
// ============================================================================

/**
 * Analiza la alineación de frontfills
 *
 * Los frontfills tienen requisitos especiales:
 * 1. Deben llegar ANTES del PA (precedencia inversa)
 * 2. Deben ser más silenciosos que el PA (6-10dB menos)
 * 3. Solo cubren las primeras filas (nearfield)
 *
 * @param frontfill - Fuente del frontfill
 * @param mainPA - Fuente del PA principal
 * @param targetCoverageDepth - Profundidad de cobertura objetivo (metros desde escenario)
 * @param precedenceMargin - Margen de precedencia deseado (ms, negativo = antes del PA)
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const analyzeFrontfillAlignment = (
  frontfill: SoundSource,
  mainPA: SoundSource,
  targetCoverageDepth: number = 8,
  precedenceMargin: number = 2, // D2/F3.8: sincronizado al main, +2ms (antes -8)
  speedOfSound: number = 343
): FrontfillAlignment => {
  // Punto de referencia: centro de la zona de cobertura del frontfill
  const coverageStartY = 2; // Típicamente 2m desde el escenario
  const coverageEndY = targetCoverageDepth;
  const referenceMidY = (coverageStartY + coverageEndY) / 2;

  const referencePoint: Position3D = {
    x: frontfill.position.x, // Alineado con el frontfill
    y: referenceMidY,
    z: 1.2 // Altura de oyente
  };

  // Calcular llegadas
  const paArrival = calculateArrivalTime(mainPA, referencePoint, speedOfSound);
  const ffArrival = calculateArrivalTime(frontfill, referencePoint, speedOfSound);

  // Análisis de precedencia
  const precedenceWithPA = analyzePrecedence(mainPA, frontfill, referencePoint, speedOfSound);

  // Tiempo de propagación del frontfill al punto de referencia
  const ffPropagationTime = ffArrival.propagationTime;

  // Delay óptimo: frontfill llega 'precedenceMargin' ms respecto al PA
  // (positivo = después → precedencia al main). ffDelay = paArrival + margin − ffProp
  const optimalDelay = paArrival.totalArrivalTime + precedenceMargin - ffPropagationTime;

  // Asegurar delay no negativo
  const safeOptimalDelay = Math.max(0, optimalDelay);

  // Ganancia óptima: frontfill ~8dB más bajo que PA
  const targetLevelDiff = 8;
  const currentLevelDiff = paArrival.splAtPoint - ffArrival.splAtPoint;
  const optimalGain = frontfill.nominalSPL - 8 - (paArrival.splAtPoint - 20 * Math.log10(ffArrival.distance));

  // En la práctica, calcular el trim necesario
  const gainAdjustment = targetLevelDiff - currentLevelDiff;

  // Determinar punto de transición (donde frontfill y PA tienen igual SPL)
  const transitionPoint = findFrontfillTransitionPoint(frontfill, mainPA, speedOfSound);

  // Determinar estado
  let status: FrontfillAlignment['status'];
  let recommendation: string;

  const delayError = Math.abs(frontfill.delay - safeOptimalDelay);
  const timeDiff = precedenceWithPA.timeDifference;

  // D2/F3.8: correcto = frontfill CON el PA o ligeramente después (0 a +8ms).
  // timeDiff = llegada(ff) − llegada(PA): positivo = ff después del PA.
  if (timeDiff < -3) {
    // Frontfill llega ANTES del PA → tira la imagen hacia el borde. Añadir delay.
    status = 'needs-delay';
    recommendation = `Frontfill llega ${Math.abs(timeDiff).toFixed(1)}ms ANTES del PA: tira la imagen hacia el escenario delantero. Aumentar delay a ${safeOptimalDelay.toFixed(2)}ms para sincronizar con el main.`;
  } else if (timeDiff <= 8) {
    // Rango óptimo: sincronizado con precedencia al main (0 a +8ms)
    if (Math.abs(gainAdjustment) > 3) {
      status = 'needs-gain';
      recommendation = `Timing OK (sincronizado al main). Ajustar ganancia: ${gainAdjustment > 0 ? 'reducir' : 'aumentar'} ${Math.abs(gainAdjustment).toFixed(1)}dB.`;
    } else {
      status = 'optimal';
      recommendation = 'Alineación de frontfill óptima: sincronizado al main con precedencia correcta y nivel adecuado.';
    }
  } else {
    // Demasiado retrasado → riesgo de eco perceptible
    status = 'needs-delay';
    recommendation = `Frontfill llega ${timeDiff.toFixed(1)}ms después del PA (posible eco). Reducir delay a ${safeOptimalDelay.toFixed(2)}ms.`;
  }

  // Verificar si está fuera de rango
  if (frontfill.position.y < 0 || frontfill.position.y > 5) {
    status = 'out-of-range';
    recommendation = 'Posición de frontfill fuera del rango típico. Verificar configuración.';
  }

  return {
    frontfillId: frontfill.id,
    position: frontfill.position,
    currentDelay: frontfill.delay,
    optimalDelay: safeOptimalDelay,
    currentGain: 0, // Trim actual (sería 0 por defecto)
    optimalGain: gainAdjustment,
    coverageZone: {
      startY: coverageStartY,
      endY: Math.min(transitionPoint.y, targetCoverageDepth)
    },
    transitionPoint,
    precedenceWithPA,
    status,
    recommendation
  };
};

/**
 * Encuentra el punto donde frontfill y PA tienen igual SPL
 */
const findFrontfillTransitionPoint = (
  frontfill: SoundSource,
  mainPA: SoundSource,
  speedOfSound: number = 343
): Position3D => {
  // Búsqueda iterativa del punto de transición
  const x = frontfill.position.x;
  const z = 1.2;

  let transitionY = 5; // Valor inicial

  // Iterar para encontrar donde SPL de ambas fuentes es igual
  for (let y = 2; y < 30; y += 0.5) {
    const point: Position3D = { x, y, z };

    const ffDistance = calculateDistance3D(frontfill.position, point);
    const paDistance = calculateDistance3D(mainPA.position, point);

    const ffSPL = frontfill.nominalSPL - 20 * Math.log10(Math.max(ffDistance, 0.1));
    const paSPL = mainPA.nominalSPL - 20 * Math.log10(Math.max(paDistance, 0.1));

    if (paSPL > ffSPL) {
      transitionY = y;
      break;
    }
  }

  return { x, y: transitionY, z };
};

// ============================================================================
// MULTI-SOURCE PRECEDENCE ANALYSIS
// ============================================================================

/**
 * Analiza precedencia entre múltiples fuentes en un punto
 *
 * @param sources - Todas las fuentes de sonido
 * @param listenerPoint - Punto de escucha
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const analyzeMultiSourcePrecedence = (
  sources: SoundSource[],
  listenerPoint: Position3D,
  speedOfSound: number = 343
): {
  firstArrival: ArrivalTime;
  dominantSource: ArrivalTime;
  relationships: PrecedenceAnalysis[];
  conflicts: string[];
} => {
  // Calcular llegadas para todas las fuentes
  const arrivals = sources
    .filter(s => s.enabled)
    .map(source => calculateArrivalTime(source, listenerPoint, speedOfSound));

  // Ordenar por tiempo
  const sortedByTime = [...arrivals].sort((a, b) =>
    a.totalArrivalTime - b.totalArrivalTime
  );

  // Ordenar por SPL
  const sortedBySPL = [...arrivals].sort((a, b) =>
    b.splAtPoint - a.splAtPoint
  );

  const firstArrival = sortedByTime[0];
  const dominantSource = sortedBySPL[0];

  // Analizar relaciones entre primera fuente y las demás
  const relationships: PrecedenceAnalysis[] = [];
  const conflicts: string[] = [];

  // Encontrar fuente tipo 'main-pa' para usar como primaria
  const mainPA = sources.find(s => s.type === 'main-pa');

  if (mainPA) {
    for (const source of sources) {
      if (source.id === mainPA.id) continue;
      if (!source.enabled) continue;

      const analysis = analyzePrecedence(mainPA, source, listenerPoint, speedOfSound);
      relationships.push(analysis);

      // Detectar conflictos
      if (source.type === 'delay-tower' && analysis.timeDifference < 0) {
        conflicts.push(
          `Torre "${source.name}" llega ${Math.abs(analysis.timeDifference).toFixed(1)}ms antes del PA. Añadir delay.`
        );
      }

      // D2/F3.8: el conflicto es que el frontfill llegue ANTES del PA (tira la
      // imagen). Sincronizado o ligeramente después es correcto.
      if (source.type === 'frontfill' && analysis.timeDifference < -3) {
        conflicts.push(
          `Frontfill "${source.name}" llega ${Math.abs(analysis.timeDifference).toFixed(1)}ms ANTES del PA. Aumentar delay para sincronizar con el main.`
        );
      }

      if (analysis.status === 'echo' || analysis.status === 'distinct') {
        conflicts.push(
          `"${source.name}" tiene ${Math.abs(analysis.timeDifference).toFixed(1)}ms de diferencia - posible eco.`
        );
      }
    }
  }

  return {
    firstArrival: firstArrival || createEmptyArrival(),
    dominantSource: dominantSource || createEmptyArrival(),
    relationships,
    conflicts
  };
};

/**
 * Crea un ArrivalTime vacío para casos edge
 */
const createEmptyArrival = (): ArrivalTime => ({
  sourceId: '',
  sourceName: 'None',
  sourceType: 'main-pa',
  distance: 0,
  propagationTime: 0,
  electronicDelay: 0,
  totalArrivalTime: 0,
  splAtPoint: 0
});

// ============================================================================
// PRECEDENCE OPTIMIZATION
// ============================================================================

/**
 * Calcula los delays óptimos para todas las fuentes
 * para mantener precedencia correcta con el PA principal
 *
 * @param sources - Todas las fuentes
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @param delayMargin - Margen para delays (ms)
 * @param frontfillMargin - Margen para frontfills (ms; positivo = después del PA, D2)
 */
export const calculateOptimalDelays = (
  sources: SoundSource[],
  speedOfSound: number = 343,
  delayMargin: number = 10,
  frontfillMargin: number = 2
): { sourceId: string; currentDelay: number; optimalDelay: number; adjustment: number }[] => {
  const mainPA = sources.find(s => s.type === 'main-pa');

  if (!mainPA) {
    return sources.map(s => ({
      sourceId: s.id,
      currentDelay: s.delay,
      optimalDelay: s.delay,
      adjustment: 0
    }));
  }

  const results: { sourceId: string; currentDelay: number; optimalDelay: number; adjustment: number }[] = [];

  for (const source of sources) {
    if (source.type === 'main-pa') {
      results.push({
        sourceId: source.id,
        currentDelay: source.delay,
        optimalDelay: source.delay,
        adjustment: 0
      });
      continue;
    }

    // Determinar punto de referencia basado en el tipo
    let referencePoint: Position3D;
    let margin: number;

    switch (source.type) {
      case 'delay-tower':
        // Referencia: 30% de distancia desde la torre hacia el fondo
        referencePoint = {
          x: 0,
          y: source.position.y + 20,
          z: 1.2
        };
        margin = delayMargin;
        break;

      case 'frontfill':
        // Referencia: zona de cobertura del frontfill
        referencePoint = {
          x: source.position.x,
          y: 5, // 5m desde escenario
          z: 1.2
        };
        margin = frontfillMargin;
        break;

      default:
        referencePoint = { x: 0, y: 20, z: 1.2 };
        margin = delayMargin;
    }

    // Calcular tiempos de llegada
    const paArrival = calculateArrivalTime(mainPA, referencePoint, speedOfSound);
    const sourceArrival = calculateArrivalTime(source, referencePoint, speedOfSound);

    // Delay óptimo
    // Para delays: source debe llegar margin ms DESPUÉS del PA
    // Para frontfills: source debe llegar |margin| ms ANTES del PA (margin negativo)
    const optimalDelay = paArrival.totalArrivalTime + margin - sourceArrival.propagationTime;
    const safeOptimalDelay = Math.max(0, optimalDelay);

    results.push({
      sourceId: source.id,
      currentDelay: source.delay,
      optimalDelay: safeOptimalDelay,
      adjustment: safeOptimalDelay - source.delay
    });
  }

  return results;
};
