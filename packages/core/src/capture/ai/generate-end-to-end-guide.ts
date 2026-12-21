import { generateText } from 'ai';
import { localStorage } from '@/core/env';
import { formatOffset } from '@/core/guides/transcript';
import { logger } from '@/core/logger';
import { DEFAULT_GUIDE_SYNTHESIS_PROMPT } from './custom-prompts';
import { createModel } from './provider';
import { readAiCredentials } from './read-ai-credentials';

const GUIDE_SYNTHESIS_TIMEOUT_MS = 10 * 60_000;

interface GuideSynthesisStep {
  stepId: string;
  description: string;
  delete?: boolean;
}

export interface GuideSynthesisResult {
  title: string;
  intro: string;
  summary: string;
  steps: GuideSynthesisStep[];
}

export interface TranscriptSnippet {
  start: number;
  end: number;
  text: string;
}

export interface RawCandidateStep {
  stepId: string;
  timestamp: number;
  timeLabel: string;
  dataUrl?: string;
}

export interface RawTextBlock {
  blockId: string;
  timestamp: number;
  timeLabel: string;
  text: string;
}

function readStepId(record: Record<string, unknown>): string {
  const raw = record.stepId ?? record.id ?? record.step_id ?? record.step ?? record.screenshotId;
  return typeof raw === 'string' ? raw : typeof raw === 'number' ? String(raw) : '';
}

function normalizeSteps(parsedSteps: readonly unknown[], allowSpeechOnly: boolean): GuideSynthesisStep[] {
  const steps: GuideSynthesisStep[] = [];

  for (const raw of parsedSteps) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const stepId = readStepId(record).trim();
    if (!stepId && !allowSpeechOnly) continue;

    const del = record.delete === true;
    const description = typeof record.description === 'string' ? record.description.trim() : '';
    if (!del && !description) {
      throw new Error('Ошибка разбора ответа ИИ: пустой текст шага');
    }

    steps.push({ stepId, description, delete: del });
  }

  return steps;
}

const END_TO_END_GUIDE_CONTRACT = `ПРАВИЛА ФОРМАТА ОТВЕТА (фиксированные, не изменяются):
1. Верни СТРОГО валидный JSON-объект без какого-либо сопроводительного текста и без markdown-разметки:
{
  "title": "Название инструкции",
  "intro": "Вводный абзац / цель процесса",
  "summary": "Итоги, финальные слова и пояснения, не привязанные к шагу",
  "steps": [
    {
      "stepId": "<ID скриншота или текстового блока; пустая строка только для шагов только по речи>",
      "description": "Текст шага",
      "delete": false
    }
  ]
}
2. СОСТАВ И ПОРЯДОК (КРИТИЧНО): если в материале есть СКРИНШОТЫ и/или ТЕКСТОВЫЕ БЛОКИ, то каждый скриншот из списка и каждый текстовый блок из списка должны присутствовать в "steps" ровно один раз и в том же хронологическом порядке, что и в материале. Не добавляй дополнительные шаги с пустым "stepId" и не придумывай новые ID. Решение об удалении скриншота принимаешь ты: паразитный скриншот (всплывший попап, клик мимо, дубль кадра) или прямо названный ненужным — "delete": true, у всех остальных скриншотов — "delete": false. Текстовый блок удалять запрещено: для него всегда "delete": false, а его текст обязан быть отредактирован и включён в гайд. Если скриншотов и текстовых блоков нет, "steps" — это шаги, составленные только по речи, а "stepId" оставляй пустой строкой.
3. ПРАВИЛО ПРО stepId (КРИТИЧНО): при наличии скриншотов и/или текстовых блоков "stepId" — точная копия ID из соответствующего списка. "<ID>" в шаблоне выше — заготовка формата, а не значение: не копируй заготовку и не придумывай свои ID. При отсутствии скриншотов и текстовых блоков "stepId" — пустая строка.
4. ПРАВИЛО О ПОЛНОТЕ РЕЧИ (КРИТИЧНО): ни один фрагмент стенограммы не является неважным. Нельзя отбрасывать рассуждения, объяснения, примеры, предупреждения, вступление или итоги только потому, что они не описывают клик или скриншот. Весь смысл речи должен быть отредактирован (без слов-паразитов и повторов) и включён в гайд: вступление и общий контекст — в "intro"; пояснения к экрану или шагу — в "description" соответствующего шага (допускаются несколько абзацев); пояснения без скриншота, уже выделенные в ТЕКСТОВЫЕ БЛОКИ, — в "description" этого текстового блока; финальные слова, итоги и пояснения, не привязанные к конкретному шагу, — в "summary". Не переноси текст текстового блока в другой шаг и не выбрасывай его.
5. ПРАВИЛО О ДИРЕКТИВАХ (КРИТИЧНО): любые слова в стенограмме, в которых автор обращается к ИИ, нейросети, ассистенту или составителю инструкции («ИИ, ...», «нейросеть, ...», «составитель инструкции, ...», «не включай этот скриншот в гайд», «удали этот шаг», «сделай заголовок ...», «напиши ...», «переформулируй ...», «сделай текст короче» и т.п.), — это директива, а не содержание гайда. Обязательно исполни директиву (удаление скриншота через "delete": true, заголовок, тональность, структура, акценты) и полностью исключи слова директивы из "title", "intro", "summary" и "description". При противоречии директивы правилам формата ответа приоритет у правил формата.
6. Для каждого шага и текстового блока с "delete": false поле "description" должно быть непустым.`;

