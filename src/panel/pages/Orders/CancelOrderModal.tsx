import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import {
  alertCircleOutline,
  arrowBack,
  chatbubbleEllipsesOutline,
  checkmark,
  cubeOutline,
  informationCircleOutline,
  notificationsOutline,
  sendOutline,
  shieldCheckmarkOutline,
  trashOutline,
} from 'ionicons/icons';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { OwnerAuth } from '../../../context/AppContext';
import { isPaidOnline, type PickupOrder } from '../../../data/pickup';
import { PanelModal, PanelModalCancel } from '../../../components/PanelModal';
import './CancelOrderModal.css';

type Choice = 'agotado' | 'cancelar';

interface Props {
  order?: PickupOrder;
  // Productos que hoy no alcanzan: se marcan solos como agotados
  shortages: string[];
  onClose: () => void;
  // Se agotó algo: el pedido NO se cancela, el cliente cambia ese producto por otro, lo quita o cancela
  onShortage: (missing: string[]) => void;
  // Devuelve el error para mostrarlo aquí (por ejemplo, la contraseña del dueño no coincide) o null si se canceló
  onCancel: (note: string, owner?: OwnerAuth) => Promise<string | null>;
  // Quien cancela no es Dueño: un pedido ya pagado en línea necesita que el dueño lo autorice
  needsOwnerForPaid: boolean;
}

const OPTIONS: { id: Choice; icon: string; title: string; text: string }[] = [
  { id: 'agotado', icon: cubeOutline, title: 'Se agotó un producto', text: 'El pedido sigue. El cliente elige otro producto o lo quita.' },
  { id: 'cancelar', icon: chatbubbleEllipsesOutline, title: 'Cancelar el pedido', text: 'Por otro motivo. Las piezas apartadas vuelven al inventario.' },
];
// Atajos para escribir el motivo: solo rellenan el campo
const QUICK = ['Cerramos temprano', 'Sin inventario', 'Se pidió por error'];
const MAX_NOTE = 200;

