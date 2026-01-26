/**
 * ZONE COMPARISON AND RANKING
 *
 * Compara zonas entre sí y genera rankings basados en métricas de calidad.
 * También incluye presets de zonas para diferentes tipos de venues.
 */

import {
  ZoneDefinition,
  ZoneAnalysisResult,
  ZoneComparison,
  ZoneRanking,
  ZonePreset,
  ZonePriority
} from './types';

// ============================================================================
// ZONE COMPARISON
// ============================================================================

/**
 * Compara dos zonas
 */
export const compareZones = (
  resultA: ZoneAnalysisResult,
  resultB: ZoneAnalysisResult
): ZoneComparison => {
  const splDifference = resultA.splStats.avg - resultB.splStats.avg;
  const coverageDifference = resultA.coverage.coverage6dB - resultB.coverage.coverage6dB;
  const scoreDifference = resultA.overallScore - resultB.overallScore;

  const betterZone = scoreDifference >= 0 ? resultA.zoneId : resultB.zoneId;

  // Generar resumen
  let comparisonSummary = '';

  if (Math.abs(scoreDifference) < 5) {
    comparisonSummary = `${resultA.zoneName} y ${resultB.zoneName} tienen rendimiento similar`;
  } else if (scoreDifference > 0) {
    comparisonSummary = `${resultA.zoneName} tiene mejor rendimiento (+${scoreDifference.toFixed(0)} puntos)`;
  } else {
    comparisonSummary = `${resultB.zoneName} tiene mejor rendimiento (+${Math.abs(scoreDifference).toFixed(0)} puntos)`;
  }

  if (Math.abs(splDifference) >= 3) {
    comparisonSummary += `. Diferencia de SPL: ${splDifference > 0 ? '+' : ''}${splDifference.toFixed(1)}dB`;
  }

  return {
    zoneAId: resultA.zoneId,
    zoneBId: resultB.zoneId,
    splDifference,
    coverageDifference,
    scoreDifference,
    betterZone,
    comparisonSummary
  };
};

/**
 * Genera todas las comparaciones entre zonas
 */
export const generateAllComparisons = (results: ZoneAnalysisResult[]): ZoneComparison[] => {
  const comparisons: ZoneComparison[] = [];

  for (let i = 0; i < results.length; i++) {
    for (let j = i + 1; j < results.length; j++) {
      comparisons.push(compareZones(results[i], results[j]));
    }
  }

  return comparisons;
};

// ============================================================================
// ZONE RANKING
// ============================================================================

/**
 * Genera ranking de zonas por score
 */
export const generateZoneRanking = (results: ZoneAnalysisResult[]): ZoneRanking[] => {
  // Ordenar por score descendente
  const sorted = [...results].sort((a, b) => b.overallScore - a.overallScore);

  return sorted.map((result, index) => ({
    zoneId: result.zoneId,
    zoneName: result.zoneName,
    rank: index + 1,
    score: result.overallScore
  }));
};

/**
 * Genera ranking ponderado por prioridad
 */
export const generateWeightedRanking = (
  results: ZoneAnalysisResult[],
  zones: ZoneDefinition[]
): ZoneRanking[] => {
  // Crear mapa de pesos por prioridad
  const priorityWeights: Record<ZonePriority, number> = {
    'critical': 1.5,
    'high': 1.2,
    'medium': 1.0,
    'low': 0.8,
    'reference-only': 0.5
  };

  // Calcular score ponderado
  const weightedResults = results.map(result => {
    const zone = zones.find(z => z.id === result.zoneId);
    const weight = zone ? priorityWeights[zone.priority] : 1.0;
    return {
      ...result,
      weightedScore: result.overallScore * weight
    };
  });

  // Ordenar por score ponderado
  const sorted = [...weightedResults].sort((a, b) => b.weightedScore - a.weightedScore);

  return sorted.map((result, index) => ({
    zoneId: result.zoneId,
    zoneName: result.zoneName,
    rank: index + 1,
    score: result.weightedScore
  }));
};

/**
 * Identifica la mejor y peor zona
 */
export const identifyExtremeZones = (
  results: ZoneAnalysisResult[]
): { best: ZoneAnalysisResult; worst: ZoneAnalysisResult } => {
  if (results.length === 0) {
    throw new Error('No hay resultados de zonas para analizar');
  }

  let best = results[0];
  let worst = results[0];

  for (const result of results) {
    if (result.overallScore > best.overallScore) {
      best = result;
    }
    if (result.overallScore < worst.overallScore) {
      worst = result;
    }
  }

  return { best, worst };
};

// ============================================================================
// ZONE PRESETS
// ============================================================================

/**
 * Preset para club/discoteca
 */
