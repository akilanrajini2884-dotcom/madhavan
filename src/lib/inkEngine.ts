import getStroke from 'perfect-freehand';
import type {
  BoundingBox,
  CorePenStyle,
  PenConfig,
  PenStyle,
  Point,
  ShapeObject,
  Stroke,
} from '../types/canvas';
import { generateId } from './format';

export const COLOR_SWATCHES = [
  '#0f172a',
  '#334155',
  '#dc2626',
  '#ea580c',
  '#d97706',
  '#ca8a04',
  '#16a34a',
  '#0d9488',
  '#0284c7',
  '#2563eb',
  '#4f46e5',
  '#7c3aed',
  '#db2777',
  '#facc15',
  '#4ade80',
  '#38bdf8',
  '#f472b6',
  '#ffffff',
];

export const PEN_STYLE_META: Array<{
  id: CorePenStyle;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'ballpoint',
    label: 'Ballpoint',
    shortLabel: 'Ball',
    description: 'Crisp, consistent everyday ink line',
  },
  {
    id: 'fountain',
    label: 'Fountain',
    shortLabel: 'Fount',
    description: 'Expressive pressure-varied nib ink',
  },
  {
    id: 'brush',
    label: 'Brush',
    shortLabel: 'Brush',
    description: 'Bold, fluid strokes with soft taper',
  },
  {
    id: 'pencil',
    label: 'Pencil',
    shortLabel: 'Pencil',
    description: 'Soft graphite feel with subtle opacity',
  },
  {
    id: 'highlighter',
    label: 'Highlighter',
    shortLabel: 'Highlt',
    description: 'Wide translucent marker for emphasis',
  },
  {
    id: 'calligraphy',
    label: 'Calligraphy',
    shortLabel: 'Callig',
    description: 'High-contrast chisel-style lettering',
  },
  {
    id: 'custom',
    label: 'Custom',
    shortLabel: 'Custom',
    description: 'Tune smoothing, thinning & tapers',
  },
];

export const PEN_STYLE_DEFAULTS: Record<CorePenStyle, PenConfig> = {
  ballpoint: {
    style: 'ballpoint',
    color: '#0f172a',
    size: 3,
    opacity: 1,
    smoothing: 0.45,
    thinning: 0.15,
    streamline: 0.45,
    taperStart: 0,
    taperEnd: 0,
    pressureSensitive: true,
  },
  fountain: {
    style: 'fountain',
    color: '#1e3a8a',
    size: 5,
    opacity: 0.96,
    smoothing: 0.62,
    thinning: 0.62,
    streamline: 0.58,
    taperStart: 10,
    taperEnd: 16,
    pressureSensitive: true,
  },
  brush: {
    style: 'brush',
    color: '#4f46e5',
    size: 10,
    opacity: 0.92,
    smoothing: 0.72,
    thinning: 0.78,
    streamline: 0.65,
    taperStart: 20,
    taperEnd: 28,
    pressureSensitive: true,
  },
  pencil: {
    style: 'pencil',
    color: '#334155',
    size: 3.5,
    opacity: 0.58,
    smoothing: 0.3,
    thinning: 0.42,
    streamline: 0.25,
    taperStart: 4,
    taperEnd: 8,
    pressureSensitive: true,
  },
  highlighter: {
    style: 'highlighter',
    color: '#facc15',
    size: 22,
    opacity: 0.36,
    smoothing: 0.6,
    thinning: 0,
    streamline: 0.65,
    taperStart: 0,
    taperEnd: 0,
    pressureSensitive: false,
  },
  calligraphy: {
    style: 'calligraphy',
    color: '#0f172a',
    size: 8,
    opacity: 0.98,
    smoothing: 0.55,
    thinning: 0.92,
    streamline: 0.52,
    taperStart: 6,
    taperEnd: 22,
    pressureSensitive: true,
  },
  custom: {
    style: 'custom',
    color: '#059669',
    size: 6,
    opacity: 0.95,
    smoothing: 0.5,
    thinning: 0.5,
    streamline: 0.5,
    taperStart: 8,
    taperEnd: 12,
    pressureSensitive: true,
  },
};

