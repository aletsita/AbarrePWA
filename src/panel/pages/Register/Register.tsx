import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonPage,
  useIonViewDidEnter,
  useIonViewWillLeave,
} from '@ionic/react';
import {
  add,
  alertCircleOutline,
  cashOutline,
  checkmark,
  closeCircleOutline,
  createOutline,
  personAddOutline,
  personOutline,
  phonePortraitOutline,
  remove,
  scaleOutline,
  scanOutline,
  trashOutline,
} from 'ionicons/icons';
import { useMemo, useRef, useState } from 'react';
import { useAppAlert } from '../../../components/AppAlert';
import { BarcodeSearch, type BarcodeSearchHandle } from '../../../components/BarcodeSearch';
import { IsotipoMark } from '../../../components/IsotipoMark';
import { ProductThumb } from '../../../components/ProductThumb';
import { useApp, type ProductView } from '../../../context/AppContext';
import { availableCredit, money, type Product } from '../../../data/models';
import { availableLabel, clampToAvailable, piecesLabel } from '../../../domain/stock';
import { isWeighed, lineTotal, qtyText, roundQty } from '../../../domain/weight';
import { WeightModal } from '../../../components/WeightModal';
import { PanelHeader } from '../../components/PanelHeader';
import { PromptModal } from '../../components/PromptModal';
import { CustomerPicker } from '../Customers/CustomerPicker';
import { ProductModal } from '../Inventory/ProductModal';
import { CheckoutModal } from './CheckoutModal';
import './Register.css';
import { useAviso } from '../../../components/Aviso';

// Atajos de «Más vendidos»: cuatro, en la columna de la derecha (nunca más grandes que la cuenta)
const QUICK_PICKS = 4;

