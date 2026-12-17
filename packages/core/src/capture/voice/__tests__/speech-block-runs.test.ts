import { describe, expect, it } from 'vitest';
import type { Step } from '@/core/guides/types';
import { speechBlockRuns } from '../speech-block-runs';
import type { TranscriptLine } from '../types';

const epochMs = 100_000;

function line(start: number, end: number, text: string, stepId: string | null = null): TranscriptLine {
  return { start, end, text, stepId, rejectReason: null };
}

function step(id: string, timestamp: number): Step {
  return {
    id,
    guideId: 'g1',
    index: 0,
    description: '',
    action: 'click',
    url: 'https://example.com',
    timestamp,
  };
}

describe('speechBlockRuns', () => {
  it('groups unattached speech between clicks and keeps the final speech', () => {
    const runs = speechBlockRuns(
      [step('s1', epochMs + 10_000), step('s2', epochMs + 30_000)],
      [
        line(0, 5, 'Вступление до первого клика'),
        line(12, 18, 'Первое пояснение'),
        line(20, 25, 'Продолжение пояснения'),
        line(30, 35, 'Речь во время клика', 's2'),
        line(40, 45, 'Финальное слово'),
      ],
      epochMs,
    );

    expect(runs).toEqual([
      { start: 12, end: 25, text: 'Первое пояснение Продолжение пояснения' },
      { start: 40, end: 45, text: 'Финальное слово' },
    ]);
  });

  it('splits runs that are separated by a long silence', () => {
    const runs = speechBlockRuns([step('s1', epochMs)], [line(1, 2, 'Первый'), line(10, 11, 'Второй')], epochMs);

    expect(runs.map((run) => run.text)).toEqual(['Первый', 'Второй']);
  });

  it('does not materialize rejected or attached lines', () => {
    const runs = speechBlockRuns(
      [step('s1', epochMs)],
      [
        { ...line(1, 2, 'Спасибо за внимание'), rejectReason: 'blocklist:спасибо за внимание' },
        { ...line(3, 4, 'Ааааа'), rejectReason: 'artifact:elongated-character' },
        line(5, 6, 'Речь шага', 's1'),
      ],
      epochMs,
    );

    expect(runs).toEqual([]);
  });

  it('returns every speech run when there are no screenshots', () => {
    const runs = speechBlockRuns([], [line(0, 4, 'Вступление'), line(20, 24, 'Итог')], epochMs);

    expect(runs.map((run) => run.text)).toEqual(['Вступление', 'Итог']);
  });
});
