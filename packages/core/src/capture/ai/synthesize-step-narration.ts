import { generateText } from 'ai';
import { localStorage } from '@/core/env';
import { logger } from '@/core/logger';
import { type CustomPrompts, DEFAULT_SYNTHESIS_PROMPT } from './custom-prompts';
import { createModel } from './provider';
import { readAiCredentials } from './read-ai-credentials';
import { unwrapQuotes } from './text';

export const SYNTHESIS_SYSTEM_PROMPT = DEFAULT_SYNTHESIS_PROMPT;

export interface SynthesizeStepInput {
  spokenText: string;
  actionContext?: string;
  screenshotDataUrl?: string;
}

export async function synthesizeStepNarration(input: SynthesizeStepInput): Promise<string | null> {
  const keys = await readAiCredentials();
  if (!keys) return null;

  const { spokenText, actionContext, screenshotDataUrl } = input;
  if (!spokenText.trim()) return null;

  const settings = await localStorage.get(['aiPrompts', 'aiLanguage']);
  const customPrompts = settings.aiPrompts as CustomPrompts | undefined;
  const custom = customPrompts?.synthesis?.prompt?.trim();
  const instructions = (customPrompts?.synthesis?.instructions ?? '').trim();
  const basePrompt = custom || DEFAULT_SYNTHESIS_PROMPT;
  const systemPrompt = instructions ? `${basePrompt}\n\nИнструкции:\n${instructions}` : basePrompt;

  const userPromptText = [
    actionContext ? `Контекст действия на экране: ${actionContext}` : '',
    `Устная речь пользователя: "${spokenText}"`,
    'Сформулируй итоговый текст шага:',
  ]
    .filter(Boolean)
    .join('\n');

  const model = createModel(keys.provider, keys.model, keys.apiKey, keys.baseUrl, keys.headers);

  // If screenshot is provided, try multimodal call first
  if (screenshotDataUrl) {
    try {
      const { text } = await generateText({
        model,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text' as const, text: userPromptText },
              { type: 'image' as const, image: screenshotDataUrl },
            ],
          },
        ],
        maxOutputTokens: 512,
      });
      const clean = unwrapQuotes(text);
      if (clean) return clean;
    } catch (err) {
      logger.warn('AI multimodal synthesis failed, falling back to text-only', err);
    }
  }

  // Text-only fallback
  try {
    const { text } = await generateText({
      model,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPromptText }],
      maxOutputTokens: 512,
    });
    return unwrapQuotes(text) || null;
  } catch (err) {
    logger.error('AI step narration synthesis failed', err);
    return null;
  }
}
