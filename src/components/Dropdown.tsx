import { IonIcon } from '@ionic/react';
import { checkmark, chevronDown, searchOutline } from 'ionicons/icons';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { normalize } from '../data/models';
import './Dropdown.css';

export interface DropdownOption {
  value: string;
  label: string;
}

interface Props {
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  // Encabezado dentro de la lista y nombre para el lector de pantalla
  label: string;
  // Texto del botón si el valor no está entre las opciones
  placeholder?: string;
  icon?: string;
  disabled?: boolean;
  ariaLabel?: string;
  emptyText?: string;
  className?: string;
}

// Con más opciones que esto sale el buscador arriba de la lista
const SEARCH_FROM = 12;
const GAP = 8;
const MIN_WIDTH = 240;

// Lista desplegable propia (el <select> nativo no se deja diseñar al abrirse). Se dibuja en un portal
// para que ningún overflow la recorte, y se abre hacia arriba si abajo no cabe.
export function Dropdown({ options, value, onChange, label, placeholder = '', icon, disabled, ariaLabel, emptyText = 'Sin opciones', className = '' }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const optId = (i: number) => `${id}-opt-${i}`;
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const [up, setUp] = useState(false);
  const typed = useRef({ text: '', timer: 0 });

  const withSearch = options.length >= SEARCH_FROM;
  const shown = useMemo(() => {
    const q = normalize(query);
    return q ? options.filter((o) => normalize(o.label).includes(q)) : options;
  }, [options, query]);
  const current = options.find((o) => o.value === value);

  const show = (at?: 'first' | 'last') => {
    if (disabled) return;
    const i = options.findIndex((o) => o.value === value);
    setQuery('');
    setActive(at === 'last' ? options.length - 1 : at === 'first' ? 0 : Math.max(i, 0));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    setPlace(null);
    if (refocus) button.current?.focus();
  };
  const pick = (o: DropdownOption) => {
    onChange(o.value);
    close();
  };

  // Posición: debajo del botón, o arriba si abajo no cabe y arriba hay más espacio. Se recalcula en cada cuadro
  // mientras está abierta (Ionic hace scroll dentro de su shadow DOM y ese evento no llega al documento).
  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    let last = '';
    const measure = () => {
      const b = button.current?.getBoundingClientRect();
      const p = pop.current;
      if (b && p) {
        const vh = window.innerHeight;
        const vw = document.documentElement.clientWidth;
        const cap = Math.min(440, vh * 0.6);
        const natural = Math.min(cap, p.scrollHeight);
        const below = vh - b.bottom - GAP * 2;
        const above = b.top - GAP * 2;
        const goUp = below < natural && above > below;
        const width = Math.min(Math.max(b.width, MIN_WIDTH), vw - GAP * 2);
        const left = Math.min(Math.max(b.left, GAP), vw - width - GAP);
        const style: CSSProperties = goUp
          ? { left, width, bottom: vh - b.top + GAP, maxHeight: Math.min(cap, above) }
          : { left, width, top: b.bottom + GAP, maxHeight: Math.min(cap, below) };
        const key = JSON.stringify(style);
        if (key !== last) {
          last = key;
          setPlace(style);
          setUp(goUp);
        }
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Al abrir, con buscador el foco va al campo; sin él se queda en el botón
  useEffect(() => {
    if (open && withSearch) search.current?.focus();
  }, [open, withSearch]);

  // Clic o toque fuera: cierra; el foco vuelve al botón si no se fue a otro control
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (button.current?.contains(t) || pop.current?.contains(t)) return;
      setOpen(false);
      setPlace(null);
      setTimeout(() => {
        const a = document.activeElement;
        if (!a || a === document.body || pop.current?.contains(a)) button.current?.focus();
      }, 0);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  // La opción activa siempre a la vista
  useEffect(() => {
    if (open && place && active >= 0) document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' });
  }, [open, place, active]);

  // Como en el select nativo: escribir letras salta a la primera opción que empieza así (se reinicia a los 600 ms)
  const typeAhead = (key: string) => {
    const t = typed.current;
    window.clearTimeout(t.timer);
    t.text += normalize(key);
    t.timer = window.setTimeout(() => (t.text = ''), 600);
    const repeat = t.text.length > 1 && [...t.text].every((c) => c === t.text[0]);
    const prefix = repeat ? t.text[0] : t.text;
    const from = repeat || t.text.length === 1 ? active + 1 : Math.max(active, 0);
    const order = [...shown.slice(from), ...shown.slice(0, from)];
    const hit = order.find((o) => normalize(o.label).startsWith(prefix));
    if (hit) setActive(shown.indexOf(hit));
  };

  const onKey = (e: KeyboardEvent<HTMLElement>, fromSearch = false) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        show();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        show('last');
      } else if (!withSearch && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        show();
        typeAhead(e.key);
      }
      return;
    }
    const last = shown.length - 1;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((i) => Math.min(i + 1, last));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
        break;
      case 'Home':
        if (fromSearch) return;
        e.preventDefault();
        setActive(0);
        break;
      case 'End':
        if (fromSearch) return;
        e.preventDefault();
        setActive(last);
        break;
      case 'Enter':
        e.preventDefault();
        if (shown[active]) pick(shown[active]);
        break;
      case ' ':
        if (fromSearch) return;
        e.preventDefault();
        if (shown[active]) pick(shown[active]);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close();
        break;
      case 'Tab':
        close(false);
        break;
      default:
        if (!fromSearch && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) typeAhead(e.key);
    }
  };

  const activeId = open && active >= 0 && shown[active] ? optId(active) : undefined;
  const text = current?.label ?? placeholder;

  return (
    <>
      <button
        ref={button}
        type="button"
        role="combobox"
        className={`dd-btn ${open ? 'is-open' : ''} ${className}`}
        aria-label={ariaLabel ?? label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={withSearch ? undefined : activeId}
        disabled={disabled}
        title={text}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => onKey(e)}
      >
        {icon && <IonIcon className="dd-icon" icon={icon} aria-hidden="true" />}
        <span className="dd-value">{text}</span>
        <IonIcon className="dd-chevron" icon={chevronDown} aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div ref={pop} className={`dd-pop ${up ? 'is-up' : ''}`} style={place ?? { visibility: 'hidden', top: 0, left: 0 }}>
            <div className="dd-head" aria-hidden="true">{label}</div>
            {withSearch && (
              <label className="dd-search">
                <IonIcon icon={searchOutline} aria-hidden="true" />
                <input
                  ref={search}
                  type="text"
                  value={query}
                  placeholder="Buscar"
                  aria-label={`Buscar ${label.toLocaleLowerCase('es')}`}
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  autoComplete="off"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={(e) => onKey(e, true)}
                />
              </label>
            )}
            <ul ref={list} id={listId} className="dd-list" role="listbox" aria-label={label}>
              {options.length === 0 ? (
                <li className="dd-opt is-empty" role="option" aria-disabled="true" aria-selected="false">{emptyText}</li>
              ) : shown.length === 0 ? (
                <li className="dd-opt is-empty" role="option" aria-disabled="true" aria-selected="false">Sin resultados</li>
              ) : (
                shown.map((o, i) => {
                  const selected = o.value === value;
                  return (
                    <li
                      key={o.value}
                      id={optId(i)}
                      role="option"
                      aria-selected={selected}
                      aria-setsize={shown.length}
                      aria-posinset={i + 1}
                      title={o.label}
                      className={`dd-opt ${selected ? 'is-selected' : ''} ${i === active ? 'is-active' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => i !== active && setActive(i)}
                      onClick={() => pick(o)}
                    >
                      <span className="dd-opt-text">{o.label}</span>
                      {selected && <IonIcon className="dd-check" icon={checkmark} aria-hidden="true" />}
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}
