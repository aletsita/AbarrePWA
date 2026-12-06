import { IonContent, IonIcon, IonPage, IonSpinner, IonToggle } from '@ionic/react';
import { useAppAlert } from '../../../components/AppAlert';
import { bagHandleOutline, callOutline, cashOutline, checkmarkCircle, cubeOutline, documentTextOutline, eyeOutline, keyOutline, locationOutline, lockClosedOutline, mailOutline, peopleOutline, personAddOutline, personOutline, receiptOutline, saveOutline, storefrontOutline } from 'ionicons/icons';
import { useEffect, useState } from 'react';
import { AreaField, FormSection, SwitchField, TextField } from '../../../components/Form';
import { IsotipoMark } from '../../../components/IsotipoMark';
import { useApp } from '../../../context/AppContext';
import { canManageUsers } from '../../../lib/permissions';
import { initials, money, ROLES, type Role, type Store, type TicketConfig, type User } from '../../../data/models';
import { PanelHeader } from '../../components/PanelHeader';
import { UserModal } from './UserModal';
import './Config.css';
import { useAviso } from '../../../components/Aviso';

type Tab = 'tienda' | 'usuarios' | 'ticket';
const TABS: { id: Tab; label: string }[] = [
  { id: 'tienda', label: 'Datos de la tienda' },
  { id: 'usuarios', label: 'Usuarios y roles' },
  { id: 'ticket', label: 'Ticket' },
];

type StoreField = { key: Exclude<keyof Store, 'acceptsOrders'>; label: string; icon?: string; wide?: boolean; hint?: string; inputMode?: 'tel' | 'email'; readOnly?: boolean };

const STORE_SECTIONS: { title: string; text?: string; icon: string; fields: StoreField[] }[] = [
  {
    title: 'Negocio',
    icon: storefrontOutline,
    fields: [
      { key: 'name', label: 'Nombre de la tienda', icon: storefrontOutline, hint: 'Aparece en el ticket y en el menú' },
      { key: 'owner', label: 'Dueño', icon: personOutline },
      { key: 'address', label: 'Dirección', icon: locationOutline, wide: true },
    ],
  },
  {
    title: 'Contacto',
    icon: callOutline,
    fields: [
      { key: 'phone', label: 'Teléfono', icon: callOutline, inputMode: 'tel' },
      { key: 'email', label: 'Correo', icon: mailOutline, inputMode: 'email' },
    ],
  },
  {
    title: 'Facturación y caja',
    icon: receiptOutline,
    fields: [
      { key: 'rfc', label: 'RFC', hint: 'Se imprime en cada ticket' },
      { key: 'register', label: 'Caja de este equipo', hint: 'La caja con la que cobra esta computadora', readOnly: true },
    ],
  },
];
const STORE_FIELDS = STORE_SECTIONS.flatMap((g) => g.fields);

// Productos y total DE EJEMPLO para la vista previa del ticket: no son ventas reales
const SAMPLE_ITEMS = [
  { name: '2 × Coca-Cola 600 ml', amount: 40 },
  { name: '1 × Sabritas Original', amount: 21 },
  { name: '1 × Pan Bimbo grande', amount: 52 },
];
const SAMPLE_TOTAL = SAMPLE_ITEMS.reduce((s, i) => s + i.amount, 0);

// «Así se imprime»: lee los datos del formulario en vivo, sin guardar. Solo se ve; no es interactiva.
function StorePreview({ form }: { form: Store }) {
  return (
    <aside className="cfg-side" aria-label="Vista previa del ticket">
      <header className="cfg-side-head">
        <h2>Así se imprime</h2>
        <span>Vista previa</span>
      </header>
      <div className="cfg-paper" aria-hidden="true">
        <span className="cfg-paper-logo"><img src="/brand/isotipo-blanco.svg" alt="" width="28" height="28" /></span>
        <strong className="cfg-paper-name">{form.name}</strong>
        {form.address && <span className="cfg-paper-line">{form.address}</span>}
        {form.phone && <span className="cfg-paper-line">Tel. {form.phone}</span>}
        {form.rfc && <span className="cfg-paper-rfc">RFC {form.rfc}</span>}
        <ul className="cfg-paper-items">
          {SAMPLE_ITEMS.map((i) => (
            <li key={i.name}><span>{i.name}</span><strong>{money(i.amount)}</strong></li>
          ))}
        </ul>
        <div className="cfg-paper-total"><span>TOTAL</span><strong>{money(SAMPLE_TOTAL)}</strong></div>
        <span className="cfg-paper-foot">{form.register} · ¡Gracias por su compra!</span>
      </div>
    </aside>
  );
}

