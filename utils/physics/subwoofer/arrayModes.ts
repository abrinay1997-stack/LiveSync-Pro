/**
 * SUBWOOFER ARRAY MODE CALCULATIONS
 *
 * Cálculos para diferentes configuraciones de arrays de subwoofers:
 * - End-Fire: Máxima directividad hacia adelante
 * - Cardioid (CSA): Rechazo trasero para reducir ruido en escenario
 * - Gradient Cardioid: Configuración más sofisticada con mejor rechazo
 * - Arc: Cobertura amplia uniforme
 *
 * Referencias:
 * - D.B. (Don) Keele, Jr. - "Low-Frequency Array Design"
 * - Meyer Sound - "Subwoofer Array Application Guide"
 * - L-Acoustics - "SB18 Cardioid Subwoofer Configurations"
 */

import {
  SubwooferElement,
  SubArrayConfiguration,
  SubArrayMode,
  EffectivePattern,
  DelayMatrix,
  Position3D
} from './types';

// ============================================================================
// CONSTANTS
// ============================================================================

const SPEED_OF_SOUND = 343;

// ============================================================================
// END-FIRE ARRAY CALCULATIONS
// ============================================================================

/**
 * Calcula los delays óptimos para una configuración End-Fire
 *
 * End-Fire: Subwoofers en línea perpendicular a la audiencia,
 * con delays progresivos para que todas las ondas lleguen
 * en fase hacia adelante y en contrafase hacia atrás.
 *
 * Configuración típica:
 * [SUB 0] --- [SUB 1] --- [SUB 2] --- [SUB 3] ---> AUDIENCIA
 *  (rear)                                (front)
 *
 * El sub más trasero dispara primero (0ms), cada uno hacia adelante
 * tiene delay adicional igual al tiempo de propagación del spacing.
 *
 * @param count - Número de subwoofers en línea
 * @param spacing - Espaciado entre subs (metros)
 * @param targetFrequency - Frecuencia objetivo para optimización (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns Configuración de delays
 */
export const calculateEndFireDelays = (
  count: number,
  spacing: number,
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): {
  delays: number[];
  theoreticalRejection: number;
  effectivePattern: EffectivePattern;
  notes: string[];
} => {
  const wavelength = speedOfSound / targetFrequency;
  const notes: string[] = [];

  // Validar spacing vs wavelength
  // Spacing óptimo es aproximadamente λ/4 para la frecuencia objetivo
  const optimalSpacing = wavelength / 4;
  const spacingRatio = spacing / optimalSpacing;

  if (spacingRatio < 0.5) {
    notes.push(`Spacing muy pequeño (${spacing.toFixed(2)}m). Óptimo para ${targetFrequency}Hz: ${optimalSpacing.toFixed(2)}m`);
  } else if (spacingRatio > 1.5) {
    notes.push(`Spacing excesivo puede causar grating lobes. Considerar reducir a ${optimalSpacing.toFixed(2)}m`);
  }

  // Calcular delays
  // Tiempo de propagación por el spacing
  const propagationTime = (spacing / speedOfSound) * 1000; // ms

  const delays: number[] = [];
  for (let i = 0; i < count; i++) {
    // Sub 0 = más trasero = 0ms
    // Cada sub hacia adelante añade propagationTime
    delays.push(i * propagationTime);
  }

  // Calcular rechazo teórico
  // El rechazo depende del número de elementos y el spacing
  // Con spacing óptimo (λ/4), cada par de elementos cancela ~6dB hacia atrás
  let theoreticalRejection: number;

  if (count >= 4 && spacingRatio >= 0.8 && spacingRatio <= 1.2) {
    theoreticalRejection = 15 + (count - 4) * 2; // ~15dB para 4, +2dB por elemento adicional
  } else if (count >= 3) {
    theoreticalRejection = 10 + (count - 3) * 2;
  } else if (count >= 2) {
    theoreticalRejection = 6;
  } else {
    theoreticalRejection = 0;
  }

  // Ajustar por spacing sub-óptimo
  if (spacingRatio < 0.5 || spacingRatio > 1.5) {
    theoreticalRejection *= 0.6;
  } else if (spacingRatio < 0.8 || spacingRatio > 1.2) {
    theoreticalRejection *= 0.8;
  }

  const effectivePattern: EffectivePattern = theoreticalRejection > 10 ? 'hypercardioid' : 'cardioid';

  return {
    delays,
    theoreticalRejection: Math.round(theoreticalRejection),
    effectivePattern,
    notes
  };
};

