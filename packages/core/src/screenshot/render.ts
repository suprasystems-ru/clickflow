import { localStorage } from '@/core/env';
import type { Screenshot, ScreenshotBounds } from '@/core/guides/types';
import { normalizeHex } from './color';
import { drawAnnotation } from './draw';
import { resolveTarget, resolveViewport } from './geometry';
import { targetArrowGeometry } from './target-arrow';
import { DEFAULT_TARGET_ARROW_LENGTH_CM, DEFAULT_TARGET_COLOR, TARGET_ARROW_KEYS } from './types';

interface RenderOptions {
  format?: 'image/webp' | 'image/jpeg' | 'image/png';
  quality?: number;
  viewport?: ScreenshotBounds;
  maxWidth?: number;
  target?: boolean;
  annotations?: 'all' | 'redactions';
}

const FRAME_KEYS = [
  'targetGlowColor',
  'targetGlowRadius',
  'targetGlowIntensity',
  'targetColor',
  ...TARGET_ARROW_KEYS,
] as const;

const FRAME_CACHE_MS = 400;
const MIN_ARROW_LENGTH_CM = 0.5;
const MAX_ARROW_LENGTH_CM = 10;

interface FrameSettings {
  glowColor: string | null;
  glowRadius: number;
  glowIntensity: number;
  frameColor: string | null;
  arrow: boolean;
  arrowColor: string | null;
  arrowLength: number;
}

let frameCache: { at: number; value: Promise<FrameSettings> } | null = null;

function parseFrameSettings(stored: Record<string, unknown>): FrameSettings {
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const num = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return {
    glowColor: text(stored.targetGlowColor),
    glowRadius: num(stored.targetGlowRadius, 16),
    glowIntensity: num(stored.targetGlowIntensity, 2),
    frameColor: normalizeHex(text(stored.targetColor) ?? ''),
    arrow: stored.targetArrow === true,
    arrowColor: normalizeHex(text(stored.targetArrowColor) ?? ''),
    arrowLength: Math.min(
      MAX_ARROW_LENGTH_CM,
      Math.max(MIN_ARROW_LENGTH_CM, num(stored.targetArrowLength, DEFAULT_TARGET_ARROW_LENGTH_CM)),
    ),
  };
}

function readFrameSettings(): Promise<FrameSettings> {
  const now = Date.now();
  if (frameCache && now - frameCache.at < FRAME_CACHE_MS) return frameCache.value;
  const value = localStorage
    .get(FRAME_KEYS as never)
    .catch(() => ({}) as Record<string, unknown>)
    .then((stored) => parseFrameSettings((stored ?? {}) as Record<string, unknown>));
  frameCache = { at: now, value };
  return value;
}

export function invalidateFrameSettings(): void {
  frameCache = null;
}

export async function imageDimensions(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  bitmap.close();
  return { width, height };
}

export async function renderScreenshot(screenshot: Screenshot, opts: RenderOptions = {}): Promise<Blob> {
  const { format = 'image/webp', quality = 0.85 } = opts;
  const viewport = opts.viewport ?? resolveViewport(screenshot);
  const bitmap = await createImageBitmap(screenshot.blob);

  const scale = opts.maxWidth && opts.maxWidth > 0 ? Math.min(1, opts.maxWidth / viewport.width) : 1;
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(viewport.width * scale)),
    Math.max(1, Math.round(viewport.height * scale)),
  );
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, viewport.x, viewport.y, viewport.width, viewport.height, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  ctx.translate(-viewport.x, -viewport.y);
  if (scale !== 1) ctx.scale(scale, scale);

  const target = opts.target === false ? null : resolveTarget(screenshot);
  if (target) {
    const frame = await readFrameSettings();
    const frameColor =
      target.colorSource === 'user' ? target.color : (frame.frameColor ?? target.color ?? DEFAULT_TARGET_COLOR);
    const arrowColor = frame.arrowColor ?? frameColor;

    drawAnnotation(
      ctx,
      {
        id: 'target',
        type: 'target',
        x: target.x,
        y: target.y,
        w: target.width,
        h: target.height,
        color: frameColor,
        border: target.border,
        glowColor: frame.glowColor ?? frameColor,
        glowRadius: frame.glowRadius,
        glowIntensity: frame.glowIntensity,
      },
      viewport.x,
      viewport.y,
    );

    if (frame.arrow) {
      const geometry = targetArrowGeometry(
        { x: target.x, y: target.y, width: target.width, height: target.height },
        { width: screenshot.width, height: screenshot.height },
        { color: arrowColor, lengthCm: frame.arrowLength },
        screenshot.pixelRatio || 1,
      );
      if (geometry) {
        drawAnnotation(
          ctx,
          {
            id: 'target-arrow',
            type: 'arrow',
            ...geometry,
            color: arrowColor,
            lineWidth: 'md',
            end: 'arrow-solid',
          },
          viewport.x,
          viewport.y,
        );
      }
    }
  }

  const only = opts.annotations ?? 'all';
  for (const a of screenshot.edits?.annotations ?? []) {
    if (only === 'redactions' && a.type !== 'redact') continue;
    drawAnnotation(ctx, a, viewport.x, viewport.y);
  }

  return canvas.convertToBlob({ type: format, quality });
}
