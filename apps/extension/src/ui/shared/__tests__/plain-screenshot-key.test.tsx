// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}));

vi.mock('@/lib/browser-api/local-storage', () => ({
  localStorage: {
    get: (...args: unknown[]) => stored.get(...args),
    set: (...args: unknown[]) => stored.set(...args),
  },
}));

import { PlainScreenshotKey } from '../PlainScreenshotKey';

beforeEach(() => {
  stored.get.mockReset().mockResolvedValue({});
  stored.set.mockReset().mockResolvedValue(undefined);
});

describe('PlainScreenshotKey', () => {
  it('shows the middle mouse button by default', async () => {
    render(<PlainScreenshotKey />);

    expect(await screen.findByText('settings.plainScreenshotMiddle')).toBeTruthy();
  });

  it('records a mouse button chosen in settings', async () => {
    render(<PlainScreenshotKey />);
    const trigger = await screen.findByText('settings.plainScreenshotMiddle');

    fireEvent.click(trigger);
    fireEvent.mouseDown(window, { button: 2 });
    await waitFor(() => expect(stored.set).toHaveBeenCalledWith({ plainScreenshotButton: 'mouse:right' }));
    expect(screen.getByText('settings.plainScreenshotRight')).toBeTruthy();
  });

  it('records a keyboard combination chosen in settings', async () => {
    render(<PlainScreenshotKey />);
    const trigger = await screen.findByText('settings.plainScreenshotMiddle');

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { code: 'KeyS', key: 'S', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(stored.set).toHaveBeenCalledWith({ plainScreenshotButton: 'Ctrl+Shift+S' }));
    expect(screen.getByText('Ctrl+Shift+S')).toBeTruthy();
  });

  it('allows clearing the binding', async () => {
    stored.get.mockResolvedValue({ plainScreenshotButton: 'mouse:right' });
    render(<PlainScreenshotKey />);
    await screen.findByText('settings.plainScreenshotRight');
    const clear = screen.getByRole('button', { name: 'desktop.shortcutClear' });

    fireEvent.click(clear);
    await waitFor(() => expect(stored.set).toHaveBeenCalledWith({ plainScreenshotButton: '' }));
    expect(screen.getByText('settings.shortcutNotSet')).toBeTruthy();
  });
});
