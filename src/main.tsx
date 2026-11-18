import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './style.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
if('serviceWorker' in navigator)window.addEventListener('load',()=>{
  navigator.serviceWorker.getRegistrations().then(registrations=>Promise.all(registrations.map(registration=>registration.unregister()))).catch(()=>{});
  caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('bolsillo-shell-')||key.startsWith('finanzas-shell-')).map(key=>caches.delete(key)))).catch(()=>{});
});
