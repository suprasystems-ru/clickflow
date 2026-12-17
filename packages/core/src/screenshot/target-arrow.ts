import type { ScreenshotBounds } from '@/core/guides/types';

export interface TargetArrowSettings {
  color: string;
  lengthCm: number;
}

export interface TargetArrowGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const CM_PER_INCH = 2.54;
const PX_PER_INCH = 96;
const MIN_LENGTH_PX = 14;
const MAX_SHARE_OF_DISTANCE = 0.7;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function containsPoint(rect: ScreenshotBounds, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/**
 * Finds the closest point on the perimeter of rect to the center point (cx, cy).
 * If the element is strictly to the left of center, closest is on its right edge.
 * If strictly above, closest is on its bottom edge.
 */
function findClosestPointOnPerimeter(cx: number, cy: number, rect: ScreenshotBounds): { x: number; y: number } {
  const minX = rect.x;
  const maxX = rect.x + rect.width;
  const minY = rect.y;
  const maxY = rect.y + rect.height;

  // Clamped point inside/on the box
  const clampedX = clamp(cx, minX, maxX);
  const clampedY = clamp(cy, minY, maxY);

  // If (cx, cy) is outside in both x and y (e.g. diagonal):
  // the closest point on the rectangle to (cx, cy) is exactly (clampedX, clampedY),
  // which will be one of the four corners facing (cx, cy)!
  // But aesthetically, pointing directly to the very corner can look off;
  // let us see if we are in a corner or an edge:
  const isLeft = cx < minX;
  const isRight = cx > maxX;
  const isAbove = cy < minY;
  const isBelow = cy > maxY;

  if ((isLeft || isRight) && !isAbove && !isBelow) {
    // Horizontally separated only: hits the vertical side
    return { x: isLeft ? minX : maxX, y: clampedY };
  }
  if ((isAbove || isBelow) && !isLeft && !isRight) {
    // Vertically separated only: hits the horizontal side
    return { x: clampedX, y: isAbove ? minY : maxY };
  }

  // Corner quadrant (diagonal):
  // We can enter along the ray from (cx, cy) towards element center (ex, ey)
  // to ensure it hits a flat edge slightly away from the corner, or the corner itself.
  const ex = rect.x + rect.width / 2;
  const ey = rect.y + rect.height / 2;
  const dx = ex - cx;
  const dy = ey - cy;

  let tx = Number.NEGATIVE_INFINITY;
  let ty = Number.NEGATIVE_INFINITY;

  if (dx > 0) tx = (minX - cx) / dx;
  else if (dx < 0) tx = (maxX - cx) / dx;

  if (dy > 0) ty = (minY - cy) / dy;
  else if (dy < 0) ty = (maxY - cy) / dy;

  const tEnter = Math.max(tx, ty);
  if (Number.isFinite(tEnter) && tEnter > 0 && tEnter < 1) {
    return {
      x: cx + tEnter * dx,
      y: cy + tEnter * dy,
    };
  }

  return { x: clampedX, y: clampedY };
}

export function targetArrowGeometry(
  rect: ScreenshotBounds,
  image: { width: number; height: number },
  settings: TargetArrowSettings,
  pixelRatio = 1,
): TargetArrowGeometry | null {
  if (!(image.width > 0) || !(image.height > 0)) return null;
  if (!(rect.width > 0) || !(rect.height > 0)) return null;

  const cx = image.width / 2;
  const cy = image.height / 2;
  if (containsPoint(rect, cx, cy)) return null;

  const tip = findClosestPointOnPerimeter(cx, cy, rect);

  const dx = tip.x - cx;
  const dy = tip.y - cy;
  const distToTip = Math.hypot(dx, dy);
  if (distToTip < MIN_LENGTH_PX / 2) return null;

  const ux = dx / distToTip;
  const uy = dy / distToTip;

  const requestedLength = (Math.max(0.5, settings.lengthCm) * PX_PER_INCH * (pixelRatio || 1)) / CM_PER_INCH;
  const length = Math.min(requestedLength, Math.max(MIN_LENGTH_PX, distToTip * MAX_SHARE_OF_DISTANCE));

  return {
    x1: tip.x - ux * length,
    y1: tip.y - uy * length,
    x2: tip.x,
    y2: tip.y,
  };
}
