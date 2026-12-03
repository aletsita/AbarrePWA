import {
  IonButton,
  IonContent,
  IonIcon,
  IonLabel,
  IonPage,
  IonSegment,
  IonSegmentButton,
  useIonRouter,
} from '@ionic/react';
import {
  alertCircleOutline,
  barcodeOutline,
  callOutline,
  cloudOfflineOutline,
  lockClosedOutline,
  mailOutline,
  personOutline,
  phonePortraitOutline,
  storefrontOutline,
  walletOutline,
} from 'ionicons/icons';
import { useEffect, useState } from 'react';
import { Redirect } from 'react-router-dom';
import { BrandMark, BrandWord } from '../../../components/Brand';
import { TextField } from '../../../components/Form';
import { useApp } from '../../../context/AppContext';
import { homeFor } from '../../../lib/permissions';
import './Login.css';

// crear: personal que el dueño dio de alta sin contraseña (entrar respondió sin-contrasena)
type Mode = 'entrar' | 'registro' | 'crear';

export default function Login() {
  const { user, login, registerStore, createPassword } = useApp();
  const router = useIonRouter();
  const [mode, setMode] = useState<Mode>('entrar');
  const [email, setEmail] = useState('donpepe@correo.mx');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState('');
  const [help, setHelp] = useState(false);
  // Modo crear: nombre que registró el dueño y la contraseña repetida
  const [staffName, setStaffName] = useState('');
  const [confirm, setConfirm] = useState('');

  useEffect(() => {
    try {
      const last = localStorage.getItem('tendero.ultimoCorreo');
      if (last) setEmail(last);
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  if (user) return <Redirect to={homeFor(user.role)} />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const mail = email.trim().toLowerCase();
    const digits = phone.replace(/\D/g, '');
    if (!mail || !password || (mode === 'registro' && (!storeName.trim() || !name.trim() || !digits))) {
      setError('Llena todos los campos para continuar.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(mail)) {
      setError('Revisa tu correo, no parece válido.');
      return;
    }
    if (mode === 'registro' && digits.length !== 10) {
      setError('El teléfono debe tener 10 dígitos.');
      return;
    }
    if (mode !== 'entrar' && password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (mode === 'crear' && confirm !== password) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    // La cuenta la revisa el servidor (AbarreAPI)
    setBusy(true);
    const problem =
      mode === 'entrar'
        ? await login(mail, password)
        : mode === 'crear'
          ? await createPassword(mail, password)
          : await registerStore({ storeName: storeName.trim(), name: name.trim(), email: mail, phone: digits, password });
    setBusy(false);
    // El dueño lo dio de alta y aún no tiene contraseña: a crearla con ese mismo correo
    if (problem && typeof problem === 'object') {
      setEmail(problem.email);
      setStaffName(problem.name);
      setPassword('');
      setConfirm('');
      setError('');
      setMode('crear');
      return;
    }
    if (problem) {
      setError(problem);
      return;
    }
    try {
      localStorage.setItem('tendero.ultimoCorreo', mail);
    } catch {
      /* sin almacenamiento */
    }
    setError('');
    // /panel lleva a la primera pantalla del rol
    router.push('/panel', 'root', 'replace');
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setError('');
    setHelp(false);
    setConfirm('');
  };

  const TITLE: Record<Mode, [string, string]> = {
    entrar: ['Entrar a la caja', 'Usa el correo con el que te dieron de alta.'],
    registro: ['Registra tu tienda', 'Crea la cuenta del dueño de la tienda.'],
    crear: [
      staffName ? `Hola, ${staffName.split(' ')[0]}` : 'Crea tu contraseña',
      'El dueño te dio de alta y aún no tienes contraseña. Créala para entrar.',
    ],
  };

  return (
    <IonPage>
      <IonContent fullscreen className="login">
        <div className="login-shell">
          <aside className="login-brand">
            <div className="login-brand-top">
              <BrandMark size={44} animated />
              <BrandWord />
            </div>
            <div className="login-pitch">
              <h2>Punto de venta e inventario para tu negocio.</h2>
              <ul>
                <li><IonIcon icon={phonePortraitOutline} aria-hidden="true" /> El celular escanea y la cuenta aparece en la caja</li>
                <li><IonIcon icon={barcodeOutline} aria-hidden="true" /> Inventario al día con cada venta y cada entrada</li>
                <li><IonIcon icon={walletOutline} aria-hidden="true" /> Corte del día listo en un minuto</li>
                <li><IonIcon icon={cloudOfflineOutline} aria-hidden="true" /> Sigue vendiendo aunque se vaya el internet</li>
              </ul>
            </div>
            <p className="login-legal">© {new Date().getFullYear()} Abarré · Punto de venta para comercios</p>
          </aside>

          <main className="login-main">
            <header className="login-hero">
              <div className="login-mobile-brand"><BrandMark size={40} animated /><BrandWord /></div>
              <h1>{TITLE[mode][0]}</h1>
              <p>{TITLE[mode][1]}</p>
            </header>

            <form className="login-card" onSubmit={(e) => void submit(e)} noValidate>
              {mode !== 'crear' && (
                <IonSegment value={mode} onIonChange={(e) => switchMode(e.detail.value as Mode)} className="login-seg">
                  <IonSegmentButton value="entrar">
                    <IonLabel>Iniciar sesión</IonLabel>
                  </IonSegmentButton>
                  <IonSegmentButton value="registro">
                    <IonLabel>Crear cuenta</IonLabel>
                  </IonSegmentButton>
                </IonSegment>
              )}

              {mode === 'registro' && (
                <>
                  <TextField label="Nombre de la tienda" icon={storefrontOutline} placeholder="Ej. Abarrotes Don Pepe" value={storeName} onChange={setStoreName} />
                  <TextField label="Tu nombre" icon={personOutline} autoCapitalize="words" placeholder="Ej. José Ramírez" value={name} onChange={setName} />
                  <TextField label="Teléfono" icon={callOutline} type="tel" inputMode="tel" autoComplete="tel" placeholder="10 dígitos" value={phone} onChange={setPhone} />
                </>
              )}

              <TextField label="Correo" icon={mailOutline} type="email" inputMode="email" autoComplete="email" placeholder="nombre@correo.mx"
                value={email} onChange={setEmail} readOnly={mode === 'crear'} hint={mode === 'crear' ? 'El que registró el dueño' : undefined} />
              <TextField label={mode === 'crear' ? 'Nueva contraseña' : 'Contraseña'} icon={lockClosedOutline} type="password"
                autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
                placeholder={mode === 'entrar' ? 'Tu contraseña' : 'Mínimo 8 caracteres'} value={password} onChange={setPassword} />
              {mode === 'crear' && (
                <TextField label="Repite la contraseña" icon={lockClosedOutline} type="password" autoComplete="new-password"
                  placeholder="Escríbela otra vez" value={confirm} onChange={setConfirm} />
              )}

              {error && (
                <div className="form-error" role="alert">
                  <IonIcon icon={alertCircleOutline} />
                  {error}
                </div>
              )}

              {mode === 'entrar' && (
                <>
                  <button type="button" className="login-link" onClick={() => setHelp((h) => !h)}>¿Olvidaste tu contraseña?</button>
                  {help && (
                    <p className="login-help">
                      Pide al dueño de la tienda que revise tu usuario en Configuración, Usuarios y roles. Si el dueño te dio de alta y aún no
                      tienes contraseña, escribe tu correo y cualquier contraseña: te pediremos crear la tuya.
                    </p>
                  )}
                </>
              )}

              <IonButton type="submit" expand="block" className="btn-xl" color="primary" disabled={busy}>
                {busy ? 'Un momento…' : mode === 'entrar' ? 'Entrar' : mode === 'crear' ? 'Guardar y entrar' : 'Crear mi tienda'}
              </IonButton>

              {mode === 'crear' && (
                <button type="button" className="login-link" onClick={() => { switchMode('entrar'); setPassword(''); }}>
                  Volver a iniciar sesión
                </button>
              )}
            </form>

            <p className="login-foot">Después vincula tu celular desde Dispositivos para escanear productos.</p>
          </main>
        </div>
      </IonContent>
    </IonPage>
  );
}
