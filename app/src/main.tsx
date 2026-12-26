import '@fontsource-variable/inter/wght.css';
import 'uplot/dist/uPlot.min.css';
import './styles/tokens.css';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PUBLIC_DEMO } from './edition';
import { ErrorBoundary } from './ui/ErrorBoundary';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

if (PUBLIC_DEMO) document.documentElement.dataset.edition = 'demo';

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary fallback={<p role="alert">Bulut Solar Vision could not start. Reload the page.</p>}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
