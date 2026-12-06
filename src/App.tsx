import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Redirect, Route } from 'react-router-dom';
import { AlertProvider } from './components/AppAlert';
import { OrderAlerts } from './components/OrderAlerts';
import { SyncToaster } from './components/SyncToaster';
import { AppProvider, useApp } from './context/AppContext';
import { homeFor } from './lib/permissions';
import PanelLayout from './panel/PanelLayout';
import Login from './panel/pages/Login/Login';

setupIonicReact({ mode: 'md' });

// /panel y rutas desconocidas: a la primera pantalla del rol (Inventario no tiene Caja)
function Home() {
  const { user } = useApp();
  return <Redirect to={user ? homeFor(user.role) : '/panel/login'} />;
}

export default function App() {
  return (
    <AppProvider>
      <IonApp>
        <AlertProvider>
          <IonReactRouter>
            <IonRouterOutlet>
              <Route exact path="/panel/login" component={Login} />
              <Route
                path="/panel/:section(caja|pedidos|venta-completada|inventario|ventas|clientes|corte|dispositivos|configuracion)"
                render={() => <PanelLayout />}
              />
              <Route exact path="/panel" component={Home} />
              <Route component={Home} />
            </IonRouterOutlet>
            <OrderAlerts />
          </IonReactRouter>
          <SyncToaster />
        </AlertProvider>
      </IonApp>
    </AppProvider>
  );
}
