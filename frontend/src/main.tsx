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
