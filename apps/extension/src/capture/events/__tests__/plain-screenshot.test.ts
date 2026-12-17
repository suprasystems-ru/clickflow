// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => ({
  get: vi.fn(),
}));

vi.mock('@/lib/messaging', () => ({ sendMessage: vi.fn(), onMessage: vi.fn() }));
vi.mock('@/lib/browser-api/local-storage', () => ({
  localStorage: {
    get: (...args: unknown[]) => stored.get(...args),
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

import { fakeBrowser } from 'wxt/testing/fake-browser';
import { sendMessage } from '@/lib/messaging';
import { startCapture } from '../handlers';

let handle: ReturnType<typeof startCapture> | null = null;

async function settle(turns = 16) {
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

function mouseDown(button: number) {
  const event = new MouseEvent('mousedown', {
    bubbles: true,
    cancelable: true,
    button,
    buttons: button === 1 ? 4 : 0,
    clientX: 10,
    clientY: 20,
  });
  document.body.dispatchEvent(event);
  return event;
}

function keyDown(init: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  document.body.dispatchEvent(event);
  return event;
}

function captureCalls() {
  return vi.mocked(sendMessage).mock.calls.filter(([name]) => name === 'captureStep');
}

beforeEach(async () => {
  stored.get.mockReset();
  stored.get.mockResolvedValue({});
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    setTimeout(() => cb(0), 0);
    return 0;
  });
  vi.mocked(sendMessage)
    .mockReset()
    .mockResolvedValue({ stepId: 'step-1' } as never);
  await fakeBrowser.storage.local.clear();
  handle = startCapture('guide-1');
  await settle();
});

afterEach(() => {
  handle?.stop();
  handle = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('plain screenshot binding while recording', () => {
  it('captures a targetless screenshot on a middle mouse click by default', async () => {
    const down = mouseDown(1);
    await settle();

    const calls = captureCalls();
    expect(down.defaultPrevented).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]![1]).toMatchObject({ action: 'screenshot' });
    expect((calls[0]![1] as { elementMeta: { rect: { width: number } } }).elementMeta.rect.width).toBe(0);
  });

  it('does not also write the old auxclick step for the bound mouse button', async () => {
    mouseDown(1);
    const aux = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    document.body.dispatchEvent(aux);
    await settle();

    expect(aux.defaultPrevented).toBe(true);
    expect(captureCalls().map(([, data]) => (data as { action: string }).action)).toEqual(['screenshot']);
  });

  it('captures on the configured keyboard combination and keeps the page from seeing it', async () => {
    handle?.stop();
    stored.get.mockResolvedValue({ plainScreenshotButton: 'Ctrl+Shift+S' });
    handle = startCapture('guide-1');
    await settle();

    let pageSaw = 0;
    document.body.addEventListener('keydown', () => {
      pageSaw += 1;
    });
    const event = keyDown({ code: 'KeyS', key: 'S', ctrlKey: true, shiftKey: true });
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(pageSaw).toBe(0);
    expect(captureCalls()).toHaveLength(1);
    expect(captureCalls()[0]![1]).toMatchObject({ action: 'screenshot' });
  });

  it('can be disabled by clearing the setting', async () => {
    handle?.stop();
    stored.get.mockResolvedValue({ plainScreenshotButton: '' });
    handle = startCapture('guide-1');
    await settle();

    mouseDown(1);
    const aux = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    document.body.dispatchEvent(aux);
    await settle();

    expect(captureCalls().map(([, data]) => (data as { action: string }).action)).toEqual(['auxclick']);
  });

  it('switches the bound mouse button when the setting changes during recording', async () => {
    await fakeBrowser.storage.local.set({ plainScreenshotButton: 'mouse:right' });
    await settle();

    mouseDown(2);
    await settle();

    expect(captureCalls()).toHaveLength(1);
    expect(captureCalls()[0]![1]).toMatchObject({ action: 'screenshot' });
  });
});
