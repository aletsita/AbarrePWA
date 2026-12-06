import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';

import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

import '@fontsource-variable/inter';
// Poppins para títulos, precios y el nombre «Abarré»
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import './theme/variables.css';
import './theme/global.css';

import App from './App';
import { initTheme } from './lib/theme';
import { installModalStack } from './components/modalStack';
import { OFFLINE_KEYS } from './context/AppContext';
import { cargarDatos } from './lib/cacheStore';

initTheme();
installModalStack();

registerSW({ immediate: true });

// Primero se cargan de Cache Storage los datos guardados en este equipo; luego arranca la caja
cargarDatos(OFFLINE_KEYS).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
