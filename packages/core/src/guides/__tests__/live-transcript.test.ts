import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  globalThis.BroadcastChannel = class BroadcastChannel {
    name = 'test';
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

import { db } from '../db';
import { appendLiveTranscript, clearLiveTranscripts, getTranscripts, saveTranscript } from '../service';
import { mergeTranscripts, visibleTranscriptLines } from '../transcript';

const EPOCH = 1_700_000_000_000;

function segment(text: string, start: number, end: number) {
  return { start, end, text, stepId: null, rejectReason: null };
}

beforeEach(async () => {
  await db.guides.add({
    id: 'g1',
    title: 'Guide',
    createdAt: EPOCH,
    updatedAt: EPOCH,
    stepIds: [],
    starred: false,
    deletedAt: null,
  });
});

afterEach(async () => {
  await db.guides.clear();
  await db.transcripts.clear();
});

describe('live transcript lines', () => {
  it('keeps lines visible in the timeline as soon as they arrive', async () => {
    await appendLiveTranscript('g1', EPOCH, segment('Откройте сделку', 0, 2));
    await appendLiveTranscript('g1', EPOCH, segment('и нажмите кнопку', 2, 4));

    const rows = await getTranscripts('g1');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.live).toBe(true);
    expect(visibleTranscriptLines(mergeTranscripts(rows, EPOCH)).map((line) => line.text)).toEqual([
      'Откройте сделку',
      'и нажмите кнопку',
    ]);
  });

  it('ignores a repeated segment from the same session', async () => {
    const line = segment('Откройте сделку', 0, 2);
    await appendLiveTranscript('g1', EPOCH, line);
    await appendLiveTranscript('g1', EPOCH, line);

    expect((await getTranscripts('g1'))[0]?.lines).toHaveLength(1);
  });

  it('replaces provisional lines with the exact transcription when it lands', async () => {
    await appendLiveTranscript('g1', EPOCH, segment('Откройте сделку', 0, 2));
    await appendLiveTranscript('g1', EPOCH, segment('нажмите кнопку', 2, 4));
    await saveTranscript('g1', {
      epochMs: EPOCH,
      lines: [
        { start: 0, end: 2, text: 'Откройте сделку', stepId: 's1', rejectReason: null },
        { start: 2, end: 4, text: 'и нажмите кнопку', stepId: 's1', rejectReason: null },
      ],
    });

    const rows = await getTranscripts('g1');
    expect(rows.filter((row) => row.live)).toHaveLength(0);
    expect(visibleTranscriptLines(mergeTranscripts(rows, EPOCH)).map((line) => line.text)).toEqual([
      'Откройте сделку',
      'и нажмите кнопку',
    ]);
  });

  it('keeps live lines outside a mid-recording slice until the rest is transcribed', async () => {
    await appendLiveTranscript('g1', EPOCH, segment('Откройте сделку', 0, 2));
    await appendLiveTranscript('g1', EPOCH, segment('нажмите кнопку', 2, 4));
    await saveTranscript('g1', {
      epochMs: EPOCH,
      lines: [{ start: 0, end: 2, text: 'Откройте сделку', stepId: 's1', rejectReason: null }],
    });

    const rows = await getTranscripts('g1');
    expect(rows.some((row) => row.live)).toBe(true);
    expect(visibleTranscriptLines(mergeTranscripts(rows, EPOCH)).map((line) => line.text)).toEqual([
      'Откройте сделку',
      'нажмите кнопку',
    ]);
  });

  it('drops the remaining provisional row once the final transcription arrives', async () => {
    await appendLiveTranscript('g1', EPOCH, segment('Откройте сделку', 0, 2));
    await saveTranscript('g1', {
      epochMs: EPOCH,
      lines: [{ start: 0, end: 2, text: 'Откройте сделку', stepId: 's1', rejectReason: null }],
    });
    await clearLiveTranscripts('g1');

    expect((await getTranscripts('g1')).filter((row) => row.live)).toHaveLength(0);
  });
});
