import type { Screenshot } from '@clickflow/core/guides/types';
import type { ScreenshotEdits } from '@clickflow/core/screenshot/types';

export function renderKey(screenshot: Screenshot, edits: ScreenshotEdits | undefined): string | null {
  if (!screenshot.blob) return null;
  return `${screenshot.id}:${screenshot.blob.size}:${JSON.stringify(edits?.annotations ?? null)}:${JSON.stringify(edits?.target ?? null)}`;
}
