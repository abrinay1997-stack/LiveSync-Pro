/**
 * SUBWOOFER ANALYSIS ENGINE
 *
 * Motor de análisis profesional para subwoofers que incluye:
 * - Ground Plane Coupling (acoplamiento con superficies)
 * - Mutual Coupling (interacción entre elementos)
 * - Configuraciones de Array (End-fire, CSA, Gradient)
 * - Análisis de Crossover con PA
 * - Heatmaps de baja frecuencia con resolución adaptativa
 *
 * Este módulo extiende las capacidades del sistema beamforming existente
 * para proporcionar análisis específico de subwoofers comparable a
 * herramientas profesionales como Soundvision y ArrayCalc.
 */

// ============================================================================
// RE-EXPORTS
// ============================================================================

// Types
export * from './types';

// Physics
export {
  calculateBoundaryCoupling,
  calculateGroundPlaneCoupling,
  calculateMutualCoupling,
  calculateArrayMutualCoupling,
  mutualCouplingToDb,
  calculateSubwooferPressureContribution,
  calculateTotalSubwooferPressure,
  calculateSubwooferDirectivity,
  boundaryImageSources,
  resolveSplReferenceSpace,
  freeFieldOffsetDb,
  HALF_SPACE_GAIN_DB
} from './subwooferPhysics';

// Array Modes
export {
  calculateEndFireDelays,
  calculateCSAConfiguration,
  calculateGradientCardioid,
  calculateArcConfiguration,
  buildArrayConfiguration
} from './arrayModes';

// Crossover Analysis
export {
  analyzeCrossoverRegion,
  findOptimalCrossoverAlignment,
  generateProcessorRecommendations
} from './crossoverAnalysis';

// LF Heatmap
export {
  LF_ANALYSIS_FREQUENCIES,
  generateLFGrid,
  generateAutoLFGrid,
  calculateLFHeatmap,
  calculateRearRejectionMap,
  calculateAllLFHeatmaps,
  findPeakSPLLocation,
  getSPLAtPoint,
  generateHeatmapSlice
} from './lfHeatmapCalculator';

// ============================================================================
// IMPORTS FOR MAIN FUNCTION
// ============================================================================

import { AppState, SpeakerModel, ArrayElement } from '../../../types';
import {
  SubwooferElement,
  SubwooferAnalysisResult,
  SubwooferAnalysisOptions,
  SubwooferWarning,
  SubFrequencyMetrics,
  Position3D,
  BoundaryCoupling
} from './types';
import {
  calculateBoundaryCoupling,
  calculateArrayMutualCoupling,
  resolveSplReferenceSpace
} from './subwooferPhysics';
import { buildArrayConfiguration } from './arrayModes';
import { analyzeCrossoverRegion } from './crossoverAnalysis';
import {
  LF_ANALYSIS_FREQUENCIES,
  generateAutoLFGrid,
  calculateAllLFHeatmaps
} from './lfHeatmapCalculator';

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Ejecuta el análisis completo de subwoofers
 *
 * Esta es la función principal que orquesta todo el análisis:
 * 1. Construye los elementos de subwoofer con boundary coupling
 * 2. Calcula mutual coupling entre elementos
 * 3. Configura el array según el modo seleccionado
 * 4. Genera heatmaps de baja frecuencia
 * 5. Analiza el crossover con el PA principal
 * 6. Genera métricas y advertencias
 *
 * @param state - Estado de la aplicación
 * @param subModelData - Datos del modelo de subwoofer
 * @param paElements - Elementos del PA (para análisis de crossover)
 * @param options - Opciones de análisis
 */
