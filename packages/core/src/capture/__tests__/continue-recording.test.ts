import { describe, expect, it } from 'vitest';
import type { Guide, GuideTranscript, Step } from '@/core/guides/types';
import { continueInsert, continuePoint, timelineShiftMs } from '../continue-recording';

const EPOCH = 1_700_000_000_000;

const guide: Guide = {
  id: 'g1',
  title: 'Saved',
  createdAt: EPOCH,
  updatedAt: EPOCH,
  stepIds: [],
  starred: false,
  deletedAt: null,
};

function step(id: string, timestamp: number): Step {
  return {
    id,
    guideId: 'g1',
    index: 0,
    description: 'Click',
    action: 'click',
    url: '',
    timestamp,
  };
}

function transcript(epochMs: number, ends: number[]): GuideTranscript {
  return {
    id: 't1',
    guideId: 'g1',
    epochMs,
    createdAt: epochMs,
    lines: ends.map((end, index) => ({
      start: end - 1,
      end,
      text: `line ${index}`,
      stepId: null,
      rejectReason: null,
    })),
  };
}

describe('continuePoint', () => {
  it('anchors continuation after the later of the last step and the last spoken line', () => {
    const point = continuePoint(guide, [step('s1', EPOCH + 30_000)], [transcript(EPOCH, [20, 45])]);

    expect(point).toEqual({ anchorMs: EPOCH + 45_000, originMs: EPOCH, atIndex: 1 });
  });

  it('anchors at the last step when it is later than speech', () => {
    const point = continuePoint(guide, [step('s1', EPOCH + 30_000)], [transcript(EPOCH, [20])]);

    expect(point.anchorMs).toBe(EPOCH + 30_000);
  });

  it('starts at zero for an empty guide', () => {
    const point = continuePoint(guide, [], []);

    expect(point).toEqual({ anchorMs: EPOCH, originMs: EPOCH, atIndex: 0 });
  });
});

describe('continueInsert', () => {
  it('appends the new recording and carries its timeline anchor and origin', () => {
    const insert = continueInsert(guide, [step('s1', EPOCH + 10_000), step('s2', EPOCH + 25_000)], []);

    expect(insert).toEqual({
      insertTargetGuideId: 'g1',
      insertAtIndex: 2,
      afterStep: 2,
      timelineAnchorMs: EPOCH + 25_000,
      timelineOriginMs: EPOCH,
    });
  });
});

describe('timelineShiftMs', () => {
  it('maps wall time of the new session onto the previous timeline position', () => {
    expect(timelineShiftMs(EPOCH + 45_000, EPOCH + 3_600_000)).toBe(-3_555_000);
  });
});
