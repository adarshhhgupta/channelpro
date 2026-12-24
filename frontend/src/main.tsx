import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reportError } from './workspace/api';
import './index.css';

window.addEventListener('error', (e) => e.error && reportError(e.message, e.error?.stack));
window.addEventListener('unhandledrejection', (e) => reportError(String(e.reason?.message || e.reason), e.reason?.stack));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// On the real site a small helper keeps the files, so it opens quickly and even without a connection.
// While somebody works on the code it would only be in the way.
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
  else void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((one) => void one.unregister()));
}
