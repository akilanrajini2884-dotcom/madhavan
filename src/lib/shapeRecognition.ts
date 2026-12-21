import { generateId } from './format';
import type { Point, ShapeObject, Stroke } from '../types/canvas';

/**
 * Lightweight geometric recognizer that converts rough freehand strokes
 * into clean vector ShapeObjects when "Shape Recognition" is toggled ON.
 */
export function recognizeShapeFromStroke(
  stroke: Stroke,
  zIndex: number,
): ShapeObject | null {
  const pts = stroke.points;
  if (pts.length < 5) return null;

  const first = pts[0];
  const last = pts[pts.length - 1];
  const w = stroke.bbox.maxX - stroke.bbox.minX;
  const h = stroke.bbox.maxY - stroke.bbox.minY;
  const diag = Math.hypot(w, h);

  // Ignore tiny strokes (normal letters, punctuation, dots)
  if (diag < 38) return null;

  const now = new Date().toISOString();
  const baseShape: Omit<ShapeObject, 'shapeType' | 'x' | 'y' | 'width' | 'height'> = {
    id: generateId(),
    pageId: stroke.pageId,
    rotation: 0,
    strokeColor: stroke.pen.color,
    strokeWidth: Math.max(2, Math.min(8, stroke.pen.size * 0.7)),
    strokeStyle: 'solid',
    fillColor: 'transparent',
    opacity: Math.max(0.4, stroke.pen.opacity),
    zIndex,
    createdAt: now,
    updatedAt: now,
  };

  // Compute total path length & chord distance
  let pathLen = 0;
  for (let i = 1; i < pts.length; i++) {
    pathLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  const startEndDist = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight Line (very low curvature relative to chord length)
  if (startEndDist > 55 && pathLen / startEndDist < 1.13) {
    return {
      ...baseShape,
      shapeType: 'line',
      x: Math.min(first.x, last.x),
      y: Math.min(first.y, last.y),
      width: Math.max(4, Math.abs(last.x - first.x)),
      height: Math.max(4, Math.abs(last.y - first.y)),
      points: [first.x, first.y, last.x, last.y],
    };
  }

  // Only recognize closed shapes if start & end meet reasonably closely
  const isClosed = startEndDist < Math.max(28, diag * 0.28);
  if (!isClosed || w < 28 || h < 28) return null;

  const cx = (stroke.bbox.minX + stroke.bbox.maxX) / 2;
  const cy = (stroke.bbox.minY + stroke.bbox.maxY) / 2;
  const rx = Math.max(10, w / 2);
  const ry = Math.max(10, h / 2);

  // 2. Circle / Ellipse (normalized radial distance ~1.0 with low variance)
  const normRadii = pts.map((p) =>
    Math.hypot((p.x - cx) / rx, (p.y - cy) / ry),
  );
  const avgR = normRadii.reduce((a, b) => a + b, 0) / normRadii.length;
  const variance =
    normRadii.reduce((sum, r) => sum + (r - avgR) ** 2, 0) / normRadii.length;
  const stdDev = Math.sqrt(variance);

  if (stdDev < 0.145 && avgR > 0.8 && avgR < 1.2) {
    return {
      ...baseShape,
      shapeType: 'ellipse',
      x: stroke.bbox.minX,
      y: stroke.bbox.minY,
      width: w,
      height: h,
    };
  }

  // 3. Estimate corner count via directional angle changes on resampled stroke
  const corners = countCorners(pts);

  if (corners === 3) {
    return {
      ...baseShape,
      shapeType: 'triangle',
      x: stroke.bbox.minX,
      y: stroke.bbox.minY,
      width: w,
      height: h,
    };
  }

  // 4. Rectangle (bbox fill ratio: closed rectangle stays close to bbox edges)
  let nearEdgeCount = 0;
  const edgeTol = Math.max(10, Math.min(w, h) * 0.18);
  for (const p of pts) {
    const nearX =
      Math.abs(p.x - stroke.bbox.minX) < edgeTol ||
      Math.abs(p.x - stroke.bbox.maxX) < edgeTol;
    const nearY =
      Math.abs(p.y - stroke.bbox.minY) < edgeTol ||
      Math.abs(p.y - stroke.bbox.maxY) < edgeTol;
    if (nearX || nearY) nearEdgeCount++;
  }
  if (nearEdgeCount / pts.length > 0.82 && corners >= 4 && corners <= 6) {
    return {
      ...baseShape,
      shapeType: 'rectangle',
      x: stroke.bbox.minX,
      y: stroke.bbox.minY,
      width: w,
      height: h,
    };
  }

  return null;
}

function countCorners(pts: Point[]): number {
  const step = Math.max(2, Math.floor(pts.length / 24));
  let corners = 0;
  let lastCornerIdx = -step * 2;

  for (let i = step; i < pts.length - step; i += step) {
    const prev = pts[i - step];
    const curr = pts[i];
    const next = pts[i + step];
    const a1 = Math.atan2(curr.y - prev.y, curr.x - prev.x);
    const a2 = Math.atan2(next.y - curr.y, next.x - curr.x);
    let diff = Math.abs(a2 - a1);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff > 0.85 && i - lastCornerIdx > step * 2) {
      corners++;
      lastCornerIdx = i;
    }
  }
  return corners;
}
