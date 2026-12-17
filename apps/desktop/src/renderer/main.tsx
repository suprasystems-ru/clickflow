import './core-env';
import './ui-env';
import './capture-host';
import { migrateLegacyDatabase } from '@clickflow/core/guides/legacy-db';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

void migrateLegacyDatabase().finally(() => {
  createRoot(document.getElementById('root') as HTMLElement).render(<App />);
});
