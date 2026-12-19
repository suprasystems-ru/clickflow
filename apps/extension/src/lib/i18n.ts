import { i18n as baseI18n, browser } from '#imports';

interface MessageEntry {
  message: string;
}

type MessageMap = Record<string, MessageEntry>;

const LOCALE_FOLDERS: Record<string, string> = {
  ru: 'ru',
  en: 'en',
  'zh-CN': 'zh_CN',
};

const state: { messages: MessageMap | null; loading: Promise<void> | null } = { messages: null, loading: null };

function translateKey(key: string, args: unknown[]): string {
  let subs: string[] | undefined;
  let named: Record<string, unknown> | undefined;
  let count: number | undefined;
  for (const arg of args) {
    if (arg == null) continue;
    if (typeof arg === 'number') count = arg;
    else if (Array.isArray(arg)) subs = arg.map(String);
    else if (typeof arg === 'object') named = arg as Record<string, unknown>;
  }
  if (count != null && !subs) subs = [String(count)];
  const entry = state.messages?.[key.replaceAll('.', '_')];
  if (!entry) {
    const fallback = baseI18n.t as unknown as (name: string, ...rest: unknown[]) => string;
    return fallback(key, ...args);
  }
  let message = entry.message;
  if (count != null) {
    const plural = message.split(' | ');
    if (plural.length === 2) message = plural[count === 1 ? 0 : 1] ?? message;
    else if (plural.length === 3) message = plural[count === 0 || count === 1 ? count : 2] ?? message;
    else message = plural[0] ?? message;
  }
  if (subs?.length) {
    message = message.replace(/\$(?:\$|(\d+))/g, (match, index) =>
      index === undefined ? '$' : (subs?.[Number(index) - 1] ?? match),
    );
  }
  if (named) {
    const values = named;
    message = message.replace(/\\(\{)|\{([A-Za-z0-9_]+)\}/g, (match, escaped, name) =>
      escaped != null ? escaped : Object.hasOwn(values, name) ? String(values[name]) : match,
    );
  }
  return message;
}

export const i18n = {
  t: (key: string, ...args: unknown[]): string => translateKey(key, args),
  ready(): Promise<void> {
    if (state.loading) return state.loading;
    state.loading = (async () => {
      try {
        const stored = (await Promise.resolve(browser?.storage?.local?.get?.('appLanguage'))) as
          | Record<string, unknown>
          | undefined;
        const chosen = stored?.appLanguage;
        const folder = typeof chosen === 'string' ? LOCALE_FOLDERS[chosen] : undefined;
        if (!folder) {
          state.messages = null;
          return;
        }
        const url = browser.runtime.getURL(`_locales/${folder}/messages.json` as never);
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        state.messages = (await response.json()) as MessageMap;
        if (typeof document !== 'undefined') document.documentElement.lang = chosen as string;
      } catch {
        state.messages = null;
      }
    })();
    return state.loading;
  },
};
