/**
 * C2: Sistema de Resolución Adaptativa
 *
 * Ajusta dinámicamente la resolución del grid basándose en:
 * - Tamaño del venue
 * - Capacidad del dispositivo
 * - Nivel de zoom
 * - Tiempo de cálculo objetivo
 */

import { BeamformingGrid } from '../../types';

interface AdaptiveConfig {
  targetComputeTimeMs: number; // Tiempo objetivo de cálculo
  minResolution: number;       // Resolución mínima
  maxResolution: number;       // Resolución máxima
  zoomLevel: number;           // Nivel de zoom (1 = normal, 2 = 2x, etc.)
}

const DEFAULT_CONFIG: AdaptiveConfig = {
  targetComputeTimeMs: 500,  // Medio segundo objetivo
  minResolution: 20,
  maxResolution: 150,
  zoomLevel: 1
};

// Historial de tiempos de cálculo para ajuste adaptativo
let computeTimeHistory: number[] = [];
const MAX_HISTORY = 10;

/**
 * Registra el tiempo de cálculo para ajuste adaptativo
 */
export const recordComputeTime = (timeMs: number): void => {
  computeTimeHistory.push(timeMs);
  if (computeTimeHistory.length > MAX_HISTORY) {
    computeTimeHistory.shift();
  }
};

/**
 * Calcula el tiempo promedio de cálculo
 */
const getAverageComputeTime = (): number => {
  if (computeTimeHistory.length === 0) return 0;
  return computeTimeHistory.reduce((a, b) => a + b, 0) / computeTimeHistory.length;
};

/**
 * Estima la resolución óptima basada en el venue y dispositivo
 */
export const estimateOptimalResolution = (
  venueWidth: number,
  venueDepth: number,
  config: Partial<AdaptiveConfig> = {}
): { xResolution: number; yResolution: number } => {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  // Área del venue
  const venueArea = venueWidth * venueDepth;

  // Resolución base según área (más grande = menos resolución por m²)
  let baseResolution: number;
  if (venueArea < 500) {
    baseResolution = 100; // Venue pequeño: alta resolución
  } else if (venueArea < 2000) {
    baseResolution = 80;  // Venue mediano
  } else if (venueArea < 5000) {
    baseResolution = 60;  // Venue grande
  } else {
    baseResolution = 40;  // Venue muy grande
  }

  // Ajuste por historial de tiempo de cálculo
  const avgTime = getAverageComputeTime();
  if (avgTime > 0) {
    const timeRatio = cfg.targetComputeTimeMs / avgTime;
    // Ajustar resolución inversamente proporcional al cuadrado del tiempo
    // (tiempo ∝ resolución²)
    const adjustmentFactor = Math.sqrt(timeRatio);
    baseResolution = Math.round(baseResolution * adjustmentFactor);
  }

  // Ajuste por zoom
  baseResolution = Math.round(baseResolution * cfg.zoomLevel);

  // Aplicar límites
  const resolution = Math.max(cfg.minResolution, Math.min(cfg.maxResolution, baseResolution));

  // Mantener aspect ratio similar al venue
  const aspectRatio = venueWidth / venueDepth;
  let xResolution = resolution;
  let yResolution = Math.round(resolution / aspectRatio);

  // Asegurar mínimos
  xResolution = Math.max(cfg.minResolution, xResolution);
  yResolution = Math.max(cfg.minResolution, yResolution);

  return { xResolution, yResolution };
};

/**
 * Genera un grid adaptativo basado en el venue
 */
export const generateAdaptiveGrid = (
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  config: Partial<AdaptiveConfig> = {}
): BeamformingGrid => {
  const venueWidth = xMax - xMin;
  const venueDepth = zMax - zMin;

  const { xResolution, yResolution } = estimateOptimalResolution(
    venueWidth,
    venueDepth,
    config
  );

  return {
    xMin,
    xMax,
    yMin: 0,    // Y fijo (altura de audiencia)
    yMax: 3,    // Hasta 3m de altura para cálculos
    zMin,
    zMax,
    xResolution,
    yResolution,
    zResolution: 1  // 2D horizontal
  };
};

/**
 * Calcula la resolución recomendada según el preset
 */
export const getResolutionPreset = (
  preset: 'low' | 'medium' | 'high' | 'ultra'
): { xResolution: number; yResolution: number } => {
  switch (preset) {
    case 'low':
      return { xResolution: 30, yResolution: 30 };
    case 'medium':
      return { xResolution: 60, yResolution: 60 };
    case 'high':
      return { xResolution: 100, yResolution: 100 };
    case 'ultra':
      return { xResolution: 150, yResolution: 150 };
    default:
      return { xResolution: 60, yResolution: 60 };
  }
};

/**
 * Detecta la capacidad del dispositivo
 */
export const detectDeviceCapability = (): 'low' | 'medium' | 'high' => {
  // Usar navigator.hardwareConcurrency como indicador
  const cores = navigator.hardwareConcurrency || 4;

  // Verificar memoria disponible si está disponible
  const memory = (navigator as any).deviceMemory || 4;

  if (cores >= 8 && memory >= 8) {
    return 'high';
  } else if (cores >= 4 && memory >= 4) {
    return 'medium';
  } else {
    return 'low';
  }
};

/**
 * Obtiene la resolución recomendada para el dispositivo actual
 */
export const getRecommendedResolution = (
  venueWidth: number,
  venueDepth: number
): { xResolution: number; yResolution: number; preset: string } => {
  const capability = detectDeviceCapability();

  const presetMap = {
    'low': 'low' as const,
    'medium': 'medium' as const,
    'high': 'high' as const
  };

  const basePreset = getResolutionPreset(presetMap[capability]);

  // Ajustar por tamaño del venue
  const venueArea = venueWidth * venueDepth;
  let adjustedResolution = { ...basePreset };

  if (venueArea > 5000) {
    // Venue muy grande: reducir resolución
    adjustedResolution.xResolution = Math.round(adjustedResolution.xResolution * 0.7);
    adjustedResolution.yResolution = Math.round(adjustedResolution.yResolution * 0.7);
  } else if (venueArea < 500) {
    // Venue pequeño: aumentar resolución
    adjustedResolution.xResolution = Math.round(adjustedResolution.xResolution * 1.3);
    adjustedResolution.yResolution = Math.round(adjustedResolution.yResolution * 1.3);
  }

  return {
    ...adjustedResolution,
    preset: `${capability} (auto)`
  };
};
