import { IonButton, IonIcon } from '@ionic/react';
import {
  alertCircleOutline,
  arrowBack,
  chatbubbleEllipsesOutline,
  checkmark,
  cubeOutline,
  informationCircleOutline,
  notificationsOutline,
  sendOutline,
  trashOutline,
} from 'ionicons/icons';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { PickupOrder } from '../../../data/pickup';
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
  onCancel: (note: string) => void;
}

const OPTIONS: { id: Choice; icon: string; title: string; text: string }[] = [
  { id: 'agotado', icon: cubeOutline, title: 'Se agotó un producto', text: 'El pedido sigue. El cliente elige otro producto o lo quita.' },
  { id: 'cancelar', icon: chatbubbleEllipsesOutline, title: 'Cancelar el pedido', text: 'Por otro motivo. Las piezas apartadas vuelven al inventario.' },
];
// Atajos para escribir el motivo: solo rellenan el campo
const QUICK = ['Cerramos temprano', 'Sin inventario', 'Se pidió por error'];
const MAX_NOTE = 200;

// Problema con un pedido que aún no se entrega: avisar que se agotó un producto o cancelarlo por otro motivo
export function CancelOrderModal({ order, shortages, onClose, onShortage, onCancel }: Props) {
  const [choice, setChoice] = useState<Choice>('agotado');
  const [missing, setMissing] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const noteId = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const optionRefs = useRef<Record<Choice, HTMLButtonElement | null>>({ agotado: null, cancelar: null });

  useEffect(() => {
    if (!order) return;
    setChoice(order.issue ? 'cancelar' : 'agotado');
    setMissing(order.issue?.missing ?? shortages);
    setNote('');
    setTried(false);
  }, [order?.id]);

  const toggle = (id: string) => setMissing((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const missingError = tried && choice === 'agotado' && missing.length === 0;
  const noteError = tried && choice === 'cancelar' && !note.trim();
  const startMissing = order?.issue?.missing ?? shortages;
  const dirty =
    !!order &&
    (choice !== (order.issue ? 'cancelar' : 'agotado') ||
      note.trim() !== '' ||
      [...missing].sort().join() !== [...startMissing].sort().join());

  const confirm = () => {
    setTried(true);
    if (choice === 'agotado') {
      if (missing.length) onShortage(missing);
    } else if (note.trim()) onCancel(note);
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
                  <span>Le avisaremos al cliente en su app con este motivo. Las piezas apartadas vuelven al inventario.</span>
                </p>
              </>
            )}
          </div>
          <div className="pmodal-foot oc-foot">
            <PanelModalCancel className="oc-back">
              <IonIcon slot="start" icon={arrowBack} />
              Volver
            </PanelModalCancel>
            {choice === 'agotado' ? (
              <IonButton className="oc-go is-notify" disabled={!missing.length} onClick={confirm}>
                <IonIcon slot="start" icon={sendOutline} />
                {order.issue ? 'Actualizar aviso' : 'Avisar al cliente'}
              </IonButton>
            ) : (
              <IonButton className="oc-go is-cancel" onClick={confirm}>
                <IonIcon slot="start" icon={trashOutline} />
                Cancelar pedido
              </IonButton>
            )}
          </div>
        </>
      )}
    </PanelModal>
  );
}
