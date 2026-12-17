import { browser } from '#imports';
import type { Settings, SettingsKey } from '@/core/guides/types';

export const localStorage = {
  get: <K extends SettingsKey>(keys: readonly K[]) => {
    if (!browser?.storage?.local) return Promise.resolve({} as Partial<Pick<Settings, K>>);
    return browser.storage.local.get(keys as unknown as K) as Promise<Partial<Pick<Settings, K>>>;
  },
  set: (items: Partial<Settings>) => {
    if (!browser?.storage?.local) return Promise.resolve();
    return browser.storage.local.set(items);
  },
};
