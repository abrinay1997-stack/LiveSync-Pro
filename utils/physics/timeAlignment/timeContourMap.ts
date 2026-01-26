/**
 * TIME CONTOUR MAP CALCULATOR
 *
 * Genera mapas de contornos de tiempo que muestran:
 * - Tiempos de llegada en cada punto del espacio
 * - Zonas de precedencia (qué fuente "gana" en cada zona)
 * - Líneas de isocrona (igual tiempo de llegada)
 * - Zonas de conflicto temporal
 */

import {
  Position2D,
  Position3D,
  SoundSource,
  TimeContourPoint,
  TimeContourMap,
  IsochroneLine
} from './types';
import {
  calculateArrivalTime,
  calculateArrivalTimeMap
} from './arrivalTimeCalculator';

// ============================================================================
// GRID GENERATION
// ============================================================================

/**
 * Genera un grid para el mapa de contornos
 */
export const generateTimeContourGrid = (
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  resolution: number = 2
): {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  resolution: number;
  xPoints: number;
  yPoints: number;
} => {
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

// ============================================================================
// CONTOUR MAP CALCULATION
// ============================================================================

/**
 * Calcula el mapa completo de contornos de tiempo
 *
 * @param sources - Todas las fuentes de sonido
 * @param xMin - Límite X mínimo (metros)
 * @param xMax - Límite X máximo (metros)
 * @param yMin - Límite Y mínimo (metros)
 * @param yMax - Límite Y máximo (metros)
 * @param listenerHeight - Altura del oyente (metros)
 * @param resolution - Resolución del grid (metros)
 * @param speedOfSound - Velocidad del sonido (m/s)
 */
export const calculateTimeContourMap = (
  sources: SoundSource[],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  listenerHeight: number = 1.2,
  resolution: number = 2,
  speedOfSound: number = 343
): TimeContourMap => {
  // Generar grid
  const grid = generateTimeContourGrid(xMin, xMax, yMin, yMax, resolution);

  // Filtrar fuentes habilitadas
  const enabledSources = sources.filter(s => s.enabled);

  // Encontrar PA principal para referencia
  const mainPA = enabledSources.find(s => s.type === 'main-pa');

  // Calcular datos para cada punto
  const data: TimeContourPoint[][] = [];

  // Tracking para estadísticas
  let maxSpread = 0;
  let totalSpread = 0;
  let pointCount = 0;
  let conflictZones = 0;

  // Tracking para zonas de precedencia
  const precedenceZonePoints: Map<string, Position2D[]> = new Map();

  for (let yi = 0; yi < grid.yPoints; yi++) {
    const row: TimeContourPoint[] = [];
    const y = yMin + yi * resolution;

    for (let xi = 0; xi < grid.xPoints; xi++) {
      const x = xMin + xi * resolution;

      const listenerPoint: Position3D = { x, y, z: listenerHeight };

      // Calcular llegadas de todas las fuentes
      const arrivalMap = calculateArrivalTimeMap(enabledSources, listenerPoint, speedOfSound);

      // Tiempo del PA
      const paArrival = mainPA
        ? calculateArrivalTime(mainPA, listenerPoint, speedOfSound)
        : null;

      const paArrivalTime = paArrival?.totalArrivalTime ?? arrivalMap.firstArrival.totalArrivalTime;

      // Diferencia con PA
      const differenceFromPA = arrivalMap.firstArrival.totalArrivalTime - paArrivalTime;

      const point: TimeContourPoint = {
        x,
        y,
        firstArrivalTime: arrivalMap.firstArrival.totalArrivalTime,
        firstSourceId: arrivalMap.firstArrival.sourceId,
        paArrivalTime,
        differenceFromPA,
        dominantSourceId: arrivalMap.dominantSource.sourceId
      };

      row.push(point);

      // Actualizar estadísticas
      const spread = arrivalMap.temporalSpread;
      maxSpread = Math.max(maxSpread, spread);
      totalSpread += spread;
      pointCount++;

      // Detectar conflictos (spread > 30ms)
      if (spread > 30) {
        conflictZones++;
      }

      // Tracking de zonas de precedencia
      const firstSourceId = arrivalMap.firstArrival.sourceId;
      if (firstSourceId) {
        if (!precedenceZonePoints.has(firstSourceId)) {
          precedenceZonePoints.set(firstSourceId, []);
        }
        precedenceZonePoints.get(firstSourceId)!.push({ x, y });
      }
    }

    data.push(row);
  }

  // Generar líneas de isocrona para el PA
  const paIsochroneLines = mainPA
    ? generateIsochroneLines(mainPA, grid, listenerHeight, speedOfSound, [10, 20, 30, 40, 50, 60, 80, 100])
    : [];

  // Generar líneas de isocrona para delays
  const delayIsochroneLines: IsochroneLine[] = [];
  for (const source of enabledSources) {
    if (source.type === 'delay-tower') {
      const lines = generateIsochroneLines(source, grid, listenerHeight, speedOfSound, [5, 10, 15, 20, 25, 30]);
      delayIsochroneLines.push(...lines);
    }
  }

  // Construir zonas de precedencia
  const precedenceZones = buildPrecedenceZones(precedenceZonePoints, enabledSources, grid);

  return {
    grid,
    data,
    paIsochroneLines,
    delayIsochroneLines,
    precedenceZones,
    stats: {
      maxSpread,
      avgSpread: pointCount > 0 ? totalSpread / pointCount : 0,
      conflictZones: Math.round(conflictZones / Math.max(1, pointCount) * 100)  // Porcentaje
    }
  };
};

// ============================================================================
// ISOCHRONE LINE GENERATION
// ============================================================================

/**
 * Genera líneas de isocrona para una fuente
 * (líneas donde el tiempo de llegada es constante)
 *
 * @param source - Fuente de sonido
 * @param grid - Configuración del grid
 * @param listenerHeight - Altura del oyente
 * @param speedOfSound - Velocidad del sonido
 * @param times - Tiempos para generar isocronas (ms)
 */
export const generateIsochroneLines = (
  source: SoundSource,
  grid: { xMin: number; xMax: number; yMin: number; yMax: number; resolution: number },
  listenerHeight: number,
  speedOfSound: number,
  times: number[]
): IsochroneLine[] => {
  const lines: IsochroneLine[] = [];

  for (const time of times) {
    // Calcular la distancia que corresponde a este tiempo
    const propagationTime = time - source.delay;

    if (propagationTime <= 0) continue;

    const distance = (propagationTime / 1000) * speedOfSound;

    // Generar puntos en un arco (semi-círculo hacia la audiencia)
    const points: Position2D[] = [];
    const sourceX = source.position.x;
    const sourceY = source.position.y;

    // Generar puntos cada 2 grados, solo en el hemisferio frontal
    for (let angle = -90; angle <= 90; angle += 2) {
      const rad = (angle * Math.PI) / 180;
      const x = sourceX + distance * Math.sin(rad);
      const y = sourceY + distance * Math.cos(rad);

      // Solo incluir si está dentro del grid
      if (x >= grid.xMin && x <= grid.xMax && y >= grid.yMin && y <= grid.yMax) {
        points.push({ x, y });
      }
    }

    if (points.length > 2) {
      lines.push({
        time,
        points,
        sourceId: source.id
      });
    }
  }

  return lines;
};

// ============================================================================
// PRECEDENCE ZONES
// ============================================================================

/**
 * Construye las zonas de precedencia (polígonos donde cada fuente llega primero)
 */
const buildPrecedenceZones = (
  precedenceZonePoints: Map<string, Position2D[]>,
  sources: SoundSource[],
  grid: { xMin: number; xMax: number; yMin: number; yMax: number }
): TimeContourMap['precedenceZones'] => {
  const zones: TimeContourMap['precedenceZones'] = [];

  for (const [sourceId, points] of precedenceZonePoints) {
    const source = sources.find(s => s.id === sourceId);
    if (!source || points.length < 3) continue;

    // Calcular el convex hull de los puntos (simplificado)
    const polygon = computeConvexHull(points);

    // Calcular área aproximada
    const area = calculatePolygonArea(polygon);

    zones.push({
      sourceId,
      sourceName: source.name,
      polygon,
      area
    });
  }

  return zones;
};

/**
 * Calcula el convex hull de un conjunto de puntos
 * Algoritmo de Graham scan simplificado
 */
const computeConvexHull = (points: Position2D[]): Position2D[] => {
  if (points.length < 3) return points;

  // Encontrar el punto más bajo (y más a la izquierda)
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i].y < points[start].y ||
      (points[i].y === points[start].y && points[i].x < points[start].x)) {
      start = i;
    }
  }

  // Ordenar puntos por ángulo polar respecto al punto de inicio
  const sorted = [...points];
  const startPoint = sorted[start];
  sorted.splice(start, 1);

  sorted.sort((a, b) => {
    const angleA = Math.atan2(a.y - startPoint.y, a.x - startPoint.x);
    const angleB = Math.atan2(b.y - startPoint.y, b.x - startPoint.x);
    return angleA - angleB;
  });

  // Construir hull
  const hull: Position2D[] = [startPoint];

  for (const point of sorted) {
    while (hull.length > 1 && !isLeftTurn(hull[hull.length - 2], hull[hull.length - 1], point)) {
      hull.pop();
    }
    hull.push(point);
  }

  return hull;
};