export const calculateSubwooferAnalysis = (
  state: AppState,
  subModelData: SpeakerModel | null,
  paElements: ArrayElement[],
  options: SubwooferAnalysisOptions = {}
): SubwooferAnalysisResult => {
  const startTime = performance.now();

  // ========================================================================
  // 1. VALIDACIÓN Y CONFIGURACIÓN INICIAL
  // ========================================================================

  if (!subModelData || state.subBoxCount === 0) {
    return createEmptyResult();
  }

  const {
    frequencies = LF_ANALYSIS_FREQUENCIES,
    includeCrossoverAnalysis = true,
    gridResolution = 4,
    listenerHeight = 1.2,
    speedOfSound = 343,
    includeMutualCoupling = true
  } = options;

  // ========================================================================
  // 2. CONSTRUIR ELEMENTOS DE SUBWOOFER
  // ========================================================================

  const subElements = buildSubwooferElements(state, subModelData, speedOfSound);

  // ========================================================================
  // 3. CALCULAR MUTUAL COUPLING
  // ========================================================================

  // Auditoría física 2026-10: el "acoplamiento mutuo" ya está contenido en la
  // suma compleja de presiones; calculateArrayMutualCoupling devuelve 1 para
  // todos (se mantiene la opción por compatibilidad, sin efecto).
  if (includeMutualCoupling) {
    const mutualFactors = calculateArrayMutualCoupling(subElements, 80, speedOfSound);
    subElements.forEach((element, idx) => {
      element.mutualCouplingFactor = mutualFactors[idx];
    });
  }

  // ========================================================================
  // 4. CONFIGURAR ARRAY
  // ========================================================================

  const arrayMode = mapStateToArrayMode(state.subArrayMode);
  const targetFrequency = state.crossoverFreq || 100;

  const arrayConfig = buildArrayConfiguration(
    subElements,
    arrayMode,
    targetFrequency,
    speedOfSound
  );

  // ========================================================================
  // 5. GENERAR HEATMAPS
  // ========================================================================

  // Determinar área de análisis
  const venueDepth = state.targetDistance * 1.2; // 20% más allá del target
  const venueWidth = state.targetDistance * 0.8;  // Ancho proporcional
  const stageDepth = 5; // Asumir 5m de profundidad de escenario

  const baseGrid = generateAutoLFGrid(
    venueDepth,
    venueWidth,
    stageDepth,
    frequencies[Math.floor(frequencies.length / 2)], // Frecuencia media
    speedOfSound
  );

  const lfHeatmaps = calculateAllLFHeatmaps(
    subElements,
    arrayConfig,
    baseGrid,
    frequencies,
    speedOfSound
  );

  // ========================================================================
  // 6. CALCULAR MÉTRICAS POR FRECUENCIA
  // ========================================================================

  const metrics: SubFrequencyMetrics[] = lfHeatmaps.map(heatmap => ({
    frequency: heatmap.frequency,
    frontSPL: heatmap.stats.frontAvgSPL,
    rearSPL: heatmap.stats.rearAvgSPL,
    rejection: heatmap.stats.rejection,
    coverage6dB: heatmap.stats.coverage6dB,
    powerAlleySPL: heatmap.powerAlley.peakSPL,
    uniformity: heatmap.stats.stdDev,
    wavelength: speedOfSound / heatmap.frequency
  }));

  // ========================================================================
  // 7. ANÁLISIS DE CROSSOVER
  // ========================================================================

  let crossoverAnalysis = null;

  if (includeCrossoverAnalysis && paElements.length > 0) {
    const listenerPoint: Position3D = {
      x: 0,
      y: state.targetDistance * 0.5, // Punto medio de la audiencia
      z: listenerHeight
    };

    crossoverAnalysis = analyzeCrossoverRegion(
      subElements,
      paElements,
      state.crossoverFreq || 100,
      state.crossoverFilterType || 'LR24',
      listenerPoint,
      speedOfSound
    );
  }

  // ========================================================================
  // 8. GENERAR ADVERTENCIAS
  // ========================================================================

  const warnings = generateSubwooferWarnings(
    subElements,
    arrayConfig,
    metrics,
    crossoverAnalysis
  );

  // ========================================================================
  // 9. GENERAR RESUMEN
  // ========================================================================

  const avgRejection = metrics.reduce((sum, m) => sum + m.rejection, 0) / metrics.length;
  const avgCoverage = metrics.reduce((sum, m) => sum + m.coverage6dB, 0) / metrics.length;

  // Score basado en múltiples factores
  let overallScore = 50; // Base

  // Bonus por rechazo (si aplica)
  if (arrayConfig.mode !== 'omnidirectional') {
    overallScore += Math.min(25, avgRejection * 2);
  }

  // Bonus por cobertura
  overallScore += Math.min(25, avgCoverage / 4);

  // Bonus por crossover alineado
  if (crossoverAnalysis && crossoverAnalysis.coherenceIndex > 0.8) {
    overallScore += 10;
  }

  // Penalización por warnings críticos
  const criticalWarnings = warnings.filter(w => w.severity === 'critical').length;
  overallScore -= criticalWarnings * 10;

  overallScore = Math.max(0, Math.min(100, overallScore));

  const summary = {
    arrayType: getArrayTypeLabel(arrayConfig.mode),
    elementCount: subElements.length,
    avgRejection: Math.round(avgRejection * 10) / 10,
    avgCoverage: Math.round(avgCoverage),
    overallScore: Math.round(overallScore),
    primaryRecommendation: getPrimaryRecommendation(arrayConfig, crossoverAnalysis, warnings)
  };

  return {
    enabled: true,
    configuration: arrayConfig,
    lfHeatmaps,
    frequencies,
    metrics,
    crossoverAnalysis,
    warnings,
    computeTimeMs: performance.now() - startTime,
    summary
  };
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Construye los elementos de subwoofer desde el state
 */
const buildSubwooferElements = (
  state: AppState,
  subModelData: SpeakerModel,
  speedOfSound: number
): SubwooferElement[] => {
  const elements: SubwooferElement[] = [];
  const count = state.subBoxCount;

  // Determinar layout basado en el modo
  const isCardioid = state.subArrayMode === 'cardioid';
  const isEndfire = state.subArrayMode === 'end-fire';

  // Spacing entre subs (típico: 1-2m)
  const spacing = 1.5;

  // Posición base (centro, frente del escenario)
  const baseY = 0;

  if (isCardioid) {
    // Configuración CSA: front + rear
    const frontCount = Math.ceil(count * 0.6);
    const rearCount = count - frontCount;

    // Front subs
    for (let i = 0; i < frontCount; i++) {
      const x = (i - (frontCount - 1) / 2) * spacing;
      elements.push(createSubElement(
        `SUB-F${i + 1}`,
        { x, y: baseY, z: 0 },
        subModelData,
        'front',
        i,
        speedOfSound
      ));
    }

    // Rear subs
    for (let i = 0; i < rearCount; i++) {
      const x = (i - (rearCount - 1) / 2) * spacing;
      elements.push(createSubElement(
        `SUB-R${i + 1}`,
        { x, y: baseY - spacing, z: 0 },
        subModelData,
        'rear',
        i,
        speedOfSound
      ));
    }
  } else if (isEndfire) {
    // End-fire: línea perpendicular a la audiencia (audiencia en +y).
    // calculateEndFireDelays asigna delay = índice·(spacing/c), es decir el
    // ÍNDICE 0 dispara primero. Para radiar HACIA ADELANTE (+y), el índice 0
    // debe ser el sub MÁS TRASERO: su frente de onda viaja hacia +y y llega al
    // siguiente sub justo cuando este dispara. (Antes se colocaba el índice 0
    // al frente → el array disparaba hacia el escenario: rechazo invertido.)
    for (let i = 0; i < count; i++) {
      const y = baseY - (count - 1 - i) * spacing; // i=0 → más atrás; i=count-1 → frente (y=0)
      elements.push(createSubElement(
        `SUB-EF${i + 1}`,
        { x: 0, y, z: 0 },
        subModelData,
        'front', // En end-fire todos son "front" conceptualmente
        i,
        speedOfSound
      ));
    }
  } else {
    // Omnidireccional: línea horizontal
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * spacing;
      elements.push(createSubElement(
        `SUB-${i + 1}`,
        { x, y: baseY, z: 0 },
        subModelData,
        'single',
        i,
        speedOfSound
      ));
    }
  }

  return elements;
};