export function isPenHighlighter(style: PenStyle): boolean {
  return style === 'highlighter';
}

export function getFreehandOutline(
  points: Point[],
  pen: PenConfig,
): number[][] {
  if (points.length === 0) return [];

  const isHighlighter = pen.style === 'highlighter';
  const inputPoints = points.map((p) => {
    const pressure = pen.pressureSensitive ? Math.max(0.05, Math.min(1, p.pressure || 0.5)) : 0.5;
    return [p.x, p.y, pressure];
  });

  // Single dot click produces a clean filled dot
  if (inputPoints.length === 1) {
    const [x, y, pressure] = inputPoints[0];
    inputPoints.push([x + 0.1, y + 0.1, pressure]);
  }

  return getStroke(inputPoints, {
    size: pen.size,
    thinning: isHighlighter ? 0 : pen.thinning,
    smoothing: pen.smoothing,
    streamline: pen.streamline,
    simulatePressure: !pen.pressureSensitive ? false : points.every((p) => p.pressure === 0.5),
    start: {
      taper: pen.taperStart,
      cap: !isHighlighter,
    },
    end: {
      taper: pen.taperEnd,
      cap: !isHighlighter,
    },
    last: true,
  });
}

export function getSvgPathFromStroke(strokeOutline: number[][]): string {
  if (!strokeOutline.length) return '';

  const d: Array<string | number> = strokeOutline.reduce<Array<string | number>>(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...strokeOutline[0], 'Q'],
  );

  d.push('Z');
  return d.join(' ');
}

export function computeBBox(points: Point[], padding = 4): BoundingBox {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
  };
}

export function getSelectionBBox(
  strokes: Stroke[],
  shapes: ShapeObject[],
): BoundingBox | null {
  if (strokes.length === 0 && shapes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const stroke of strokes) {
    minX = Math.min(minX, stroke.bbox.minX);
    minY = Math.min(minY, stroke.bbox.minY);
    maxX = Math.max(maxX, stroke.bbox.maxX);
    maxY = Math.max(maxY, stroke.bbox.maxY);
  }

  for (const shape of shapes) {
    minX = Math.min(minX, shape.x);
    minY = Math.min(minY, shape.y);
    maxX = Math.max(maxX, shape.x + shape.width);
    maxY = Math.max(maxY, shape.y + shape.height);
  }

  return { minX, minY, maxX, maxY };
}

