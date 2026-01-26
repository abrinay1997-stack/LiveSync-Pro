/**
 * ZONE GEOMETRY UTILITIES
 *
 * Utilidades geométricas para el sistema de zonas flexibles:
 * - Detección de punto dentro de forma
 * - Cálculo de áreas
 * - Generación de grids de muestreo
 * - Cálculo de centroides
 * - Bounding boxes
 */

import {
  Position2D,
  ShapeDefinition,
  RectangleDefinition,
  PolygonDefinition,
  CircleDefinition,
  EllipseDefinition,
  ZoneDefinition
} from './types';

// ============================================================================
// POINT IN SHAPE DETECTION
// ============================================================================

/**
 * Verifica si un punto está dentro de una forma
 */
export const isPointInShape = (point: Position2D, shape: ShapeDefinition): boolean => {
  switch (shape.type) {
    case 'rectangle':
      return isPointInRectangle(point, shape);
    case 'polygon':
      return isPointInPolygon(point, shape);
    case 'circle':
      return isPointInCircle(point, shape);
    case 'ellipse':
      return isPointInEllipse(point, shape);
    default:
      return false;
  }
};

/**
 * Verifica si un punto está dentro de un rectángulo
 */
export const isPointInRectangle = (point: Position2D, rect: RectangleDefinition): boolean => {
  // Si hay rotación, rotar el punto en sentido contrario
  let testPoint = point;

  if (rect.rotation && rect.rotation !== 0) {
    // Centro del rectángulo
    const centerX = rect.origin.x + rect.width / 2;
    const centerY = rect.origin.y + rect.depth / 2;

    // Rotar punto en sentido contrario
    testPoint = rotatePoint(point, { x: centerX, y: centerY }, -rect.rotation);
  }

  return (
    testPoint.x >= rect.origin.x &&
    testPoint.x <= rect.origin.x + rect.width &&
    testPoint.y >= rect.origin.y &&
    testPoint.y <= rect.origin.y + rect.depth
  );
};

/**
 * Verifica si un punto está dentro de un polígono
 * Usa el algoritmo de ray casting
 */
export const isPointInPolygon = (point: Position2D, polygon: PolygonDefinition): boolean => {
  const vertices = polygon.vertices;
  const n = vertices.length;

  if (n < 3) return false;

  let inside = false;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    const intersect = ((yi > point.y) !== (yj > point.y)) &&
      (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);

    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
};

/**
 * Verifica si un punto está dentro de un círculo
 */
export const isPointInCircle = (point: Position2D, circle: CircleDefinition): boolean => {
  const dx = point.x - circle.center.x;
  const dy = point.y - circle.center.y;
  const distanceSquared = dx * dx + dy * dy;

  return distanceSquared <= circle.radius * circle.radius;
};

/**
 * Verifica si un punto está dentro de una elipse
 */
export const isPointInEllipse = (point: Position2D, ellipse: EllipseDefinition): boolean => {
  let testPoint = point;

  // Si hay rotación, rotar el punto en sentido contrario
  if (ellipse.rotation && ellipse.rotation !== 0) {
    testPoint = rotatePoint(point, ellipse.center, -ellipse.rotation);
  }

  const dx = testPoint.x - ellipse.center.x;
  const dy = testPoint.y - ellipse.center.y;

  // Ecuación de la elipse: (x/a)² + (y/b)² <= 1
  const normalizedX = dx / ellipse.radiusX;
  const normalizedY = dy / ellipse.radiusY;

  return (normalizedX * normalizedX + normalizedY * normalizedY) <= 1;
};

// ============================================================================
// AREA CALCULATION
// ============================================================================

/**
 * Calcula el área de una forma
 */
export const calculateShapeArea = (shape: ShapeDefinition): number => {
  switch (shape.type) {
    case 'rectangle':
      return shape.width * shape.depth;
    case 'polygon':
      return calculatePolygonArea(shape.vertices);
    case 'circle':
      return Math.PI * shape.radius * shape.radius;
    case 'ellipse':
      return Math.PI * shape.radiusX * shape.radiusY;
    default:
      return 0;
  }
};

/**
 * Calcula el área de un polígono usando la fórmula de Shoelace
 */
export const calculatePolygonArea = (vertices: Position2D[]): number => {
  const n = vertices.length;
  if (n < 3) return 0;

  let area = 0;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += vertices[i].x * vertices[j].y;
    area -= vertices[j].x * vertices[i].y;
  }

  return Math.abs(area) / 2;
};

// ============================================================================
// CENTROID CALCULATION
// ============================================================================

/**
 * Calcula el centroide de una forma
 */
export const calculateShapeCentroid = (shape: ShapeDefinition): Position2D => {
  switch (shape.type) {
    case 'rectangle':
      return {
        x: shape.origin.x + shape.width / 2,
        y: shape.origin.y + shape.depth / 2
      };
    case 'polygon':
      return calculatePolygonCentroid(shape.vertices);
    case 'circle':
      return { ...shape.center };
    case 'ellipse':
      return { ...shape.center };
    default:
      return { x: 0, y: 0 };
  }
};