// ============================================================================
// CARDIOID SUBWOOFER ARRAY (CSA) CALCULATIONS
// ============================================================================

/**
 * Calcula la configuración para Cardioid Subwoofer Array (CSA)
 *
 * CSA clásico: Subwoofers frontales + traseros invertidos y con delay.
 * El sub trasero llega al frente en fase opuesta, cancelando el sonido
 * hacia el escenario mientras suma hacia la audiencia.
 *
 * Configuración típica (vista lateral):
 *
 *    ESCENARIO
 *       ↑
 *    [REAR] (invertido, con delay)
 *      |
 *    spacing
 *      |
 *    [FRONT] (normal, 0ms)
 *       ↓
 *    AUDIENCIA
 *
 * @param frontCount - Número de subs frontales
 * @param rearCount - Número de subs traseros
 * @param spacing - Distancia front-rear (metros)
 * @param targetFrequency - Frecuencia objetivo (Hz)
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateCSAConfiguration = (
  frontCount: number,
  rearCount: number,
  spacing: number,
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): {
  frontDelays: number[];
  frontPolarities: ('normal' | 'inverted')[];
  frontGains: number[];
  rearDelays: number[];
  rearPolarities: ('normal' | 'inverted')[];
  rearGains: number[];
  theoreticalRejection: number;
  effectivePattern: EffectivePattern;
  notes: string[];
} => {
  const wavelength = speedOfSound / targetFrequency;
  const notes: string[] = [];

  // Spacing óptimo para CSA: entre λ/5 y λ/3
  const minOptimalSpacing = wavelength / 5;
  const maxOptimalSpacing = wavelength / 3;

  if (spacing < minOptimalSpacing) {
    notes.push(`Spacing muy pequeño para CSA efectivo. Mínimo recomendado: ${minOptimalSpacing.toFixed(2)}m`);
  } else if (spacing > maxOptimalSpacing) {
    notes.push(`Spacing excesivo para CSA. Máximo recomendado: ${maxOptimalSpacing.toFixed(2)}m`);
  }

  // Delay para rear subs
  // El rear debe llegar al punto frontal en contrafase
  // Delay = tiempo de propagación del spacing
  const propagationDelay = (spacing / speedOfSound) * 1000; // ms

  // Front: sin delay, polaridad normal
  const frontDelays = new Array(frontCount).fill(0);
  const frontPolarities: ('normal' | 'inverted')[] = new Array(frontCount).fill('normal');
  const frontGains = new Array(frontCount).fill(0);

  // Rear: con delay, polaridad invertida
  const rearDelays = new Array(rearCount).fill(propagationDelay);
  const rearPolarities: ('normal' | 'inverted')[] = new Array(rearCount).fill('inverted');

  // Ganancia del rear típicamente 0dB a -3dB respecto al front
  // para optimizar el patrón
  const rearGains = new Array(rearCount).fill(-2);

  // Calcular rechazo teórico
  const spacingRatio = spacing / (wavelength / 4);
  let theoreticalRejection: number;

  if (spacingRatio >= 0.8 && spacingRatio <= 1.3) {
    // Spacing óptimo
    theoreticalRejection = 12 + Math.min(frontCount, rearCount) * 2;
  } else if (spacingRatio >= 0.5 && spacingRatio <= 2.0) {
    // Spacing aceptable
    theoreticalRejection = 8 + Math.min(frontCount, rearCount);
  } else {
    // Spacing sub-óptimo
    theoreticalRejection = 4;
    notes.push('Spacing fuera de rango óptimo. Considerar ajustar configuración.');
  }

  // Penalizar si hay desbalance front/rear
  if (Math.abs(frontCount - rearCount) > 1) {
    theoreticalRejection *= 0.8;
    notes.push('Desbalance front/rear reduce efectividad del patrón cardioid.');
  }

  const effectivePattern: EffectivePattern = theoreticalRejection > 10 ? 'cardioid' : 'omni';

  return {
    frontDelays,
    frontPolarities,
    frontGains,
    rearDelays,
    rearPolarities,
    rearGains,
    theoreticalRejection: Math.round(theoreticalRejection),
    effectivePattern,
    notes
  };
};

// ============================================================================
// GRADIENT CARDIOID CALCULATIONS
// ============================================================================

/**
 * Calcula configuración de Gradient Cardioid
 *
 * Método más sofisticado que combina técnicas de gradient pressure
 * para mejor control del patrón a través del rango de frecuencias.
 *
 * @param frontPositions - Posiciones de subs frontales
 * @param rearPositions - Posiciones de subs traseros
 * @param targetFrequency - Frecuencia objetivo
 * @param speedOfSound - Velocidad del sonido
 */
