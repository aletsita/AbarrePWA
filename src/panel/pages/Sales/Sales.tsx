import { itemCount } from '../../../domain/weight';
import { IonButton, IonContent, IonIcon, IonPage } from '@ionic/react';
import {
  bagHandleOutline,
  basketOutline,
  cashOutline,
  closeCircleOutline,
  cloudOfflineOutline,
  downloadOutline,
  receiptOutline,
  storefrontOutline,
  trendingUpOutline,
} from 'ionicons/icons';
import { useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { METHOD_ICON, SaleDetail } from './SaleDetail';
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
// Encabezado de cada día: «Hoy», «Ayer» o «lunes 24 de noviembre»
function dayLabel(key: string) {
  const d = new Date(`${key}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / DAY);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  return d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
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
  const cash = list.filter((s) => s.method === 'efectivo').reduce((n, s) => n + s.total, 0);
  const unsynced = list.filter((s) => s.pending).length;
  const employees = [...new Set([...users.map((u) => u.name), ...sales.map((s) => s.employee)])].filter(Boolean);

  // Ventas agrupadas por día (la lista ya va de la más nueva a la más vieja)
  const days: { key: string; sales: Sale[]; total: number }[] = [];
  for (const s of list) {
    const key = dayKey(s.date);
    const last = days[days.length - 1];
    if (last?.key === key) {
      last.sales.push(s);
      last.total += s.total;
    } else days.push({ key, sales: [s], total: s.total });
  }

  const clear = () => {
    setMethod('');
    setEmployee('');
    setOrigin('');
  };

  return (
    <IonPage>
      <PanelHeader title="Ventas" />
      <IonContent>
        <div className="ppage">
          <div className="ppage-head">
            <div>
              <h1>Ventas</h1>
              <p>
                {list.length} {list.length === 1 ? 'venta' : 'ventas'} {RANGE_TEXT[range]} · <strong className="money">{money(total)}</strong>
              </p>
            </div>
            <div className="ppage-actions">
              <IonButton fill="outline" className="btn-lg" disabled={!list.length} onClick={() => downloadSalesCsv(list, store, RANGE_LABEL[range])}>
                <IonIcon slot="start" icon={downloadOutline} />
                Exportar a Excel
              </IonButton>
            </div>
          </div>

          <div className="kpis">
            <StatCard tone="accent" icon={trendingUpOutline} label="Vendido" value={money(total)} hint={RANGE_LABEL[range]} />
            <StatCard tone="primary" icon={receiptOutline} label="Ventas" value={String(list.length)} hint={`${pieces} ${pieces === 1 ? 'artículo' : 'artículos'}`} />
            <StatCard tone="success" icon={basketOutline} label="Ticket promedio" value={money(list.length ? total / list.length : 0)} hint="Por venta" />
            <StatCard tone="warning" icon={cashOutline} label="En efectivo" value={money(cash)} hint={total ? `${Math.round((cash / total) * 100)} % del total` : 'Sin ventas'} />
          </div>

          <div className="filters sales-filters">
            <div className="fchips sales-range" role="group" aria-label="Periodo">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
                <button key={r} type="button" className={`fchip ${range === r ? 'is-active' : ''}`} aria-pressed={range === r} onClick={() => setRange(r)}>
                  {RANGE_LABEL[r]}
                </button>
              ))}
            </div>
            <div className="sales-selects">
              <select className="fselect" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | '')} aria-label="Método de pago">
                <option value="">Todos los pagos</option>
                {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
              </select>
              <select className="fselect" value={employee} onChange={(e) => setEmployee(e.target.value)} aria-label="Empleado">
                <option value="">Todos los empleados</option>
                {employees.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
              <select className="fselect" value={origin} onChange={(e) => setOrigin(e.target.value as SaleOrigin | '')} aria-label="Origen">
                <option value="">Tienda y pedidos</option>
                {(Object.keys(ORIGIN_LABEL) as SaleOrigin[]).map((o) => <option key={o} value={o}>{ORIGIN_LABEL[o]}</option>)}
              </select>
              {filtered && (
                <button type="button" className="sales-clear" onClick={clear}>
                  <IonIcon icon={closeCircleOutline} aria-hidden="true" />
                  Quitar filtros
                </button>
              )}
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

          <section className="pcard">
            {list.length === 0 ? (
              sales.length === 0 ? (
                <EmptyState art="cart" title="Aún no hay ventas" text="Las ventas que cobres en la caja aparecen aquí, también sin conexión." />
              ) : (
                <EmptyState
                  art="search"
                  title={filtered ? 'No hay ventas con estos filtros' : `No hubo ventas ${RANGE_TEXT[range]}`}
                  text={filtered ? 'Quita algún filtro o cambia el periodo.' : 'Prueba con otro periodo.'}
                />
              )
            ) : (
              <table className="ptable is-cards sales-table">
                <thead>
                  <tr>
                    <th>Folio</th>
                    <th>Hora</th>
                    <th>Atendió</th>
                    <th className="sales-col-wide">Origen</th>
                    <th className="num sales-col-wide">Artículos</th>
                    <th>Pago</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                {days.map((d) => (
                  <tbody key={d.key}>
                    <tr className="sales-day">
                      <th colSpan={7} scope="rowgroup">
                        <span className="sales-day-name">{dayLabel(d.key)}</span>
                        <span className="sales-day-sum">
                          {d.sales.length} {d.sales.length === 1 ? 'venta' : 'ventas'} · <strong className="money">{money(d.total)}</strong>
                        </span>
                      </th>
                    </tr>
                    {d.sales.map((s) => (
                      <tr
                        key={s.id}
                        className={`is-click ${s.pending ? 'is-unsynced' : ''}`}
                        tabIndex={0}
                        onClick={() => setDetailId(s.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDetailId(s.id);
                          }
                        }}
                      >
                        <td className="is-main">
                          <span className="sales-folio">
                            <span className={`sales-method-icon is-${s.method}`} aria-hidden="true">
                              <IonIcon icon={METHOD_ICON[s.method]} />
                            </span>
                            <span className="sales-folio-text">
                              <strong>#{s.folio}</strong>
                              {s.customerName && <small>{s.customerName}</small>}
                              {saleOrigin(s) === 'pedido' && <small className="sales-folio-order">Pedido {s.orderFolio ?? ''}</small>}
                            </span>
                            {s.pending && <SyncBadge state="pendiente" compact />}
                          </span>
                        </td>
                        <td className="sales-time" data-label="Hora">{time(s.date)}</td>
                        <td data-label="Atendió">{s.employee}</td>
                        <td className="sales-col-wide" data-label="Origen">
                          {saleOrigin(s) === 'pedido' ? (
                            <span className="pill is-pickup"><IonIcon icon={bagHandleOutline} />{s.orderFolio ?? ORIGIN_LABEL.pedido}</span>
                          ) : (
                            <span className="sales-origin"><IonIcon icon={storefrontOutline} aria-hidden="true" />{ORIGIN_LABEL.tienda}</span>
                          )}
                        </td>
                        <td className="num sales-col-wide" data-label="Artículos">{itemCount(s.items)}</td>
                        <td data-label="Pago">
                          <span className={`pill is-${s.method}`}><IonIcon icon={METHOD_ICON[s.method]} />{PAYMENT_LABEL[s.method]}</span>
                        </td>
                        <td className="num strong is-end sales-total money">{money(s.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            )}
          </section>
        </div>
      </IonContent>

      <PanelModal isOpen={!!detail} onClose={() => setDetailId(undefined)} size="detail" title="Detalle de la venta" className="sd-modal">
        {detail && <SaleDetail sale={detail} onClose={() => setDetailId(undefined)} />}
      </PanelModal>
    </IonPage>
  );
}
