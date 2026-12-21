import {
  addStepToGuide,
  clearStepAiPending,
  createStep,
  deleteStep,
  getStepsForGuide,
  insertBlock,
  updateGuideDescription,
  updateGuideTitle,
  updateStepDescription,
} from '@/core/guides/service';
import type { Step } from '@/core/guides/types';
import type { GuideSynthesisResult } from './generate-end-to-end-guide';

export async function applyGuideSynthesis(guideId: string, result: GuideSynthesisResult): Promise<void> {
  if (result.title) await updateGuideTitle(guideId, result.title);
  if (result.intro) await updateGuideDescription(guideId, result.intro);

  const existing = await getStepsForGuide(guideId);
  const existingById = new Map(existing.map((step) => [step.id, step]));
  const doomed = result.steps
    .filter((step) => step.delete === true && existingById.get(step.stepId)?.blockType === undefined)
    .map((step) => step.stepId);

  for (const stepId of doomed) await deleteStep(guideId, stepId);

  for (const step of result.steps) {
    if (step.delete === true) continue;
    const current = existingById.get(step.stepId);
    if (
      current &&
      (current.blockType === undefined || current.blockType === 'text') &&
      step.description !== current.description
    ) {
      await updateStepDescription(step.stepId, step.description, 'ai');
    } else if (current?.aiPending === true) {
      await clearStepAiPending(step.stepId);
    }
  }

  const remaining = await getStepsForGuide(guideId);
  const url = remaining.find((step) => step.url)?.url ?? '';
  let nextIndex = remaining.length;

  for (const step of result.steps) {
    if (step.delete === true) continue;
    if (step.stepId !== '') continue;
    if (existingById.has(step.stepId)) continue;
    const description = step.description.trim();
    if (!description) continue;
    const stepId = crypto.randomUUID();
    const created: Step = {
      id: stepId,
      guideId,
      index: nextIndex,
      description,
      action: 'text',
      url,
      timestamp: Date.now() + nextIndex,
      descriptionSource: 'ai',
    };
    nextIndex += 1;
    await createStep(created);
    await addStepToGuide(guideId, stepId);
  }

  const summary = result.summary.trim();
  if (!summary) return;

  const afterSteps = await getStepsForGuide(guideId);
  const summaryBlock = afterSteps.find((step) => step.blockType === 'callout' && step.descriptionSource === 'ai');
  if (summaryBlock) {
    if (summaryBlock.description !== summary) await updateStepDescription(summaryBlock.id, summary, 'ai');
    return;
  }

  const blockId = await insertBlock(guideId, afterSteps.length, 'callout', summary);
  await updateStepDescription(blockId, summary, 'ai');
}
