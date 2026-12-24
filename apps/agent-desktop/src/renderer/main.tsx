import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/shell/ErrorBoundary';
import { applyTheme } from './lib/theme';
import { QuickAskPage } from './pages/QuickAskPage';
import './index.css';

/** Keeps the last runtime/console errors so the diagnostics screenshot can report them. */
function captureDiagnostics(): void {
  const errors: string[] = [];
  window.__diagErrors = errors;
  const push = (message: string) => {
    if (errors.length < 50) errors.push(message.slice(0, 300));
  };
  window.addEventListener('error', (event) => push(event.message || 'error'));
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as Error | unknown;
    push(reason instanceof Error ? reason.message : String(reason));
  });
  const original = console.error;
  console.error = (...args: unknown[]) => {
    push(args.map(String).join(' '));
    original(...args);
  };
}

captureDiagnostics();
// The main process knows the saved theme before the settings reach this page.
const query = new URLSearchParams(window.location.search);
const dark = query.get('theme') === 'dark';
applyTheme(dark ? 'dark' : 'light');

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      {query.get('view') === 'quick' ? <QuickAskPage dark={dark} /> : <App />}
    </ErrorBoundary>
  </React.StrictMode>,
);