/**
 * Calcula el centroide de un polígono
 */
export const calculatePolygonCentroid = (vertices: Position2D[]): Position2D => {
  const n = vertices.length;
  if (n === 0) return { x: 0, y: 0 };

  let cx = 0;
  let cy = 0;
  let signedArea = 0;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = vertices[i].x * vertices[j].y - vertices[j].x * vertices[i].y;
    signedArea += a;
    cx += (vertices[i].x + vertices[j].x) * a;
    cy += (vertices[i].y + vertices[j].y) * a;
  }

  signedArea *= 0.5;

  if (Math.abs(signedArea) < 1e-10) {
    // Polígono degenerado, usar promedio simple
    const avgX = vertices.reduce((sum, v) => sum + v.x, 0) / n;
    const avgY = vertices.reduce((sum, v) => sum + v.y, 0) / n;
    return { x: avgX, y: avgY };
  }

  cx /= (6 * signedArea);
  cy /= (6 * signedArea);

  return { x: cx, y: cy };
};

// ============================================================================
// BOUNDING BOX
// ============================================================================

/**
 * Bounding box de una forma
 */
export interface BoundingBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  width: number;
  height: number;
}

/**
 * Calcula el bounding box de una forma
 */
export const calculateBoundingBox = (shape: ShapeDefinition): BoundingBox => {
  let xMin: number, xMax: number, yMin: number, yMax: number;

  switch (shape.type) {
    case 'rectangle':
      if (shape.rotation && shape.rotation !== 0) {
        // Calcular los 4 vértices rotados
        const vertices = getRectangleVertices(shape);
        const xs = vertices.map(v => v.x);
        const ys = vertices.map(v => v.y);
        xMin = Math.min(...xs);
        xMax = Math.max(...xs);
        yMin = Math.min(...ys);
        yMax = Math.max(...ys);
      } else {
        xMin = shape.origin.x;
        xMax = shape.origin.x + shape.width;
        yMin = shape.origin.y;
        yMax = shape.origin.y + shape.depth;
      }
      break;

    case 'polygon':
      const xs = shape.vertices.map(v => v.x);
      const ys = shape.vertices.map(v => v.y);
      xMin = Math.min(...xs);
      xMax = Math.max(...xs);
      yMin = Math.min(...ys);
      yMax = Math.max(...ys);
      break;

    case 'circle':
      xMin = shape.center.x - shape.radius;
      xMax = shape.center.x + shape.radius;
      yMin = shape.center.y - shape.radius;
      yMax = shape.center.y + shape.radius;
      break;

    case 'ellipse':
      if (shape.rotation && shape.rotation !== 0) {
        // Para elipse rotada, usar aproximación conservadora
        const maxRadius = Math.max(shape.radiusX, shape.radiusY);
        xMin = shape.center.x - maxRadius;
        xMax = shape.center.x + maxRadius;
        yMin = shape.center.y - maxRadius;
        yMax = shape.center.y + maxRadius;
      } else {
        xMin = shape.center.x - shape.radiusX;
        xMax = shape.center.x + shape.radiusX;
        yMin = shape.center.y - shape.radiusY;
        yMax = shape.center.y + shape.radiusY;
      }
      break;

    default:
      xMin = xMax = yMin = yMax = 0;
  }

  return {
    xMin,
    xMax,
    yMin,
    yMax,
    width: xMax - xMin,
    height: yMax - yMin
  };
};

// ============================================================================
// SAMPLING GRID GENERATION
// ============================================================================

/**
 * Genera puntos de muestreo dentro de una zona
 */
export const generateZoneSamplingPoints = (
  zone: ZoneDefinition,
  resolution: number = 1
): Position2D[] => {
  const bbox = calculateBoundingBox(zone.shape);
  const points: Position2D[] = [];

  // Generar grid dentro del bounding box
  for (let y = bbox.yMin; y <= bbox.yMax; y += resolution) {
    for (let x = bbox.xMin; x <= bbox.xMax; x += resolution) {
      const point = { x, y };

      // Solo incluir si está dentro de la forma
      if (isPointInShape(point, zone.shape)) {
        points.push(point);
      }
    }
  }

  return points;
};

/**
 * Genera puntos de muestreo para múltiples zonas
 */
export const generateMultiZoneSamplingGrid = (
  zones: ZoneDefinition[],
  resolution: number = 1
): Map<string, Position2D[]> => {
  const result = new Map<string, Position2D[]>();

  for (const zone of zones) {
    if (zone.enabled) {
      result.set(zone.id, generateZoneSamplingPoints(zone, resolution));
    }
  }

  return result;
};

/**
 * Identifica a qué zona pertenece un punto
 * Retorna null si no pertenece a ninguna
 */
export const identifyZoneForPoint = (
  point: Position2D,
  zones: ZoneDefinition[]
): ZoneDefinition | null => {
  for (const zone of zones) {
    if (zone.enabled && isPointInShape(point, zone.shape)) {
      return zone;
    }
  }
  return null;
};

/**
 * Identifica todas las zonas a las que pertenece un punto
 * (para zonas superpuestas)
 */
