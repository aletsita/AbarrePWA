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
  chevronForward,
  createOutline,
  documentTextOutline,
  lockClosedOutline,
  peopleOutline,
  walletOutline,
} from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { Pager, usePaged } from '../../../components/Pager';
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

type Filter = 'todos' | 'con-deuda' | 'al-corriente' | 'sin-credito';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'con-deuda', label: 'Con deuda' },
  { id: 'al-corriente', label: 'Al corriente' },
  { id: 'sin-credito', label: 'Sin crédito' },
];
const FILTER_TEXT: Record<Exclude<Filter, 'todos'>, string> = { 'con-deuda': 'con deuda', 'al-corriente': 'al corriente', 'sin-credito': 'sin crédito' };

// El filtro vive en la URL (?estado=con-deuda) para conservarlo al recargar
const readFilter = (): Filter => {
  const v = new URLSearchParams(window.location.search).get('estado');
  return FILTERS.some((f) => f.id === v) ? (v as Filter) : 'todos';
};
const writeFilter = (f: Filter) => {
  const params = new URLSearchParams(window.location.search);
  if (f === 'todos') params.delete('estado');
  else params.set('estado', f);
  const search = params.toString();
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
};

// Qué tanto del crédito ya está usado: verde, amarillo al pasar del 75 %, rojo al llegar al límite
const creditUsed = (c: Customer) => (c.creditLimit ? Math.min(1, c.balance / c.creditLimit) : c.balance > 0 ? 1 : 0);
const meterTone = (used: number) => (used >= 1 ? 'is-full' : used >= 0.75 ? 'is-high' : '');

// Título del movimiento sin repetir texto («Compra a crédito · Compra a crédito» → «Compra a crédito»)
const moveTitle = (m: CreditMovement) => {
  const parts = (m.type === 'cargo' ? ['Compra a crédito', m.note] : [m.note]).map((p) => p?.trim()).filter(Boolean) as string[];
  return parts.filter((p, i) => parts.findIndex((q) => normalize(q) === normalize(p)) === i).join(' · ');
};

