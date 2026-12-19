import '@/lib/core-env';
import '@/lib/ui-env';
import { migrateLegacyDatabase } from '@clickflow/core/guides/legacy-db';
import ReactDOM from 'react-dom/client';
import { i18n } from '@/lib/i18n';
import { startSidepanelVoiceHost } from '@/lib/voice/start-sidepanel-voice-host';
import { App } from '@/ui/sidepanel/App';
import '@clickflow/ui/global.css';

startSidepanelVoiceHost();

void Promise.all([migrateLegacyDatabase(), i18n.ready()]).finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
});
