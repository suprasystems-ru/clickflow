import { timelineOriginMs as guideTimelineOriginMs } from '@/core/guides/transcript';
import type { Guide, GuideTranscript, Step } from '@/core/guides/types';
import type { CaptureInsert } from './capture-insert';

const MS_PER_S = 1000;

export interface ContinuePoint {
  anchorMs: number;
  originMs: number;
  atIndex: number;
}

export function continuePoint(
  guide: Guide,
  steps: readonly Step[],
  transcripts: readonly GuideTranscript[],
): ContinuePoint {
  const lastStepMs = steps.at(-1)?.timestamp ?? guide.createdAt;
  const lastSpokenMs = transcripts.reduce((latest, row) => {
    for (const line of row.lines) latest = Math.max(latest, row.epochMs + line.end * MS_PER_S);
    return latest;
  }, guide.createdAt);
  return {
    anchorMs: Math.max(lastStepMs, lastSpokenMs),
    originMs: guideTimelineOriginMs(guide.createdAt, transcripts, steps[0]?.timestamp),
    atIndex: steps.length,
  };
}

export function continueInsert(
  guide: Guide,
  steps: readonly Step[],
  transcripts: readonly GuideTranscript[],
): CaptureInsert {
  const point = continuePoint(guide, steps, transcripts);
  return {
    insertTargetGuideId: guide.id,
    insertAtIndex: point.atIndex,
    afterStep: steps.slice(0, point.atIndex).filter((step) => step.blockType === undefined).length,
    timelineAnchorMs: point.anchorMs,
    timelineOriginMs: point.originMs,
  };
}

export function timelineShiftMs(anchorMs: number, sessionStartMs: number): number {
  return anchorMs - sessionStartMs;
}
