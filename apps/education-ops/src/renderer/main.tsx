import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

async function boot(): Promise<void> {
  if (import.meta.env.DEV && !window.maxpOps) {
    const { installDevMock } = await import('./devMock');
    installDevMock();
  }
  const container = document.getElementById('root');
  if (container) createRoot(container).render(<App />);
}

void boot();
