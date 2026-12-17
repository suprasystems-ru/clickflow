import { i18n } from '@clickflow/core/env';
import { defaultFooterLine } from '@clickflow/core/export/branding';

export const footerPresets = () => [
  defaultFooterLine(),
  i18n.t('settings.footerPresetConfidential'),
  i18n.t('settings.footerPresetNoDistribute'),
];
