import { createAnimation, IonButton, IonIcon, IonModal } from '@ionic/react';
import { closeOutline } from 'ionicons/icons';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react';
import { useAppAlert } from './AppAlert';
import './PanelModal.css';

// Modal único del panel: encabezado (título y cerrar de 44 px), cuerpo con scroll y pie fijo.
// El contenido va como hijos: <div className="pmodal-body"> y, si hay acciones, <div className="pmodal-foot">.
// Tamaños (`size`): «form» pequeño 520 px, «detail» mediano 680 px, «wide» grande 840 px; siempre hasta 92vw.
// En celular (menos de 720 px) todos son una hoja inferior de hasta 80dvh, nunca pantalla completa
// (`mobile` se conserva para no romper los usos actuales, pero «full» ya se ve igual que «sheet»).
// En celular el asa (y el encabezado) se arrastran: hacia arriba la hoja pasa a pantalla completa, hacia abajo
// regresa a media o, desde media, se cierra. Un toque en el asa (o Enter / Espacio) alterna entre media y completa.
// `aside`: panel a la izquierda desde 720 px; el encabezado, el cuerpo y el pie quedan a su derecha. En celular no se muestra.
export type PanelModalSize = 'form' | 'detail' | 'wide';

type Props = {
  isOpen: boolean;
  // Se llama cuando el modal termina de cerrarse (X, Esc, tocar fuera, «Cancelar» o isOpen en false)
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  // Cuadro de ícono de 44 px a la izquierda del título (el color lo pone cada modal con su clase)
  icon?: string;
  size?: PanelModalSize;
  mobile?: 'sheet' | 'full';
  aside?: ReactNode;
  className?: string;
  modalRef?: Ref<HTMLIonModalElement>;
  // Hay cambios sin guardar: la X, Esc, tocar fuera y «Cancelar» preguntan antes de cerrar
  dirty?: boolean;
  // Título de esa pregunta (por defecto «¿Descartar cambios?»)
  discardTitle?: string;
  // Guardando: la X, Esc y tocar fuera no cierran para no perder el envío
  busy?: boolean;
  children: ReactNode;
} & Pick<ComponentProps<typeof IonModal>, 'onDidPresent' | 'canDismiss'>;

// Cierres que pidió la persona (no los que hace la pantalla al guardar poniendo isOpen en false)
const USER_ROLES = new Set(['close', 'cancel', 'backdrop', 'gesture']);

const PHONE = '(max-width: 719px)';

// Scroll de la página bloqueado mientras haya al menos un modal abierto
let openCount = 0;
const lockScroll = () => {
  if (openCount++ === 0) document.body.classList.add('pmodal-open');
};
const unlockScroll = () => {
  openCount = Math.max(0, openCount - 1);
  if (openCount === 0) document.body.classList.remove('pmodal-open');
};

const FOCUSABLE_FIELD = 'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

// Entrada: en celular la hoja sube desde abajo (220 ms, ease-out); en escritorio crece de 0.98 a 1 (180 ms). Sin movimiento si así lo pide el sistema
// Si la hoja ya bajó con el dedo (`data-swiped`), al cerrar no vuelve a subir: solo se desvanece el fondo
const motion = (leaving: boolean) => (baseEl: HTMLElement) => {
  const root = baseEl.shadowRoot;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const phone = window.matchMedia?.(PHONE).matches;
  const swiped = leaving && baseEl.dataset.swiped === '1';
  const backdrop = createAnimation()
    .addElement(root?.querySelector('ion-backdrop') ?? [])
    .fromTo('opacity', '0.01', 'var(--backdrop-opacity)')
    .beforeStyles({ 'pointer-events': 'none' })
    .afterClearStyles(['pointer-events']);
  const panel = createAnimation()
    .addElement(root?.querySelector('.modal-wrapper') ?? [])
    .fromTo('opacity', phone ? '1' : '0', '1')
    .fromTo('transform', phone ? 'translateY(100%)' : 'scale(0.98)', swiped ? 'translateY(100%)' : phone ? 'translateY(0)' : 'scale(1)');
  const all = createAnimation()
    .addElement(baseEl)
    .easing(phone ? 'ease-out' : 'cubic-bezier(0.2, 0, 0, 1)')
    .duration(reduce ? 0 : phone ? 220 : 180)
    .addAnimation([backdrop, panel]);
  return leaving ? all.direction('reverse') : all;
};
const enterAnimation = motion(false);
const leaveAnimation = motion(true);

