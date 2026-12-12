import React from 'react'; import { createRoot } from 'react-dom/client';
import App from './App'; import './index.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);

if ('serviceWorker' in navigator) {
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return; reloading = true; window.location.reload();
  });
  void navigator.serviceWorker.getRegistration().then(reg => {
    if (!reg) return;
    const check = () => { void reg.update().catch(() => {}); };
    check();
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  }).catch(() => {});
}
