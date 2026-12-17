import { describe, expect, it, vi } from 'vitest';
import { SYNTHESIS_SYSTEM_PROMPT, synthesizeStepNarration } from '../synthesize-step-narration';

const mockGenerateText = vi.fn();
vi.mock('ai', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
}));

vi.mock('../read-ai-credentials', () => ({
  readAiCredentials: vi.fn().mockResolvedValue({
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'sk-test',
    baseUrl: undefined,
    headers: undefined,
  }),
}));

describe('synthesizeStepNarration', () => {
  it('calls generateText with technical writer prompt, speech and screenshot', async () => {
    mockGenerateText.mockResolvedValueOnce({ text: 'Нажмите кнопку "Сохранить" в правом верхнем углу' });

    const result = await synthesizeStepNarration({
      spokenText: 'ну тут короче кликаем по зеленой кнопке сохранить',
      actionContext: 'Клик по button.save',
      screenshotDataUrl: 'data:image/png;base64,mockdata',
    });

    expect(result).toBe('Нажмите кнопку "Сохранить" в правом верхнем углу');
    expect(mockGenerateText).toHaveBeenCalledWith(
      expect.objectContaining({
        system: SYNTHESIS_SYSTEM_PROMPT,
        messages: [
          expect.objectContaining({
            role: 'user',
            content: expect.arrayContaining([
              expect.objectContaining({ type: 'text' }),
              expect.objectContaining({ type: 'image', image: 'data:image/png;base64,mockdata' }),
            ]),
          }),
        ],
      }),
    );
  });

  it('falls back to text-only if multimodal image request fails', async () => {
    mockGenerateText
      .mockRejectedValueOnce(new Error('Model does not support vision'))
      .mockResolvedValueOnce({ text: 'Введите пароль администратора' });

    const result = await synthesizeStepNarration({
      spokenText: 'вбиваем пароль админа',
      actionContext: 'Ввод в input#pwd',
      screenshotDataUrl: 'data:image/png;base64,mockdata',
    });

    expect(result).toBe('Введите пароль администратора');
    expect(mockGenerateText).toHaveBeenCalledTimes(2);
  });

  it('returns null if spokenText is empty', async () => {
    const result = await synthesizeStepNarration({ spokenText: '   ' });
    expect(result).toBeNull();
  });
});