export const calculateGradientCardioid = (
  frontPositions: Position3D[],
  rearPositions: Position3D[],
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): {
  frontConfig: { delay: number; gain: number; polarity: 'normal' | 'inverted' }[];
  rearConfig: { delay: number; gain: number; polarity: 'normal' | 'inverted' }[];
  theoreticalRejection: number;
  effectivePattern: EffectivePattern;
  optimizationScore: number;
  notes: string[];
} => {
  const notes: string[] = [];

  // Calcular centro geométrico de cada grupo
  const frontCenter = {
    x: frontPositions.reduce((s, p) => s + p.x, 0) / frontPositions.length,
    y: frontPositions.reduce((s, p) => s + p.y, 0) / frontPositions.length,
    z: frontPositions.reduce((s, p) => s + p.z, 0) / frontPositions.length
  };

  const rearCenter = {
    x: rearPositions.reduce((s, p) => s + p.x, 0) / rearPositions.length,
    y: rearPositions.reduce((s, p) => s + p.y, 0) / rearPositions.length,
    z: rearPositions.reduce((s, p) => s + p.z, 0) / rearPositions.length
  };

  // Calcular spacing efectivo
  const spacing = Math.sqrt(
    Math.pow(frontCenter.x - rearCenter.x, 2) +
    Math.pow(frontCenter.y - rearCenter.y, 2) +
    Math.pow(frontCenter.z - rearCenter.z, 2)
  );

  const wavelength = speedOfSound / targetFrequency;
  const propagationDelay = (spacing / speedOfSound) * 1000;

  // Configuración front: delays basados en posición relativa
  const frontConfig = frontPositions.map(pos => {
    // Pequeños ajustes de delay basados en distancia al centro
    const distFromCenter = Math.sqrt(
      Math.pow(pos.x - frontCenter.x, 2) +
      Math.pow(pos.y - frontCenter.y, 2)
    );
    const microDelay = (distFromCenter / speedOfSound) * 1000 * 0.1; // 10% del tiempo de propagación

    return {
      delay: microDelay,
      gain: 0,
      polarity: 'normal' as const
    };
  });

  // Configuración rear: delay base + ajustes, ganancia reducida, polaridad invertida
  const rearConfig = rearPositions.map(pos => {
    const distFromCenter = Math.sqrt(
      Math.pow(pos.x - rearCenter.x, 2) +
      Math.pow(pos.y - rearCenter.y, 2)
    );
    const microDelay = (distFromCenter / speedOfSound) * 1000 * 0.1;

    return {
      delay: propagationDelay + microDelay,
      gain: -3, // Típicamente rear -3dB para optimizar patrón
      polarity: 'inverted' as const
    };
  });

  // Evaluar calidad de la configuración
  const spacingRatio = spacing / (wavelength / 4);
  let optimizationScore = 0.5;

  if (spacingRatio >= 0.8 && spacingRatio <= 1.3) {
    optimizationScore = 0.9;
  } else if (spacingRatio >= 0.5 && spacingRatio <= 2.0) {
    optimizationScore = 0.7;
  }

  // Bonus por número de elementos
  if (frontPositions.length >= 2 && rearPositions.length >= 2) {
    optimizationScore = Math.min(1.0, optimizationScore + 0.1);
  }

  const theoreticalRejection = Math.round(15 * optimizationScore);
  const effectivePattern: EffectivePattern = theoreticalRejection > 12 ? 'cardioid' : 'omni';

  if (optimizationScore < 0.7) {
    notes.push('Configuración sub-óptima. Considerar ajustar spacing o posiciones.');
  }

  return {
    frontConfig,
    rearConfig,
    theoreticalRejection,
    effectivePattern,
    optimizationScore,
    notes
  };
};

