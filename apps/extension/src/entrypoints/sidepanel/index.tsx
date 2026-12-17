import '@/lib/core-env';
import '@/lib/ui-env';
import { migrateLegacyDatabase } from '@clickflow/core/guides/legacy-db';
import ReactDOM from 'react-dom/client';
import { startSidepanelVoiceHost } from '@/lib/voice/start-sidepanel-voice-host';
import { App } from '@/ui/sidepanel/App';
import '@clickflow/ui/global.css';

startSidepanelVoiceHost();

void migrateLegacyDatabase().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
});
