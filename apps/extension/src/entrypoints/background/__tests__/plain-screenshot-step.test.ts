import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptureState } from '@/core/capture/machine';
import type { ElementMeta } from '@/core/guides/types';

const saveScreenshot = vi.hoisted(() => vi.fn(async (_screenshot: unknown) => undefined));
const captureVisibleTab = vi.hoisted(() => vi.fn(async (_format?: string, _quality?: number) => ''));

vi.mock('../actor', () => ({
  getActor: () => ({
    getSnapshot: () => ({ value: CaptureState.RECORDING, context: { currentGuideId: 'guide-1', currentUrl: '/' } }),
    send: vi.fn(),
  }),
}));

vi.mock('@/core/guides/service', () => ({
  addStepToGuide: vi.fn(),
  createStep: vi.fn(),
  getStep: vi.fn(),
  getStepsForGuide: vi.fn().mockResolvedValue([]),
  saveScreenshot: saveScreenshot,
  updateScreenshotEdits: vi.fn(),
  updateStepCapture: vi.fn(),
  updateStepDescription: vi.fn(),
  updateStepInputValue: vi.fn(),
}));

vi.mock('@/lib/browser-api/capture-visible-tab', () => ({
  captureVisibleTab: captureVisibleTab,
}));
vi.mock('@/lib/browser-api/local-storage', () => ({
  localStorage: { get: vi.fn().mockResolvedValue({ targetColor: '#4F46E5' }) },
}));
vi.mock('@/core/logger', () => ({ logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../voice', () => ({ getVoiceUpdate: () => ({ phase: 'idle' }), flushNarrationForStep: vi.fn() }));
vi.mock('@/core/capture/ai/description-queue', () => ({ queueDescription: vi.fn() }));
vi.mock('@/core/capture/voice/deferred-descriptions', () => ({ deferDescription: vi.fn() }));
vi.mock('../card', () => ({ withCardHidden: (_tabId: unknown, run: () => Promise<string>) => run() }));
vi.mock('../card-feed', () => ({
  cardFeed: {
    setBusy: vi.fn(),
    setProgress: vi.fn(),
    setPrint: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    reset: vi.fn(),
  },
}));
vi.mock('../describe-dom-step', () => ({ describeDomStep: vi.fn() }));

import { handleCaptureStep } from '../step-pipeline';

const meta: ElementMeta = {
  source: 'dom',
  tag: 'body',
  cssSelector: 'body',
  textContent: null,
  ariaLabel: null,
  placeholder: null,
  altText: null,
  name: null,
  role: null,
  rect: { x: 0, y: 0, width: 0, height: 0 },
  devicePixelRatio: 1,
};

beforeEach(() => {
  saveScreenshot.mockClear();
  captureVisibleTab.mockReset().mockResolvedValue('data:image/jpeg;base64,abc');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ blob: async () => new Blob(['abc'], { type: 'image/jpeg' }) })),
  );
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 800, height: 600, close: vi.fn() })),
  );
});

describe('plain screenshot step', () => {
  it('stores the captured screen without a target frame or bounds', async () => {
    await handleCaptureStep({ guideId: 'guide-1', action: 'screenshot', elementMeta: meta });

    expect(saveScreenshot).toHaveBeenCalledTimes(1);
    const saved = saveScreenshot.mock.calls[0]![0] as {
      bounds?: unknown;
      edits?: { target?: unknown };
      width: number;
      height: number;
    };
    expect(saved.width).toBe(800);
    expect(saved.height).toBe(600);
    expect(saved.bounds).toBeUndefined();
    expect(saved.edits?.target).toBeUndefined();
  });
});
