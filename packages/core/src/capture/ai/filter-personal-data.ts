import { generateText } from 'ai';
import { DEFAULT_PII_PRESETS, PII_PRESET_LABELS, type PiiPresetKey, piiPatternsFor } from '@/core/blur/patterns';
import { localStorage } from '@/core/env';
import { logger } from '@/core/logger';
import { createModel } from './provider';
import { readAiCredentials } from './read-ai-credentials';

const CHUNK_SIZE = 200;
const CHUNK_CONCURRENCY = 4;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (let index = cursor++; index < items.length; index = cursor++) {
      out[index] = await run(items[index]!);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function filterPersonalDataSlots(texts: string[]): Promise<string[]> {
  const unique = [...new Set(texts.map((t) => t.trim()).filter((t) => t.length >= 3))];
  if (unique.length === 0) return [];

  const stored = await localStorage.get(['blurPresets']).catch(() => ({ blurPresets: undefined }));
  const presets: Record<PiiPresetKey, boolean> = {
    ...DEFAULT_PII_PRESETS,
    ...((stored.blurPresets as Partial<Record<PiiPresetKey, boolean>> | undefined) ?? {}),
  };
  const enabledKeys = (Object.keys(presets) as PiiPresetKey[]).filter((k) => presets[k]);
  if (enabledKeys.length === 0) return [];

  const regexes = piiPatternsFor(enabledKeys);
  const regexMatches: string[] = [];
  const remaining: string[] = [];
  for (const text of unique) {
    if (regexes.some((re) => new RegExp(re.source, re.flags).test(text))) regexMatches.push(text);
    else remaining.push(text);
  }

  const keys = await readAiCredentials();
  if (!keys) {
    if (regexMatches.length > 0) return regexMatches;
    throw new Error('Не настроено подключение ИИ для фильтрации персональных данных');
  }
  if (remaining.length === 0) return [...new Set(regexMatches)];

  const categoriesList = enabledKeys.map((k) => `- ${PII_PRESET_LABELS[k]}`).join('\n');
  const systemPrompt = `Ты эксперт по защите персональных данных и коммерческой тайны (152-ФЗ / GDPR).
Перед тобой список УНИКАЛЬНЫХ текстовых фрагментов, собранных со всего экрана веб-приложения.
Определи, какие из этих фрагментов относятся к следующим включенным категориям:
${categoriesList}

НЕ включай в ответ общие названия кнопок ("Создать", "Сохранить"), системные пункты меню ("Задачи", "Сделки", "Календарь", "Настройки"), статусы ("Без срока", "Выполняются сейчас") и даты.
Отвечай СТРОГО в формате JSON-массива точных строк из входного списка, которые нужно скрыть (заблюрить). Пример:
["Иванов Иван Иванович", "ООО «ТЛЦ»", "+7 (912) 345-67-89", "user@example.com"]
Если таких данных нет, верни [].`;

  const model = createModel(keys.provider, keys.model, keys.apiKey, keys.baseUrl, keys.headers);

  const chunks: string[][] = [];
  for (let i = 0; i < remaining.length; i += CHUNK_SIZE) chunks.push(remaining.slice(i, i + CHUNK_SIZE));

  const batches = await mapWithConcurrency(chunks, CHUNK_CONCURRENCY, async (chunk) => {
    try {
      const { text } = await generateText({
        model,
        system: systemPrompt,
        messages: [{ role: 'user', content: JSON.stringify(chunk) }],
        maxOutputTokens: 4096,
      });
      let cleaned = text
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      const first = cleaned.indexOf('[');
      const last = cleaned.lastIndexOf(']');
      if (first !== -1 && last > first) cleaned = cleaned.slice(first, last + 1);
      const parsed = JSON.parse(cleaned);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : ([] as string[]);
    } catch (err) {
      logger.error('Failed to parse PII filter JSON from LLM', err);
      return [] as string[];
    }
  });

  return [...new Set([...regexMatches, ...batches.flat()])];
}
