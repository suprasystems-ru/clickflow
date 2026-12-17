import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  globalThis.BroadcastChannel = class BroadcastChannel {
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    postMessage() {}
    addEventListener() {}
    removeEventListener() {}
    close() {}
    onmessage = null;
    onmessageerror = null;
    dispatchEvent() {
      return true;
    }
  } as unknown as typeof BroadcastChannel;
});

import { db } from '@/core/guides/db';
import { getStepsForGuide, saveTranscript } from '@/core/guides/service';
import type { Guide } from '@/core/guides/types';
import { materializeSpeechBlocks } from '../materialize-speech-blocks';

const epochMs = 100_000;

beforeEach(async () => {
  await db.guides.clear();
  await db.steps.clear();
  await db.transcripts.clear();
});

afterEach(async () => {
  await db.guides.clear();
  await db.steps.clear();
  await db.transcripts.clear();
});

describe('materializeSpeechBlocks', () => {
  it('adds raw speech blocks between screenshots and after the last step', async () => {
    const guide: Guide = {
      id: 'g1',
      title: 'Инструкция',
      createdAt: 1,
      updatedAt: 1,
      stepIds: ['s1', 's2'],
      starred: false,
      deletedAt: null,
    };
    await db.guides.add(guide);
    await db.steps.bulkAdd([
      {
        id: 's1',
        guideId: 'g1',
        index: 0,
        description: 'Клик 1',
        action: 'click',
        url: 'https://example.com',
        timestamp: epochMs + 10_000,
        screenshotId: 'shot-1',
      },
      {
        id: 's2',
        guideId: 'g1',
        index: 1,
        description: 'Клик 2',
        action: 'click',
        url: 'https://example.com',
        timestamp: epochMs + 30_000,
        screenshotId: 'shot-2',
      },
    ]);
    await saveTranscript('g1', {
      epochMs,
      lines: [
        { start: 0, end: 5, text: 'Вступление', stepId: null, rejectReason: null },
        { start: 12, end: 18, text: 'Пояснение между кликами', stepId: null, rejectReason: null },
        { start: 40, end: 45, text: 'Финальное слово', stepId: null, rejectReason: null },
      ],
    });

    await materializeSpeechBlocks('g1');
    const steps = await getStepsForGuide('g1');

    expect(steps.map((step) => ({ id: step.id, kind: step.blockType ?? 'step' }))).toEqual([
      { id: 's1', kind: 'step' },
      { id: steps[1]!.id, kind: 'text' },
      { id: 's2', kind: 'step' },
      { id: steps[3]!.id, kind: 'text' },
    ]);
    expect(steps[1]).toMatchObject({
      blockType: 'text',
      description: 'Пояснение между кликами',
      descriptionSource: 'narration',
      transcriptStart: 12,
      transcriptEnd: 18,
    });
    expect(steps[3]).toMatchObject({
      blockType: 'text',
      description: 'Финальное слово',
      transcriptStart: 40,
      transcriptEnd: 45,
    });
  });
});