export const CLUB_PRESET: ZonePreset = {
  name: 'Club / Discoteca',
  description: 'Configuración típica para club con pista de baile central',
  venueType: 'club',
  zones: [
    {
      name: 'Pista de Baile',
      category: 'front',
      shape: {
        type: 'rectangle',
        origin: { x: -8, y: 5 },
        width: 16,
        depth: 12
      },
      color: '#FF6B6B',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.7,
      splTargets: { minimum: 100, target: 110, maximum: 120 },
      enabled: true
    },
    {
      name: 'Zona Bar',
      category: 'side-left',
      shape: {
        type: 'rectangle',
        origin: { x: -15, y: 5 },
        width: 6,
        depth: 15
      },
      color: '#4ECDC4',
      priority: 'low',
      weight: 0.5,
      listenerHeight: 1.6,
      splTargets: { minimum: 85, target: 95, maximum: 105 },
      enabled: true
    },
    {
      name: 'Cabina DJ',
      category: 'mix-position',
      shape: {
        type: 'circle',
        center: { x: 0, y: 2 },
        radius: 2
      },
      color: '#FFE66D',
      priority: 'high',
      weight: 0.9,
      listenerHeight: 1.2,
      splTargets: { minimum: 95, target: 105, maximum: 115 },
      requirements: { minCoherence: 0.8, maxVariance: 3 },
      enabled: true
    },
    {
      name: 'VIP',
      category: 'vip',
      shape: {
        type: 'rectangle',
        origin: { x: 10, y: 8 },
        width: 5,
        depth: 8
      },
      color: '#9B59B6',
      priority: 'high',
      weight: 0.8,
      listenerHeight: 1.2,
      splTargets: { minimum: 90, target: 100, maximum: 110 },
      enabled: true
    }
  ]
};

/**
 * Preset para teatro
 */
export const THEATER_PRESET: ZonePreset = {
  name: 'Teatro',
  description: 'Configuración para teatro con patio de butacas y balcón',
  venueType: 'theater',
  zones: [
    {
      name: 'Platea Frontal',
      category: 'front',
      shape: {
        type: 'rectangle',
        origin: { x: -12, y: 5 },
        width: 24,
        depth: 8
      },
      color: '#FF6B6B',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.2,
      splTargets: { minimum: 90, target: 98, maximum: 105 },
      requirements: { maxVariance: 4 },
      enabled: true
    },
    {
      name: 'Platea Media',
      category: 'middle',
      shape: {
        type: 'rectangle',
        origin: { x: -14, y: 13 },
        width: 28,
        depth: 10
      },
      color: '#4ECDC4',
      priority: 'high',
      weight: 0.9,
      listenerHeight: 1.2,
      splTargets: { minimum: 88, target: 96, maximum: 103 },
      enabled: true
    },
    {
      name: 'Platea Trasera',
      category: 'rear',
      shape: {
        type: 'rectangle',
        origin: { x: -14, y: 23 },
        width: 28,
        depth: 8
      },
      color: '#45B7D1',
      priority: 'medium',
      weight: 0.7,
      listenerHeight: 1.2,
      splTargets: { minimum: 85, target: 94, maximum: 100 },
      enabled: true
    },
    {
      name: 'Balcón',
      category: 'balcony',
      shape: {
        type: 'rectangle',
        origin: { x: -12, y: 20 },
        width: 24,
        depth: 10
      },
      color: '#96CEB4',
      priority: 'medium',
      weight: 0.7,
      listenerHeight: 5.0,
      splTargets: { minimum: 85, target: 94, maximum: 100 },
      enabled: true
    },
    {
      name: 'FOH',
      category: 'mix-position',
      shape: {
        type: 'circle',
        center: { x: 0, y: 20 },
        radius: 1.5
      },
      color: '#FFE66D',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.2,
      splTargets: { minimum: 90, target: 96, maximum: 102 },
      requirements: { minCoherence: 0.85, maxVariance: 2 },
      enabled: true
    }
  ]
};

/**
 * Preset para arena/estadio
 */
export const ARENA_PRESET: ZonePreset = {
  name: 'Arena / Estadio',
  description: 'Configuración para arena con pista, gradas y delay towers',
  venueType: 'arena',
  zones: [
    {
      name: 'Pista Central',
      category: 'front',
      shape: {
        type: 'ellipse',
        center: { x: 0, y: 30 },
        radiusX: 25,
        radiusY: 20
      },
      color: '#FF6B6B',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.7,
      splTargets: { minimum: 100, target: 108, maximum: 115 },
      enabled: true
    },
    {
      name: 'Gradas Bajas',
      category: 'middle',
      shape: {
        type: 'rectangle',
        origin: { x: -40, y: 10 },
        width: 80,
        depth: 15
      },
      color: '#4ECDC4',
      priority: 'high',
      weight: 0.9,
      listenerHeight: 4.0,
      splTargets: { minimum: 95, target: 103, maximum: 110 },
      enabled: true
    },
    {
      name: 'Gradas Altas',
      category: 'rear',
      shape: {
        type: 'rectangle',
        origin: { x: -45, y: 50 },
        width: 90,
        depth: 20
      },
      color: '#45B7D1',
      priority: 'medium',
      weight: 0.7,
      listenerHeight: 12.0,
      splTargets: { minimum: 90, target: 98, maximum: 105 },
      enabled: true
    },
    {
      name: 'Zona Delay 1',
      category: 'delay-zone',
      shape: {
        type: 'rectangle',
        origin: { x: -30, y: 55 },
        width: 60,
        depth: 15
      },
      color: '#F39C12',
      priority: 'high',
      weight: 0.8,
      listenerHeight: 8.0,
      splTargets: { minimum: 92, target: 100, maximum: 108 },
      requirements: { precedenceSource: 'main-pa' },
      enabled: true
    },
    {
      name: 'FOH',
      category: 'mix-position',
      shape: {
        type: 'rectangle',
        origin: { x: -3, y: 45 },
        width: 6,
        depth: 4
      },
      color: '#FFE66D',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.2,
      splTargets: { minimum: 95, target: 102, maximum: 108 },
      requirements: { minCoherence: 0.8, maxVariance: 3 },
      enabled: true
    }
  ]
};

