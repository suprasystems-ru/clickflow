import type { Screenshot } from '@/core/guides/types';
import type { ScreenshotEdits } from '@/core/screenshot/types';
import { annotationsFromOcrSpans, hasNewOcrAnnotations } from './annotations';
import { scanOcrPii } from './client';
import type { OcrPiiSpan } from './types';

interface OcrPiiGuideEdit {
  id: string;
  edits: ScreenshotEdits;
}

export interface OcrPiiGuideScan {
  edits: OcrPiiGuideEdit[];
  matched: number;
  spansByScreenshot: Map<string, OcrPiiSpan[]>;
}

export async function scanGuideWithOcrPii(
  screenshots: Iterable<Screenshot>,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<OcrPiiGuideScan> {
  const edits: OcrPiiGuideEdit[] = [];
  const spansByScreenshot = new Map<string, OcrPiiSpan[]>();
  let matched = 0;
  for (const screenshot of screenshots) {
    const spans = await scanOcrPii(screenshot.blob, options);
    spansByScreenshot.set(screenshot.id, spans);
    if (spans.length === 0) continue;
    const before = screenshot.edits?.annotations ?? [];
    const annotations = annotationsFromOcrSpans(spans, screenshot);
    if (!hasNewOcrAnnotations(before, annotations)) continue;
    edits.push({ id: screenshot.id, edits: { ...screenshot.edits, annotations } });
    matched += annotations.length - before.length;
  }
  return { edits, matched, spansByScreenshot };
}
