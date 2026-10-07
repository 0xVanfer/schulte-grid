import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initLocale } from './i18n';
import './styles.css';

// Adopt the saved language (or English) and set the document's lang/dir before
// the first paint, so screen readers and RTL locales are correct immediately.
initLocale();

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