/**
 * Determina si tres puntos forman un giro a la izquierda
 */
const isLeftTurn = (a: Position2D, b: Position2D, c: Position2D): boolean => {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
};

/**
 * Calcula el área de un polígono usando la fórmula del cordón
 */
const calculatePolygonArea = (polygon: Position2D[]): number => {
  if (polygon.length < 3) return 0;

  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const j = (i + 1) % polygon.length;
    area += polygon[i].x * polygon[j].y;
    area -= polygon[j].x * polygon[i].y;
  }

  return Math.abs(area) / 2;
};

// ============================================================================
// CONFLICT ZONE DETECTION
// ============================================================================

/**
 * Identifica zonas de conflicto temporal
 * (donde múltiples fuentes llegan con timing problemático)
 *
 * @param contourMap - Mapa de contornos calculado
 * @param conflictThreshold - Umbral de spread temporal (ms)
 */
export const identifyConflictZones = (
  contourMap: TimeContourMap,
  conflictThreshold: number = 30
): {
  location: Position2D;
  spread: number;
  involvedSources: string[];
}[] => {
  const conflicts: {
    location: Position2D;
    spread: number;
    involvedSources: string[];
  }[] = [];

  for (let yi = 0; yi < contourMap.grid.yPoints; yi++) {
    for (let xi = 0; xi < contourMap.grid.xPoints; xi++) {
      const point = contourMap.data[yi][xi];

      // Buscar puntos vecinos para calcular variación local
      const neighbors: TimeContourPoint[] = [];

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = yi + dy;
          const nx = xi + dx;
          if (ny >= 0 && ny < contourMap.grid.yPoints &&
            nx >= 0 && nx < contourMap.grid.xPoints) {
            neighbors.push(contourMap.data[ny][nx]);
          }
        }
      }

      // Calcular spread local
      const times = neighbors.map(n => n.firstArrivalTime);
      const minTime = Math.min(...times);
      const maxTime = Math.max(...times);
      const localSpread = maxTime - minTime;

      // Detectar conflictos
      if (localSpread > conflictThreshold) {
        // Obtener fuentes involucradas
        const involvedSources = [...new Set(neighbors.map(n => n.firstSourceId))];

        conflicts.push({
          location: { x: point.x, y: point.y },
          spread: localSpread,
          involvedSources
        });
      }
    }
  }

  return conflicts;
};