// Los productos que más salen, para agregarlos con un toque (pan, tortillas, refrescos…)
function QuickPicks({ onPick }: { onPick: (p: ProductView) => void }) {
  const { products, sales, ticket, availableFor } = useApp();
  const picks = useMemo(() => {
    const sold = new Map<string, number>();
    sales.forEach((s) => s.items.forEach((i) => sold.set(i.productId, (sold.get(i.productId) ?? 0) + i.qty)));
    return [...products].sort((a, b) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0)).slice(0, QUICK_PICKS);
  }, [products, sales]);
  if (!picks.length) return null;

  return (
    <section className="quick" aria-labelledby="quick-title">
      <h2 className="quick-title" id="quick-title">Atajos</h2>
      <div className="quick-grid" role="list">
        {picks.map((p) => {
          const inTicket = ticket.find((l) => l.product.id === p.id)?.qty;
          const out = availableFor(p.id) <= 0;
          return (
            <button
              key={p.id}
              type="button"
              role="listitem"
              className={`quick-item ${out ? 'is-out' : ''} ${inTicket ? 'is-in' : ''}`}
              onClick={() => onPick(p)}
              aria-label={out ? `${p.name}: sin stock` : `Agregar ${p.name}${inTicket ? `, ya hay ${isWeighed(p) ? qtyText(inTicket, 'peso') : inTicket} en la cuenta` : ''}`}
            >
              <ProductThumb product={p} size={52} />
              <span className="quick-text">
                <strong>{p.name}</strong>
                {out ? <span className="stock-out">Sin stock</span> : <span className="money">{money(p.price)}</span>}
              </span>
              <span className="quick-add" aria-hidden="true">
                {inTicket ? <span className="quick-count">{isWeighed(p) ? qtyText(inTicket, 'peso') : inTicket}</span> : <IonIcon icon={add} />}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// Varias cuentas abiertas a la vez: se atiende a otro cliente sin perder lo que ya se escaneó
function AccountTabs({ canAdd }: { canAdd: boolean }) {
  const { accounts, newAccount, switchAccount } = useApp();
  return (
    <nav className="acc-tabs" aria-label="Cuentas abiertas">
      <div className="acc-row">
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`acc-tab ${a.active ? 'is-active' : ''}`}
            aria-current={a.active || undefined}
            onClick={() => !a.active && switchAccount(a.id)}
          >
            <strong>{a.name}</strong>
            <span className="money">{a.count ? money(a.total) : 'Vacía'}</span>
          </button>
        ))}
        <button type="button" className="acc-new" disabled={!canAdd} onClick={newAccount} title="Deja esta cuenta en espera y abre otra">
          <IonIcon icon={add} aria-hidden="true" />
          <span>Nueva cuenta</span>
        </button>
      </div>
    </nav>
  );
}

export default function Register() {
  const {
    ticket, ticketTotal, ticketCount, ticketAdd, ticketQty, ticketSetQty, ticketRemove, ticketClear, products,
    account, customers, updateAccount, linkCustomer, availableFor, ticketShortages,
  } = useApp();
  const [picking, setPicking] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const customer = customers.find((c) => c.id === account.customerId);
  const canAddAccount = ticket.length > 0 || !!account.customerId;
  const showAlert = useAppAlert();
  const toast = useAviso();
  const [payOpen, setPayOpen] = useState(false);
  const [newCode, setNewCode] = useState<string>();
  // Producto por peso esperando que se escriba lo que marca la báscula (`kg`: la línea que se está corrigiendo)
  const [weighing, setWeighing] = useState<{ product: Product; kg?: number } | null>(null);
  const search = useRef<BarcodeSearchHandle>(null);

  const active = useRef(false);

  useIonViewDidEnter(() => {
    active.current = true;
    search.current?.focus();
  });
  useIonViewWillLeave(() => {
    active.current = false;
  });

  // Sin stock: alerta como en la móvil (hay que leerla); un tope alcanzado es un aviso breve
  const warn = (message: string, color: 'warning' | 'danger') =>
    color === 'danger'
      ? void showAlert({ tone: 'error', title: 'Agotado', message: message.replace(/^Sin stock: /, ''), primary: 'Entendido' }).then(() => search.current?.focus())
      : void toast({ message, duration: 2600, color, position: 'top', cssClass: 'toast-app' });

  // Nunca más de lo disponible: existencia − apartado por pedidos − lo que ya está en esta u otras cuentas
  const addProduct = (p: Product, qty: number) => {
    const room = availableFor(p.id);
    if (isWeighed(p) && room > 0) {
      setWeighing({ product: p });
      return;
    }
    const r = clampToAvailable(qty, room);
    if (r.qty === 0) {
      warn(
        p.stock <= 0
          ? `Sin stock: ${p.name} no tiene existencia en inventario.`
          : `Sin stock: ${isWeighed(p) ? 'los' : 'las'} ${piecesLabel(p.stock, p.saleType)} de ${p.name} ya están apartad${isWeighed(p) ? 'os' : 'as'} por pedidos o en cuentas abiertas.`,
        'danger',
      );
      return;
    }
    ticketAdd(p, r.qty);
    if (r.limited) warn(`Solo hay ${availableLabel(room)} de ${p.name}; se agregaron ${r.qty}.`, 'warning');
  };

  const more = (p: Product) => {
    if (availableFor(p.id) <= 0) {
      warn(`Ya no hay más ${p.name} disponible. La cantidad se queda en el máximo.`, 'warning');
      return;
    }
    ticketQty(p.id, 1);
  };
  const shortOf = (id: string) => ticketShortages.find((s) => s.product.id === id);

  // Peso escrito: se agrega como línea nueva o corrige el de la línea que ya estaba
  const onWeight = (kg: number) => {
    if (!weighing) return;
    if (weighing.kg) ticketSetQty(weighing.product.id, kg);
    else ticketAdd(weighing.product, kg);
    setWeighing(null);
    search.current?.focus();
  };
  // Tope de la pesada: lo disponible, más lo que ya tiene la línea si se está corrigiendo
  const weighMax = weighing ? roundQty(availableFor(weighing.product.id) + (weighing.kg ?? 0)) : null;

  const cancel = () =>
    void showAlert({
      tone: 'warning',
      title: '¿Cancelar la venta?',
      message: 'Se quitarán todos los productos de la cuenta.',
      primary: { text: 'Cancelar venta', danger: true },
      secondary: 'No, seguir',
    }).then((yes) => yes && ticketClear());

  // Último producto agregado: la línea con la marca de tiempo (flashAt) más reciente
  const lastAdded = ticket.reduce<(typeof ticket)[number] | undefined>((a, l) => (!a || l.flashAt > a.flashAt ? l : a), undefined);
  const items = `${ticketCount} ${ticketCount === 1 ? 'artículo' : 'artículos'}`;

  return (
    <IonPage>
      <PanelHeader title="Caja" />
      <IonContent className="reg-content">
        <div className="ppage reg-grid">
          {/* El nombre de la pantalla solo para lectores de pantalla (y en la pestaña del navegador) */}
          <h1 className="sr-only">Caja</h1>
          <section className="reg-main" aria-label="Venta">
            <div className="reg-top">
              <AccountTabs canAdd={canAddAccount} />
              <div className="reg-top-end">
                <span className="reg-ready"><span className="reg-ready-dot" aria-hidden="true" />Lector listo</span>
                <button type="button" className={`reg-acc-customer ${customer ? 'is-set' : ''}`} onClick={() => setPicking(true)}>
                  <IonIcon icon={customer ? personOutline : personAddOutline} aria-hidden="true" />
                  {customer ? (
                    <span>
                      <span className="reg-long">
                        {customer.name !== account.name && `${customer.name} · `}
                        <span className="money">{money(availableCredit(customer))}</span> de crédito disponible
                      </span>
                      <span className="reg-short">{customer.name}</span>
                    </span>
                  ) : (
                    <span>
                      <span className="reg-long">Asignar cliente</span>
                      <span className="reg-short">Cliente</span>
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="reg-reader">
              <BarcodeSearch
                ref={search}
                products={products}
                availableFor={availableFor}
                onPick={addProduct}
                onMissing={setNewCode}
                placeholder="Escanea un código o escríbelo…"
                autoFocus
                allowQty
                size="lg"
              />
              <span className="reg-hint" aria-hidden="true"><b>3*7501055300075</b> agrega 3 piezas</span>
            </div>

            {/* La cuenta actual: lo principal de la pantalla */}
            <section className="reg-ticket" aria-labelledby="reg-acc-title">
              <div className="reg-head">
                <div className="reg-acc">
                  <h2 id="reg-acc-title">{account.name}</h2>
                  <span className="reg-count">· {items}</span>
                  <button type="button" className="reg-rename" onClick={() => setRenaming(true)} aria-label="Cambiar el nombre de la cuenta" title="Cambiar el nombre de la cuenta">
                    <IonIcon icon={createOutline} aria-hidden="true" />
                  </button>
                </div>
                {/* Menos de 1100 px: «Cancelar venta» vive aquí (el cobro va en la barra de abajo) */}
                <button type="button" className="reg-head-cancel" disabled={!ticket.length} onClick={cancel}>
                  <IonIcon icon={closeCircleOutline} aria-hidden="true" />
                  Cancelar venta
                </button>
              </div>

              <div className="reg-scroll">
                {ticket.length === 0 ? (
                  <div className="reg-empty">
                    <IonIcon icon={scanOutline} aria-hidden="true" />
                    <strong>Escanea tu primer producto</strong>
                    <p>O búscalo en los atajos</p>
                  </div>
                ) : (
                  <>
                    <ul className="reg-lines" aria-label="Productos de la cuenta">
                      {ticket.map((l) => {
                        const isNew = l === lastAdded;
                        return (
                          <li key={`${l.product.id}-${l.flashAt}`} className={`reg-line is-${l.source} ${isNew ? 'is-new' : ''} ${shortOf(l.product.id) ? 'is-short' : ''}`}>
                            <span className="reg-prod">
                              <ProductThumb product={l.product} size={58} />
                              <span className="reg-prod-text">
                                <span className="reg-name">
                                  <strong title={l.product.name}>{l.product.name}</strong>
                                  {isNew && <span className="reg-new"><IonIcon icon={checkmark} aria-hidden="true" />Nuevo</span>}
                                </span>
                                <span className="unit">
                                  {money(l.product.price)} {isWeighed(l.product) ? 'por kg' : 'c/u'}
                                  <span className="unit-code"> · {l.product.barcode}</span>
                                </span>
                                {shortOf(l.product.id) && (
                                  <span className="src-tag is-short" role="alert">
                                    <IonIcon icon={alertCircleOutline} aria-hidden="true" /> Solo hay {availableLabel(shortOf(l.product.id)!.available, l.product.saleType)}
                                  </span>
                                )}
                                {l.source === 'movil' && (
                                  <span className="src-tag is-movil"><IonIcon icon={phonePortraitOutline} aria-hidden="true" /> Escaneado desde el celular</span>
                                )}
                              </span>
                            </span>
                            <span className="reg-qty">
                              {isWeighed(l.product) ? (
                                <button
                                  type="button"
                                  className="qty-weight"
                                  onClick={() => setWeighing({ product: l.product, kg: l.qty })}
                                  aria-label={`Cambiar el peso de ${l.product.name}`}
                                >
                                  <IonIcon icon={scaleOutline} aria-hidden="true" />
                                  {qtyText(l.qty, 'peso')}
                                </button>
                              ) : (
                                <span className="qty-step" role="group" aria-label={`Cantidad de ${l.product.name}`}>
                                  <button type="button" onClick={() => ticketQty(l.product.id, -1)} aria-label={`Uno menos de ${l.product.name}`}>
                                    <IonIcon icon={remove} aria-hidden="true" />
                                  </button>
                                  <span aria-live="polite">{l.qty}</span>
                                  <button type="button" className="is-plus" onClick={() => more(l.product)} aria-label={`Uno más de ${l.product.name}`}>
                                    <IonIcon icon={add} aria-hidden="true" />
                                  </button>
                                </span>
                              )}
                            </span>
                            <span className="reg-sub money">{money(lineTotal(l.qty, l.product.price, l.product.saleType))}</span>
                            <button type="button" className="reg-del" onClick={() => ticketRemove(l.product.id)} aria-label={`Quitar ${l.product.name}`}>
                              <IonIcon icon={trashOutline} aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {/* Espacio que sobra: invita a escanear otro; desaparece cuando la lista llena el alto */}
                    <div className="reg-fill-wrap" aria-hidden="true">
                      <div className="reg-fill">
                        <IonIcon icon={scanOutline} />
                        Escanea otro producto para agregarlo
                      </div>
                    </div>
                  </>
                )}
              </div>
            </section>
          </section>

          <aside className="reg-side">
            {/* Cobro: abre el modal de Cobrar; aquí no se cobra */}
            <section className="reg-total" aria-label="Total de la venta">
              <IsotipoMark className="reg-total-mark" />
              <span className="reg-total-label">Total a cobrar</span>
              <strong className="money" key={ticketTotal}>{money(ticketTotal)}</strong>
              <span className="reg-total-meta">{items} · IVA incluido</span>
              <IonButton expand="block" className="reg-pay" disabled={!ticket.length} onClick={() => setPayOpen(true)}>
                <IonIcon slot="start" icon={cashOutline} />
                Cobrar
              </IonButton>
              <button type="button" className="reg-cancel" disabled={!ticket.length} onClick={cancel}>
                <IonIcon icon={closeCircleOutline} aria-hidden="true" />
                Cancelar venta
              </button>
            </section>
            <QuickPicks onPick={(p) => addProduct(p, 1)} />
          </aside>
        </div>
        <WeightModal product={weighing?.product ?? null} initialKg={weighing?.kg} max={weighMax} onConfirm={onWeight} onClose={() => setWeighing(null)} />
      </IonContent>

      {/* Menos de 1100 px: el total y «Cobrar» quedan fijos abajo */}
      <IonFooter className="reg-footer ion-no-border">
        <div className="reg-foot">
          <IsotipoMark className="reg-foot-mark" />
          <div className="reg-foot-total">
            <span>Total a cobrar</span>
            <strong className="money">{money(ticketTotal)}</strong>
          </div>
          <IonButton className="reg-pay" disabled={!ticket.length} onClick={() => setPayOpen(true)}>
            <IonIcon slot="start" icon={cashOutline} />
            Cobrar
          </IonButton>
        </div>
      </IonFooter>

      <PromptModal
        isOpen={renaming}
        title="Nombre de la cuenta"
        text="Para reconocerla rápido entre las cuentas abiertas."
        label="Nombre"
        hint="Ej. el nombre del cliente, «Mesa 2» o «Señor de la gorra»"
        initial={account.name}
        confirmText="Guardar nombre"
        onClose={() => setRenaming(false)}
        onSave={(name) => updateAccount(account.id, name, account.customerId)}
      />
      <CustomerPicker
        isOpen={picking}
        selectedId={account.customerId}
        onClose={() => { setPicking(false); search.current?.focus(); }}
        onPick={(c) => linkCustomer(account.id, c)}
      />
      <CheckoutModal isOpen={payOpen} onClose={() => { setPayOpen(false); search.current?.focus(); }} />
      <ProductModal
        isOpen={!!newCode}
        barcode={newCode}
        onClose={() => setNewCode(undefined)}
        onSaved={(p, isNew) => isNew && addProduct(p, 1)}
      />
    </IonPage>
  );
}
