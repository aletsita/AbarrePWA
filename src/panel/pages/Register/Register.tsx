import {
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
  arrowForward,
  cashOutline,
  checkmark,
  chevronDown,
  closeCircleOutline,
  personAddOutline,
  personOutline,
  phonePortraitOutline,
  receiptOutline,
  remove,
  scaleOutline,
  scanOutline,
  trashOutline,
} from 'ionicons/icons';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppAlert } from '../../../components/AppAlert';
import { BarcodeSearch, type BarcodeSearchHandle } from '../../../components/BarcodeSearch';
import { BrandMark } from '../../../components/Brand';
import { ProductThumb } from '../../../components/ProductThumb';
import { useApp, type ProductView } from '../../../context/AppContext';
import { availableCredit, categoryColor, money, type Product } from '../../../data/models';
import { availableLabel, clampToAvailable, piecesLabel } from '../../../domain/stock';
import { isWeighed, lineTotal, qtyText, roundQty } from '../../../domain/weight';
import { WeightModal } from '../../../components/WeightModal';
import { useNow } from '../../../hooks/useNow';
import { PanelHeader } from '../../components/PanelHeader';
import { PromptModal } from '../../components/PromptModal';
import { CustomerPicker } from '../Customers/CustomerPicker';
import { ProductModal } from '../Inventory/ProductModal';
import { canSee } from '../../../lib/permissions';
import { CheckoutModal } from './CheckoutModal';
import './Register.css';
import { useAviso } from '../../../components/Aviso';

// Atajos de «Agregar rápido»: los cuatro que más se venden, en círculos (nunca más llamativos que el ticket)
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
    <div className="quick-grid" role="list" aria-labelledby="quick-title">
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
            <span className="quick-disc" style={{ background: `color-mix(in srgb, ${categoryColor(p.category)} 18%, #fff)` }}>
              <span className="quick-inner">
                <ProductThumb product={p} size={76} />
              </span>
              <span className="quick-badge" aria-hidden="true">
                {inTicket ? isWeighed(p) ? qtyText(inTicket, 'peso') : inTicket : <IonIcon icon={add} />}
              </span>
            </span>
            <strong className="quick-name">{p.name}</strong>
            {out ? <span className="quick-price stock-out">Sin stock</span> : <span className="quick-price money">{money(p.price)}</span>}
          </button>
        );
      })}
    </div>
  );
}

// Cuentas que se ven como pestañas; las demás quedan en «+N más», que abre la lista hacia abajo
const VISIBLE_ACCOUNTS = 3;

// Varias cuentas abiertas a la vez: se atiende a otro cliente sin perder lo que ya se escaneó.
// Tocar la cuenta activa cambia su nombre.
function AccountTabs({ canAdd, onRename }: { canAdd: boolean; onRename: () => void }) {
  const { accounts, newAccount, switchAccount } = useApp();
  // Las primeras en su orden; si la activa quedaría escondida, toma el último lugar visible
  const first = accounts.slice(0, VISIBLE_ACCOUNTS);
  const active = accounts.find((a) => a.active);
  const shown = active && !first.includes(active) ? [...first.slice(0, VISIBLE_ACCOUNTS - 1), active] : first;
  const hidden = accounts.filter((a) => !shown.includes(a));
  return (
    <nav className="acc-tabs" aria-label="Cuentas abiertas">
      {shown.map((a) => (
        <button
          key={a.id}
          type="button"
          className={`acc-tab ${a.active ? 'is-active' : ''}`}
          aria-current={a.active || undefined}
          title={a.active ? 'Cambiar el nombre de la cuenta' : undefined}
          aria-label={a.active ? `${a.name}, ${a.count ? money(a.total) : 'vacía'}. Cambiar el nombre` : undefined}
          onClick={() => (a.active ? onRename() : switchAccount(a.id))}
        >
          <span>{a.name}</span>
          {a.count > 0 && <span className="acc-total money">{money(a.total)}</span>}
        </button>
      ))}
      {hidden.length > 0 && <MoreAccounts accounts={hidden} onPick={switchAccount} />}
      <button type="button" className="acc-new" disabled={!canAdd} onClick={newAccount} aria-label="Nueva cuenta" title="Deja esta cuenta en espera y abre otra">
        <IonIcon icon={add} aria-hidden="true" />
      </button>
    </nav>
  );
}

