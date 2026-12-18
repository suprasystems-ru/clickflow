import { synthesizeStepNarration } from '@/core/capture/ai/synthesize-step-narration';
import { blobToBase64 } from '@/core/export/utils';
import {
  applyNarrationToSteps,
  clearLiveTranscripts,
  findExistingStepIds,
  getGuide,
  getScreenshotsForSteps,
  getStep,
  saveTranscript,
  updateGuideDescription,
  updateStepDescription,
} from '@/core/guides/service';
import { logger } from '@/core/logger';
import { renderScreenshot } from '@/core/screenshot/render';
import { discardDeferred } from './deferred-descriptions';
import { type NarrationUpdate, narrationUpdates } from './narration-updates';
import type { NarrationResult } from './types';

async function polishNarratedSteps(updates: readonly NarrationUpdate[]): Promise<void> {
  for (const update of updates) {
    try {
      const step = await getStep(update.stepId);
      if (!step) continue;
      let dataUrl: string | undefined;
      if (step.screenshotId) {
        const screenshots = await getScreenshotsForSteps([step.screenshotId]);
        const screenshot = screenshots.get(step.id);
        if (screenshot) {
          const rendered = await renderScreenshot(screenshot, { format: 'image/png' });
          const b64 = await blobToBase64(rendered);
          dataUrl = `data:image/png;base64,${b64}`;
        }
      }
      const context = step.elementMeta?.name || step.action;
      const polished = await synthesizeStepNarration({
        spokenText: update.description,
        actionContext: context,
        screenshotDataUrl: dataUrl,
      });
      if (polished) {
        await updateStepDescription(step.id, polished, 'ai');
        logger.info('voice: step description polished by AI', { stepId: step.id, polished });
      }
    } catch (err) {
      logger.warn('voice: AI narration polish failed for step', update.stepId, err);
    }
  }
}

export async function applyNarrationResult(
  guideId: string,
  result: NarrationResult,
  final = false,
): Promise<NarrationUpdate[]> {
  await saveTranscript(guideId, result.transcript).catch((error: unknown) =>
    logger.warn('voice: the transcript could not be stored', error),
  );
  if (final && result.transcript.lines.length > 0) {
    await clearLiveTranscripts(guideId).catch((error: unknown) =>
      logger.warn('voice: live transcript lines could not be cleared', error),
    );
  }
  if (result.introText) {
    try {
      const guide = await getGuide(guideId);
      if (guide && !guide.guide.description?.trim()) {
        await updateGuideDescription(guideId, result.introText);
      }
    } catch (error) {
      logger.warn('voice: intro text could not be set on guide', error);
    }
  }
  const surviving = await findExistingStepIds(result.descriptions.map((entry) => entry.stepId));
  const updates = narrationUpdates(result, surviving);
  await applyNarrationToSteps(updates, result.transcript.epochMs);
  discardDeferred(
    guideId,
    updates.map((update) => update.stepId),
  );
  void polishNarratedSteps(updates).catch((err) => logger.warn('voice: background polishNarratedSteps failed', err));
  return updates;
}
