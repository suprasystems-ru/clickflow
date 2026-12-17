import type { TranscriptLine } from '@/core/capture/voice/types';
import type { Step } from '@/core/guides/types';

export interface SpeechBlockRun {
  start: number;
  end: number;
  text: string;
}

const MAX_GAP_SECONDS = 2.5;

function isVisible(line: TranscriptLine): boolean {
  return line.text.trim().length > 0 && !line.stepId && (!line.rejectReason || line.rejectReason === 'unscored');
}

export function speechBlockRuns(
  steps: readonly Step[],
  lines: readonly TranscriptLine[],
  epochMs: number,
): SpeechBlockRun[] {
  const screenshotSteps = steps.filter((step) => step.blockType === undefined);
  const firstStepAtMs = screenshotSteps.length > 0 ? Math.min(...screenshotSteps.map((step) => step.timestamp)) : null;

  const ordered = lines
    .filter(isVisible)
    .map((line) => ({ line, startMs: epochMs + line.start * 1000, endMs: epochMs + line.end * 1000 }))
    .sort((a, b) => a.startMs - b.startMs);

  const runs: SpeechBlockRun[] = [];
  let current: { start: number; end: number; text: string[]; startMs: number } | null = null;

  const flush = () => {
    if (!current) return;
    const text = current.text.join(' ').replace(/\s+/g, ' ').trim();
    if (text) runs.push({ start: current.start, end: current.end, text });
    current = null;
  };

  for (const item of ordered) {
    if (!current || item.startMs - (epochMs + current.end * 1000) > MAX_GAP_SECONDS * 1000) {
      flush();
      current = { start: item.line.start, end: item.line.end, text: [item.line.text], startMs: item.startMs };
      continue;
    }
    current.end = item.line.end;
    current.text.push(item.line.text);
  }
  flush();

  return runs.filter((run) => firstStepAtMs === null || epochMs + run.start * 1000 >= firstStepAtMs);
}