export const identifyAllZonesForPoint = (
  point: Position2D,
  zones: ZoneDefinition[]
): ZoneDefinition[] => {
  return zones.filter(zone => zone.enabled && isPointInShape(point, zone.shape));
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Rota un punto alrededor de un centro
 */
export const rotatePoint = (
  point: Position2D,
  center: Position2D,
  angleDegrees: number
): Position2D => {
  const angleRad = (angleDegrees * Math.PI) / 180;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);

  const dx = point.x - center.x;
  const dy = point.y - center.y;

  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos
  };
};

/**
 * Obtiene los vértices de un rectángulo (considerando rotación)
 */
export const getRectangleVertices = (rect: RectangleDefinition): Position2D[] => {
  const vertices: Position2D[] = [
    { x: rect.origin.x, y: rect.origin.y },
    { x: rect.origin.x + rect.width, y: rect.origin.y },
    { x: rect.origin.x + rect.width, y: rect.origin.y + rect.depth },
    { x: rect.origin.x, y: rect.origin.y + rect.depth }
  ];

  if (rect.rotation && rect.rotation !== 0) {
    const center = {
      x: rect.origin.x + rect.width / 2,
      y: rect.origin.y + rect.depth / 2
    };

    return vertices.map(v => rotatePoint(v, center, rect.rotation!));
  }

  return vertices;
};

/**
 * Calcula la distancia entre dos puntos
 */
export const distance2D = (p1: Position2D, p2: Position2D): number => {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
};

/**
 * Convierte un rectángulo a polígono
 */
export const rectangleToPolygon = (rect: RectangleDefinition): PolygonDefinition => {
  return {
    type: 'polygon',
    vertices: getRectangleVertices(rect)
  };
};

/**
 * Aproxima un círculo como polígono
 */
export const circleToPolygon = (circle: CircleDefinition, segments: number = 32): PolygonDefinition => {
  const vertices: Position2D[] = [];

  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * 2 * Math.PI;
    vertices.push({
      x: circle.center.x + circle.radius * Math.cos(angle),
      y: circle.center.y + circle.radius * Math.sin(angle)
    });
  }

  return {
    type: 'polygon',
    vertices
  };
};

/**
 * Aproxima una elipse como polígono
 */
export const ellipseToPolygon = (ellipse: EllipseDefinition, segments: number = 32): PolygonDefinition => {
  const vertices: Position2D[] = [];

  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * 2 * Math.PI;
    let x = ellipse.center.x + ellipse.radiusX * Math.cos(angle);
    let y = ellipse.center.y + ellipse.radiusY * Math.sin(angle);

    if (ellipse.rotation && ellipse.rotation !== 0) {
      const rotated = rotatePoint({ x, y }, ellipse.center, ellipse.rotation);
      x = rotated.x;
      y = rotated.y;
    }

    vertices.push({ x, y });
  }

  return {
    type: 'polygon',
    vertices
  };
};

/**
 * Verifica si dos zonas se superponen
 */
export const doZonesOverlap = (zone1: ZoneDefinition, zone2: ZoneDefinition): boolean => {
  // Verificación rápida con bounding boxes
  const bbox1 = calculateBoundingBox(zone1.shape);
  const bbox2 = calculateBoundingBox(zone2.shape);

  // Si los bounding boxes no se superponen, las zonas tampoco
  if (bbox1.xMax < bbox2.xMin || bbox2.xMax < bbox1.xMin ||
      bbox1.yMax < bbox2.yMin || bbox2.yMax < bbox1.yMin) {
    return false;
  }

  // Verificación más precisa: muestrear puntos
  const centroid1 = calculateShapeCentroid(zone1.shape);
  const centroid2 = calculateShapeCentroid(zone2.shape);

  // Verificar si los centroides están en la otra zona
  if (isPointInShape(centroid1, zone2.shape) || isPointInShape(centroid2, zone1.shape)) {
    return true;
  }

  // Muestrear algunos puntos de cada zona
  const samples1 = generateZoneSamplingPoints(zone1, Math.min(bbox1.width, bbox1.height) / 4);
  for (const point of samples1.slice(0, 10)) {
    if (isPointInShape(point, zone2.shape)) {
      return true;
    }
  }

  return false;
};

/**
 * Calcula el perímetro de una forma
 */
export const calculateShapePerimeter = (shape: ShapeDefinition): number => {
  switch (shape.type) {
    case 'rectangle':
      return 2 * (shape.width + shape.depth);

    case 'polygon':
      let perimeter = 0;
      const vertices = shape.vertices;
      for (let i = 0; i < vertices.length; i++) {
        const j = (i + 1) % vertices.length;
        perimeter += distance2D(vertices[i], vertices[j]);
      }
      return perimeter;

    case 'circle':
      return 2 * Math.PI * shape.radius;

    case 'ellipse':
      // Aproximación de Ramanujan
      const a = shape.radiusX;
      const b = shape.radiusY;
      const h = Math.pow(a - b, 2) / Math.pow(a + b, 2);
      return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));

    default:
      return 0;
  }
};
