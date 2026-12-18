import { iniciarAuto } from './auto';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { initSync } from './sync/firebase';

registerSW({ immediate: true });
initSync();
iniciarAuto();
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