// Barra de guardado de «Datos de la tienda» y «Ticket»: estado a la izquierda y el botón a la derecha
function SaveBar({ dirty, saving, locked, label, onSave }: { dirty: boolean; saving: boolean; locked?: boolean; label: string; onSave: () => void }) {
  const off = !!locked || !dirty || saving;
  return (
    <div className="cfg-savebar">
      {locked ? (
        <span className="cfg-status">Solo el dueño puede cambiar estos datos.</span>
      ) : dirty ? (
        <span className="cfg-status is-dirty">
          <i aria-hidden="true" />
          <span className="cfg-status-long">Tienes cambios sin guardar</span>
          <span className="cfg-status-short">Sin guardar</span>
        </span>
      ) : (
        <span className="cfg-status is-saved">
          <IonIcon icon={checkmarkCircle} aria-hidden="true" />
          <span className="cfg-status-long">Todos los cambios están guardados</span>
          <span className="cfg-status-short">Guardado</span>
        </span>
      )}
      <button type="button" className="cfg-save" aria-disabled={off} onClick={() => !off && onSave()}>
        {saving ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={saveOutline} aria-hidden="true" />}
        {saving ? 'Guardando…' : label}
      </button>
    </div>
  );
}

// Qué puede hacer cada rol (los mismos textos de antes)
const ROLE_INFO = [
  { role: 'Dueño', icon: keyOutline, tone: 'is-blue', text: 'Todo, incluido el corte y la configuración.' },
  { role: 'Cajero', icon: cashOutline, tone: 'is-green', text: 'Cobrar, ver ventas del día y hacer el corte.' },
  { role: 'Inventario', icon: cubeOutline, tone: 'is-amber', text: 'Dar de alta productos y registrar entradas desde el celular.' },
];

