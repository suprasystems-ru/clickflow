// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { localStorage } from '@clickflow/core/env';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureUi } from '../../../env';
import { AppLanguageSettings } from '../AppLanguageSettings';

Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
Element.prototype.scrollIntoView = () => {};
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const relocalise = vi.fn();

beforeEach(async () => {
  relocalise.mockReset();
  configureUi({
    tabs: { create: async () => null },
    ai: { rewriteSelection: async () => ({}) as never, describeGuide: async () => ({}) as never },
    relocalise,
  });
  await localStorage.set({ appLanguage: 'system' });
});

describe('AppLanguageSettings', () => {
  it('offers Russian, English and Chinese and saves the pick', async () => {
    render(<AppLanguageSettings />);
    const trigger = screen.getByRole('combobox', { name: 'desktop.appLanguage' });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(await screen.findByRole('option', { name: 'Русский' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'English' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '简体中文' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: '简体中文' }));
    await waitFor(async () => expect((await localStorage.get(['appLanguage'])).appLanguage).toBe('zh-CN'));
    expect(relocalise).toHaveBeenCalled();
  });
});
