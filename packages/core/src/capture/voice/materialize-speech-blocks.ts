import {
  deleteSteps,
  getStepsForGuide,
  getTranscripts,
  insertBlock,
  updateStepDescription,
} from '@/core/guides/service';
import type { Step } from '@/core/guides/types';
import { speechBlockRuns } from './speech-block-runs';

function rangeKey(start: number, end: number): string {
  return `${start.toFixed(3)}:${end.toFixed(3)}`;
}

function isOwnSpeechBlock(step: Step): boolean {
  return step.blockType === 'text' && step.transcriptStart !== undefined && step.transcriptEnd !== undefined;
}

export async function materializeSpeechBlocks(guideId: string): Promise<void> {
  const [steps, transcripts] = await Promise.all([getStepsForGuide(guideId), getTranscripts(guideId)]);
  const epochMs = transcripts[0]?.epochMs ?? 0;
  const lines = transcripts.flatMap((row) => row.lines);
  const runs = speechBlockRuns(steps, lines, epochMs);
  const wanted = new Map(runs.map((run) => [rangeKey(run.start, run.end), run]));

  const existing = steps.filter(isOwnSpeechBlock);
  const existingByRange = new Map(existing.map((step) => [rangeKey(step.transcriptStart!, step.transcriptEnd!), step]));

  const stale = existing.filter(
    (step) => !wanted.has(rangeKey(step.transcriptStart!, step.transcriptEnd!)) && step.descriptionSource !== 'manual',
  );
  await deleteSteps(
    guideId,
    stale.map((step) => step.id),
  );

  for (const [key, run] of wanted) {
    const current = existingByRange.get(key);
    if (current) {
      if (current.descriptionSource !== 'manual' && current.description !== run.text) {
        await updateStepDescription(current.id, run.text, 'narration');
      }
      continue;
    }
    const ordered = await getStepsForGuide(guideId);
    const atMs = epochMs + run.start * 1000;
    const atIndex = ordered.filter((step) => step.timestamp <= atMs).length;
    await insertBlock(guideId, atIndex, 'text', run.text, {
      timestamp: atMs,
      transcriptStart: run.start,
      transcriptEnd: run.end,
      descriptionSource: 'narration',
    });
  }
}