function CustomerDetail({ customer, onClose, onEdit, onPay }: { customer?: Customer; onClose: () => void; onEdit: () => void; onPay: () => void }) {
  const { creditMovements, sales } = useApp();
  const moves = customer ? creditMovements.filter((m) => m.customerId === customer.id) : [];
  // Movimientos de 15 en 15; al abrir otro cliente vuelve a la primera página
  const movesTop = useRef<HTMLElement>(null);
  const { shown: shownMoves, ...movesPaged } = usePaged(moves, customer?.id);
  const bought = customer ? sales.filter((s) => s.customerId === customer.id) : [];
  const used = customer ? creditUsed(customer) : 0;
  const owes = !!customer && customer.balance > 0;

  return (
    <PanelModal isOpen={!!customer} onClose={onClose} size="wide" title="Detalle del cliente" className="cu-modal">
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

            <section className="cu-history" aria-labelledby="cu-moves-title" ref={movesTop}>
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
                  {shownMoves.map((m) => (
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
              <Pager paged={movesPaged} noun="movimientos" scrollTo={movesTop} className="cu-pager" />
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

// Estado de la cuenta de un cliente, para la etiqueta de la fila (Sin crédito pesa más que Con saldo)
const atLimit = (c: Customer) => c.balance > 0 && availableCredit(c) <= 0;
function AccountTag({ c }: { c: Customer }) {
  if (atLimit(c)) return <span className="cl-tag is-limit"><IonIcon icon={alertCircleOutline} aria-hidden="true" />Sin crédito</span>;
  if (c.balance > 0) return <span className="cl-tag is-debt">Con saldo pendiente</span>;
  return <span className="cl-tag is-ok"><IonIcon icon={checkmark} aria-hidden="true" />Al corriente</span>;
}

// Barra de crédito usado (mismas reglas de color que el detalle: ámbar desde 75 %, rojo al 100 %)
function CreditBar({ c }: { c: Customer }) {
  const used = creditUsed(c);
  const pct = Math.round(used * 100);
  return (
    <span className="cl-credit">
      <span className={`cl-bar ${meterTone(used)}`} role="progressbar" aria-label="Crédito usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${used * 100}%` }} />
      </span>
      <span className="cl-credit-pct">{pct} % usado</span>
    </span>
  );
}

const Phone = ({ c }: { c: Customer }) =>
  c.phone ? (
    <a className="cl-phone" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} onClick={(e) => e.stopPropagation()}>
      <IonIcon icon={callOutline} aria-hidden="true" />
      {c.phone}
    </a>
  ) : (
    <span className="cl-phone is-none">—</span>
  );

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function Customers() {
  const { customers } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>(readFilter);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [detailId, setDetailId] = useState<string>();
  const [payingId, setPayingId] = useState<string>();

  useEffect(() => writeFilter(filter), [filter]);

  // Por id para que los modales muestren el saldo al día después de cada abono
  const byId = (id?: string) => customers.find((c) => c.id === id);
  const match = (c: Customer, f: Filter) => (f === 'todos' ? true : f === 'con-deuda' ? c.balance > 0 : f === 'al-corriente' ? c.balance <= 0 : atLimit(c));
  const count = (f: Filter) => customers.filter((c) => match(c, f)).length;
  const q = normalize(query);
  const list = customers
    .filter((c) => (!q || normalize(c.name).includes(q) || c.phone.includes(query.trim())) && match(c, filter))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  // Paginado: 15 clientes por página; al buscar o filtrar vuelve a la primera
  const listTop = useRef<HTMLElement>(null);
  const { shown, ...paged } = usePaged(list, `${query}|${filter}`);
  const owed = customers.reduce((n, c) => n + c.balance, 0);
  const available = customers.reduce((n, c) => n + availableCredit(c), 0);
  const owing = count('con-deuda');
  const announce = `${plural(list.length, 'cliente', 'clientes')}${filter === 'todos' ? '' : ` ${FILTER_TEXT[filter]}`}`;

  const clear = () => {
    setQuery('');
    setFilter('todos');
  };
  const pay = (e: React.MouseEvent, c: Customer) => {
    e.stopPropagation();
    setPayingId(c.id);
  };
  const payButton = (c: Customer) => (
    <IonButton className="cl-pay" disabled={c.balance <= 0} onClick={(e) => pay(e, c)} aria-label={`Abonar a ${c.name}`}>
      <IonIcon slot="start" icon={walletOutline} />
      Abonar
    </IonButton>
  );
  const openKey = (c: Customer) => (e: React.KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setDetailId(c.id);
    }
  };

  return (
    <IonPage>
      <PanelHeader title="Clientes" />
      <IonContent>
        <div className="ppage cl-page">
          <div className="ppage-head">
            <div>
              <h1>Tus clientes</h1>
              <p>
                {plural(customers.length, 'cliente', 'clientes')} · te deben <strong className="money">{money(owed)}</strong>
              </p>
            </div>
            <div className="ppage-actions">
              <IonButton className="cl-new" onClick={() => setAdding(true)}>
                <IonIcon slot="start" icon={add} />
                Nuevo cliente
              </IonButton>
            </div>
          </div>

          {/* Resumen: Por cobrar a la izquierda; Clientes, Sin crédito y Crédito disponible compactos a la derecha */}
          <div className="cl-summary">
            <section className="cl-hero" aria-label="Por cobrar">
              <IsotipoMark className="cl-hero-mark" />
              <span className="cl-hero-head">
                <span className="cl-hero-icon"><IonIcon icon={walletOutline} aria-hidden="true" /></span>
                Por cobrar
              </span>
              <span className="cl-hero-value">
                <strong className="money">{money(owed)}</strong>
                <small>{plural(owing, 'cliente', 'clientes')} con saldo pendiente</small>
              </span>
            </section>
            <StatCard className="cl-stat" tone="primary" icon={peopleOutline} label="Clientes" value={String(customers.length)} hint="Registrados"
              active={filter === 'todos'} onClick={() => setFilter('todos')} />
            <StatCard className="cl-stat" tone="danger" icon={alertCircleOutline} label="Sin crédito" value={String(count('sin-credito'))} hint="Llegaron a su límite"
              active={filter === 'sin-credito'} onClick={() => setFilter((f) => (f === 'sin-credito' ? 'todos' : 'sin-credito'))} />
            <StatCard className="cl-stat" tone="success" icon={arrowDownCircleOutline} label="Crédito disponible" value={money(available)} hint="Entre todos los clientes" />
          </div>

          {/* Búsqueda y filtro por estado de cuenta */}
          <div className="cl-tools">
            <IonSearchbar
              className="cl-search"
              placeholder="Buscar por nombre o teléfono"
              value={query}
              debounce={200}
              showClearButton="focus"
              onIonInput={(e) => setQuery(e.detail.value ?? '')}
            />
            <div className="cl-filter" role="group" aria-label="Filtrar clientes por estado">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" className={filter === f.id ? 'is-active' : ''} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label}
                  <span className="cl-count">{count(f.id)}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="sr-only" aria-live="polite">{announce}</p>

          <section className="cl-card" aria-label="Lista de clientes" ref={listTop}>
            {list.length === 0 ? (
              customers.length === 0 ? (
                <EmptyState art="cart" title="Aún no hay clientes" text="Da de alta a quien te compra fiado para llevar su cuenta." />
              ) : (
                <EmptyState
                  art="search"
                  title={q ? 'No hay clientes con esa búsqueda' : 'No hay clientes en este estado'}
                  text="Prueba con otra búsqueda o cambia el filtro."
                  action={
                    <IonButton fill="outline" className="cl-clear" onClick={clear}>
                      Quitar filtros
                    </IonButton>
                  }
                />
              )
            ) : (
              <>
                {/* Escritorio: tabla */}
                <table className="cl-table">
                  <thead>
                    <tr>
                      <th scope="col">Cliente</th>
                      <th scope="col" className="c-phone">Teléfono</th>
                      <th scope="col" className="c-debt num">Debe</th>
                      <th scope="col" className="c-credit">Crédito usado</th>
                      <th scope="col" className="c-avail num">Disponible</th>
                      <th scope="col" className="c-act"><span className="sr-only">Abonar</span></th>
                      <th scope="col" className="c-chev"><span className="sr-only">Ver detalle</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.id} className="cl-row" tabIndex={0} onClick={() => setDetailId(c.id)} onKeyDown={openKey(c)}>
                        <td>
                          <span className="cl-who">
                            <span className="cl-avatar" aria-hidden="true">{initials(c.name)}</span>
                            <span className="cl-who-text">
                              <strong>{c.name}</strong>
                              <AccountTag c={c} />
                              <span className="cl-who-phone"><Phone c={c} /></span>
                            </span>
                          </span>
                        </td>
                        <td className="c-phone"><Phone c={c} /></td>
                        <td className={`c-debt num money ${c.balance > 0 ? 'is-owed' : ''}`}>{money(c.balance)}</td>
                        <td className="c-credit"><CreditBar c={c} /></td>
                        <td className="c-avail num money">{money(availableCredit(c))}</td>
                        <td className="c-act">{payButton(c)}</td>
                        <td className="c-chev"><IonIcon icon={chevronForward} aria-hidden="true" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Tablet y celular: tarjetas */}
                <ul className="cl-cards">
                  {shown.map((c) => (
                    <li key={c.id}>
                      <div className="cl-item" role="button" tabIndex={0} aria-label={`Ver a ${c.name}`} onClick={() => setDetailId(c.id)} onKeyDown={openKey(c)}>
                        <span className="cl-who">
                          <span className="cl-avatar" aria-hidden="true">{initials(c.name)}</span>
                          <span className="cl-who-text">
                            <strong>{c.name}</strong>
                            <AccountTag c={c} />
                          </span>
                        </span>
                        <span className="cl-item-nums">
                          <span>
                            <small>Debe</small>
                            <strong className={`money ${c.balance > 0 ? 'is-owed' : ''}`}>{money(c.balance)}</strong>
                          </span>
                          <span>
                            <small>Disponible</small>
                            <strong className="money">{money(availableCredit(c))}</strong>
                          </span>
                        </span>
                        <CreditBar c={c} />
                        <Phone c={c} />
                        {payButton(c)}
                      </div>
                    </li>
                  ))}
                </ul>
                <Pager paged={paged} noun="clientes" scrollTo={listTop} />
              </>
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
