import { describe, expect, it } from 'vitest';
import { normalizeMatchText, redactRectForSlot, textMatchesPii } from '../pii-match';

describe('normalizeMatchText', () => {
  it('folds case, ё, quotes, nbsp and whitespace', () => {
    expect(normalizeMatchText('Ёлка   «Кедр»')).toBe('елка "кедр"');
    expect(normalizeMatchText('Иванов\u00a0Иван')).toBe('иванов иван');
  });
});

describe('textMatchesPii', () => {
  it('matches the exact normalized string', () => {
    expect(textMatchesPii('Иванов Иван Иванович', ['иванов иван иванович'])).toBe(true);
    expect(textMatchesPii('Иванов  Иван', ['Иванов Иван'])).toBe(true);
  });

  it('matches a pii string inside a longer slot', () => {
    expect(textMatchesPii('Клиент: +7 (978) 255-34-71 (основной)', ['+7 (978) 255-34-71'])).toBe(true);
  });

  it('matches a slot that is a fragment of a pii string', () => {
    expect(textMatchesPii('Иванов Иван', ['Иванов Иван Иванович'])).toBe(true);
  });

  it('ignores noise strings under three characters', () => {
    expect(textMatchesPii('ок', ['ок'])).toBe(false);
  });

  it('rejects unrelated text', () => {
    expect(textMatchesPii('Откройте раздел Доставка', ['Иванов Иван Иванович'])).toBe(false);
  });
});

describe('redactRectForSlot', () => {
  const shot = { width: 2000, height: 1000, pixelRatio: 2 };

  it('scales viewport coordinates by the capture pixel ratio', () => {
    const rect = redactRectForSlot({ text: 'a', x: 10, y: 20, w: 100, h: 30 }, shot);
    expect(rect).toEqual({ x: 18, y: 38, w: 204, h: 64 });
  });

  it('falls back to the viewport ratio when no pixel ratio is stored', () => {
    const rect = redactRectForSlot(
      { text: 'a', x: 10, y: 20, w: 100, h: 30, vw: 1000, vh: 500 },
      {
        width: 2000,
        height: 1000,
      },
    );
    expect(rect).toEqual({ x: 18, y: 38, w: 204, h: 64 });
  });

  it('clamps a slot that hangs off the image', () => {
    const rect = redactRectForSlot({ text: 'a', x: -50, y: -5, w: 100, h: 20 }, shot);
    expect(rect.x).toBe(0);
    expect(rect.y).toBe(0);
    expect(rect.x + rect.w).toBeLessThanOrEqual(shot.width);
    expect(rect.y + rect.h).toBeLessThanOrEqual(shot.height);
  });

  it('clamps a slot that overflows the right edge', () => {
    const rect = redactRectForSlot({ text: 'a', x: 990, y: 10, w: 100, h: 20 }, shot);
    expect(rect.x + rect.w).toBeLessThanOrEqual(shot.width);
  });
});