const CloseContext = createContext<(() => void) | null>(null);

// Arrastre de la hoja (celular): umbrales en px y velocidad en px/ms
const SNAP_MS = 220;
const UP_TO_FULL = 60;
const DOWN_TO_HALF = 80;
const DOWN_TO_CLOSE = 100;
const FAST = 0.5;
const TAP = 6;
const reduceMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isPhone = () => !!window.matchMedia?.(PHONE).matches;
// Lo que se toca dentro del encabezado y no debe arrastrar (la X, enlaces, campos)
const NO_DRAG = 'button, a, input, select, textarea';

type Drag = { id: number; y0: number; t0: number; y: number; t: number; v: number; h0: number; full: boolean; fromGrip: boolean };

// «Cancelar» o «Cerrar» dentro de un PanelModal: cierra como la X (pasa por la confirmación de cambios sin guardar)
export function PanelModalCancel(props: Omit<ComponentProps<typeof IonButton>, 'onClick'>) {
  const close = useContext(CloseContext);
  return <IonButton fill="outline" {...props} onClick={() => close?.()} />;
}

export function PanelModal({ isOpen, onClose, title, subtitle, icon, size = 'form', mobile = 'sheet', aside, className = '', modalRef, dirty, discardTitle = '¿Descartar cambios?', busy, children, onDidPresent, canDismiss }: Props) {
  const titleId = useId();
  const own = useRef<HTMLIonModalElement | null>(null);
  const showAlert = useAppAlert();
  // Ionic llama a canDismiss después de otros renders: siempre se leen los valores actuales
  const latest = useRef({ dirty, busy, canDismiss, discardTitle });
  latest.current = { dirty, busy, canDismiss, discardTitle };

  const setRef = (el: HTMLIonModalElement | null) => {
    own.current = el;
    if (typeof modalRef === 'function') modalRef(el);
    else if (modalRef) (modalRef as { current: HTMLIonModalElement | null }).current = el;
  };

  // Siempre una función: si llega undefined, Ionic lo copia tal cual sobre su valor por defecto (true)
  // y entonces ningún cierre pasa (ni la X, ni Esc, ni tocar fuera, ni isOpen en false)
  const guard = async (data: unknown, role?: string) => {
    const { dirty, busy, canDismiss, discardTitle } = latest.current;
    if (canDismiss !== undefined && !(typeof canDismiss === 'function' ? await canDismiss(data, role) : canDismiss)) return false;
    const byUser = !!role && USER_ROLES.has(role);
    if (busy && byUser) return false;
    if (dirty && byUser) {
      return showAlert({
        tone: 'warning',
        title: discardTitle,
        message: 'Lo que escribiste en esta ventana no se ha guardado.',
        primary: { text: 'Descartar', danger: true },
        secondary: 'Seguir editando',
      });
    }
    return true;
  };

  const close = (role: 'close' | 'cancel' | 'gesture') => {
    if (latest.current.busy) return;
    void own.current?.dismiss(undefined, role);
  };

  // ---------- Hoja en celular: media (por defecto) o pantalla completa ----------
  const [full, setFull] = useState(false);
  const fullRef = useRef(false);
  fullRef.current = full;
  // Alto de la hoja a media pantalla, para regresar a él desde completa
  const halfH = useRef(0);
  const drag = useRef<Drag | null>(null);
  const settle = useRef<number>();

  const parts = () => {
    const host = own.current;
    return {
      host,
      page: host?.querySelector<HTMLElement>('.ion-page') ?? null,
      wrap: host?.shadowRoot?.querySelector<HTMLElement>('.modal-wrapper') ?? null,
    };
  };
  const fullHeight = () => window.visualViewport?.height ?? window.innerHeight;

  // Alto y desplazamiento en línea mientras se arrastra o se anima; `null` deja que mande el CSS (media o completa)
  const paint = (height: number | null, shift: number, animate: boolean) => {
    const { host, page, wrap } = parts();
    if (!host || !page || !wrap) return;
    const t = animate && !reduceMotion() ? `height ${SNAP_MS}ms ease-out, transform ${SNAP_MS}ms ease-out, border-radius ${SNAP_MS}ms ease-out` : 'none';
    wrap.style.transition = t;
    page.style.transition = t;
    if (height === null) {
      host.style.removeProperty('--height');
      host.style.removeProperty('--max-height');
      page.style.removeProperty('height');
      page.style.removeProperty('max-height');
    } else {
      host.style.setProperty('--height', `${height}px`, 'important');
      host.style.setProperty('--max-height', 'none', 'important');
      page.style.setProperty('height', `${height}px`, 'important');
      page.style.setProperty('max-height', 'none', 'important');
    }
    wrap.style.transform = shift ? `translateY(${shift}px)` : '';
  };
  // Al terminar la animación se quitan los estilos en línea y el estado (clase) toma el control
  const after = (fn: () => void) => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(fn, reduceMotion() ? 0 : SNAP_MS);
  };
  const toFull = (from: number) => {
    paint(from, 0, false);
    void parts().page?.offsetHeight;
    paint(fullHeight(), 0, true);
    after(() => {
      setFull(true);
      paint(null, 0, false);
    });
  };
  const toHalf = (from: number) => {
    paint(from, 0, false);
    void parts().page?.offsetHeight;
    paint(halfH.current || from, 0, true);
    after(() => {
      setFull(false);
      paint(null, 0, false);
    });
  };
  const resetSheet = () => {
    window.clearTimeout(settle.current);
    drag.current = null;
    setFull(false);
    const { host } = parts();
    host?.classList.remove('is-dragging');
    if (host) delete host.dataset.swiped;
    paint(null, 0, false);
  };
  const toggle = () => {
    const h = parts().page?.getBoundingClientRect().height ?? 0;
    if (fullRef.current) toHalf(h);
    else {
      halfH.current = h;
      toFull(h);
    }
  };

  const onDragStart = (e: PointerEvent<HTMLElement>, fromGrip: boolean) => {
    if (!isPhone() || e.button !== 0 || (!fromGrip && (e.target as HTMLElement).closest(NO_DRAG))) return;
    const h0 = parts().page?.getBoundingClientRect().height ?? 0;
    if (!fullRef.current) halfH.current = h0;
    window.clearTimeout(settle.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, y0: e.clientY, t0: e.timeStamp, y: e.clientY, t: e.timeStamp, v: 0, h0, full: fullRef.current, fromGrip };
    own.current?.classList.add('is-dragging');
  };
  const onDragMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dt = e.timeStamp - d.t;
    if (dt > 0) d.v = 0.6 * ((e.clientY - d.y) / dt) + 0.4 * d.v;
    d.y = e.clientY;
    d.t = e.timeStamp;
    const dy = e.clientY - d.y0;
    const max = fullHeight();
    // Completa: la hoja se acorta con el dedo. Media: hacia arriba crece, hacia abajo se desplaza
    if (d.full) paint(Math.min(max, Math.max(d.h0 - dy, 120)), 0, false);
    else if (dy < 0) paint(Math.min(max, d.h0 - dy), 0, false);
    else paint(d.h0, dy, false);
  };
  const onDragEnd = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    own.current?.classList.remove('is-dragging');
    const dy = e.clientY - d.y0;
    // Si el dedo se quedó quieto antes de soltar, no cuenta como lanzamiento
    const v = e.timeStamp - d.t > 100 ? 0 : d.v;
    // Toque simple en el asa (sus 44 px de arriba, aunque caigan sobre el encabezado): alterna media / completa
    const top = parts().page?.getBoundingClientRect().top ?? 0;
    if (e.type === 'pointerup' && (d.fromGrip || d.y0 - top < 44) && Math.abs(dy) < TAP && e.timeStamp - d.t0 < 300) {
      paint(null, 0, false);
      toggle();
      return;
    }
    const now = d.full ? Math.min(fullHeight(), Math.max(d.h0 - dy, 120)) : dy < 0 ? Math.min(fullHeight(), d.h0 - dy) : d.h0;
    if (d.full) {
      if (dy > DOWN_TO_HALF || v > FAST) toHalf(now);
      else toFull(now);
      return;
    }
    if (dy < 0) {
      if (-dy > UP_TO_FULL || v < -FAST) toFull(now);
      else toHalf(now);
      return;
    }
    if (dy > DOWN_TO_CLOSE || v > FAST) {
      const { dirty, busy } = latest.current;
      // Con cambios sin guardar (o guardando) la hoja regresa y la confirmación decide, como con la X
      if (dirty || busy) {
        paint(d.h0, 0, true);
        after(() => paint(null, 0, false));
        close('gesture');
        return;
      }
      paint(d.h0, d.h0 + 40, true);
      after(() => {
        const host = own.current;
        if (!host) return;
        host.dataset.swiped = '1';
        void host.dismiss(undefined, 'gesture').then((gone) => {
          if (gone) return;
          delete host.dataset.swiped;
          paint(d.h0, 0, true);
          after(() => paint(null, 0, false));
        });
      });
      return;
    }
    paint(d.h0, 0, true);
    after(() => paint(null, 0, false));
  };
  const dragProps = (fromGrip: boolean) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => onDragStart(e, fromGrip),
    onPointerMove: onDragMove,
    onPointerUp: onDragEnd,
    onPointerCancel: onDragEnd,
  });
  const onGripKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    toggle();
  };
  useEffect(() => () => window.clearTimeout(settle.current), []);

  // Si la pantalla se desmonta con el modal abierto, el scroll se libera igual
  const locked = useRef(false);
  const setLocked = (on: boolean) => {
    if (on === locked.current) return;
    locked.current = on;
    if (on) lockScroll();
    else unlockScroll();
  };
  useEffect(() => () => setLocked(false), []);

  // Celular con el teclado abierto: el modal se recorta a lo visible y el campo enfocado se centra en el cuerpo
  useEffect(() => {
    const el = own.current;
    if (!isOpen || !el) return;
    const vv = window.visualViewport;
    const fit = () => el.style.setProperty('--kb', `${vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0}px`);
    const onFocus = (e: FocusEvent) => {
      const t = e.target as HTMLElement;
      if (!window.matchMedia?.(PHONE).matches || !t.matches?.(FOCUSABLE_FIELD) || !t.closest('.pmodal-body')) return;
      window.setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
    };
    vv?.addEventListener('resize', fit);
    el.addEventListener('focusin', onFocus);
    fit();
    return () => {
      vv?.removeEventListener('resize', fit);
      el.removeEventListener('focusin', onFocus);
      el.style.removeProperty('--kb');
    };
  }, [isOpen]);

  return (
    <IonModal
      ref={setRef}
      isOpen={isOpen}
      onWillPresent={() => {
        // Siempre abre a media pantalla
        resetSheet();
        setLocked(true);
      }}
      onDidDismiss={() => {
        setLocked(false);
        resetSheet();
        onClose();
      }}
      onDidPresent={(e) => {
        onDidPresent?.(e);
        // Primer foco: lo que la pantalla ya enfocó; si no, el primer campo; si no, el botón de cerrar
        const root = own.current;
        if (!root || root.querySelector('.ion-page')?.contains(document.activeElement)) return;
        (root.querySelector<HTMLElement>(`.pmodal-body :is(${FOCUSABLE_FIELD})`) ?? root.querySelector<HTMLElement>('.amodal-close'))?.focus();
      }}
      canDismiss={guard}
      backdropDismiss={!busy}
      enterAnimation={enterAnimation}
      leaveAnimation={leaveAnimation}
      aria-labelledby={titleId}
      className={`pmodal amodal is-${size} is-m-${mobile} ${aside ? 'has-aside' : ''} ${full ? 'is-sheet-full' : ''} ${className}`}
    >
      <CloseContext.Provider value={() => close('cancel')}>
        {/* Asa de la hoja (solo celular): se arrastra o se toca para alternar entre media y pantalla completa */}
        <div
          className="amodal-grip"
          role="button"
          tabIndex={0}
          aria-label={full ? 'Reducir' : 'Expandir a pantalla completa'}
          onKeyDown={onGripKey}
          {...dragProps(true)}
        >
          <span className="amodal-grip-bar" aria-hidden="true" />
        </div>
        <div className="amodal-split">
          {aside && <aside className="amodal-aside">{aside}</aside>}
          <div className="amodal-main">
            <header className="amodal-head" {...dragProps(false)}>
              {icon && (
                <span className="amodal-icon" aria-hidden="true">
                  <IonIcon icon={icon} />
                </span>
              )}
              <div className="amodal-title">
                <h1 id={titleId}>{title}</h1>
                {subtitle && <p>{subtitle}</p>}
              </div>
              <button type="button" className="amodal-close" onClick={() => close('close')} disabled={busy} aria-label="Cerrar">
                <IonIcon icon={closeOutline} aria-hidden="true" />
              </button>
            </header>
            {children}
          </div>
        </div>
      </CloseContext.Provider>
    </IonModal>
  );
}
