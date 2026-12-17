import { describe, expect, it } from 'vitest';
import { buildStepWindows } from '../step-windows';

const EPOCH = 1_000_000;

describe('buildStepWindows', () => {
  it('returns nothing for no steps', () => {
    expect(buildStepWindows([], EPOCH, 30)).toEqual([]);
  });

  it('gives the first step the interval from 0 when click occurs within 3 seconds', () => {
    const [window] = buildStepWindows([{ stepId: 'a', timestamp: EPOCH + 2000 }], EPOCH, 4);
    expect(window).toEqual({ stepId: 'a', from: 0, to: 4 });
  });

  it('allocates speech before (T0 - 1.5s) as intro when initial pause exceeds 3 seconds', () => {
    const [window] = buildStepWindows([{ stepId: 'a', timestamp: EPOCH + 5000 }], EPOCH, 5);
    // 5.0 - 1.5 = 3.5s start
    expect(window).toEqual({ stepId: 'a', from: 3.5, to: 5 });
  });

  it('anticipates next click by 1.5 seconds between steps', () => {
    const windows = buildStepWindows(
      [
        { stepId: 'a', timestamp: EPOCH + 2000 },
        { stepId: 'b', timestamp: EPOCH + 7000 },
      ],
      EPOCH,
      7,
    );
    // step a: [0, 7.0 - 1.5 = 5.5]
    // step b: [5.5, 7.0]
    expect(windows).toEqual([
      { stepId: 'a', from: 0, to: 5.5 },
      { stepId: 'b', from: 5.5, to: 7 },
    ]);
  });

  it('extends the last window to the end of the recording so trailing narration is kept', () => {
    const windows = buildStepWindows(
      [
        { stepId: 'a', timestamp: EPOCH + 2000 },
        { stepId: 'b', timestamp: EPOCH + 7000 },
      ],
      EPOCH,
      21.5,
    );
    expect(windows).toEqual([
      { stepId: 'a', from: 0, to: 5.5 },
      { stepId: 'b', from: 5.5, to: 21.5 },
    ]);
  });

  it('gives a single step under 3s the whole recording', () => {
    expect(buildStepWindows([{ stepId: 'a', timestamp: EPOCH + 2000 }], EPOCH, 12)).toEqual([
      { stepId: 'a', from: 0, to: 12 },
    ]);
  });

  it('sorts unordered marks before building windows', () => {
    const windows = buildStepWindows(
      [
        { stepId: 'b', timestamp: EPOCH + 7000 },
        { stepId: 'a', timestamp: EPOCH + 2000 },
      ],
      EPOCH,
      9,
    );
    expect(windows.map((w) => w.stepId)).toEqual(['a', 'b']);
  });

  it('clamps a step recorded before the audio epoch to a zero-width window at zero', () => {
    const windows = buildStepWindows(
      [
        { stepId: 'a', timestamp: EPOCH - 5000 },
        { stepId: 'b', timestamp: EPOCH + 3000 },
      ],
      EPOCH,
      3,
    );
    expect(windows[0]!.from).toBe(0);
  });

  it('never produces a window that ends before it starts', () => {
    const windows = buildStepWindows(
      [
        { stepId: 'a', timestamp: EPOCH + 4000 },
        { stepId: 'b', timestamp: EPOCH + 4000 },
        { stepId: 'c', timestamp: EPOCH + 1000 },
      ],
      EPOCH,
      5,
    );
    for (const window of windows) expect(window.to).toBeGreaterThanOrEqual(window.from);
  });

  it('leaves no gap between consecutive windows', () => {
    const windows = buildStepWindows(
      [
        { stepId: 'a', timestamp: EPOCH + 1000 },
        { stepId: 'b', timestamp: EPOCH + 2000 },
        { stepId: 'c', timestamp: EPOCH + 3000 },
      ],
      EPOCH,
      10,
    );
    for (let i = 1; i < windows.length; i += 1) expect(windows[i]!.from).toBe(windows[i - 1]!.to);
  });
});
