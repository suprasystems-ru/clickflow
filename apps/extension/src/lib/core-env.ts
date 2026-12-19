import { configureCore } from '@/core/env';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';
import { localStorage } from '@/lib/browser-api/local-storage';
import { i18n } from '@/lib/i18n';

function safeTranslate(key: string, substitutions?: string[]): string {
  try {
    return i18n.t(key as never, substitutions as never);
  } catch {
    return key;
  }
}

configureCore({
  client: 'extension',
  t: safeTranslate,
  assetUrl: (path) => getExtensionURL(path as never),
  storage: localStorage,
});

if (globalThis.document && location.href.startsWith(getExtensionURL('/' as never))) {
  document.documentElement.lang = safeTranslate('meta.locale') || 'ru';
  void i18n.ready();
}
