import { beforeEach, describe, expect, it, vi } from 'vitest';

const executeScript = vi.fn();
const queryTabs = vi.fn();
const sendMessageToTab = vi.fn();

vi.mock('@/lib/browser-api/execute-script', () => ({
  executeScript: (...args: unknown[]) => executeScript(...args),
}));
vi.mock('@/lib/browser-api/query-tabs', () => ({ queryTabs: (...args: unknown[]) => queryTabs(...args) }));
vi.mock('@/lib/browser-api/send-message-to-tab', () => ({
  sendMessageToTab: (tabId: number, msg: unknown) => sendMessageToTab(tabId, msg),
}));

vi.mock('@clickflow/core/logger', () => ({ logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import {
  broadcastAttachCapture,
  broadcastClearBlur,
  broadcastDetachCaptureAndFlush,
  broadcastDismissBlur,
  isInjectableTab,
} from '../tab-manager';

function typesSent(): string[] {
  return sendMessageToTab.mock.calls.map(([, msg]) => (msg as { type: string }).type);
}

beforeEach(() => {
  vi.clearAllMocks();
  queryTabs.mockResolvedValue([
    { id: 1, url: 'https://a.test' },
    { id: 2, url: 'https://b.test' },
  ]);
  sendMessageToTab.mockResolvedValue(undefined);
});

describe('blur broadcasts', () => {
  it('dismiss asks every tab to close the overlay and keep the masks', async () => {
    await broadcastDismissBlur();
    expect(typesSent()).toEqual(['DISMISS_BLUR', 'DISMISS_BLUR']);
  });

  it('clear asks every tab to remove the masks', async () => {
    await broadcastClearBlur();
    expect(typesSent()).toEqual(['CLEAR_BLUR', 'CLEAR_BLUR']);
  });
});

describe('broadcastDetachCaptureAndFlush', () => {
  it('waits for every tab to answer before resolving', async () => {
    let answered = 0;
    sendMessageToTab.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            answered++;
            resolve(undefined);
          }, 5);
        }),
    );

    await broadcastDetachCaptureAndFlush();

    expect(answered).toBe(2);
    expect(typesSent()).toEqual(['DETACH_CAPTURE', 'DETACH_CAPTURE']);
  });

  it('resolves even when a tab never answers', async () => {
    sendMessageToTab.mockImplementation(() => new Promise(() => {}));
    await expect(broadcastDetachCaptureAndFlush()).resolves.toBeUndefined();
  });

  it('resolves when a tab rejects', async () => {
    sendMessageToTab.mockRejectedValue(new Error('no receiving end'));
    await expect(broadcastDetachCaptureAndFlush()).resolves.toBeUndefined();
  });
});

describe('broadcastAttachCapture', () => {
  it('asks every injectable tab to attach and skips the rest', async () => {
    queryTabs.mockResolvedValue([
      { id: 1, url: 'https://a.test' },
      { id: 2, url: 'chrome://extensions' },
      { id: 3, url: 'https://b.test' },
    ]);

    await broadcastAttachCapture('guide-1');

    expect(sendMessageToTab.mock.calls).toEqual([
      [1, { type: 'ATTACH_CAPTURE', guideId: 'guide-1' }],
      [3, { type: 'ATTACH_CAPTURE', guideId: 'guide-1' }],
    ]);
    expect(executeScript).not.toHaveBeenCalled();
  });

  it('injects the content script and retries when the tab does not answer', async () => {
    queryTabs.mockResolvedValue([{ id: 1, url: 'https://a.test' }]);
    sendMessageToTab.mockRejectedValueOnce(new Error('Receiving end does not exist.')).mockResolvedValueOnce(undefined);

    await broadcastAttachCapture('guide-1');

    expect(executeScript).toHaveBeenCalledWith(1, ['/content-scripts/content.js']);
    expect(sendMessageToTab.mock.calls).toEqual([
      [1, { type: 'ATTACH_CAPTURE', guideId: 'guide-1' }],
      [1, { type: 'ATTACH_CAPTURE', guideId: 'guide-1' }],
    ]);
  });

  it('keeps attaching to the other tabs when one of them fails', async () => {
    queryTabs.mockResolvedValue([
      { id: 1, url: 'https://a.test' },
      { id: 2, url: 'https://b.test' },
    ]);
    sendMessageToTab.mockRejectedValue(new Error('no receiving end'));
    executeScript.mockRejectedValue(new Error('cannot inject'));

    await expect(broadcastAttachCapture('guide-1')).resolves.toBeUndefined();

    expect(executeScript).toHaveBeenCalledWith(1, ['/content-scripts/content.js']);
    expect(executeScript).toHaveBeenCalledWith(2, ['/content-scripts/content.js']);
  });
});

describe('isInjectableTab', () => {
  it.each([
    ['https://example.com', true],
    ['http://localhost:3000', true],
    ['chrome://extensions', false],
    ['chrome-extension://abc/fullview.html', false],
    ['about:blank', false],
    ['https://chrome.google.com/webstore/detail/abc', false],
    ['https://chromewebstore.google.com/detail/abc', false],
    ['', false],
  ])('%s → %s', (url, expected) => {
    expect(isInjectableTab({ url })).toBe(expected);
  });
});
