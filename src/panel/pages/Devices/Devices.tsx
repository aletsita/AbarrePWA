import { IonButton, IonContent, IonFooter, IonIcon, IonPage } from '@ionic/react';
import { useAppAlert } from '../../../components/AppAlert';
import { add, checkmarkCircle, copyOutline, personOutline, phonePortraitOutline, refreshOutline, scanOutline, serverOutline, storefrontOutline, timeOutline, trashOutline, wifiOutline } from 'ionicons/icons';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IsotipoMark } from '../../../components/IsotipoMark';
import { Notice } from '../../../components/Notice';
import { useApp } from '../../../context/AppContext';
import type { Device } from '../../../data/models';
import { ago, useNow } from '../../../hooks/useNow';
import { buildLinkQr, normalizeServer, shortServer } from '../../../lib/link';
import { API_URL } from '../../../lib/api';
import { PanelHeader } from '../../components/PanelHeader';
import { QrCode } from '../../components/QrCode';
import './Devices.css';
import { PanelModal } from '../../../components/PanelModal';

interface ServerOption {
  url: string;
  name: string;
}

// Direcciones con las que el celular llega a la API (AbarreAPI).
// Si VITE_API_URL ya es una dirección pública (no localhost) se usa esa; si no, se le pregunta a la API
// (GET /__sync/info: su dirección pública y las de la red local).
const URL_SYNC = `${API_URL}/__sync`;
function useServerOptions(isOpen: boolean) {
  const [options, setOptions] = useState<ServerOption[]>([]);
  const [state, setState] = useState<'buscando' | 'listo' | 'error'>('buscando');

  useEffect(() => {
    if (!isOpen) return;
    const fixed = /^https?:\/\//.test(URL_SYNC) && !/\/\/(localhost|127\.0\.0\.1)[:/]/.test(URL_SYNC) ? normalizeServer(URL_SYNC) : null;
    if (fixed) {
      setOptions([{ url: fixed, name: 'Configurada' }]);
      setState('listo');
      return;
    }
    let alive = true;
    setState('buscando');
    fetch(`${URL_SYNC.replace(/\/$/, '')}/info`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((info: { urls?: ServerOption[] }) => {
        if (!alive) return;
        setOptions(info.urls ?? []);
        setState('listo');
      })
      .catch(() => alive && setState('error'));
    return () => {
      alive = false;
    };
  }, [isOpen]);

  return { options, state };
}

// Duración de referencia del código para la barra de progreso: 5 minutos, o lo que le quedaba al verlo por primera vez si es más
const PAIR_SECONDS = 5 * 60;

function LinkModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { pairing, newPairingCode, devices, store, syncConnected } = useApp();
  const [pairError, setPairError] = useState('');
  const renew = async () => {
    const r = await newPairingCode();
    setPairError(r.ok ? '' : r.message);
  };
  const { options, state } = useServerOptions(isOpen);
  const [server, setServer] = useState('');
  const now = useNow(1000);
  const known = useRef<Set<string>>(new Set());
  const [linked, setLinked] = useState<Device>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    known.current = new Set(devices.map((d) => d.id));
    setLinked(undefined);
    if (!pairing || pairing.expiresAt < Date.now() + 60000) void renew();
    // solo al abrir
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen || linked) return;
    const fresh = devices.find((d) => !known.current.has(d.id));
    if (fresh) setLinked(fresh);
  }, [devices, isOpen, linked]);

  useEffect(() => {
    if (!options.some((o) => o.url === server)) setServer(options[0]?.url ?? '');
  }, [options, server]);

  // «Copiado» vuelve a «Copiar» después de 1.5 s
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);
  const copy = () => {
    void navigator.clipboard?.writeText(shortServer(server)).then(() => setCopied(true), () => undefined);
  };

  const left = pairing ? Math.max(0, Math.round((pairing.expiresAt - now) / 1000)) : 0;
  const expired = !!pairing && left === 0;
  // Barra de tiempo: se calcula con el mismo contador (`now`), sin otro temporizador
  const total = useRef({ code: '', seconds: PAIR_SECONDS });
  if (pairing && total.current.code !== pairing.code) total.current = { code: pairing.code, seconds: Math.max(PAIR_SECONDS, left) };
  const progress = pairing ? Math.min(100, (left / total.current.seconds) * 100) : 0;
  const hasServer = state === 'listo' && options.length > 0 && !!server;

  return (
    <PanelModal isOpen={isOpen} onClose={onClose} size="wide" icon={phonePortraitOutline} title="Vincular nuevo celular" className="lk-modal">
      <div className="pmodal-body lk-body">
        {linked ? (
          <div className="lk-done">
            <IonIcon icon={checkmarkCircle} />
            <h3>{linked.name} vinculado</h3>
            <p>{linked.model} · ya puede escanear productos para {store.register}.</p>
          </div>
        ) : (
          <>
            {!syncConnected && (
              <div role="alert" className="lk-alert">
                <Notice tone="error" title="La caja no está conectada al servidor">
                  El celular no podrá vincularse. Revisa que la API (AbarreAPI) esté encendida y que haya internet.
                </Notice>
              </div>
            )}
            {pairError && (
              <div className="lk-alert">
                <Notice tone="error" title="No se pudo generar el código">{pairError}</Notice>
              </div>
            )}
            <div className="lk-main">
              <div className="lk-qr-col">
                <div className={`lk-qr ${expired ? 'is-expired' : ''}`}>
                  <i className="lk-corner is-tl" aria-hidden="true" />
                  <i className="lk-corner is-tr" aria-hidden="true" />
                  <i className="lk-corner is-bl" aria-hidden="true" />
                  <i className="lk-corner is-br" aria-hidden="true" />
                  <div className="lk-qr-card">
                    {pairing && <QrCode value={server ? buildLinkQr(pairing.code, server) : pairing.qr ?? buildLinkQr(pairing.code, null)} size={200} />}
                  </div>
                  {expired && (
                    <IonButton className="lk-renew" onClick={() => void renew()}>
                      <IonIcon slot="start" icon={refreshOutline} aria-hidden="true" />
                      Generar nuevo
                    </IonButton>
                  )}
                </div>
              </div>
              <div className="lk-side">
                <ol className="lk-steps">
                  <li><span>1</span><p>Conecta el celular a la <strong>misma red Wi‑Fi</strong> que esta computadora.</p></li>
                  <li><span>2</span><p>En el celular abre Abarré y entra a <strong>Vincular con la caja</strong>.</p></li>
                  <li><span>3</span><p>Escanea el código QR, o escribe la dirección y los 6 dígitos.</p></li>
                </ol>
                <div className={`lk-code ${expired ? 'is-expired' : ''}`}>
                  <span className="lk-code-label">Código</span>
                  <strong>{pairing ? `${pairing.code.slice(0, 3)} ${pairing.code.slice(3)}` : '··· ···'}</strong>
                  <div className="lk-code-row">
                    <span className={`lk-timer ${expired ? 'is-expired' : left < 60 ? 'is-low' : ''}`}>
                      <IonIcon icon={timeOutline} aria-hidden="true" />
                      {expired ? 'Venció' : `Vence en ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
                    </span>
                    <button type="button" className="lk-again" onClick={() => void renew()}>
                      <IonIcon icon={refreshOutline} aria-hidden="true" />
                      Generar otro
                    </button>
                  </div>
                  <div className="lk-bar" role="progressbar" aria-label="Tiempo para usar el código" aria-valuemin={0} aria-valuemax={total.current.seconds} aria-valuenow={left}>
                    <span style={{ width: `${progress}%` }} />
                  </div>
                </div>
              </div>
            </div>
            <div className="lk-server">
              <span className="lk-server-icon"><IonIcon icon={serverOutline} aria-hidden="true" /></span>
              <div className="lk-server-text">
                <span className="lk-label">Dirección de la caja</span>
                {state === 'buscando' && <strong className="muted">Buscando…</strong>}
                {state === 'error' && <strong className="lk-bad">No se encontró el servidor</strong>}
                {state === 'listo' && options.length === 0 && <strong className="lk-bad">Esta computadora no está conectada a una red</strong>}
                {state === 'listo' && options.length === 1 && <strong>{shortServer(server)}</strong>}
                {state === 'listo' && options.length > 1 && (
                  <select className="fselect lk-select" value={server} onChange={(e) => setServer(e.target.value)} aria-label="Red para el celular">
                    {options.map((o) => (
                      <option key={o.url} value={o.url}>{shortServer(o.url)} · {o.name}</option>
                    ))}
                  </select>
                )}
                <small>
                  {options.length > 1
                    ? 'Elige la red a la que está conectado el celular; el QR se actualiza solo.'
                    : 'El QR ya la incluye; escríbela solo si vinculas con el código.'}
                </small>
              </div>
              {hasServer && (
                <button type="button" className="lk-copy" onClick={copy}>
                  <IonIcon icon={copied ? checkmarkCircle : copyOutline} aria-hidden="true" />
                  <span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <div className="pmodal-foot lk-foot">
        {!linked && (
          <p className="lk-wait">
            <IonIcon icon={wifiOutline} aria-hidden="true" /> Esperando a que el celular se vincule…
          </p>
        )}
        <IonButton className="btn-lg" fill={linked ? 'solid' : 'outline'} onClick={onClose}>{linked ? 'Listo' : 'Cerrar'}</IonButton>
      </div>
    </PanelModal>
  );
}

export default function Devices() {
  const { devices, isLive, removeDevice } = useApp();
  const showAlert = useAppAlert();
  const now = useNow(5000);
  const [linkOpen, setLinkOpen] = useState(false);
  const online = devices.filter((d) => isLive(d.id)).length;
  const openLink = () => setLinkOpen(true);
  // Celular que se ve en la tarjeta de detalle: el que se tocó o, si no, el primero
  const [selectedId, setSelectedId] = useState<string>();
  const selected = devices.find((d) => d.id === selectedId) ?? devices[0];
  const phones = useRef<HTMLDivElement>(null);

  const confirmRemove = (d: Device) =>
    void showAlert({
      tone: 'warning',
      title: `¿Quitar ${d.name}?`,
      message: 'El celular dejará de enviar productos a la caja hasta que se vincule de nuevo.',
      primary: { text: 'Quitar celular', danger: true },
      secondary: 'Cancelar',
    }).then(async (yes) => {
      if (!yes) return;
      const r = await removeDevice(d.id);
      if (!r.ok) void showAlert({ tone: 'error', title: 'No se pudo quitar el celular', message: r.message, primary: 'Entendido' });
    });

  // Flechas izquierda y derecha: pasan al celular de al lado y lo seleccionan
  const onPhonesKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = devices.findIndex((d) => d.id === selected?.id);
    const next = devices[i + (e.key === 'ArrowRight' ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    setSelectedId(next.id);
    phones.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus();
  };

  const lastSeen = (d: Device) => (isLive(d.id) ? 'Ahora' : ago(new Date(d.lastSeen).getTime(), now));
  const qrButton = (
    <button type="button" className="dev-qr" onClick={openLink}>
      <IonIcon icon={scanOutline} aria-hidden="true" />
      Mostrar QR
    </button>
  );

  return (
    <IonPage>
      <PanelHeader title="Dispositivos" />
      <IonContent>
        <div className="ppage dev-page">
          {/* Banner azul: título, contadores y un círculo por celular */}
          <section className="dev-banner" aria-labelledby="dev-title">
            <IsotipoMark className="dev-banner-mark" />
            <div className="dev-banner-top">
              <div className="dev-banner-title">
                <h1 id="dev-title">Dispositivos</h1>
                <p>Celulares que escanean para esta caja.</p>
              </div>
              <ul className="dev-counts" aria-label="Resumen de celulares">
                <li><i className="is-all" aria-hidden="true" /><strong>{devices.length}</strong> {devices.length === 1 ? 'vinculado' : 'vinculados'}</li>
                <li><i className="is-on" aria-hidden="true" /><strong>{online}</strong> {online === 1 ? 'conectado' : 'conectados'}</li>
                <li><i className="is-off" aria-hidden="true" /><strong>{devices.length - online}</strong> sin conexión</li>
              </ul>
            </div>

            <div className="dev-phones" ref={phones} role="group" aria-label="Celulares vinculados" onKeyDown={onPhonesKey}>
              {devices.map((d) => {
                const on = isLive(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    data-id={d.id}
                    className={`dev-phone ${d.id === selected?.id ? 'is-selected' : ''}`}
                    aria-pressed={d.id === selected?.id}
                    aria-label={`${d.name}, ${on ? 'conectado' : 'desconectado'}`}
                    onClick={() => setSelectedId(d.id)}
                  >
                    <span className="dev-disc">
                      <span className="dev-disc-in"><IonIcon icon={phonePortraitOutline} aria-hidden="true" /></span>
                      <span className={`dev-status ${on ? 'is-on' : 'is-off'}`} aria-hidden="true" />
                    </span>
                    <strong className="dev-phone-name">{d.name}</strong>
                    <small className="dev-phone-meta">{d.owner || 'Sin asignar'} · {d.register}</small>
                  </button>
                );
              })}
              {/* Abre el mismo modal de vincular que «Mostrar QR» */}
              <button type="button" className="dev-phone is-add" onClick={openLink}>
                <span className="dev-disc"><IonIcon icon={add} aria-hidden="true" /></span>
                <strong className="dev-phone-name">Vincular celular</strong>
                <small className="dev-phone-meta">Más lectores en tu caja</small>
              </button>
            </div>
          </section>

          {/* Detalle del celular seleccionado */}
          <section className="dev-detail" aria-label="Detalle del celular">
            {!selected ? (
              <p className="dev-detail-empty">Aún no tienes celulares vinculados</p>
            ) : (
              <>
                <header className="dev-detail-head">
                  <span className="dev-detail-name">
                    <h2 title={selected.name}>{selected.name}</h2>
                    <small>{selected.model}</small>
                  </span>
                  <span className="dev-detail-actions">
                    <span className={`dev-pill ${isLive(selected.id) ? 'is-on' : 'is-off'}`}>{isLive(selected.id) ? 'Conectado' : 'Desconectado'}</span>
                    <button type="button" className="dev-remove" onClick={() => confirmRemove(selected)}>
                      <IonIcon icon={trashOutline} aria-hidden="true" />
                      Quitar celular
                    </button>
                  </span>
                </header>
                <ul className="dev-facts">
                  <li>
                    <span className="dev-fact-icon"><IonIcon icon={personOutline} aria-hidden="true" /></span>
                    <span className="dev-fact-text"><span>Usuario</span><strong>{selected.owner || 'Sin asignar'}</strong></span>
                  </li>
                  <li>
                    <span className="dev-fact-icon"><IonIcon icon={storefrontOutline} aria-hidden="true" /></span>
                    <span className="dev-fact-text"><span>Caja</span><strong>{selected.register}</strong></span>
                  </li>
                  <li>
                    <span className="dev-fact-icon"><IonIcon icon={timeOutline} aria-hidden="true" /></span>
                    <span className="dev-fact-text"><span>Última conexión</span><strong>{lastSeen(selected)}</strong></span>
                  </li>
                </ul>
              </>
            )}
          </section>

          {/* Cómo vincular otro celular */}
          <section className="dev-steps" aria-labelledby="dev-steps-title">
            <h2 id="dev-steps-title">Vincular en 3 pasos</h2>
            <ol>
              <li>
                <span className="dev-step-num">1</span>
                <span className="dev-step-text"><strong>Misma red Wi‑Fi</strong><small>Celular y computadora en la misma red.</small></span>
              </li>
              <li>
                <span className="dev-step-num">2</span>
                <span className="dev-step-text"><strong>Abre Abarré</strong><small>Entra a «Vincular con la caja».</small></span>
              </li>
              <li>
                <span className="dev-step-num">3</span>
                <span className="dev-step-text"><strong>Escanea el QR</strong><small>O escribe la dirección y 6 dígitos.</small></span>
              </li>
            </ol>
            {qrButton}
          </section>
        </div>
      </IonContent>

      {/* Menos de 720 px: «Mostrar QR» fijo abajo */}
      <IonFooter className="dev-footer ion-no-border">
        <div className="dev-foot">{qrButton}</div>
      </IonFooter>
      <LinkModal isOpen={linkOpen} onClose={() => setLinkOpen(false)} />
    </IonPage>
  );
}
