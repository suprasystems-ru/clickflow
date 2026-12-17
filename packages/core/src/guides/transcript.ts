import type { TranscriptLine } from '@/core/capture/voice/types';
import type { GuideTranscript, Step } from './types';

const MS_PER_S = 1000;

export interface TimelineLine extends TranscriptLine {
  atMs: number;
  endAtMs: number;
  offsetSeconds: number;
  endOffsetSeconds: number;
  rowId: string;
  lineIndex: number;
}

export function timelineOriginMs(
  guideCreatedAt: number,
  transcripts: readonly GuideTranscript[],
  earliestStepTimestamp?: number,
): number {
  const candidates = [guideCreatedAt, earliestStepTimestamp ?? 0, ...transcripts.map((row) => row.epochMs)].filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  return candidates.length > 0 ? Math.min(...candidates) : 0;
}

export function mergeTranscripts(rows: readonly GuideTranscript[], originMs?: number): TimelineLine[] {
  const lines = rows.flatMap((row) =>
    row.lines.map((line, lineIndex) => ({
      ...line,
      atMs: row.epochMs + line.start * MS_PER_S,
      endAtMs: row.epochMs + line.end * MS_PER_S,
      rowId: row.id,
      lineIndex,
    })),
  );
  lines.sort((a, b) => a.atMs - b.atMs);
  const origin = originMs ?? lines[0]?.atMs ?? 0;
  return lines.map((line) => ({
    ...line,
    offsetSeconds: (line.atMs - origin) / MS_PER_S,
    endOffsetSeconds: (line.endAtMs - origin) / MS_PER_S,
  }));
}

export function withLiveSteps(lines: readonly TimelineLine[], steps: readonly Step[]): TimelineLine[] {
  const live = new Set(steps.map((step) => step.id));
  return lines.map((line) => (line.stepId && live.has(line.stepId) ? line : { ...line, stepId: null }));
}

export function nearestStepId(lines: readonly TimelineLine[], index: number): string | null {
  for (let i = index + 1; i < lines.length; i++) {
    if (lines[i]!.stepId) return lines[i]!.stepId;
  }
  for (let i = index - 1; i >= 0; i--) {
    if (lines[i]!.stepId) return lines[i]!.stepId;
  }
  return null;
}

export function formatOffset(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatStepTimestamp(stepTimestamp: number, baseTimestamp?: number): string {
  if (!stepTimestamp) return '0:00';
  const base = baseTimestamp ?? stepTimestamp;
  const offset = Math.max(0, (stepTimestamp - base) / MS_PER_S);
  return formatOffset(offset);
}

export function stepSpeechRange(lines: readonly (TranscriptLine | TimelineLine)[], stepId: string): string | null {
  const stepLines = lines.filter((line) => line.stepId === stepId);
  if (stepLines.length === 0) return null;
  const range = (line: TranscriptLine | TimelineLine) =>
    'offsetSeconds' in line ? [line.offsetSeconds, line.endOffsetSeconds] : [line.start, line.end];
  const start = Math.min(...stepLines.map((line) => range(line)[0]!));
  const end = Math.max(...stepLines.map((line) => range(line)[1]!));
  return `${formatOffset(start)} – ${formatOffset(end)}`;
}

export function exportTranscriptAsJson(rows: readonly GuideTranscript[], originMs?: number): string {
  const merged = mergeTranscripts(rows, originMs);
  return JSON.stringify(
    {
      task: 'transcribe',
      exportedAt: new Date().toISOString(),
      totalLines: merged.length,
      lines: merged,
      rawTranscripts: rows,
    },
    null,
    2,
  );
}

export function transcriptToText(lines: readonly TimelineLine[], stepNumbers?: ReadonlyMap<string, number>): string {
  return lines
    .map((line) => {
      const number = line.stepId ? stepNumbers?.get(line.stepId) : undefined;
      const tag = number ? ` [${number}]` : '';
      return `${formatOffset(line.offsetSeconds)}${tag} ${line.text}`;
    })
    .join('\n');
}

export function countUnused(lines: readonly TimelineLine[]): number {
  return lines.filter((line) => !line.stepId).length;
}

export function visibleTranscriptLines<T extends { rejectReason?: string | null }>(lines: readonly T[]): T[] {
  return lines.filter(
    (line) => !line.rejectReason?.startsWith('blocklist:') && !line.rejectReason?.startsWith('artifact:'),
  );
}