export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function strokeIntersectsCircle(
  stroke: Stroke,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const hitRadius = radius + Math.max(2, stroke.pen.size * 0.5);
  if (
    cx + hitRadius < stroke.bbox.minX ||
    cx - hitRadius > stroke.bbox.maxX ||
    cy + hitRadius < stroke.bbox.minY ||
    cy - hitRadius > stroke.bbox.maxY
  ) {
    return false;
  }

  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(pts[0].x - cx, pts[0].y - cy) <= hitRadius;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    if (
      distanceToSegment(cx, cy, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <=
      hitRadius
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Pixel / partial eraser: removes points within `radius` and splits
 * the remaining contiguous runs into valid sub-strokes.
 */
export function splitStrokeByEraser(
  stroke: Stroke,
  cx: number,
  cy: number,
  radius: number,
): Stroke[] | null {
  if (!strokeIntersectsCircle(stroke, cx, cy, radius)) {
    return null; // Unchanged
  }

  const hitRadius = radius + Math.max(1.5, stroke.pen.size * 0.35);

  // Subdivide long segments finely so clipping happens right at the eraser circle edge
  const step = Math.max(2.5, radius * 0.25);
  const dense: Point[] = [];
  for (let i = 0; i < stroke.points.length; i++) {
    const curr = stroke.points[i];
    if (i > 0) {
      const prev = stroke.points[i - 1];
      const segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      if (segLen > step) {
        const subdivisions = Math.min(80, Math.ceil(segLen / step));
        for (let k = 1; k < subdivisions; k++) {
          const t = k / subdivisions;
          dense.push({
            x: prev.x + (curr.x - prev.x) * t,
            y: prev.y + (curr.y - prev.y) * t,
            pressure: prev.pressure + (curr.pressure - prev.pressure) * t,
            timestamp: prev.timestamp + (curr.timestamp - prev.timestamp) * t,
          });
        }
      }
    }
    dense.push(curr);
  }

  const runs: Point[][] = [];
  let currentRun: Point[] = [];
  let erasedAny = false;

  for (let i = 0; i < dense.length; i++) {
    const p = dense[i];
    const inside = Math.hypot(p.x - cx, p.y - cy) <= hitRadius;

    if (inside) {
      erasedAny = true;
      if (currentRun.length >= 2) {
        runs.push(currentRun);
      }
      currentRun = [];
    } else {
      currentRun.push(p);
    }
  }

  if (currentRun.length >= 2) {
    runs.push(currentRun);
  }

  if (!erasedAny) {
    return null;
  }

  if (runs.length === 0) {
    return [];
  }

  const now = new Date().toISOString();
  return runs.map((pts) => ({
    ...stroke,
    id: generateId(),
    points: pts,
    bbox: computeBBox(pts, Math.max(4, stroke.pen.size * 0.6)),
    updatedAt: now,
  }));
}

export function shapeIntersectsCircle(
  shape: ShapeObject,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const minX = shape.x - radius;
  const maxX = shape.x + shape.width + radius;
  const minY = shape.y - radius;
  const maxY = shape.y + shape.height + radius;
  return cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
}

export function pointInPolygon(
  x: number,
  y: number,
  polygon: Array<{ x: number; y: number }>,
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-10) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function strokeInLasso(
  stroke: Stroke,
  polygon: Array<{ x: number; y: number }>,
): boolean {
  if (polygon.length < 3 || stroke.points.length === 0) return false;
  // Hit if at least 1/4 of points (or any sampled point) fall inside the lasso
  let insideCount = 0;
  const threshold = Math.max(1, Math.floor(stroke.points.length * 0.25));
  for (const p of stroke.points) {
    if (pointInPolygon(p.x, p.y, polygon)) {
      insideCount++;
      if (insideCount >= threshold) return true;
    }
  }
  return false;
}

export function shapeInLasso(
  shape: ShapeObject,
  polygon: Array<{ x: number; y: number }>,
): boolean {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  return (
    pointInPolygon(cx, cy, polygon) ||
    pointInPolygon(shape.x, shape.y, polygon) ||
    pointInPolygon(shape.x + shape.width, shape.y + shape.height, polygon)
  );
}

export function transformPoints(
  points: Point[],
  originX: number,
  originY: number,
  scaleX: number,
  scaleY: number,
  rotationRad: number,
  dx: number,
  dy: number,
): Point[] {
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);

  return points.map((p) => {
    const lx = (p.x - originX) * scaleX;
    const ly = (p.y - originY) * scaleY;
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    return {
      ...p,
      x: originX + rx + dx,
      y: originY + ry + dy,
    };
  });
}

export function cloneStroke(stroke: Stroke, offsetX = 0, offsetY = 0, newId = false): Stroke {
  const points = stroke.points.map((p) => ({
    ...p,
    x: p.x + offsetX,
    y: p.y + offsetY,
  }));
  return {
    ...stroke,
    id: newId ? generateId() : stroke.id,
    points,
    pen: { ...stroke.pen },
    bbox: {
      minX: stroke.bbox.minX + offsetX,
      minY: stroke.bbox.minY + offsetY,
      maxX: stroke.bbox.maxX + offsetX,
      maxY: stroke.bbox.maxY + offsetY,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function cloneShape(shape: ShapeObject, offsetX = 0, offsetY = 0, newId = false): ShapeObject {
  return {
    ...shape,
    id: newId ? generateId() : shape.id,
    x: shape.x + offsetX,
    y: shape.y + offsetY,
    updatedAt: new Date().toISOString(),
  };
}
