import { IonButton, IonContent, IonIcon, IonPage, IonSearchbar } from '@ionic/react';
import {
  add,
  alertCircleOutline,
  arrowDownCircleOutline,
  arrowUpCircleOutline,
  bagHandleOutline,
  calendarOutline,
  callOutline,
  checkmark,
  checkmarkCircle,
  createOutline,
  documentTextOutline,
  lockClosedOutline,
  peopleOutline,
  walletOutline,
} from 'ionicons/icons';
import { useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { IsotipoMark } from '../../../components/IsotipoMark';
import { StatCard } from '../../../components/StatCard';
import { useApp } from '../../../context/AppContext';
import { availableCredit, initials, money, normalize, PAYMENT_LABEL, shortDate, time, type CreditMovement, type Customer } from '../../../data/models';
import { PanelHeader } from '../../components/PanelHeader';
import { CreditPaymentModal } from './CreditPaymentModal';
import { CustomerModal } from './CustomerModal';
import '../CashCut/CashCut.css';
import './Customers.css';
import { PanelModal } from '../../../components/PanelModal';

type Filter = 'todos' | 'deben' | 'limite';

// Qué tanto del crédito ya está usado: verde, amarillo al pasar del 75 %, rojo al llegar al límite
const creditUsed = (c: Customer) => (c.creditLimit ? Math.min(1, c.balance / c.creditLimit) : c.balance > 0 ? 1 : 0);
const meterTone = (used: number) => (used >= 1 ? 'is-full' : used >= 0.75 ? 'is-high' : '');

function CreditMeter({ c }: { c: Customer }) {
  const used = creditUsed(c);
  return (
    <span className={`cu-meter ${meterTone(used)}`} title={`${Math.round(used * 100)} % del crédito usado`}>
      <span style={{ width: `${used * 100}%` }} />
    </span>
  );
}

// Título del movimiento sin repetir texto («Compra a crédito · Compra a crédito» → «Compra a crédito»)
const moveTitle = (m: CreditMovement) => {
  const parts = (m.type === 'cargo' ? ['Compra a crédito', m.note] : [m.note]).map((p) => p?.trim()).filter(Boolean) as string[];
  return parts.filter((p, i) => parts.findIndex((q) => normalize(q) === normalize(p)) === i).join(' · ');
};

function CustomerDetail({ customer, onClose, onEdit, onPay }: { customer?: Customer; onClose: () => void; onEdit: () => void; onPay: () => void }) {
  const { creditMovements, sales } = useApp();
  const moves = customer ? creditMovements.filter((m) => m.customerId === customer.id) : [];
  const bought = customer ? sales.filter((s) => s.customerId === customer.id) : [];
  const used = customer ? creditUsed(customer) : 0;
  const owes = !!customer && customer.balance > 0;

  return (
    <PanelModal isOpen={!!customer} onClose={onClose} size="detail" title="Detalle del cliente" className="cu-modal">
      {customer && (
        <>
          <div className="pmodal-body cu-body">
            <div className="cu-col">
              {/* Quién es y cuánto debe */}
              <section className="cu-hero" aria-label="Cliente">
                <IsotipoMark className="cu-hero-mark" />
                <div className="cu-hero-top">
                  <span className="cu-hero-avatar" aria-hidden="true">{initials(customer.name)}</span>
                  <div className="cu-hero-who">
                    <strong>{customer.name}</strong>
                    <span className={`cu-hero-pill ${owes ? 'is-debt' : 'is-ok'}`}>
                      {!owes && <IonIcon icon={checkmark} aria-hidden="true" />}
                      {owes ? 'Con saldo pendiente' : 'Al corriente'}
                    </span>
                  </div>
                </div>
                <div className="cu-hero-debt">
                  <span>Debe</span>
                  <strong className="money">{money(customer.balance)}</strong>
                </div>
              </section>

              {/* Lo que le queda de crédito y cuánto del límite ya usó */}
              <section className="cu-credit" aria-label="Crédito">
                <div className="cu-credit-row">
                  <span>Crédito disponible</span>
                  <strong className="money">{money(availableCredit(customer))}</strong>
                </div>
                <span
                  className={`cu-bar ${meterTone(used)}`}
                  role="progressbar"
                  aria-label="Crédito usado"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(used * 100)}
                >
                  <span style={{ width: `${used * 100}%` }} />
                </span>
                <p className="cu-credit-foot">
                  <strong>{Math.round(used * 100)} % del crédito usado</strong>
                  <span>{money(customer.balance)} de {money(customer.creditLimit)}</span>
                </p>
              </section>

              <ul className="cu-facts">
                {customer.phone && (
                  <li>
                    <span className="cu-fact-icon"><IonIcon icon={callOutline} aria-hidden="true" /></span>
                    <a className="cu-fact-value" href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`}>{customer.phone}</a>
                    <span className="cu-fact-label">Teléfono</span>
                  </li>
                )}
                <li>
                  <span className="cu-fact-icon"><IonIcon icon={bagHandleOutline} aria-hidden="true" /></span>
                  <span className="cu-fact-value">{bought.length} {bought.length === 1 ? 'compra' : 'compras'}</span>
                  <span className="cu-fact-label">Historial</span>
                </li>
                {customer.createdAt && (
                  <li>
                    <span className="cu-fact-icon"><IonIcon icon={calendarOutline} aria-hidden="true" /></span>
                    <span className="cu-fact-value">{shortDate(customer.createdAt)}</span>
                    <span className="cu-fact-label">Cliente desde</span>
                  </li>
                )}
                {customer.note && (
                  <li>
                    <span className="cu-fact-icon"><IonIcon icon={documentTextOutline} aria-hidden="true" /></span>
                    <span className="cu-fact-value">{customer.note}</span>
                    <span className="cu-fact-label">Nota</span>
                  </li>
                )}
              </ul>
            </div>

            <section className="cu-history" aria-labelledby="cu-moves-title">
              <div className="cu-history-head">
                <h3 id="cu-moves-title">Movimientos de crédito</h3>
                {moves.length > 0 && (
                  <span className="cu-count">{moves.length} {moves.length === 1 ? 'movimiento' : 'movimientos'}</span>
                )}
              </div>
              {moves.length === 0 ? (
                <div className="cu-empty">
                  <span className="cu-empty-icon"><IonIcon icon={checkmarkCircle} aria-hidden="true" /></span>
                  <strong>Sin movimientos de crédito</strong>
                  <p>Cuando venda a crédito o registre un abono, aparecerá aquí.</p>
                </div>
              ) : (
                <ul className="cu-moves">
                  {moves.map((m) => (
                    <li key={m.id} className={m.type === 'cargo' ? 'is-charge' : 'is-payment'}>
                      <span className="cu-move-icon">
                        <IonIcon icon={m.type === 'cargo' ? arrowUpCircleOutline : arrowDownCircleOutline} aria-hidden="true" />
                      </span>
                      <span className="cu-move-text">
                        <strong>{moveTitle(m)}</strong>
                        <span>
                          {shortDate(m.date)} · {time(m.date)} · {m.employee}
                          {m.method && ` · ${PAYMENT_LABEL[m.method]}`}
                        </span>
                      </span>
                      <span className="cu-move-amt money">
                        {m.type === 'cargo' ? '+' : '−'}{money(m.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <div className="pmodal-foot cu-foot">
            <IonButton fill="outline" className="amodal-start cu-close" onClick={onClose}>
              Cerrar
            </IonButton>
            <IonButton fill="outline" className="cu-edit" onClick={onEdit}>
              <IonIcon slot="start" icon={createOutline} />
              Editar
            </IonButton>
            <IonButton className={`cu-pay ${owes ? 'is-ready' : ''}`} disabled={customer.balance <= 0} onClick={onPay}>
              <IonIcon slot="start" icon={owes ? walletOutline : lockClosedOutline} />
              {owes ? 'Registrar abono' : 'Sin saldo por abonar'}
            </IonButton>
          </div>
        </>
      )}
    </PanelModal>
  );
}

export default function Customers() {
  const { customers } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [detailId, setDetailId] = useState<string>();
  const [payingId, setPayingId] = useState<string>();

  // Por id para que los modales muestren el saldo al día después de cada abono
  const byId = (id?: string) => customers.find((c) => c.id === id);
  const atLimit = (c: Customer) => c.balance > 0 && availableCredit(c) <= 0;
  const match = (c: Customer, f: Filter) => f === 'todos' || (f === 'deben' ? c.balance > 0 : atLimit(c));
  const count = (f: Filter) => customers.filter((c) => match(c, f)).length;
  const q = normalize(query);
  const list = customers
    .filter((c) => (!q || normalize(c.name).includes(q) || c.phone.includes(query.trim())) && match(c, filter))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  const owed = customers.reduce((n, c) => n + c.balance, 0);
  const available = customers.reduce((n, c) => n + availableCredit(c), 0);

  return (
    <IonPage>
      <PanelHeader title="Clientes" />
      <IonContent>
        <div className="ppage">
          <div className="ppage-head">
            <div>
              <h1>Clientes</h1>
              <p>{customers.length} clientes · te deben <strong className="money">{money(owed)}</strong></p>
            </div>
            <div className="ppage-actions">
              <IonButton className="btn-lg" onClick={() => setAdding(true)}>
                <IonIcon slot="start" icon={add} />
                Nuevo cliente
              </IonButton>
            </div>
          </div>

          <div className="kpis">
            <StatCard tone="primary" icon={peopleOutline} label="Clientes" value={String(customers.length)}
              active={filter === 'todos'} onClick={() => setFilter('todos')} />
            <StatCard tone="warning" icon={walletOutline} label="Por cobrar" value={money(owed)} hint={`${count('deben')} con saldo pendiente`}
              active={filter === 'deben'} onClick={() => setFilter((f) => (f === 'deben' ? 'todos' : 'deben'))} />
            <StatCard tone="danger" icon={alertCircleOutline} label="Sin crédito" value={String(count('limite'))} hint="Llegaron a su límite"
              active={filter === 'limite'} onClick={() => setFilter((f) => (f === 'limite' ? 'todos' : 'limite'))} />
            <StatCard tone="success" icon={arrowDownCircleOutline} label="Crédito disponible" value={money(available)} hint="Entre todos los clientes" />
          </div>

          <div className="filters">
            <IonSearchbar placeholder="Buscar por nombre o teléfono" value={query} onIonInput={(e) => setQuery(e.detail.value ?? '')} />
          </div>

          <section className="pcard">
            {list.length === 0 ? (
              <EmptyState
                art={customers.length === 0 ? 'cart' : 'search'}
                title={customers.length === 0 ? 'Aún no hay clientes' : 'Sin resultados'}
                text={customers.length === 0 ? 'Da de alta a quien te compra fiado para llevar su cuenta.' : 'Prueba con otro nombre, teléfono o filtro.'}
              />
            ) : (
              <table className="ptable is-cards">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Teléfono</th>
                    <th className="num">Debe</th>
                    <th>Crédito usado</th>
                    <th className="num">Disponible</th>
                    <th><span className="sr-only">Abonar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id} className="is-click" onClick={() => setDetailId(c.id)}>
                      <td className="is-main">
                        <span className="cell-product">
                          <span className="cu-avatar">{initials(c.name)}</span>
                          <span>
                            <strong>{c.name}</strong>
                            {c.note && <small>{c.note}</small>}
                          </span>
                        </span>
                      </td>
                      <td data-label="Teléfono">{c.phone || '—'}</td>
                      <td className={`num strong ${c.balance > 0 ? 'cu-debt' : ''}`} data-label="Debe">{money(c.balance)}</td>
                      <td data-label="Usado"><CreditMeter c={c} /></td>
                      <td className="num" data-label="Disponible">{money(availableCredit(c))}</td>
                      <td className="is-end">
                        {c.balance > 0 && (
                          <IonButton fill="outline" size="small" onClick={(e) => { e.stopPropagation(); setPayingId(c.id); }}>
                            Abonar
                          </IonButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </IonContent>

      <CustomerDetail
        customer={byId(detailId)}
        onClose={() => setDetailId(undefined)}
        onEdit={() => setEditingId(detailId)}
        onPay={() => setPayingId(detailId)}
      />
      <CustomerModal isOpen={adding || !!editingId} customer={byId(editingId)} onClose={() => { setAdding(false); setEditingId(undefined); }} />
      <CreditPaymentModal customer={byId(payingId)} onClose={() => setPayingId(undefined)} />
    </IonPage>
  );
}
