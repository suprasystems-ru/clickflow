import { client } from '@/core/env';
import { formatExamples, resolveExamples } from './examples';
import {
  AI_LANGUAGES,
  GUIDE_META_PROMPT,
  getLanguageSuffix,
  SCREEN_STEP_DESCRIPTION_PROMPT,
  STEP_DESCRIPTION_PROMPT,
} from './prompts';

export type PromptSection = 'steps' | 'guide' | 'synthesis' | 'guideSynthesis';

export interface PromptOverride {
  prompt?: string;
  instructions?: string;
}

export type CustomPrompts = Partial<Record<PromptSection, PromptOverride>>;

export const MAX_INSTRUCTIONS_LENGTH = 500;

export const DEFAULT_SYNTHESIS_PROMPT =
  'Ты технический писатель. Пользователь устно объяснял действие во время записи экрана. Преобразуй его устную реплику и контекст клика в четкую, лаконичную и грамматически выверенную инструкцию для регламента/базы знаний (удали слова-паразиты, междометия, повторы). Отвечай только готовой формулировкой шага без кавычек и вводных слов.';

export const DEFAULT_GUIDE_SYNTHESIS_PROMPT = `Ты главный методист и технический писатель. Перед тобой сырой материал записи сессии: полная стенограмма устной речи автора с таймкодами, скриншоты экрана с таймкодами и текстовые блоки — фрагменты речи, которые шли без скриншотов (или только стенограмма, если скриншотов нет).

Составь обучающий регламент:
1. Для каждого скриншота напиши понятный текст шага — синтез речи автора и того, что видно на экране. Убери слова-паразиты, оговорки и повторы, но сохрани весь смысл и детали.
2. РЕЧЬ ВАЖНА НАРАВНЕ СО СКРИНШОТАМИ: обязательно читай стенограмму целиком и используй сказанное, а не только то, что видно на экране.
3. НИ ОДИН ФРАГМЕНТ РЕЧИ НЕ ЯВЛЯЕТСЯ НЕВАЖНЫМ: не выбрасывай рассуждения, объяснения, примеры, предупреждения и вступление только потому, что они не относятся непосредственно к клику или скриншоту. Весь смысл речи отредактируй и включи в гайд: вступление и общий контекст — в "intro"; относящиеся к экрану или шагу пояснения — в "description" соответствующего шага (можно несколько абзацев); пояснения без скриншота из ТЕКСТОВЫХ БЛОКОВ — в "description" этого текстового блока; финальные слова, итоги и пояснения, не привязанные к конкретному шагу, — в "summary".
4. Если в речи произнесено «Шаг 1», «Шаг 2» и т.п. — это граница шага: фрагмент, к которому относится эта речь, обязан стать шагом с соответствующим текстом.
5. Если в речи произнесено «этот скриншот вставлять в гайд не нужно», «этот шаг не вставлять в гайд» или близкое по смыслу — этот скриншот помечается "delete": true (to_be_deleted — не вставлять в гайд). Текстовый блок — это речь, а не скриншот: его удалять нельзя.
6. ОШИБКИ РАСПОЗНАВАНИЯ РЕЧИ: стенограмма может содержать ошибки транскрибации в названиях сервисов и продуктов (например «Btricks24» вместо «Битрикс24»). Сверяй названия со скриншотами и пиши правильный вариант.
7. Если скриншотов нет — составь гайд только по речи: разбей инструкцию и пояснения на понятные текстовые шаги.
8. ДИРЕКТИВЫ АВТОРА: любые слова в стенограмме, в которых автор обращается к ИИ, нейросети, ассистенту или составителю инструкции, — это директива, а не содержание гайда. Исполни её (заголовок, стиль, тональность, структура, удаление скриншота через "delete": true) и не включай сами слова директивы в текст гайда.
9. ТЕКСТОВЫЕ БЛОКИ: каждый текстовый блок обязан остаться в гайде на своём хронологическом месте, его текст нужно отредактировать и сохранить весь смысл.`;

const DATA_LABEL: Record<PromptSection, string> = {
  steps: 'Step details:',
  guide: 'Steps:',
  synthesis: 'Action & Voice Context:',
  guideSynthesis: 'Raw session:',
};

export function exampleBlocks(section: PromptSection, locale: string): string[] {
  const examples = resolveExamples(locale);
  if (section === 'guide') return [formatExamples(examples.titles), formatExamples(examples.descriptions)];
  if (section === 'synthesis' || section === 'guideSynthesis') return [];
  return [formatExamples(client() === 'desktop' ? examples.screenSteps : examples.steps)];
}

export function defaultPrompt(section: PromptSection, locale: string): string {
  if (section === 'synthesis') {
    return DEFAULT_SYNTHESIS_PROMPT;
  }
  if (section === 'guideSynthesis') {
    return DEFAULT_GUIDE_SYNTHESIS_PROMPT;
  }
  const [first = '', second = ''] = exampleBlocks(section, locale);
  if (section === 'guide') {
    return GUIDE_META_PROMPT.replace('{{titleExamples}}', () => first).replace('{{descriptionExamples}}', () => second);
  }
  const template = client() === 'desktop' ? SCREEN_STEP_DESCRIPTION_PROMPT : STEP_DESCRIPTION_PROMPT;
  return template.replace('{{examples}}', () => first);
}

export function swapExamples(section: PromptSection, text: string, locale: string): string {
  const target = exampleBlocks(section, locale);
  let swapped = text;
  for (const { code } of AI_LANGUAGES) {
    exampleBlocks(section, code).forEach((block, index) => {
      swapped = swapped.replace(block, () => target[index] ?? block);
    });
  }
  return swapped;
}

export function resolvePrompt(section: PromptSection, stored: CustomPrompts | undefined, locale: string): string {
  const saved = stored?.[section]?.prompt;
  if (typeof saved !== 'string' || !saved.trim()) return defaultPrompt(section, locale);
  return swapExamples(section, saved, locale);
}

export function composePrompt(
  section: PromptSection,
  stored: CustomPrompts | undefined,
  locale: string,
  context: string,
): string {
  const prompt = resolvePrompt(section, stored, locale);
  const instructions = (stored?.[section]?.instructions ?? '').trim();
  const instructionPart = instructions ? `\n\nInstructions to follow:\n${instructions}` : '';
  const languageSuffix = getLanguageSuffix(locale);
  return `${prompt}${instructionPart}${languageSuffix}\n\n${DATA_LABEL[section]}\n${context}`;
}
