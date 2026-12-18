import type { Annotation, ScreenshotEdits } from '@/core/screenshot/types';
import type { OcrPiiSpan } from './types';

const PADDING = 2;
const OVERLAP_THRESHOLD = 0.3;

export function ocrSpanRect(
  span: OcrPiiSpan,
  screenshot: { width: number; height: number },
): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.floor(span.x) - PADDING);
  const y = Math.max(0, Math.floor(span.y) - PADDING);
  const right = Math.min(screenshot.width, Math.ceil(span.x + span.w) + PADDING);
  const bottom = Math.min(screenshot.height, Math.ceil(span.y + span.h) + PADDING);
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
}

function overlapRatio(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  if (right <= left || bottom <= top) return 0;
  const intersection = (right - left) * (bottom - top);
  const smaller = Math.min(a.w * a.h, b.w * b.h);
  return smaller > 0 ? intersection / smaller : 0;
}

export function mergeRedactAnnotations(existing: readonly Annotation[], added: readonly Annotation[]): Annotation[] {
  const result = [...existing];
  for (const candidate of added) {
    if (candidate.type !== 'redact') {
      result.push(candidate);
      continue;
    }
    const duplicate = result.some(
      (annotation) => annotation.type === 'redact' && overlapRatio(annotation, candidate) >= OVERLAP_THRESHOLD,
    );
    if (!duplicate) result.push(candidate);
  }
  return result;
}

export function annotationsFromOcrSpans(
  spans: readonly OcrPiiSpan[],
  screenshot: { width: number; height: number; edits?: ScreenshotEdits },
): Annotation[] {
  const added: Annotation[] = spans.map((span) => ({
    id: crypto.randomUUID(),
    type: 'redact',
    style: 'blur',
    ...ocrSpanRect(span, screenshot),
  }));
  return mergeRedactAnnotations(screenshot.edits?.annotations ?? [], added);
}

export function hasNewOcrAnnotations(before: readonly Annotation[], after: readonly Annotation[]): boolean {
  return after.length > before.length;
}
