import { absoluteSeconds, type StepWindow } from './types';

const MS_PER_S = 1000;
export const SPEECH_ANTICIPATION_SECONDS = 1.5;
export const INTRO_THRESHOLD_SECONDS = 3.0;

export interface StepMark {
  stepId: string;
  timestamp: number;
}

export function buildStepWindows(
  marks: StepMark[],
  audioEpochMs: number,
  durationSeconds: number,
  speechAnticipationSeconds: number = SPEECH_ANTICIPATION_SECONDS,
): StepWindow[] {
  if (marks.length === 0) return [];

  const sorted = [...marks].sort((a, b) => a.timestamp - b.timestamp);
  const clickTimes = sorted.map((m) => Math.max(0, (m.timestamp - audioEpochMs) / MS_PER_S));

  const windows: StepWindow[] = [];
  const firstClick = clickTimes[0]!;

  // When pause to first click > 3.0s, speech before (firstClick - anticipation) is intro monologue.
  // Otherwise, the first step starts from 0.
  let currentFrom = firstClick > INTRO_THRESHOLD_SECONDS ? Math.max(0, firstClick - speechAnticipationSeconds) : 0;

  for (let i = 0; i < sorted.length; i++) {
    const nextClick = i + 1 < clickTimes.length ? clickTimes[i + 1]! : null;
    let nextTo: number;

    if (nextClick !== null) {
      nextTo = Math.max(currentFrom, nextClick - speechAnticipationSeconds);
    } else {
      nextTo = Math.max(currentFrom, Math.max(clickTimes[i]!, durationSeconds));
    }

    windows.push({
      stepId: sorted[i]!.stepId,
      from: absoluteSeconds(currentFrom),
      to: absoluteSeconds(nextTo),
    });

    currentFrom = nextTo;
  }

  return windows;
}