// «+N más»: las cuentas en espera en una lista que baja del botón (en un portal, para que la barra no la corte)
function MoreAccounts({ accounts, onPick }: { accounts: { id: string; name: string; count: number; total: number }[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>();
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const listId = useId();

  const close = (focus = true) => {
    setOpen(false);
    if (focus) btn.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth - 16);
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    pop.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    const away = () => close(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', away);
    };
  }, [open]);

  // Flechas para moverse entre las cuentas, Esc para cerrar
  const onKey = (e: React.KeyboardEvent) => {
    const items = [...(pop.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = items.length;
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  const waiting = accounts.reduce((n, a) => n + a.total, 0);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`acc-more ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${accounts.length} cuentas más en espera`}
        onClick={() => setOpen((o) => !o)}
      >
        +{accounts.length} más
        <IonIcon icon={chevronDown} aria-hidden="true" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div ref={pop} id={listId} className="acc-pop" role="menu" aria-label="Cuentas en espera" style={{ top: pos.top, left: pos.left }} onKeyDown={onKey}>
            <div className="acc-pop-head">
              <span>Cuentas en espera</span>
              {waiting > 0 && <strong className="money">{money(waiting)}</strong>}
            </div>
            <ul>
              {accounts.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close(false);
                      onPick(a.id);
                    }}
                  >
                    <span className="acc-pop-icon" aria-hidden="true">
                      <IonIcon icon={receiptOutline} />
                    </span>
                    <span className="acc-pop-text">
                      <strong>{a.name}</strong>
                      <small>{a.count ? `${a.count} ${a.count === 1 ? 'producto' : 'productos'}` : 'Vacía'}</small>
                    </span>
                    {a.count > 0 && <span className="acc-pop-total money">{money(a.total)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}

export default function Register() {
  const {
    ticket, ticketTotal, ticketCount, ticketAdd, ticketQty, ticketSetQty, ticketRemove, ticketClear, products,
    account, customers, updateAccount, linkCustomer, availableFor, ticketShortages, store, user,
  } = useApp();
  // Dar de alta un código desconocido es de Dueño e Inventario (el cajero no ve Inventario)
  const canCreate = canSee(user?.role, 'inventario');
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
  const now = useNow(30000);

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
  // Los precios ya incluyen IVA: se desglosa el 16 % incluido
  const iva = ticketTotal - ticketTotal / 1.16;
  const empty = !ticket.length;
  const stamp = new Date(now).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  // «Cobrar» abre el modal de cobro (aquí no se cobra)
  const payButton = (
    <button type="button" className="reg-pay" disabled={empty} aria-disabled={empty || undefined} onClick={() => setPayOpen(true)}>
      <span className="reg-pay-start">
        <IonIcon icon={cashOutline} aria-hidden="true" />
        Cobrar
      </span>
      <span className="reg-pay-end">
        <span className="money">{money(ticketTotal)}</span>
        <IonIcon icon={arrowForward} aria-hidden="true" />
      </span>
    </button>
  );
  const cancelButton = (
    <button type="button" className="reg-cancel" disabled={empty} onClick={cancel}>
      <IonIcon icon={closeCircleOutline} aria-hidden="true" />
      Cancelar venta
    </button>
  );

  return (
    <IonPage>
      <PanelHeader title="Caja" />
      <IonContent className="reg-content">
        <div className="ppage reg-grid">
          {/* El nombre de la pantalla solo para lectores de pantalla (y en la pestaña del navegador) */}
          <h1 className="sr-only">Caja</h1>

          {/* El ticket: la única tarjeta con cuerpo de la pantalla */}
          <section className="reg-ticket" aria-labelledby="reg-acc-title">
            <div className="reg-paper">
              <header className="reg-head">
                <div className="reg-store">
                  <span className="reg-logo">
                    <BrandMark size={26} tone="blanco" />
                  </span>
                  <span className="reg-store-text">
                    <strong>{store.name || 'Mi tienda'}</strong>
                    <span>{stamp}</span>
                  </span>
                </div>
                <h2 className="sr-only" id="reg-acc-title">{account.name} · {items}</h2>
                <AccountTabs canAdd={canAddAccount} onRename={() => setRenaming(true)} />
              </header>

              <div className="reg-reader">
                <BarcodeSearch
                  ref={search}
                  products={products}
                  availableFor={availableFor}
                  onPick={addProduct}
                  onMissing={canCreate ? setNewCode : undefined}
                  placeholder="Escanea o escribe el código"
                  autoFocus
                  allowQty
                  size="lg"
                />
                <span className="reg-ready" title="Lector listo"><span className="reg-ready-dot" aria-hidden="true" /><span className="reg-ready-text">Lector listo</span></span>
              </div>

              <div className="reg-scroll">
                {empty ? (
                  <div className="reg-empty">
                    <span className="reg-empty-icon"><IonIcon icon={scanOutline} aria-hidden="true" /></span>
                    <strong>Escanea tu primer producto</strong>
                    <p>O elígelo en Agregar rápido</p>
                  </div>
                ) : (
                  <ul className="reg-lines" aria-label="Productos de la cuenta">
                    {ticket.map((l) => {
                      const isNew = l === lastAdded;
                      return (
                        <li key={`${l.product.id}-${l.flashAt}`} className={`reg-line is-${l.source} ${isNew ? 'is-new' : ''} ${shortOf(l.product.id) ? 'is-short' : ''}`}>
                          <ProductThumb product={l.product} size={56} />
                          <span className="reg-prod-text">
                            <strong className="reg-name" title={l.product.name}>{l.product.name}</strong>
                            <span className="unit">
                              <span>
                                {money(l.product.price)} {isWeighed(l.product) ? 'por kg' : <span className="unit-each">c/u</span>}
                              </span>
                              {isNew && <span className="reg-new"><IonIcon icon={checkmark} aria-hidden="true" />Agregado</span>}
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
                )}
              </div>

              <dl className="reg-sums">
                <div><dt>Subtotal</dt><dd className="money">{money(ticketTotal - iva)}</dd></div>
                <div><dt>IVA 16 % incluido</dt><dd className="money">{money(iva)}</dd></div>
                <div className="reg-sums-total"><dt>Total · {items}</dt><dd className="money">{money(ticketTotal)}</dd></div>
              </dl>
            </div>
          </section>

          {/* Agregar rápido y cobro, directo sobre el fondo */}
          <aside className="reg-side">
            <div className="reg-side-head">
              <h2 id="quick-title">Agregar rápido</h2>
              <button type="button" className={`reg-customer ${customer ? 'is-set' : ''}`} onClick={() => setPicking(true)}>
                <IonIcon icon={customer ? personOutline : personAddOutline} aria-hidden="true" />
                {customer ? (
                  <span>
                    <span className="reg-long">
                      {customer.name !== account.name && `${customer.name} · `}
                      <span className="money">{money(availableCredit(customer))}</span> de crédito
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
            <div className="reg-quick">
              <QuickPicks onPick={(p) => addProduct(p, 1)} />
            </div>
            <div className="reg-charge">
              {payButton}
              {cancelButton}
            </div>
          </aside>
        </div>
        <WeightModal product={weighing?.product ?? null} initialKg={weighing?.kg} max={weighMax} onConfirm={onWeight} onClose={() => setWeighing(null)} />
      </IonContent>

      {/* Menos de 1100 px: el cobro queda en una barra fija abajo */}
      <IonFooter className="reg-footer ion-no-border">
        <div className="reg-foot">
          {cancelButton}
          {payButton}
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
