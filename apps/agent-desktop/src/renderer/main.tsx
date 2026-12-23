import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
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

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