/**
 * Crea un elemento de subwoofer individual
 */
const createSubElement = (
  id: string,
  position: Position3D,
  modelData: SpeakerModel,
  role: SubwooferElement['role'],
  groupIndex: number,
  speedOfSound: number
): SubwooferElement => {
  // Contornos: sub apoyado en el suelo (imagen coincidente), sin paredes
  // conocidas. El suelo se modela como fuente imagen en la suma de presiones.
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
 * Mapea el modo del state al tipo de array
 */
const mapStateToArrayMode = (stateMode: string): 'omnidirectional' | 'cardioid-front-back' | 'cardioid-gradient' | 'endfire' | 'arc' | 'left-right-mono' => {
  switch (stateMode) {
    case 'cardioid':
      return 'cardioid-front-back';
    case 'end-fire':
      return 'endfire';
    default:
      return 'omnidirectional';
  }
};

/**
 * Genera advertencias basadas en el análisis
 */
const generateSubwooferWarnings = (
  elements: SubwooferElement[],
  config: any,
  metrics: SubFrequencyMetrics[],
  crossoverAnalysis: any
): SubwooferWarning[] => {
  const warnings: SubwooferWarning[] = [];

  // Advertencia por bajo rechazo en arrays direccionales
  if (config.mode !== 'omnidirectional' && config.theoreticalRearRejection < 8) {
    warnings.push({
      severity: 'warning',
      code: 'LOW_REJECTION',
      message: `Rechazo trasero bajo (${config.theoreticalRearRejection}dB). Considerar ajustar spacing o número de elementos.`,
      recommendation: 'Verificar que el spacing sea aproximadamente λ/4 para la frecuencia objetivo.'
    });
  }

  // Advertencia por cobertura baja
  const lowCoverageFreqs = metrics.filter(m => m.coverage6dB < 60);
  if (lowCoverageFreqs.length > 0) {
    warnings.push({
      severity: 'warning',
      code: 'LOW_COVERAGE',
      message: `Cobertura baja (<60%) en: ${lowCoverageFreqs.map(m => `${m.frequency}Hz`).join(', ')}`,
      frequency: lowCoverageFreqs[0].frequency,
      recommendation: 'Considerar añadir más subwoofers o redistribuir posiciones.'
    });
  }

  // Advertencia por crossover desalineado
  if (crossoverAnalysis && crossoverAnalysis.status === 'critical') {
    warnings.push({
      severity: 'critical',
      code: 'CROSSOVER_MISALIGNMENT',
      message: crossoverAnalysis.recommendation,
      frequency: crossoverAnalysis.crossoverFrequency
    });
  } else if (crossoverAnalysis && crossoverAnalysis.status === 'problematic') {
    warnings.push({
      severity: 'warning',
      code: 'CROSSOVER_SUBOPTIMAL',
      message: crossoverAnalysis.recommendation,
      frequency: crossoverAnalysis.crossoverFrequency
    });
  }

  // Advertencia por uniformidad baja
  const highVarianceFreqs = metrics.filter(m => m.uniformity > 6);
  if (highVarianceFreqs.length > metrics.length / 2) {
    warnings.push({
      severity: 'info',
      code: 'HIGH_VARIANCE',
      message: 'Alta variación de SPL en la zona de audiencia. Esto es común en bajas frecuencias.',
      recommendation: 'Considerar array direccional o arc para mejor uniformidad.'
    });
  }

  // Información sobre contornos y espacio de referencia del dato
  const groundCoupledCount = elements.filter(e =>
    e.boundaryCoupling.couplingType !== 'full-space'
  ).length;

  if (groundCoupledCount > 0) {
    const halfSpace = elements.filter(e => e.splReferenceSpace === 'half-space').length;
    warnings.push({
      severity: 'info',
      code: 'GROUND_COUPLING',
      message: `${groundCoupledCount} subwoofer(es) sobre el suelo: el suelo se modela como fuente imagen. ` +
        (halfSpace > 0
          ? `SPL de datasheet tomado en semiespacio (supuesto si el catálogo no lo indica): no se suman +6 dB. Si el fabricante lo da en campo libre, el nivel real es 6 dB mayor.`
          : `SPL de datasheet en campo libre: el suelo aporta hasta +6 dB.`)
    });
  }

  return warnings;
};

/**
 * Obtiene etiqueta legible del tipo de array
 */
const getArrayTypeLabel = (mode: string): string => {
  const labels: Record<string, string> = {
    'omnidirectional': 'Omnidireccional',
    'cardioid-front-back': 'Cardioid (CSA)',
    'cardioid-gradient': 'Gradient Cardioid',
    'endfire': 'End-Fire',
    'arc': 'Arco',
    'left-right-mono': 'L/R Mono'
  };
  return labels[mode] || mode;
};

/**
 * Genera recomendación principal
 */
const getPrimaryRecommendation = (
  config: any,
  crossoverAnalysis: any,
  warnings: SubwooferWarning[]
): string => {
  // Priorizar advertencias críticas
  const critical = warnings.find(w => w.severity === 'critical');
  if (critical) {
    return critical.recommendation || critical.message;
  }

  // Luego crossover
  if (crossoverAnalysis && crossoverAnalysis.status !== 'optimal') {
    return crossoverAnalysis.recommendation;
  }

  // Si todo está bien
  if (warnings.length === 0 || warnings.every(w => w.severity === 'info')) {
    return 'Configuración óptima. Sistema listo para verificación con mediciones.';
  }

  // Advertencia más importante
  const warning = warnings.find(w => w.severity === 'warning');
  return warning?.recommendation || warning?.message || 'Revisar advertencias.';
};

/**
 * Crea resultado vacío para cuando no hay subs
 */
const createEmptyResult = (): SubwooferAnalysisResult => ({
  enabled: false,
  configuration: {
    mode: 'omnidirectional',
    elements: [],
    targetFrequency: 100,
    frontElements: [],
    rearElements: [],
    delayMatrix: { elementIds: [], delays: [], polarities: [], gains: [] },
    theoreticalRearRejection: 0,
    effectivePattern: 'omni',
    beamwidth6dB: 360,
    patternMinFrequency: 20,
    patternMaxFrequency: 200,
    optimizationScore: 0,
    configurationNotes: []
  },
  lfHeatmaps: [],
  frequencies: [],
  metrics: [],
  crossoverAnalysis: null,
  warnings: [],
  computeTimeMs: 0,
  summary: {
    arrayType: 'N/A',
    elementCount: 0,
    avgRejection: 0,
    avgCoverage: 0,
    overallScore: 0,
    primaryRecommendation: 'No hay subwoofers configurados.'
  }
});
