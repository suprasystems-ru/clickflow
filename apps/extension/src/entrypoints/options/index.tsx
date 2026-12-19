import '@/lib/core-env';
import '@/lib/ui-env';
import ReactDOM from 'react-dom/client';
import { i18n } from '@/lib/i18n';
import { App } from '@/ui/options/App';
import '@/ui/options/index.css';

void i18n.ready().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
});
