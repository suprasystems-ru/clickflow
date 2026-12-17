import { describeStep } from '@/core/capture/ai/describe-step';
import { type DOMContext, serializeDOMContext } from '@/core/capture/dom/context';
import { clearStepAiPending } from '@/core/guides/service';

export async function describeDomStep(stepId: string, domContext: DOMContext): Promise<void> {
  const { text } = await describeStep(serializeDOMContext(domContext));
  await clearStepAiPending(stepId, text ?? undefined);
}
