// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { browser } from '#imports';
import { i18n } from '../i18n';

describe('extension i18n', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads the UI language picked in settings and formats its messages', async () => {
    Object.assign(browser.storage.local, { get: vi.fn(async () => ({ appLanguage: 'zh-CN' })) });
    Object.assign(browser.runtime, { getURL: (path: string) => `chrome-extension://id/${path}` });
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            settings_title: { message: '设置' },
            guide_stepCount: { message: '共 $1 步' },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await i18n.ready();
    expect(fetchMock).toHaveBeenCalledWith('chrome-extension://id/_locales/zh_CN/messages.json');
    expect(i18n.t('settings.title')).toBe('设置');
    expect(i18n.t('guide.stepCount', ['3'])).toBe('共 3 步');
    expect(document.documentElement.lang).toBe('zh-CN');
  });
});
