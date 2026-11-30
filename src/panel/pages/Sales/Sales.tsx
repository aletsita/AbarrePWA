import { itemCount } from '../../../domain/weight';
import { IonButton, IonContent, IonIcon, IonPage } from '@ionic/react';
import {
  bagHandleOutline,
  bagOutline,
  calendarOutline,
  chevronForward,
  close,
  cloudOfflineOutline,
  downloadOutline,
  receiptOutline,
  storefrontOutline,
  trendingUpOutline,
} from 'ionicons/icons';
import { useRef, useState, type ReactNode } from 'react';
import { Pager, usePaged } from '../../../components/Pager';
import { EmptyState } from '../../../components/EmptyState';
import { IsotipoMark } from '../../../components/IsotipoMark';
import { METHOD_ICON, SaleDetail } from './SaleDetail';
import { PaymentMix } from './PaymentMix';
import { SalesChart } from './SalesChart';
import { StatCard } from '../../../components/StatCard';
import { SyncBadge } from '../../../components/SyncBadge';
import { useApp } from '../../../context/AppContext';
import { money, ORIGIN_LABEL, PAYMENT_LABEL, saleOrigin, time, type PaymentMethod, type Sale, type SaleOrigin } from '../../../data/models';
import { downloadSalesCsv } from '../../../lib/print';
import { PanelHeader } from '../../components/PanelHeader';
import './Sales.css';
import { PanelModal } from '../../../components/PanelModal';

type Range = 'hoy' | 'ayer' | 'semana' | 'todo';
// La caja guarda las ventas de los últimos 30 días (AppContext, HISTORY_DAYS): «30 días» es todo lo que hay en este equipo
const RANGE_LABEL: Record<Range, string> = { hoy: 'Hoy', ayer: 'Ayer', semana: '7 días', todo: '30 días' };
const RANGE_TEXT: Record<Range, string> = { hoy: 'hoy', ayer: 'ayer', semana: 'en los últimos 7 días', todo: 'en los últimos 30 días' };
const DAY = 86400000;

function inRange(iso: string, r: Range) {
  const d = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (r === 'hoy') return d >= start;
  if (r === 'ayer') return d >= new Date(start.getTime() - DAY) && d < start;
  if (r === 'semana') return d >= new Date(start.getTime() - 6 * DAY);
  return true;
}

