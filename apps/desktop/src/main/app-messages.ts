import type { Messages } from '@clickflow/core/i18n/translate';
import de from '@clickflow/locales/de.yml';
import en from '@clickflow/locales/en.yml';
import es from '@clickflow/locales/es.yml';
import fr from '@clickflow/locales/fr.yml';
import ja from '@clickflow/locales/ja.yml';
import ko from '@clickflow/locales/ko.yml';
import ptBR from '@clickflow/locales/pt-BR.yml';
import ru from '@clickflow/locales/ru.yml';
import zhCN from '@clickflow/locales/zh-CN.yml';
import zhTW from '@clickflow/locales/zh-TW.yml';
import type { AppLocale } from './app-locale';

export const APP_MESSAGES: Record<AppLocale, Messages> = {
  en: en as Messages,
  de: de as Messages,
  es: es as Messages,
  fr: fr as Messages,
  'pt-BR': ptBR as Messages,
  'zh-CN': zhCN as Messages,
  ru: ru as Messages,
  ja: ja as Messages,
  ko: ko as Messages,
  'zh-TW': zhTW as Messages,
};