// ============================================================================
// SLICE EXTRACTION
// ============================================================================

/**
 * Extrae un corte del mapa de contornos a una distancia Y fija
 *
 * @param contourMap - Mapa de contornos
 * @param y - Distancia Y para el corte
 */
export const extractTimeSlice = (
  contourMap: TimeContourMap,
  y: number
): { x: number; arrivalTime: number; sourceId: string }[] => {
  // Encontrar el índice Y más cercano
  const yi = Math.round((y - contourMap.grid.yMin) / contourMap.grid.resolution);

  if (yi < 0 || yi >= contourMap.grid.yPoints) {
    return [];
  }

  return contourMap.data[yi].map(point => ({
    x: point.x,
    arrivalTime: point.firstArrivalTime,
    sourceId: point.firstSourceId
  }));
};

/**
 * Extrae un corte longitudinal (a lo largo de Y) del mapa
 *
 * @param contourMap - Mapa de contornos
 * @param x - Posición X para el corte
 */
export const extractLongitudinalSlice = (
  contourMap: TimeContourMap,
  x: number
): { y: number; arrivalTime: number; sourceId: string; differenceFromPA: number }[] => {
  // Encontrar el índice X más cercano
  const xi = Math.round((x - contourMap.grid.xMin) / contourMap.grid.resolution);

  if (xi < 0 || xi >= contourMap.grid.xPoints) {
    return [];
  }

  return contourMap.data.map((row, yi) => {
    const point = row[xi];
    return {
      y: contourMap.grid.yMin + yi * contourMap.grid.resolution,
      arrivalTime: point.firstArrivalTime,
      sourceId: point.firstSourceId,
      differenceFromPA: point.differenceFromPA
    };
  });
};

// ============================================================================
// VISUALIZATION HELPERS
// ============================================================================

/**
 * Genera datos para visualización de contornos de tiempo
 * en formato compatible con una visualización de heatmap
 *
 * @param contourMap - Mapa de contornos
 * @param mode - Modo de visualización
 */
export const generateContourVisualizationData = (
  contourMap: TimeContourMap,
  mode: 'arrival-time' | 'difference-from-pa' | 'dominant-source' = 'arrival-time'
): number[][] => {
  const data: number[][] = [];

  for (let yi = 0; yi < contourMap.grid.yPoints; yi++) {
    const row: number[] = [];

    for (let xi = 0; xi < contourMap.grid.xPoints; xi++) {
      const point = contourMap.data[yi][xi];

      switch (mode) {
        case 'arrival-time':
          row.push(point.firstArrivalTime);
          break;

        case 'difference-from-pa':
          row.push(point.differenceFromPA);
          break;

        case 'dominant-source':
          // Usar un hash simple del ID para colores
          row.push(hashStringToNumber(point.dominantSourceId));
          break;

        default:
          row.push(point.firstArrivalTime);
      }
    }

    data.push(row);
  }

  return data;
};

/**
 * Hash simple de string a número (para colores de fuentes)
 */
const hashStringToNumber = (str: string): number => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash) % 360; // Retornar como ángulo de color
};