// ============================================================================
// ARC ARRAY CALCULATIONS
// ============================================================================

/**
 * Calcula configuración para array en arco
 *
 * Los arcos proporcionan cobertura más uniforme en el plano horizontal
 * a costa de algo de directividad.
 *
 * @param count - Número de subwoofers
 * @param arcAngle - Ángulo total del arco (grados)
 * @param radius - Radio del arco (metros desde el centro)
 */
export const calculateArcConfiguration = (
  count: number,
  arcAngle: number,
  radius: number
): {
  positions: Position3D[];
  orientations: number[];
  delays: number[];
  notes: string[];
} => {
  const notes: string[] = [];
  const positions: Position3D[] = [];
  const orientations: number[] = [];
  const delays: number[] = [];

  // Ángulo entre elementos
  const angleStep = arcAngle / (count - 1);
  const startAngle = -arcAngle / 2;

  for (let i = 0; i < count; i++) {
    const angle = startAngle + i * angleStep;
    const angleRad = (angle * Math.PI) / 180;

    // Posición en el arco
    positions.push({
      x: radius * Math.sin(angleRad),
      y: -radius * Math.cos(angleRad), // Negativo porque Y+ es hacia audiencia
      z: 0
    });

    // Orientación: apuntando hacia el centro/audiencia
    orientations.push(angle);

    // Delays: típicamente 0 para arcos simétricos
    delays.push(0);
  }

  if (arcAngle > 120) {
    notes.push('Arco muy abierto (>120°). Puede causar cancelaciones laterales.');
  }

  if (count < 3) {
    notes.push('Se recomiendan al menos 3 elementos para un arco efectivo.');
  }

  return {
    positions,
    orientations,
    delays,
    notes
  };
};

// ============================================================================
// CONFIGURATION BUILDER
// ============================================================================

/**
 * Construye una configuración completa de array basada en el modo seleccionado
 *
 * @param elements - Elementos de subwoofer existentes
 * @param mode - Modo de array deseado
 * @param targetFrequency - Frecuencia objetivo
 * @param speedOfSound - Velocidad del sonido
 */