export async function generateEndToEndGuide(input: {
  guideTitle: string;
  candidates: RawCandidateStep[];
  textBlocks?: RawTextBlock[];
  transcripts: TranscriptSnippet[];
}): Promise<GuideSynthesisResult | null> {
  const keys = await readAiCredentials();
  if (!keys) {
    throw new Error('Не заполнены URL сервера, API-ключ или модель ИИ в настройках');
  }

  const { guideTitle, candidates, transcripts } = input;
  const textBlocks = input.textBlocks ?? [];

  const settings = await localStorage.get(['aiPrompts']);
  const custom = settings.aiPrompts?.guideSynthesis;
  const body =
    typeof custom?.prompt === 'string' && custom.prompt.trim() ? custom.prompt.trim() : DEFAULT_GUIDE_SYNTHESIS_PROMPT;
  const instructions = typeof custom?.instructions === 'string' ? custom.instructions.trim() : '';
  const systemPrompt = `${body}${instructions ? `\n\nInstructions to follow:\n${instructions}` : ''}\n\n${END_TO_END_GUIDE_CONTRACT}`;

  const transcriptText =
    transcripts.length > 0
      ? transcripts.map((t) => `[${formatOffset(t.start)} – ${formatOffset(t.end)}] ${t.text}`).join('\n')
      : '(Устная речь отсутствует)';

  const screenshotList =
    candidates.length > 0
      ? candidates.map((c) => `- ID: ${c.stepId} [${c.timeLabel}]`).join('\n')
      : '(Скриншоты отсутствуют — сформируй гайд только по речи)';
  const blockList =
    textBlocks.length > 0
      ? textBlocks.map((b) => `- ID: ${b.blockId} [${b.timeLabel}]\n  Текст: ${b.text}`).join('\n')
      : '(Текстовых блоков без скриншотов нет)';

  const textPayload = `СТЕНОГРАММА РЕЧИ АВТОРА С ТАЙМКОДАМИ:
${transcriptText}

СКРИНШОТЫ С ТАЙМКОДАМИ:
${screenshotList}

ТЕКСТОВЫЕ БЛОКИ (речь автора без скриншотов, в хронологическом порядке):
${blockList}`;

  const model = createModel(keys.provider, keys.model, keys.apiKey, keys.baseUrl, keys.headers);
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), GUIDE_SYNTHESIS_TIMEOUT_MS);

  const userContent: Array<{ type: 'text'; text: string } | { type: 'image'; image: string }> = [
    { type: 'text', text: textPayload },
  ];

  for (const c of candidates) {
    if (c.dataUrl) {
      userContent.push({
        type: 'text',
        text: `--- Экран ID: ${c.stepId} [${c.timeLabel}] ---`,
      });
      userContent.push({
        type: 'image',
        image: c.dataUrl,
      });
    }
  }

  let rawJson = '';

  try {
    const { text } = await generateText({
      model,
      system: systemPrompt,
      messages: [{ role: 'user', content: userContent }],
      maxOutputTokens: 32000,
      abortSignal: deadline.signal,
    });
    rawJson = text;
  } catch (multimodalErr) {
    logger.warn('Multimodal guide synthesis failed, falling back to text-only', multimodalErr);
    try {
      const { text } = await generateText({
        model,
        system: systemPrompt,
        messages: [{ role: 'user', content: [{ type: 'text', text: textPayload }] }],
        maxOutputTokens: 32000,
        abortSignal: deadline.signal,
      });
      rawJson = text;
    } catch (textErr) {
      logger.error('Text-only guide synthesis also failed', textErr);
      clearTimeout(timer);
      if (deadline.signal.aborted) {
        throw new Error(`ИИ не ответил за ${Math.round(GUIDE_SYNTHESIS_TIMEOUT_MS / 60_000)} минут`);
      }
      const msg = textErr instanceof Error ? textErr.message : String(textErr);
      throw new Error(`Ошибка запроса к ИИ (${keys.baseUrl || keys.provider}, модель ${keys.model}): ${msg}`);
    }
  }
  clearTimeout(timer);

  let parsed: GuideSynthesisResult;
  try {
    let cleaned = rawJson
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
    parsed = JSON.parse(cleaned) as GuideSynthesisResult;
  } catch (parseErr) {
    logger.error('Failed to parse guide synthesis JSON from LLM', parseErr, rawJson);
    const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
    throw new Error(`Ошибка разбора ответа ИИ: ${msg}`);
  }

  if (!Array.isArray(parsed.steps)) {
    throw new Error('Ошибка разбора ответа ИИ: нет массива steps');
  }

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : guideTitle || 'Инструкция',
    intro: typeof parsed.intro === 'string' ? parsed.intro : '',
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
    steps: normalizeSteps(parsed.steps, candidates.length === 0 && textBlocks.length === 0),
  };
}
