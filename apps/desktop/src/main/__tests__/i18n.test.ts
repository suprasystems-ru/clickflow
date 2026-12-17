import { describe, expect, it, vi } from 'vitest';

vi.mock('@clickflow/locales/en.yml', () => ({
  default: {
    desktop: { trayQuit: 'Quit ClickFlow', version: 'Version $1', trayRecording: 'ClickFlow is recording.' },
  },
}));
vi.mock('@clickflow/locales/pt-BR.yml', () => ({ default: { desktop: { trayQuit: 'Sair do ClickFlow' } } }));
vi.mock('@clickflow/locales/de.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/es.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/fr.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/zh-CN.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/ru.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/ja.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/ko.yml', () => ({ default: {} }));
vi.mock('@clickflow/locales/zh-TW.yml', () => ({ default: {} }));

import { mainI18n } from '../i18n';

describe('mainI18n', () => {
  it('matches a regional locale to its language and falls back to English per key', () => {
    mainI18n.setLocale('pt-PT');
    expect(mainI18n.t('desktop.trayQuit')).toBe('Sair do ClickFlow');
    expect(mainI18n.t('desktop.trayRecording')).toBe('ClickFlow is recording.');
    expect(mainI18n.t('desktop.version', ['1.2.0'])).toBe('Version 1.2.0');
    expect(mainI18n.t('desktop.missing')).toBe('desktop.missing');

    mainI18n.setLocale('ja-JP');
    expect(mainI18n.t('desktop.trayQuit')).toBe('Quit ClickFlow');
  });
});