export const buildArrayConfiguration = (
  elements: SubwooferElement[],
  mode: SubArrayMode,
  targetFrequency: number,
  speedOfSound: number = SPEED_OF_SOUND
): SubArrayConfiguration => {
  const notes: string[] = [];

  // Separar elementos front/rear si aplica
  const frontElements = elements.filter(e => e.role === 'front' || e.role === 'single');
  const rearElements = elements.filter(e => e.role === 'rear');

  let delayMatrix: DelayMatrix = {
    elementIds: elements.map(e => e.id),
    delays: elements.map(e => e.delay),
    polarities: elements.map(e => e.polarity),
    gains: elements.map(e => e.gain)
  };

  let theoreticalRearRejection = 0;
  let effectivePattern: EffectivePattern = 'omni';
  let beamwidth6dB = 360;
  let optimizationScore = 0.5;

  const wavelength = speedOfSound / targetFrequency;

  switch (mode) {
    case 'endfire': {
      // Calcular spacing promedio entre elementos
      const positions = frontElements.map(e => e.position);
      let totalSpacing = 0;
      for (let i = 1; i < positions.length; i++) {
        totalSpacing += Math.sqrt(
          Math.pow(positions[i].x - positions[i - 1].x, 2) +
          Math.pow(positions[i].y - positions[i - 1].y, 2)
        );
      }
      const avgSpacing = positions.length > 1 ? totalSpacing / (positions.length - 1) : 1;

      const endFireResult = calculateEndFireDelays(frontElements.length, avgSpacing, targetFrequency, speedOfSound);

      delayMatrix = {
        elementIds: frontElements.map(e => e.id),
        delays: endFireResult.delays,
        polarities: frontElements.map(() => 'normal'),
        gains: frontElements.map(() => 0)
      };

      theoreticalRearRejection = endFireResult.theoreticalRejection;
      effectivePattern = endFireResult.effectivePattern;
      beamwidth6dB = 90;
      optimizationScore = theoreticalRearRejection / 20;
      notes.push(...endFireResult.notes);
      break;
    }

    case 'cardioid-front-back': {
      // Calcular spacing front-rear
      const frontCenter = {
        x: frontElements.reduce((s, e) => s + e.position.x, 0) / frontElements.length,
        y: frontElements.reduce((s, e) => s + e.position.y, 0) / frontElements.length
      };
      const rearCenter = rearElements.length > 0
        ? {
            x: rearElements.reduce((s, e) => s + e.position.x, 0) / rearElements.length,
            y: rearElements.reduce((s, e) => s + e.position.y, 0) / rearElements.length
          }
        : frontCenter;

      const spacing = Math.sqrt(
        Math.pow(frontCenter.x - rearCenter.x, 2) +
        Math.pow(frontCenter.y - rearCenter.y, 2)
      );

      const csaResult = calculateCSAConfiguration(
        frontElements.length,
        rearElements.length,
        spacing || 1,
        targetFrequency,
        speedOfSound
      );

      const allIds = [...frontElements.map(e => e.id), ...rearElements.map(e => e.id)];
      const allDelays = [...csaResult.frontDelays, ...csaResult.rearDelays];
      const allPolarities = [...csaResult.frontPolarities, ...csaResult.rearPolarities];
      const allGains = [...csaResult.frontGains, ...csaResult.rearGains];

      delayMatrix = {
        elementIds: allIds,
        delays: allDelays,
        polarities: allPolarities,
        gains: allGains
      };

      theoreticalRearRejection = csaResult.theoreticalRejection;
      effectivePattern = csaResult.effectivePattern;
      beamwidth6dB = 120;
      optimizationScore = theoreticalRearRejection / 15;
      notes.push(...csaResult.notes);
      break;
    }

    case 'cardioid-gradient': {
      const gradientResult = calculateGradientCardioid(
        frontElements.map(e => e.position),
        rearElements.map(e => e.position),
        targetFrequency,
        speedOfSound
      );

      const allIds = [...frontElements.map(e => e.id), ...rearElements.map(e => e.id)];
      const allDelays = [
        ...gradientResult.frontConfig.map(c => c.delay),
        ...gradientResult.rearConfig.map(c => c.delay)
      ];
      const allPolarities = [
        ...gradientResult.frontConfig.map(c => c.polarity),
        ...gradientResult.rearConfig.map(c => c.polarity)
      ];
      const allGains = [
        ...gradientResult.frontConfig.map(c => c.gain),
        ...gradientResult.rearConfig.map(c => c.gain)
      ];

      delayMatrix = {
        elementIds: allIds,
        delays: allDelays,
        polarities: allPolarities,
        gains: allGains
      };

      theoreticalRearRejection = gradientResult.theoreticalRejection;
      effectivePattern = gradientResult.effectivePattern;
      beamwidth6dB = 110;
      optimizationScore = gradientResult.optimizationScore;
      notes.push(...gradientResult.notes);
      break;
    }

    case 'omnidirectional':
    case 'left-right-mono':
    default:
      // Sin procesamiento especial
      effectivePattern = 'omni';
      beamwidth6dB = 360;
      theoreticalRearRejection = 0;
      optimizationScore = 1.0;
      break;
  }

  // Calcular rangos de frecuencia efectivos del patrón
  const patternMinFrequency = Math.max(20, speedOfSound / (wavelength * 8));
  const patternMaxFrequency = Math.min(200, speedOfSound / (wavelength / 2));

  return {
    mode,
    elements,
    targetFrequency,
    frontElements,
    rearElements,
    delayMatrix,
    theoreticalRearRejection,
    effectivePattern,
    beamwidth6dB,
    patternMinFrequency,
    patternMaxFrequency,
    optimizationScore: Math.min(1, optimizationScore),
    configurationNotes: notes
  };
};
