import { IonButton, IonIcon } from '@ionic/react';
import { alertCircleOutline, scaleOutline } from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { money, type Product } from '../data/models';
import { lineTotal, parseKg, qtyLabel } from '../domain/weight';
import { PanelModal, PanelModalCancel } from './PanelModal';
import { ProductThumb } from './ProductThumb';
import './WeightModal.css';

// Pesos comunes para no teclear: ¼, ½, 1 y 2 kilos
const QUICK_KG = [0.25, 0.5, 1, 2];
const quickLabel = (kg: number) => (kg === 0.25 ? '¼ kg' : kg === 0.5 ? '½ kg' : `${kg} kg`);

// Captura del peso de un producto que se vende por kilo: se escribe lo que marca la báscula
// y se ve el importe antes de agregarlo
export function WeightModal({
  product,
  initialKg,
  max,
  onConfirm,
  onClose,
}: {
  product: Product | null;
  initialKg?: number;
  // Lo disponible (existencia − apartado − otras cuentas); null = sin tope
  max: number | null;
  onConfirm: (kg: number) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!product) return;
    setText(initialKg ? String(initialKg) : '');
    setTried(false);
  }, [product?.id, initialKg]);

  const kg = parseKg(text);
  const over = kg !== null && max !== null && kg > max;
  const error = !text.trim() ? 'Escribe el peso en kilos.' : kg === null ? 'Usa kilos con hasta 3 decimales, por ejemplo 0.350.' : over ? `Solo hay ${qtyLabel(max, 'peso')} disponibles.` : null;
  const showError = tried && !!error;
  const amount = kg !== null && !over && product ? lineTotal(kg, product.price, 'peso') : null;

  const confirm = () => {
    setTried(true);
    if (error || kg === null) return input.current?.focus();
    onConfirm(kg);
  };

  const quick = (q: number) => {
    setText(q.toFixed(3));
    input.current?.focus();
  };

  return (
    <PanelModal
      isOpen={!!product}
      onClose={onClose}
      onDidPresent={() => input.current?.select()}
      size="form"
      className="weight-modal"
      icon={scaleOutline}
      title={initialKg ? 'Cambiar peso' : 'Pesar producto'}
      subtitle="Escribe lo que marca la báscula"
    >
      {product && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <div className="pmodal-body weight">
            <div className="weight-product">
              <ProductThumb product={product} size={52} />
              <span className="weight-product-text">
                <strong>{product.name}</strong>
                <span>
                  <b className="money">{money(product.price)}</b> por kg
                  {max !== null && <> · hay {qtyLabel(max, 'peso')}</>}
                </span>
              </span>
            </div>

            <label className="weight-field">
              <span>Peso</span>
              <span className={`weight-input ${showError ? 'is-error' : ''}`}>
                <input
                  ref={input}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.000"
                  value={text}
                  aria-invalid={showError}
                  aria-describedby="weight-msg"
                  onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))}
                />
                <b>kg</b>
              </span>
            </label>

            <div className="weight-quick" role="group" aria-label="Pesos comunes">
              {QUICK_KG.map((q) => (
                <button key={q} type="button" className={kg === q ? 'is-active' : ''} onClick={() => quick(q)} disabled={max !== null && q > max}>
                  {quickLabel(q)}
                </button>
              ))}
            </div>

            {showError ? (
              <p id="weight-msg" className="weight-msg is-error" role="alert">
                <IonIcon icon={alertCircleOutline} aria-hidden="true" />
                {error}
              </p>
            ) : (
              <div id="weight-msg" className={`weight-total ${amount === null ? 'is-empty' : ''}`} aria-live="polite">
                <span>Importe</span>
                <strong className="money">{money(amount ?? 0)}</strong>
                <small>{amount !== null && kg !== null ? `${qtyLabel(kg, 'peso')} × ${money(product.price)}/kg` : 'Se calcula al escribir el peso'}</small>
              </div>
            )}
          </div>
          <div className="pmodal-foot">
            <PanelModalCancel>Cancelar</PanelModalCancel>
            <IonButton type="submit" className="weight-submit">
              {initialKg ? 'Cambiar peso' : amount !== null ? `Agregar · ${money(amount)}` : 'Agregar'}
            </IonButton>
          </div>
        </form>
      )}
    </PanelModal>
  );
}