// Problema con un pedido que aún no se entrega: avisar que se agotó un producto o cancelarlo por otro motivo
export function CancelOrderModal({ order, shortages, onClose, onShortage, onCancel, needsOwnerForPaid }: Props) {
  const [choice, setChoice] = useState<Choice>('agotado');
  const [missing, setMissing] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const noteId = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const optionRefs = useRef<Record<Choice, HTMLButtonElement | null>>({ agotado: null, cancelar: null });
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!order) return;
    setChoice(order.issue ? 'cancelar' : 'agotado');
    setMissing(order.issue?.missing ?? shortages);
    setNote('');
    setTried(false);
    setOwnerEmail('');
    setOwnerPassword('');
    setError('');
    setBusy(false);
  }, [order?.id]);

  // Pagado en línea: cancelarlo obliga a reembolsar el dinero (a mano en Stripe)
  const paid = !!order && isPaidOnline(order);
  const askOwner = paid && needsOwnerForPaid && choice === 'cancelar';

  const toggle = (id: string) => setMissing((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const missingError = tried && choice === 'agotado' && missing.length === 0;
  const noteError = tried && choice === 'cancelar' && !note.trim();
  const ownerEmailError = tried && askOwner && !ownerEmail.trim();
  const ownerPasswordError = tried && askOwner && !ownerPassword;
  const startMissing = order?.issue?.missing ?? shortages;
  const dirty =
    !!order &&
    (choice !== (order.issue ? 'cancelar' : 'agotado') ||
      note.trim() !== '' ||
      ownerEmail.trim() !== '' ||
      [...missing].sort().join() !== [...startMissing].sort().join());

  const confirm = async () => {
    setTried(true);
    setError('');
    if (choice === 'agotado') {
      if (missing.length) onShortage(missing);
      return;
    }
    if (!note.trim() || (askOwner && (!ownerEmail.trim() || !ownerPassword))) return;
    setBusy(true);
    const problem = await onCancel(note, askOwner ? { email: ownerEmail.trim().toLowerCase(), password: ownerPassword } : undefined);
    setBusy(false);
    if (problem) {
      setError(problem);
      setOwnerPassword('');
    }
  };

  // Opciones como radio: las flechas cambian la opción y mueven el foco
  const onOptionKey = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next: Choice = choice === 'agotado' ? 'cancelar' : 'agotado';
    setChoice(next);
    optionRefs.current[next]?.focus();
  };
  // Respuesta rápida: reemplaza el motivo y deja el foco en el campo
  const quick = (text: string) => {
    setNote(text);
    noteRef.current?.focus();
  };

  return (
    <PanelModal
      isOpen={!!order}
      onClose={onClose}
      dirty={dirty}
      size="detail"
      className="oc-modal"
      icon={informationCircleOutline}
      title={order ? <>Problema con <span className="oc-folio">{order.folio}</span></> : ''}
      subtitle={order && <>Pedido de <strong>{order.customer.name}</strong></>}
      onDidPresent={() => optionRefs.current[choice]?.focus()}
    >
      {order && (
        <>
          <div className="pmodal-body oc-body">
            <p className="oc-q" id={`${noteId}-q`}>¿Qué pasó?</p>
            <div className="oc-options" role="radiogroup" aria-labelledby={`${noteId}-q`}>
              {OPTIONS.map((o) => (
                <button
                  key={o.id}
                  ref={(el) => {
                    optionRefs.current[o.id] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={choice === o.id}
                  tabIndex={choice === o.id ? 0 : -1}
                  className={`oc-option is-${o.id} ${choice === o.id ? 'is-active' : ''}`}
                  onClick={() => setChoice(o.id)}
                  onKeyDown={onOptionKey}
                >
                  <span className="oc-option-icon" aria-hidden="true"><IonIcon icon={o.icon} /></span>
                  <span className="oc-option-text">
                    <strong>{o.title}</strong>
                    <small>{o.text}</small>
                  </span>
                  <span className="oc-radio" aria-hidden="true" />
                </button>
              ))}
            </div>

            {choice === 'agotado' ? (
              <>
                <fieldset className="oc-items">
                  <legend>¿Qué producto se agotó?</legend>
                  {order.items.map((i) => {
                    const on = missing.includes(i.productId);
                    return (
                      <label key={i.productId} className={`oc-item ${on ? 'is-on' : ''}`}>
                        <input type="checkbox" checked={on} onChange={() => toggle(i.productId)} />
                        <span className="oc-check" aria-hidden="true"><IonIcon icon={checkmark} /></span>
                        <span className="oc-item-qty">{i.qty}×</span>
                        <span className="oc-item-name">{i.name}</span>
                        {on ? <em className="oc-out">Se agotó</em> : shortages.includes(i.productId) && <em className="oc-short">No alcanza</em>}
                      </label>
                    );
                  })}
                  {missingError && (
                    <p className="oc-error" role="alert"><IonIcon icon={alertCircleOutline} aria-hidden="true" />Marca al menos un producto agotado.</p>
                  )}
                </fieldset>
                <p className="oc-notice is-info">
                  <IonIcon icon={notificationsOutline} aria-hidden="true" />
                  <span>El pedido sigue en curso. Le avisaremos al cliente en su app para que elija otro producto o lo quite.</span>
                </p>
              </>
            ) : (
              <>
                <div className="oc-note">
                  <div className="oc-note-head">
                    <label htmlFor={noteId}>Motivo para el cliente</label>
                    <span className="oc-counter">{note.length} / {MAX_NOTE}</span>
                  </div>
                  <textarea
                    ref={noteRef}
                    id={noteId}
                    className={noteError ? 'is-error' : ''}
                    placeholder="Ej. Hoy cerramos temprano por inventario."
                    maxLength={MAX_NOTE}
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    aria-invalid={noteError || undefined}
                    aria-describedby={noteError ? `${noteId}-err` : undefined}
                  />
                  {noteError && (
                    <p className="oc-error" id={`${noteId}-err`} role="alert"><IonIcon icon={alertCircleOutline} aria-hidden="true" />Escribe el motivo.</p>
                  )}
                  <div className="oc-quick" role="group" aria-label="Respuestas rápidas">
                    {QUICK.map((q) => (
                      <button key={q} type="button" onClick={() => quick(q)}>{q}</button>
                    ))}
                  </div>
                </div>
                <p className="oc-notice is-warn">
                  <IonIcon icon={informationCircleOutline} aria-hidden="true" />
                  <span>
                    {paid
                      ? <>Este pedido <strong>ya está pagado</strong>: al cancelarlo hay que reembolsar el dinero desde Stripe.</>
                      : 'Le avisaremos al cliente en su app con este motivo. Las piezas apartadas vuelven al inventario.'}
                  </span>
                </p>

                {askOwner && (
                  <fieldset className="oc-owner">
                    <legend>
                      <IonIcon icon={shieldCheckmarkOutline} aria-hidden="true" /> Autorización del dueño
                    </legend>
                    <p>El dueño escribe aquí su correo y contraseña para autorizar la cancelación.</p>
                    <label htmlFor={`${noteId}-oe`}>Correo del dueño</label>
                    <input
                      id={`${noteId}-oe`}
                      type="email"
                      autoComplete="off"
                      className={ownerEmailError ? 'is-error' : ''}
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      aria-invalid={ownerEmailError || undefined}
                    />
                    <label htmlFor={`${noteId}-op`}>Contraseña del dueño</label>
                    <input
                      id={`${noteId}-op`}
                      type="password"
                      autoComplete="off"
                      className={ownerPasswordError ? 'is-error' : ''}
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      aria-invalid={ownerPasswordError || undefined}
                    />
                    {(ownerEmailError || ownerPasswordError) && (
                      <p className="oc-error" role="alert"><IonIcon icon={alertCircleOutline} aria-hidden="true" />Escribe el correo y la contraseña del dueño.</p>
                    )}
                  </fieldset>
                )}

                {error && (
                  <p className="oc-error" role="alert"><IonIcon icon={alertCircleOutline} aria-hidden="true" />{error}</p>
                )}
              </>
            )}
          </div>
          <div className="pmodal-foot oc-foot">
            <PanelModalCancel className="oc-back">
              <IonIcon slot="start" icon={arrowBack} />
              Volver
            </PanelModalCancel>
            {choice === 'agotado' ? (
              <IonButton className="oc-go is-notify" disabled={!missing.length} onClick={() => void confirm()}>
                <IonIcon slot="start" icon={sendOutline} />
                {order.issue ? 'Actualizar aviso' : 'Avisar al cliente'}
              </IonButton>
            ) : (
              <IonButton className="oc-go is-cancel" onClick={() => void confirm()} disabled={busy}>
                {busy ? <IonSpinner name="crescent" /> : <IonIcon slot="start" icon={askOwner ? shieldCheckmarkOutline : trashOutline} />}
                {askOwner ? 'Autorizar y cancelar' : 'Cancelar pedido'}
              </IonButton>
            )}
          </div>
        </>
      )}
    </PanelModal>
  );
}