/**
 * Preset para festival outdoor
 */
export const FESTIVAL_PRESET: ZonePreset = {
  name: 'Festival Outdoor',
  description: 'Configuración para festival al aire libre con delays',
  venueType: 'festival',
  zones: [
    {
      name: 'Golden Circle',
      category: 'vip',
      shape: {
        type: 'rectangle',
        origin: { x: -15, y: 5 },
        width: 30,
        depth: 15
      },
      color: '#FFD700',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.7,
      splTargets: { minimum: 102, target: 110, maximum: 118 },
      enabled: true
    },
    {
      name: 'Zona Frontal',
      category: 'front',
      shape: {
        type: 'rectangle',
        origin: { x: -25, y: 20 },
        width: 50,
        depth: 20
      },
      color: '#FF6B6B',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.7,
      splTargets: { minimum: 100, target: 108, maximum: 115 },
      enabled: true
    },
    {
      name: 'Zona Media',
      category: 'middle',
      shape: {
        type: 'rectangle',
        origin: { x: -35, y: 40 },
        width: 70,
        depth: 25
      },
      color: '#4ECDC4',
      priority: 'high',
      weight: 0.9,
      listenerHeight: 1.7,
      splTargets: { minimum: 95, target: 105, maximum: 112 },
      enabled: true
    },
    {
      name: 'Zona Delay 1',
      category: 'delay-zone',
      shape: {
        type: 'rectangle',
        origin: { x: -40, y: 65 },
        width: 80,
        depth: 30
      },
      color: '#F39C12',
      priority: 'high',
      weight: 0.85,
      listenerHeight: 1.7,
      splTargets: { minimum: 93, target: 103, maximum: 110 },
      requirements: { precedenceSource: 'main-pa' },
      enabled: true
    },
    {
      name: 'Zona Delay 2',
      category: 'delay-zone',
      shape: {
        type: 'rectangle',
        origin: { x: -45, y: 95 },
        width: 90,
        depth: 35
      },
      color: '#E67E22',
      priority: 'medium',
      weight: 0.7,
      listenerHeight: 1.7,
      splTargets: { minimum: 90, target: 100, maximum: 108 },
      enabled: true
    },
    {
      name: 'FOH',
      category: 'mix-position',
      shape: {
        type: 'rectangle',
        origin: { x: -4, y: 55 },
        width: 8,
        depth: 5
      },
      color: '#FFE66D',
      priority: 'critical',
      weight: 1.0,
      listenerHeight: 1.2,
      splTargets: { minimum: 95, target: 103, maximum: 110 },
      requirements: { minCoherence: 0.75, maxVariance: 4 },
      enabled: true
    }
  ]
};

/**
 * Todos los presets disponibles
 */
export const ZONE_PRESETS: Record<string, ZonePreset> = {
  club: CLUB_PRESET,
  theater: THEATER_PRESET,
  arena: ARENA_PRESET,
  festival: FESTIVAL_PRESET
};

/**
 * Genera IDs únicos para zonas de un preset
 */
export const instantiatePreset = (preset: ZonePreset): ZoneDefinition[] => {
  return preset.zones.map((zone, index) => ({
    ...zone,
    id: `${preset.venueType}-zone-${index + 1}`
  }));
};

/**
 * Crea una zona personalizada con valores por defecto
 */
export const createCustomZone = (
  id: string,
  name: string,
  shape: ZoneDefinition['shape'],
  options: Partial<Omit<ZoneDefinition, 'id' | 'name' | 'shape'>> = {}
): ZoneDefinition => {
  return {
    id,
    name,
    shape,
    category: options.category || 'custom',
    color: options.color || '#888888',
    priority: options.priority || 'medium',
    weight: options.weight ?? 1.0,
    listenerHeight: options.listenerHeight ?? 1.2,
    splTargets: options.splTargets,
    requirements: options.requirements,
    notes: options.notes,
    enabled: options.enabled ?? true
  };
};
