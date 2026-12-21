import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localStorage } from '@/core/env';
import { generateEndToEndGuide } from '../generate-end-to-end-guide';

const mockGenerateText = vi.fn();
vi.mock('ai', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
}));

vi.mock('../read-ai-credentials', () => ({
  readAiCredentials: vi.fn().mockResolvedValue({
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'sk-test',
    baseUrl: 'https://byesu.com',
  }),
}));

interface RecordedCall {
  system?: string;
  messages: Array<{ role: string; content: unknown }>;
}

function recordedCall(index = 0): RecordedCall {
  return mockGenerateText.mock.calls[index]![0] as RecordedCall;
}

function systemPrompt(call: RecordedCall): string {
  expect(call.messages.some((message) => message.role === 'system')).toBe(false);
  return call.system ?? '';
}

function userText(call: RecordedCall): string {
  const content = call.messages[0]!.content as Array<{ type: string; text?: string }>;
  return content
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n');
}

describe('generateEndToEndGuide', () => {
  beforeEach(async () => {
    mockGenerateText.mockReset();
    await localStorage.set({ aiPrompts: {} });
  });

  it('gives up on a model that never answers, so the editor stops spinning', async () => {
    vi.useFakeTimers();
    mockGenerateText.mockImplementation(
      ({ abortSignal }: { abortSignal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          if (abortSignal?.aborted) {
            reject(new Error('aborted'));
            return;
          }
          abortSignal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const run = generateEndToEndGuide({ guideTitle: 'Guide', candidates: [], transcripts: [] });
    const settled = run.then(
      () => 'resolved' as const,
      (err: Error) => err.message,
    );

    await vi.advanceTimersByTimeAsync(600_001);
    await expect(settled).resolves.toContain('не ответил');
    vi.useRealTimers();
  });

  it('sends only raw screenshots with timecodes and raw transcript with timecodes', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция по созданию договора',
        intro: 'В данном руководстве описан процесс создания рамочного договора с контрагентом.',
        steps: [
          { stepId: 's1', description: 'Откройте карточку компании', delete: false },
          { stepId: 's3', description: 'Создайте новый договор', delete: false },
        ],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись 26.11',
      candidates: [
        { stepId: 's1', timestamp: 1000, timeLabel: '0:01', dataUrl: 'data:image/png;base64,111' },
        { stepId: 's2', timestamp: 3000, timeLabel: '0:03', dataUrl: 'data:image/png;base64,222' },
        { stepId: 's3', timestamp: 7000, timeLabel: '0:07', dataUrl: 'data:image/png;base64,333' },
      ],
      transcripts: [
        { start: 0, end: 5, text: 'Привет всем, сегодня разберем как оформлять договоры.' },
        { start: 6, end: 12, text: 'Вот открыли и создаем договор.' },
      ],
    });

    const call = recordedCall();
    const text = userText(call);
    expect(text).toContain('[0:00 – 0:05] Привет всем, сегодня разберем как оформлять договоры.');
    expect(text).toContain('[0:06 – 0:12] Вот открыли и создаем договор.');
    expect(text).toContain('- ID: s1 [0:01]');
    expect(text).toContain('- ID: s3 [0:07]');
    expect(text).not.toContain('Действие');
    expect(text).not.toContain('Запись 26.11');

    const images = (call.messages[0]!.content as Array<{ type: string }>).filter((part) => part.type === 'image');
    expect(images).toHaveLength(3);

    expect(result?.steps.map((s) => s.stepId)).toEqual(['s1', 's3']);
  });

  it('passes speech text blocks with ids and texts and keeps them in the fixed contract', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: 'Введение',
        steps: [
          { stepId: 's1', description: 'Откройте список', delete: false },
          { stepId: 'b1', description: 'Пояснение между шагами.', delete: false },
          { stepId: 's2', description: 'Сохраните данные', delete: false },
        ],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [
        { stepId: 's1', timestamp: 1000, timeLabel: '0:01' },
        { stepId: 's2', timestamp: 5000, timeLabel: '0:05' },
      ],
      textBlocks: [
        {
          blockId: 'b1',
          timestamp: 3000,
          timeLabel: '0:02–0:04',
          text: 'Сырое пояснение без скриншота.',
        },
      ],
      transcripts: [],
    });

    const text = userText(recordedCall());
    expect(text).toContain('ТЕКСТОВЫЕ БЛОКИ');
    expect(text).toContain('- ID: b1 [0:02–0:04]');
    expect(text).toContain('Текст: Сырое пояснение без скриншота.');
    expect(systemPrompt(recordedCall())).toContain('ТЕКСТОВЫЕ БЛОКИ');
    expect(systemPrompt(recordedCall())).toContain('Текстовый блок удалять запрещено');
    expect(systemPrompt(recordedCall())).toContain('ПРАВИЛО О ДИРЕКТИВАХ');
    expect(systemPrompt(recordedCall())).toContain('приоритет у правил формата');
    expect(result?.steps.map((s) => s.stepId)).toEqual(['s1', 'b1', 's2']);
  });

  it('ignores the narration prompt override saved in settings', async () => {
    await localStorage.set({ aiPrompts: { synthesis: { prompt: 'МАРКЕР_ДИКТОВКИ: отвечай одной фразой' } } });
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [{ stepId: 's1', description: 'Откройте список', delete: false }],
      }),
    });

    await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01' }],
      transcripts: [],
    });

    const system = systemPrompt(recordedCall());
    expect(system).toContain('Btricks24');
    expect(system).not.toContain('МАРКЕР_ДИКТОВКИ');
  });

  it('tells the model to read the transcript and honour spoken step markers and skip phrases', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [{ stepId: 's1', description: 'Откройте список', delete: false }],
      }),
    });

    await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01' }],
      transcripts: [],
    });

    const system = systemPrompt(recordedCall());
    expect(system).toContain('стенограмму целиком');
    expect(system).toContain('«Шаг 1»');
    expect(system).toContain('"delete": true');
    expect(system).toContain('«Btricks24»');
  });

  it('uses the edited guide synthesis prompt and always keeps the fixed JSON contract', async () => {
    await localStorage.set({
      aiPrompts: { guideSynthesis: { prompt: 'МОЙ ПРОМПТ: выделяй шаги из реплик «Шаг 1»' } },
    });
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [{ stepId: 's1', description: 'Откройте список', delete: false }],
      }),
    });

    await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01' }],
      transcripts: [],
    });

    const system = systemPrompt(recordedCall());
    expect(system).toContain('МОЙ ПРОМПТ: выделяй шаги из реплик «Шаг 1»');
    expect(system).toContain('"stepId"');
    expect(system).toContain('"delete"');
    expect(system).toContain('ПРАВИЛО ПРО stepId');
  });

  it('falls back to the default body when the stored synthesis prompt is blank', async () => {
    await localStorage.set({ aiPrompts: { guideSynthesis: { prompt: '   ' } } });
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [{ stepId: 's1', description: 'Откройте список', delete: false }],
      }),
    });

    await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01' }],
      transcripts: [],
    });

    const system = systemPrompt(recordedCall());
    expect(system).toContain('«Шаг 1»');
    expect(system).toContain('ПРАВИЛО ПРО stepId');
  });

  it('returns the summary of closing remarks and non-step explanations', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: 'Введение',
        summary: 'В конце напоминаем проверять договор перед отправкой.',
        steps: [{ stepId: 's1', description: 'Откройте список', delete: false }],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01' }],
      transcripts: [{ start: 0, end: 2, text: 'Проверяйте договор перед отправкой.' }],
    });

    expect(result?.summary).toBe('В конце напоминаем проверять договор перед отправкой.');
  });

  it('builds a guide from speech alone when there are no screenshots', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Как оформить договор',
        intro: 'Разбираем порядок оформления.',
        summary: 'Главное — проверить реквизиты.',
        steps: [
          { description: 'Проверьте карточку контрагента', delete: false },
          { description: 'Заполните реквизиты договора', delete: false },
        ],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [],
      transcripts: [
        { start: 0, end: 5, text: 'Сначала проверяем карточку контрагента.' },
        { start: 6, end: 12, text: 'Потом заполняем реквизиты договора.' },
      ],
    });

    expect(result?.steps.map((step) => ({ stepId: step.stepId, description: step.description }))).toEqual([
      { stepId: '', description: 'Проверьте карточку контрагента' },
      { stepId: '', description: 'Заполните реквизиты договора' },
    ]);
    expect(result?.summary).toBe('Главное — проверить реквизиты.');
    expect(userText(recordedCall())).toContain('Скриншоты отсутствуют');
    expect(systemPrompt(recordedCall())).toContain('только по речи');
  });

  it('keeps all spoken explanations in the guide instead of dropping non-step speech', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: 'Введение',
        summary: '',
        steps: [{ stepId: 's1', description: 'Откройте список', delete: false }],
      }),
    });

    await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01' }],
      transcripts: [{ start: 0, end: 120, text: 'Подробно объясняю, почему важен этот порядок.' }],
    });

    const system = systemPrompt(recordedCall());
    expect(system).toContain('ни один фрагмент');
    expect(system).toContain('summary');
    expect(system).toContain('пояснения');
  });

  it('keeps the model title, intro, stepId order and descriptions verbatim', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция по созданию договора',
        intro: 'Вводный абзац.',
        steps: [
          { stepId: 'step-b', description: 'Нажмите Сохранить\n\nПроверьте данные', delete: false },
          { stepId: 'step-a', description: 'Откройте список', delete: false },
        ],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [
        { stepId: 'step-a', timestamp: 1000, timeLabel: '0:01' },
        { stepId: 'step-b', timestamp: 2000, timeLabel: '0:02' },
      ],
      transcripts: [],
    });

    expect(result?.title).toBe('Инструкция по созданию договора');
    expect(result?.intro).toBe('Вводный абзац.');
    expect(result?.steps.map((s) => s.stepId)).toEqual(['step-b', 'step-a']);
    expect(result?.steps.map((s) => s.description)).toEqual([
      'Нажмите Сохранить\n\nПроверьте данные',
      'Откройте список',
    ]);
  });

  it('passes the model delete decision through untouched', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [
          { stepId: 'step-a', description: 'Первый', delete: false },
          { stepId: 'step-b', description: 'Попап', delete: true },
          { stepId: 'step-c', description: 'Третий' },
        ],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [
        { stepId: 'step-a', timestamp: 1000, timeLabel: '0:01' },
        { stepId: 'step-b', timestamp: 2000, timeLabel: '0:02' },
        { stepId: 'step-c', timestamp: 3000, timeLabel: '0:03' },
      ],
      transcripts: [],
    });

    expect(result?.steps.map((s) => s.delete)).toEqual([false, true, false]);
  });

  it('throws instead of silently keeping a step without text', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [
          { stepId: 'step-a', description: 'Откройте список', delete: false },
          { stepId: 'step-b', description: '   ', delete: false },
        ],
      }),
    });

    await expect(
      generateEndToEndGuide({
        guideTitle: 'Запись',
        candidates: [
          { stepId: 'step-a', timestamp: 1000, timeLabel: '0:01' },
          { stepId: 'step-b', timestamp: 2000, timeLabel: '0:02' },
        ],
        transcripts: [],
      }),
    ).rejects.toThrow('Ошибка разбора ответа ИИ');
  });

  it('drops entries with no stepId instead of inventing one', async () => {
    mockGenerateText.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Инструкция',
        intro: '',
        steps: [
          { description: 'Без идентификатора', delete: false },
          { stepId: 'step-b', description: 'Второй', delete: false },
        ],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Запись',
      candidates: [
        { stepId: 'step-a', timestamp: 1000, timeLabel: '0:01' },
        { stepId: 'step-b', timestamp: 2000, timeLabel: '0:02' },
      ],
      transcripts: [],
    });

    expect(result?.steps.map((s) => s.stepId)).toEqual(['step-b']);
  });

  it('throws instead of silently guessing when the model answers with prose', async () => {
    mockGenerateText.mockResolvedValueOnce({ text: 'Вот ваш гайд:\nШаг 1. Откройте список' });

    await expect(
      generateEndToEndGuide({
        guideTitle: 'Запись',
        candidates: [{ stepId: 'step-a', timestamp: 1000, timeLabel: '0:01' }],
        transcripts: [],
      }),
    ).rejects.toThrow('Ошибка разбора ответа ИИ');
  });

  it('falls back to text-only if image payload is rejected', async () => {
    mockGenerateText.mockRejectedValueOnce(new Error('Images not supported by model')).mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Быстрый гайд',
        intro: 'Введение',
        steps: [{ stepId: 's1', description: 'Шаг 1', delete: false }],
      }),
    });

    const result = await generateEndToEndGuide({
      guideTitle: 'Тест',
      candidates: [{ stepId: 's1', timestamp: 1000, timeLabel: '0:01', dataUrl: 'data:image/png;base64,111' }],
      transcripts: [{ start: 0, end: 2, text: 'текст' }],
    });

    expect(result).not.toBeNull();
    expect(result?.title).toBe('Быстрый гайд');
    expect(mockGenerateText).toHaveBeenCalledTimes(2);
  });
});
