import { IonButton, IonIcon } from '@ionic/react';
import {
  bagHandleOutline,
  bookOutline,
  cardOutline,
  cashOutline,
  checkmark,
  cloudOfflineOutline,
  globeOutline,
  personOutline,
  printOutline,
  storefrontOutline,
  swapHorizontalOutline,
  timeOutline,
} from 'ionicons/icons';
import { IsotipoMark } from '../../../components/IsotipoMark';
import { ProductThumb } from '../../../components/ProductThumb';
import { useApp } from '../../../context/AppContext';
import { money, ORIGIN_LABEL, PAYMENT_LABEL, saleOrigin, shortDate, time, type PaymentMethod, type Sale } from '../../../data/models';
import { itemCount, lineTotal, qtyText } from '../../../domain/weight';
import { printSale } from '../../../lib/print';

export const METHOD_ICON: Record<PaymentMethod, string> = { efectivo: cashOutline, tarjeta: cardOutline, transferencia: swapHorizontalOutline, credito: bookOutline, en_linea: globeOutline };

// Detalle de una venta. Escritorio: a la izquierda el folio, el total, los totales y el pago; a la derecha los productos.
// Celular: todo en una columna.
export function SaleDetail({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const { store, ticketConfig, customers, creditMovements, products } = useApp();
  const subtotal = sale.items.reduce((t, i) => t + lineTotal(i.qty, i.price, i.saleType), 0);
  const discount = Math.max(0, Math.round((subtotal - sale.total) * 100) / 100);
  const credit = sale.method === 'credito';
  // A crédito: lo que se abonó al momento (el abono inicial queda ligado a la venta)
  const abonos = creditMovements.filter((m) => m.saleId === sale.id && m.type === 'abono');
  const paid = credit ? abonos.reduce((t, m) => t + m.amount, 0) || sale.paid || 0 : sale.total;
  const owed = credit ? Math.max(0, Math.round((sale.total - paid) * 100) / 100) : 0;
  const count = itemCount(sale.items);

  return (
    <>
      <div className="pmodal-body sd-body">
        <div className="sd-col">
          {/* Folio, estado y total */}
          <section className="sd-hero" aria-label="Venta">
            <IsotipoMark className="sd-hero-mark" />
            <div className="sd-hero-top">
              <span className="sd-folio">
                <small>Folio</small>
                <strong>#{sale.folio}</strong>
              </span>
              {sale.pending ? (
                <span className="sd-state is-pending">
                  <IonIcon icon={cloudOfflineOutline} aria-hidden="true" />
                  Sin subir
                </span>
              ) : owed > 0 ? (
                <span className="sd-state is-owed">Con saldo a cuenta</span>
              ) : (
                <span className="sd-state is-paid">
                  <IonIcon icon={checkmark} aria-hidden="true" />
                  Pagada
                </span>
              )}
            </div>
            <span className="sd-date">
              {new Date(sale.date).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })} · {time(sale.date)}
            </span>
            <div className="sd-hero-total">
              <span>Total</span>
              <strong className="money">{money(sale.total)}</strong>
            </div>
          </section>

          {sale.pending && (
            <p className="sd-pending" role="status">Guardada en este equipo. Se sube sola al volver la conexión.</p>
          )}

          <section className="sd-totals" aria-label="Totales">
            <div>
              <span>Subtotal</span>
              <span className="money">{money(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="is-discount">
                <span>Descuentos</span>
                <span className="money">−{money(discount)}</span>
              </div>
            )}
            <div className="is-total">
              <span>Total</span>
              <strong className="money">{money(sale.total)}</strong>
            </div>
            <div>
              <span>Pagado</span>
              <span className="money">{money(paid)}</span>
            </div>
            {sale.method === 'efectivo' && sale.paid !== undefined && (
              <div>
                <span>Recibido · cambio</span>
                <span className="money">
                  {money(sale.paid)} · {money(Math.max(0, sale.paid - sale.total))}
                </span>
              </div>
            )}
            {owed > 0 && (
              <div className="is-owed">
                <span>Pendiente (a cuenta)</span>
                <strong className="money">{money(owed)}</strong>
              </div>
            )}
          </section>

          <ul className="sd-facts">
            <li>
              <span className={`sd-fact-icon is-${sale.method}`}><IonIcon icon={METHOD_ICON[sale.method]} aria-hidden="true" /></span>
              <span className="sd-fact-value">{PAYMENT_LABEL[sale.method]}</span>
              <span className="sd-fact-label">Pago</span>
            </li>
            {sale.customerName && (
              <li>
                <span className="sd-fact-icon"><IonIcon icon={personOutline} aria-hidden="true" /></span>
                <span className="sd-fact-value">{sale.customerName}</span>
                <span className="sd-fact-label">Cliente</span>
              </li>
            )}
            <li>
              <span className="sd-fact-icon"><IonIcon icon={timeOutline} aria-hidden="true" /></span>
              <span className="sd-fact-value">{sale.employee}</span>
              <span className="sd-fact-label">Atendió</span>
            </li>
            <li>
              <span className="sd-fact-icon">
                <IonIcon icon={saleOrigin(sale) === 'pedido' ? bagHandleOutline : storefrontOutline} aria-hidden="true" />
              </span>
              <span className="sd-fact-value">
                {ORIGIN_LABEL[saleOrigin(sale)]}
                {sale.orderFolio && ` · ${sale.orderFolio}`}
              </span>
              <span className="sd-fact-label">Origen</span>
            </li>
          </ul>

          {credit && (
            <section className="sd-abonos-box" aria-labelledby="sd-abonos-title">
              <h3 id="sd-abonos-title">Abonos de esta venta</h3>
              {abonos.length ? (
                <ul className="sd-abonos">
                  {abonos.map((m) => (
                    <li key={m.id}>
                      <span>
                        <strong>{m.note || 'Abono'}</strong>
                        <small>
                          {shortDate(m.date)} · {time(m.date)} · {m.employee}
                        </small>
                      </span>
                      <strong className="money">−{money(m.amount)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sd-empty">
                  {sale.paid ? `Abonó ${money(sale.paid)} al momento.` : `Sin abono al momento; quedó a cuenta de ${sale.customerName ?? 'el cliente'}.`}
                </p>
              )}
            </section>
          )}
        </div>

        <section className="sd-products" aria-labelledby="sd-products-title">
          <div className="sd-products-head">
            <h3 id="sd-products-title">Productos</h3>
            <span className="sd-count">
              {count} {count === 1 ? 'artículo' : 'artículos'}
            </span>
          </div>
          <ul className="sd-lines">
            {sale.items.map((i, n) => {
              const p = products.find((x) => x.id === i.productId);
              return (
                <li key={`${i.productId}-${n}`}>
                  <ProductThumb product={{ name: i.name, category: p?.category ?? 'Otros', photo: p?.photo }} size={48} />
                  <span className="sd-line-info">
                    <strong>{i.name}</strong>
                    <small>
                      {qtyText(i.qty, i.saleType)} × <span className="money">{money(i.price)}</span>
                      {i.saleType === 'peso' ? ' por kg' : ''}
                    </small>
                  </span>
                  <strong className="money sd-line-sub">{money(lineTotal(i.qty, i.price, i.saleType))}</strong>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <div className="pmodal-foot sd-foot">
        <IonButton fill="outline" className="amodal-start sd-close" onClick={onClose}>
          Cerrar
        </IonButton>
        <IonButton className="sd-print" onClick={() => printSale(sale, store, ticketConfig, customers.find((c) => c.id === sale.customerId))}>
          <IonIcon slot="start" icon={printOutline} />
          Reimprimir ticket
        </IonButton>
      </div>
    </>
  );
}
