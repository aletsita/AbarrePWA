import { IonButton, IonIcon } from '@ionic/react';
import { alertCircleOutline, checkmarkCircle, documentTextOutline, informationCircleOutline, sparklesOutline, stopCircleOutline } from 'ionicons/icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { lookupDescription } from '../../../application/lookupProduct';
import { PanelModal, PanelModalCancel } from '../../../components/PanelModal';
import { useApp, type ProductView } from '../../../context/AppContext';
import { cleanBarcode, isSearchableBarcode } from '../../../hooks/useProductAutofill';
import './DescriptionFill.css';

// Open Food Facts pide no pasar de 100 consultas de producto por minuto
const PAUSE_MS = 700;

type Step = 'inicio' | 'buscando' | 'fin';
interface Tally {
  done: number;
  filled: string[];
  noData: number;
  notFound: number;
  failed: number;
}
const EMPTY: Tally = { done: 0, filled: [], noData: 0, notFound: 0, failed: 0 };

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

// Completa en lote la descripción de los productos que ya existen: solo los que la tienen vacía y tienen un
// código comercial. Se guardan uno por uno con saveProduct, como si se editaran a mano.
export function DescriptionFill({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { products, saveProduct } = useApp();
  const [step, setStep] = useState<Step>('inicio');
  const [tally, setTally] = useState<Tally>(EMPTY);
  const [current, setCurrent] = useState('');
  const [stopReason, setStopReason] = useState<'detenido' | 'sin-conexion' | null>(null);
  const ctrl = useRef<AbortController>();
  // Lo más reciente del catálogo: si alguien escribe una descripción mientras corre, no se pisa
  const latest = useRef(products);
  latest.current = products;

  // La lista se fija al abrir, para que el conteo no cambie mientras se guardan
  const [queue, setQueue] = useState<ProductView[]>([]);
  const stats = useMemo(() => {
    const withText = products.filter((p) => p.description?.trim()).length;
    const noCode = products.filter((p) => !p.description?.trim() && !isSearchableBarcode(p.barcode)).length;
    return { withText, noCode };
  }, [products]);

  useEffect(() => {
    if (!isOpen) return;
    setStep('inicio');
    setTally(EMPTY);
    setCurrent('');
    setStopReason(null);
    setQueue(products.filter((p) => !p.description?.trim() && isSearchableBarcode(p.barcode)));
  }, [isOpen]);

  useEffect(() => () => ctrl.current?.abort(), []);

  const run = async () => {
    const mine = new AbortController();
    ctrl.current = mine;
    setStep('buscando');
    for (const p of queue) {
      if (mine.signal.aborted) break;
      setCurrent(p.name);
      const r = await lookupDescription(cleanBarcode(p.barcode), undefined, mine.signal);
      if (mine.signal.aborted) break;
      if (r.status === 'sin-conexion') {
        setStopReason('sin-conexion');
        break;
      }
      const now = latest.current.find((x) => x.id === p.id);
      const fill = r.status === 'listo' && now && !now.description?.trim();
      if (fill) {
        const { sync: _sync, ...product } = now;
        saveProduct({ ...product, description: r.description }, false);
      }
      setTally((t) => ({
        done: t.done + 1,
        filled: fill ? [...t.filled, p.name] : t.filled,
        noData: t.noData + (r.status === 'sin-datos' ? 1 : 0),
        notFound: t.notFound + (r.status === 'no-encontrado' ? 1 : 0),
        failed: t.failed + (r.status === 'error' ? 1 : 0),
      }));
      await wait(PAUSE_MS, mine.signal);
    }
    ctrl.current = undefined;
    setCurrent('');
    setStep('fin');
  };

  const stop = () => {
    setStopReason('detenido');
    ctrl.current?.abort();
  };

  const total = queue.length;
  const percent = total ? Math.round((tally.done / total) * 100) : 0;
  const busy = step === 'buscando';

  return (
    <PanelModal
      isOpen={isOpen}
      onClose={() => {
        ctrl.current?.abort();
        onClose();
      }}
      busy={busy}
      size="form"
      icon={sparklesOutline}
      className="dfill-modal"
      title="Completar descripciones"
      subtitle="Ingredientes, alérgenos y nutrición desde Open Food Facts"
    >
      <div className="pmodal-body dfill">
        {step === 'inicio' && (
          <>
            <p className="dfill-lead">
              Buscamos cada producto por su código de barras y llenamos la descripción que ven tus clientes. Solo se llenan las que
              están vacías: lo que ya escribiste no se toca.
            </p>
            <ul className="dfill-stats">
              <li className="is-main">
                <strong>{total}</strong>
                <span>Se van a buscar</span>
              </li>
              <li>
                <strong>{stats.withText}</strong>
                <span>Ya tienen descripción</span>
              </li>
              <li>
                <strong>{stats.noCode}</strong>
                <span>Sin código comercial</span>
              </li>
            </ul>
            {total > 0 ? (
              <p className="dfill-note">
                <IonIcon icon={informationCircleOutline} aria-hidden="true" />
                Tarda cerca de {Math.max(1, Math.ceil((total * (PAUSE_MS + 500)) / 60000))} min. Muchos productos mexicanos no están en la
                base o vienen sin ingredientes en español, así que es normal que no se completen todos.
              </p>
            ) : (
              <p className="dfill-note">
                <IonIcon icon={checkmarkCircle} aria-hidden="true" />
                No hay productos por completar: todos tienen descripción o un código interno de la tienda.
              </p>
            )}
          </>
        )}

        {step !== 'inicio' && (
          <>
            <div className="dfill-progress" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={total} aria-valuenow={tally.done}>
              <span style={{ width: `${percent}%` }} />
            </div>
            <p className="dfill-count">
              <strong>{tally.done}</strong> de {total} revisados
              {busy && current && <span className="dfill-current"> · {current}</span>}
            </p>
            <ul className="dfill-stats" aria-live="polite">
              <li className="is-ok">
                <strong>{tally.filled.length}</strong>
                <span>Completados</span>
              </li>
              <li>
                <strong>{tally.noData}</strong>
                <span>Sin datos</span>
              </li>
              <li>
                <strong>{tally.notFound + tally.failed}</strong>
                <span>No encontrados</span>
              </li>
            </ul>
            {step === 'fin' && stopReason === 'sin-conexion' && (
              <p className="dfill-note is-bad">
                <IonIcon icon={alertCircleOutline} aria-hidden="true" />
                Se perdió la conexión. Lo completado ya quedó guardado; vuelve a abrir esto para seguir con los demás.
              </p>
            )}
            {step === 'fin' && stopReason === 'detenido' && tally.done < total && (
              <p className="dfill-note">
                <IonIcon icon={informationCircleOutline} aria-hidden="true" />
                Lo detuviste. Lo completado ya quedó guardado; vuelve a abrir esto para seguir con los demás.
              </p>
            )}
            {tally.failed > 0 && step === 'fin' && (
              <p className="dfill-note">
                <IonIcon icon={informationCircleOutline} aria-hidden="true" />
                {tally.failed} no se pudieron consultar en ese momento; se intentan de nuevo la próxima vez.
              </p>
            )}
            {step === 'fin' && tally.filled.length > 0 && (
              <section className="dfill-list" aria-label="Productos completados">
                <h3>
                  <IonIcon icon={documentTextOutline} aria-hidden="true" />
                  Con descripción nueva
                </h3>
                <ul>
                  {tally.filled.map((name, i) => (
                    <li key={`${name}-${i}`} title={name}>{name}</li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      <div className="pmodal-foot">
        {step === 'inicio' && (
          <>
            <PanelModalCancel className="btn-lg">Cancelar</PanelModalCancel>
            <IonButton className="btn-lg" disabled={total === 0} onClick={() => void run()}>
              <IonIcon slot="start" icon={sparklesOutline} />
              Completar {total > 0 ? total : ''}
            </IonButton>
          </>
        )}
        {step === 'buscando' && (
          <IonButton className="btn-lg" fill="outline" onClick={stop}>
            <IonIcon slot="start" icon={stopCircleOutline} />
            Detener
          </IonButton>
        )}
        {step === 'fin' && <PanelModalCancel className="btn-lg">Cerrar</PanelModalCancel>}
      </div>
    </PanelModal>
  );
}