export default function Config() {
  const { store, ticketConfig, users, user, updateStore, updateTicketConfig, saveUser } = useApp();
  const toast = useAviso();
  const showAlert = useAppAlert();
  const [addingUser, setAddingUser] = useState(false);
  const [tab, setTab] = useState<Tab>('tienda');
  const [form, setForm] = useState<Store>(store);
  const [ticket, setTicket] = useState<TicketConfig>(ticketConfig);
  // Solo para mostrar «Guardando…» en el botón mientras responde el servidor
  const [savingStore, setSavingStore] = useState(false);
  const [savingTicket, setSavingTicket] = useState(false);

  useEffect(() => setForm(store), [store]);
  useEffect(() => setTicket(ticketConfig), [ticketConfig]);

  const isOwner = canManageUsers(user?.role);
  // Usuarios y roles: solo el dueño (la API tampoco deja verlos ni cambiarlos)
  const tabs = TABS.filter((t) => t.id !== 'usuarios' || isOwner);
  const storeDirty = STORE_FIELDS.some((f) => form[f.key] !== store[f.key]) || form.acceptsOrders !== store.acceptsOrders;
  const ticketDirty = (Object.keys(ticket) as (keyof TicketConfig)[]).some((k) => ticket[k] !== ticketConfig[k]);

  const saved = (message = 'Cambios guardados') =>
    toast({ message, duration: 1500, color: 'success', position: 'top', cssClass: 'toast-app' });
  const failed = (message: string) => toast({ message, duration: 3000, color: 'danger', position: 'top', cssClass: 'toast-app' });

  // Los cambios se guardan en el servidor: si no se puede, se avisa y se regresa a como estaba
  const saveStore = async () => {
    if (!form.name.trim()) {
      void showAlert({ tone: 'warning', title: 'Faltan datos', message: 'El nombre de la tienda no puede quedar vacío.', primary: 'Entendido' });
      return;
    }
    setSavingStore(true);
    const r = await updateStore({ ...form, name: form.name.trim() }).finally(() => setSavingStore(false));
    if (r.ok) saved();
    else failed(r.message);
  };

  const changeUser = async (u: User, message?: string) => {
    const r = await saveUser(u);
    if (!r.ok) failed(r.message);
    else if (message) saved(message);
  };

  return (
    <IonPage>
      <PanelHeader title="Configuración" />
      <IonContent>
        <div className="ppage cfg-page">
          {/* Banner azul: título, tienda y pestañas */}
          <section className="cfg-banner" aria-labelledby="cfg-title">
            <IsotipoMark className="cfg-banner-mark" />
            <div className="cfg-banner-top">
              <span className="cfg-banner-icon"><IonIcon icon={storefrontOutline} aria-hidden="true" /></span>
              <div className="cfg-banner-title">
                <h1 id="cfg-title">Configuración</h1>
                <p>{store.name} · {store.register}</p>
              </div>
            </div>
            <div className="cfg-tabs" role="tablist">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`cfg-tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </section>

          {tab === 'tienda' && (
            <>
              <div className="cfg-store">
                {/* Columna izquierda: Negocio y Pide y recoge; central: Contacto y Facturación y caja */}
                {[[STORE_SECTIONS[0]], [STORE_SECTIONS[1], STORE_SECTIONS[2]]].map((col, i) => (
                  <div key={i} className="cfg-col">
                    {col.map((g) => (
                      <FormSection key={g.title} title={g.title} text={g.text} icon={g.icon}>
                        {g.fields.map((f) => (
                          <TextField
                            key={f.key}
                            className={f.wide ? 'is-wide' : ''}
                            label={f.label}
                            hint={f.hint}
                            icon={f.icon}
                            inputMode={f.inputMode}
                            value={form[f.key]}
                            disabled={!isOwner || f.readOnly}
                            suffix={f.readOnly ? <IonIcon className="cfg-lock" icon={lockClosedOutline} aria-hidden="true" /> : undefined}
                            error={f.key === 'name' && !form[f.key].trim() && 'No puede quedar vacío'}
                            onChange={(v) => setForm((s) => ({ ...s, [f.key]: v }))}
                          />
                        ))}
                      </FormSection>
                    ))}
                    {i === 0 && (
                      <FormSection title="Pide y recoge" icon={bagHandleOutline} text="Los clientes piden desde la app con un turno abierto.">
                        <SwitchField label="Recibir pedidos de la app" hint="Apágalo para pausar los pedidos nuevos." checked={form.acceptsOrders !== false}
                          disabled={!isOwner} onChange={(v) => setForm((s) => ({ ...s, acceptsOrders: v }))} />
                      </FormSection>
                    )}
                  </div>
                ))}
                <StorePreview form={form} />
              </div>

              {/* Barra de guardado: fija al fondo de la ventana */}
              <SaveBar dirty={storeDirty} saving={savingStore} locked={!isOwner} label="Guardar cambios" onSave={() => void saveStore()} />
            </>
          )}

          {tab === 'usuarios' && isOwner && (
            <div className="cfg-users">
              <section className="cfg-box cfg-list" aria-labelledby="cfg-users-title">
                <div className="cfg-list-head">
                  <div className="cfg-box-head">
                    <span className="cfg-box-icon"><IonIcon icon={peopleOutline} aria-hidden="true" /></span>
                    <span>
                      <h2 id="cfg-users-title">Usuarios</h2>
                      <p>Quién puede entrar a tu caja</p>
                    </span>
                  </div>
                  {isOwner && (
                    <button type="button" className="cfg-add-user" onClick={() => setAddingUser(true)}>
                      <IonIcon icon={personAddOutline} aria-hidden="true" />
                      Agregar usuario
                    </button>
                  )}
                </div>
                <div className="cfg-list-cols" aria-hidden="true">
                  <span>Nombre y correo</span>
                  <span>Rol</span>
                  <span>Acceso</span>
                </div>
                <ul className="cfg-rows">
                  {users.map((u) => {
                    const self = u.email === user?.email;
                    const locked = !isOwner || self;
                    return (
                      <li key={u.email} className={`cfg-row ${u.active ? '' : 'is-inactive'}`}>
                        <span className="cfg-person">
                          <span className="cfg-avatar">{initials(u.name)}</span>
                          <span className="cfg-person-text">
                            <strong>{u.name}{self && <span className="cfg-you">tú</span>}</strong>
                            {u.email && <small>{u.email}</small>}
                          </span>
                        </span>
                        <select
                          className="cfg-role"
                          value={u.role}
                          disabled={locked}
                          aria-label={`Rol de ${u.name}`}
                          onChange={(e) => void changeUser({ ...u, role: e.target.value as Role }, `${u.name} ahora es ${e.target.value}`)}
                        >
                          {ROLES.map((r) => <option key={r}>{r}</option>)}
                        </select>
                        <span className="cfg-access">
                          <span aria-hidden="true">{u.active ? 'Activo' : 'Inactivo'}</span>
                          <IonToggle
                            checked={u.active}
                            disabled={locked}
                            aria-label={`${u.name} activo`}
                            onIonChange={(e) => void changeUser({ ...u, active: e.detail.checked })}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="cfg-box cfg-roles" aria-labelledby="cfg-roles-title">
                <h2 id="cfg-roles-title">Qué puede hacer cada rol</h2>
                {ROLE_INFO.map((r) => (
                  <div key={r.role} className="cfg-role-info">
                    <span className={`cfg-role-icon ${r.tone}`}><IonIcon icon={r.icon} aria-hidden="true" /></span>
                    <span>
                      <strong>{r.role}</strong>
                      <p>{r.text}</p>
                    </span>
                  </div>
                ))}
              </section>
            </div>
          )}

          {tab === 'ticket' && (
            <>
              <div className="cfg-ticket">
                <div className="cfg-col">
                  <FormSection title="Texto" icon={documentTextOutline} text="Cada renglón del encabezado va en una línea; el primero en negritas.">
                    <AreaField className="is-wide cfg-area-head" label="Encabezado" rows={3} value={ticket.header} onChange={(v) => setTicket((t) => ({ ...t, header: v }))} />
                    <AreaField className="is-wide cfg-area-foot" label="Mensaje al pie" rows={2} value={ticket.footer} onChange={(v) => setTicket((t) => ({ ...t, footer: v }))} />
                  </FormSection>
                  <FormSection title="Qué mostrar" icon={eyeOutline} text="Elige qué aparece en el ticket impreso.">
                    <SwitchField label="Logo" hint="Arriba del nombre de la tienda" checked={ticket.showLogo} onChange={(v) => setTicket((t) => ({ ...t, showLogo: v }))} />
                    <SwitchField label="Quién atendió" hint="Nombre del cajero al pie del ticket" checked={ticket.showEmployee}
                      onChange={(v) => setTicket((t) => ({ ...t, showEmployee: v }))} />
                  </FormSection>
                </div>
                <aside className="cfg-side is-ticket" aria-label="Vista previa del ticket">
                  <header className="cfg-side-head">
                    <h2>Así se imprime</h2>
                    <span>Vista previa</span>
                  </header>
                  <div className="ticket cfg-preview">
                    <header>
                      {ticket.showLogo && <span className="cfg-paper-logo"><img src="/brand/isotipo-blanco.svg" alt="" width="28" height="28" /></span>}
                      {ticket.header.split('\n').map((l, i) => (i === 0 ? <strong key={i}>{l}</strong> : <span key={i}>{l}</span>))}
                    </header>
                    <p className="ticket-meta">Folio #0000 · {new Date().toLocaleDateString('es-MX')}</p>
                    {/* Productos y total DE EJEMPLO: no son ventas reales */}
                    <ul>
                      <li><span>2 × Coca-Cola 600 ml</span><span>{money(40)}</span></li>
                      <li><span>1 × Sabritas Original</span><span>{money(21)}</span></li>
                    </ul>
                    <div className="ticket-total"><span>TOTAL</span><span>{money(61)}</span></div>
                    <footer>{ticket.footer}{ticket.showEmployee && <><br />Atendió: {user?.name ?? store.owner}</>}</footer>
                  </div>
                </aside>
              </div>

              <SaveBar
                dirty={ticketDirty}
                saving={savingTicket}
                label="Guardar"
                onSave={async () => {
                  setSavingTicket(true);
                  const r = await updateTicketConfig(ticket).finally(() => setSavingTicket(false));
                  if (r.ok) saved('Ticket guardado');
                  else failed(r.message);
                }}
              />
            </>
          )}
        </div>
      </IonContent>
      <UserModal isOpen={addingUser} onClose={() => setAddingUser(false)} onAdded={(name, role) => saved(`${name} agregado como ${role}`)} />
    </IonPage>
  );
}