// Día local de la venta (AAAA-MM-DD) para agruparlas
const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Encabezado de cada día: «Hoy», «Ayer» o «Miércoles, 25 de noviembre»
function dayLabel(key: string) {
  const d = new Date(`${key}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / DAY);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  const text = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Origen: chip ámbar con el folio del pedido, o «En tienda»
function Origin({ s }: { s: Sale }) {
  return saleOrigin(s) === 'pedido' ? (
    <span className="sales-chip is-pickup">
      <IonIcon icon={bagHandleOutline} aria-hidden="true" />
      {s.orderFolio ?? ORIGIN_LABEL.pedido}
    </span>
  ) : (
    <span className="sales-origin">
      <IonIcon icon={storefrontOutline} aria-hidden="true" />
      {ORIGIN_LABEL.tienda}
    </span>
  );
}
const Pay = ({ s }: { s: Sale }) => (
  <span className={`sales-chip is-${s.method}`}>
    <IonIcon icon={METHOD_ICON[s.method]} aria-hidden="true" />
    {PAYMENT_LABEL[s.method]}
  </span>
);

// Selector de filtro: borde azul cuando no está en «Todos» y una «x» para limpiarlo
function Filter({ id, label, value, onClear, children }: { id: string; label: string; value: string; onClear: () => void; children: ReactNode }) {
  return (
    <div className={`sales-select ${value ? 'is-set' : ''}`}>
      <label htmlFor={id} className="sr-only">{label}</label>
      {children}
      {value && (
        <button type="button" className="sales-select-clear" aria-label={`Quitar filtro: ${label}`} onClick={onClear}>
          <IonIcon icon={close} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default function Sales() {
  const { sales, users, store } = useApp();
  const [range, setRange] = useState<Range>('hoy');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [employee, setEmployee] = useState('');
  const [origin, setOrigin] = useState<SaleOrigin | ''>('');
  // Por id: si la venta se sube mientras está abierta, el detalle muestra su estado al día
  const [detailId, setDetailId] = useState<string>();
  const detail = sales.find((s) => s.id === detailId);

  const filtered = !!(method || employee || origin);
  const list = sales
    .filter((s) => inRange(s.date, range) && (!method || s.method === method) && (!employee || s.employee === employee) && (!origin || saleOrigin(s) === origin))
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = list.reduce((n, s) => n + s.total, 0);
  const pieces = list.reduce((n, s) => n + itemCount(s.items), 0);
  const unsynced = list.filter((s) => s.pending).length;
  const employees = [...new Set([...users.map((u) => u.name), ...sales.map((s) => s.employee)])].filter(Boolean);

  // Paginado: 15 ventas por página; al cambiar el periodo o un filtro vuelve a la primera
  const listTop = useRef<HTMLElement>(null);
  const { shown, ...paged } = usePaged(list, `${range}|${method}|${employee}|${origin}`);
  // Resumen de cada día con todas sus ventas, aunque el día quede repartido entre dos páginas
  const dayTotals = new Map<string, { count: number; total: number }>();
  for (const s of list) {
    const t = dayTotals.get(dayKey(s.date)) ?? { count: 0, total: 0 };
    dayTotals.set(dayKey(s.date), { count: t.count + 1, total: t.total + s.total });
  }
  // Ventas de esta página agrupadas por día (la lista ya va de la más nueva a la más vieja)
  const days: { key: string; sales: Sale[]; total: number }[] = [];
  for (const s of shown) {
    const key = dayKey(s.date);
    const last = days[days.length - 1];
    if (last?.key === key) last.sales.push(s);
    else days.push({ key, sales: [s], total: dayTotals.get(key)!.total });
  }

  const clear = () => {
    setMethod('');
    setEmployee('');
    setOrigin('');
  };
  const open = (s: Sale) => setDetailId(s.id);
  const onKey = (s: Sale) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open(s);
    }
  };
  const daySum = (d: (typeof days)[number]) => (
    <span className="sales-day-sum">
      {plural(dayTotals.get(d.key)!.count, 'venta', 'ventas')} · <strong className="money">{money(d.total)}</strong>
    </span>
  );

  return (
    <IonPage>
      <PanelHeader title="Ventas" />
      <IonContent>
        <div className="ppage sales-page">
          <div className="ppage-head sales-head">
            <div>
              <h1>Ventas</h1>
              <p>Lo que vendiste, por día y por forma de pago. También sin conexión.</p>
            </div>
          </div>

          {/* Resumen: dos tarjetas por fila */}
          <div className="sales-summary">
            <section className="sales-hero" aria-label={`Vendido ${RANGE_TEXT[range]}`}>
              <IsotipoMark className="sales-hero-mark" />
              <div className="sales-hero-text">
                <span className="sales-hero-label">
                  <span className="sales-hero-icon"><IonIcon icon={trendingUpOutline} aria-hidden="true" /></span>
                  Vendido · {RANGE_LABEL[range]}
                </span>
                <strong className="money sales-hero-value">{money(total)}</strong>
                <span className="sales-hero-hint">
                  {plural(list.length, 'venta', 'ventas')} · {plural(pieces, 'artículo', 'artículos')}
                </span>
              </div>
              <SalesChart sales={list} range={range} />
            </section>
            <PaymentMix sales={list} />
            <StatCard className="sales-stat" tone="primary" icon={receiptOutline} label="Ventas" value={String(list.length)} hint={plural(pieces, 'artículo', 'artículos')} />
            <StatCard className="sales-stat" tone="success" icon={bagOutline} label="Ticket promedio" value={money(list.length ? total / list.length : 0)} hint="Por venta" />
          </div>

          {/* Filtros: periodo, forma de pago, empleado y origen */}
          <div className="sales-filters">
            <div className="sales-segment" role="group" aria-label="Periodo">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
                <button key={r} type="button" className={range === r ? 'is-active' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>
                  {RANGE_LABEL[r]}
                </button>
              ))}
            </div>
            <div className="sales-selects" role="group" aria-label="Filtros">
              <Filter id="sf-pago" label="Forma de pago" value={method} onClear={() => setMethod('')}>
                <select id="sf-pago" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | '')}>
                  <option value="">Todos los pagos</option>
                  {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
                </select>
              </Filter>
              <Filter id="sf-empleado" label="Empleado" value={employee} onClear={() => setEmployee('')}>
                <select id="sf-empleado" value={employee} onChange={(e) => setEmployee(e.target.value)}>
                  <option value="">Todos los empleados</option>
                  {employees.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </Filter>
              <Filter id="sf-origen" label="Origen" value={origin} onClear={() => setOrigin('')}>
                <select id="sf-origen" value={origin} onChange={(e) => setOrigin(e.target.value as SaleOrigin | '')}>
                  <option value="">Tienda y pedidos</option>
                  {(Object.keys(ORIGIN_LABEL) as SaleOrigin[]).map((o) => <option key={o} value={o}>{ORIGIN_LABEL[o]}</option>)}
                </select>
              </Filter>
            </div>
            <div className="sales-results">
              <p aria-live="polite">
                Mostrando <strong>{plural(list.length, 'venta', 'ventas')}</strong> · <strong className="money">{money(total)}</strong>
              </p>
              <IonButton fill="outline" className="sales-export" disabled={!list.length} onClick={() => downloadSalesCsv(list, store, RANGE_LABEL[range])}>
                <IonIcon slot="start" icon={downloadOutline} />
                Exportar
              </IonButton>
            </div>
          </div>

          {unsynced > 0 && (
            <p className="sales-unsynced" role="status">
              <IonIcon icon={cloudOfflineOutline} aria-hidden="true" />
              <span>
                <strong>{unsynced} {unsynced === 1 ? 'venta sin subir.' : 'ventas sin subir.'}</strong> Están guardadas en este equipo y se suben solas al volver la conexión.
              </span>
            </p>
          )}

          <section className="sales-card" aria-label="Lista de ventas" ref={listTop}>
            {list.length === 0 ? (
              sales.length === 0 ? (
                <EmptyState art="cart" title="Aún no hay ventas" text="Las ventas que cobres en la caja aparecen aquí, también sin conexión." />
              ) : (
                <EmptyState
                  art="search"
                  title={filtered ? 'No hay ventas con estos filtros' : `No hubo ventas ${RANGE_TEXT[range]}`}
                  text={filtered ? 'Prueba con otro periodo o quita algún filtro.' : 'Prueba con otro periodo.'}
                  action={
                    filtered && (
                      <IonButton fill="outline" className="sales-empty-btn" onClick={clear}>
                        Quitar filtros
                      </IonButton>
                    )
                  }
                />
              )
            ) : (
              <>
                {/* Escritorio: tabla */}
                <table className="sales-table">
                  <thead>
                    <tr>
                      <th scope="col">Folio</th>
                      <th scope="col" className="c-time">Hora</th>
                      <th scope="col" className="c-emp">Atendió</th>
                      <th scope="col" className="c-origin">Origen</th>
                      <th scope="col" className="c-items num">Artículos</th>
                      <th scope="col" className="c-pay">Pago</th>
                      <th scope="col" className="c-total num">Total</th>
                      <th scope="col" className="c-chev"><span className="sr-only">Ver detalle</span></th>
                    </tr>
                  </thead>
                  {days.map((d) => (
                    <tbody key={d.key}>
                      <tr className="sales-day">
                        <th colSpan={8} scope="rowgroup">
                          <span className="sales-day-in">
                            <span className="sales-day-name">
                              <IonIcon icon={calendarOutline} aria-hidden="true" />
                              {dayLabel(d.key)}
                            </span>
                            {daySum(d)}
                          </span>
                        </th>
                      </tr>
                      {d.sales.map((s) => (
                        <tr key={s.id} className={`sales-row ${s.pending ? 'is-unsynced' : ''}`} tabIndex={0} onClick={() => open(s)} onKeyDown={onKey(s)}>
                          <td>
                            <span className="sales-folio">
                              <span className={`sales-method-icon is-${s.method}`} aria-hidden="true">
                                <IonIcon icon={METHOD_ICON[s.method]} />
                              </span>
                              <span className="sales-folio-text">
                                <strong>#{s.folio}</strong>
                                {s.customerName && <small>{s.customerName}</small>}
                                <small className="sales-folio-emp">{s.employee}</small>
                              </span>
                              {s.pending && <SyncBadge state="pendiente" compact />}
                            </span>
                          </td>
                          <td className="c-time">{time(s.date)}</td>
                          <td className="c-emp">{s.employee}</td>
                          <td className="c-origin"><Origin s={s} /></td>
                          <td className="c-items num">{itemCount(s.items)}</td>
                          <td className="c-pay"><Pay s={s} /></td>
                          <td className="c-total num money">{money(s.total)}</td>
                          <td className="c-chev"><IonIcon icon={chevronForward} aria-hidden="true" /></td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>

                {/* Tablet y celular: tarjetas agrupadas por día */}
                <div className="sales-cards">
                  {days.map((d) => (
                    <section key={d.key} className="sales-cards-day" aria-labelledby={`sd-${d.key}`}>
                      <h3 id={`sd-${d.key}`} className="sales-day-head">
                        <span className="sales-day-name">
                          <IonIcon icon={calendarOutline} aria-hidden="true" />
                          {dayLabel(d.key)}
                        </span>
                        {daySum(d)}
                      </h3>
                      <ul>
                        {d.sales.map((s) => (
                          <li key={s.id}>
                            <button type="button" className={`sale-card ${s.pending ? 'is-unsynced' : ''}`} onClick={() => open(s)}>
                              <span className="sale-card-top">
                                <span className={`sales-method-icon is-${s.method}`} aria-hidden="true">
                                  <IonIcon icon={METHOD_ICON[s.method]} />
                                </span>
                                <span className="sales-folio-text">
                                  <strong>#{s.folio}</strong>
                                  <small>{time(s.date)}</small>
                                </span>
                                <strong className="money sale-card-total">{money(s.total)}</strong>
                              </span>
                              {s.customerName && <span className="sale-card-customer">{s.customerName}</span>}
                              <span className="sale-card-chips">
                                <Origin s={s} />
                                <Pay s={s} />
                                <span className="sale-card-items">{plural(itemCount(s.items), 'artículo', 'artículos')}</span>
                                {s.pending && <SyncBadge state="pendiente" compact />}
                              </span>
                              <span className="sale-card-emp">Atendió {s.employee}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
                <Pager paged={paged} noun="ventas" scrollTo={listTop} />
              </>
            )}
          </section>
        </div>
      </IonContent>

      <PanelModal isOpen={!!detail} onClose={() => setDetailId(undefined)} size="wide" title="Detalle de la venta" className="sd-modal">
        {detail && <SaleDetail sale={detail} onClose={() => setDetailId(undefined)} />}
      </PanelModal>
    </IonPage>
  );
}
