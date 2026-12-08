import { isWeighed, qtyText, roundQty, type SaleType } from '../../../domain/weight';
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import {
  arrowDown,
  arrowForward,
  alertCircleOutline,
  arrowUp,
  barcodeOutline,
  checkmark,
  checkmarkCircle,
  constructOutline,
  eyeOutline,
  informationCircleOutline,
  phonePortraitOutline,
  pricetagOutline,
  pricetagsOutline,
  searchOutline,
  swapVerticalOutline,
  saveOutline,
  sparklesOutline,
  trashOutline,
} from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { useAppAlert } from '../../../components/AppAlert';
import { CategoryField } from '../../../components/CategoryField';
import { AreaField, FormSection, MoneyField, SwitchField, TextField } from '../../../components/Form';
import { Notice } from '../../../components/Notice';
import { SaleTypeField } from '../../../components/SaleTypeField';
import { PhotoPicker } from '../../../components/PhotoPicker';
import { ProductThumb } from '../../../components/ProductThumb';
import { useApp, type ProductView } from '../../../context/AppContext';
import { money, shortDate, uid, type MovementType, type Product } from '../../../data/models';
import { generateInternalEan13 } from '../../../domain/ean13';
import { PanelModal } from '../../../components/PanelModal';
import './ProductModal.css';
import { useAviso } from '../../../components/Aviso';
import { canSearchBarcode, cleanBarcode, isSearchableBarcode, useProductAutofill } from '../../../hooks/useProductAutofill';
import { readPhoto } from '../../../lib/photo';

const MOVE_ICON: Record<MovementType, string> = { venta: arrowDown, entrada: arrowUp, ajuste: constructOutline, alta: sparklesOutline };
const MOVE_LABEL: Record<MovementType, string> = { venta: 'Venta', entrada: 'Entrada', ajuste: 'Ajuste', alta: 'Alta' };
// Largo máximo de la descripción (el mismo de antes; el contador lo muestra)
const DESCRIPTION_MAX = 300;

const blank = (barcode = ''): Product => ({
  id: uid(),
  name: '',
  category: 'Abarrotes',
  price: 0,
  cost: 0,
  stock: 0,
  minStock: 3,
  barcode,
});

type Step = 'codigo' | 'form';

// Mismo valor (sirve para textos, números, opcionales y fotos)
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const NUM_KEYS = ['cost', 'price', 'stock', 'minStock'] as const;
const FIELD_LABEL: Partial<Record<keyof Product, string>> = {
  name: 'el nombre', price: 'el precio', cost: 'el costo', stock: 'la existencia', minStock: 'el aviso de poco stock',
  category: 'la categoría', barcode: 'el código', photo: 'la foto', description: 'la descripción', showInApp: 'si se ve en la app',
};

interface Props {
  isOpen: boolean;
  product?: ProductView;
  barcode?: string;
  onClose: () => void;
  onSaved?: (p: Product, isNew: boolean) => void;
}

export function ProductModal({ isOpen, product, barcode, onClose, onSaved }: Props) {
  const { saveProduct, deleteProduct, findByBarcode, movementsFor, user } = useApp();
  // Según la API, solo Dueño e Inventario dan de alta, editan y borran productos
  const canEdit = user?.role !== 'Cajero';
  // Mientras sube el cambio anterior no se guarda otro encima
  const uploading = product?.sync === 'subiendo';
  const toast = useAviso();
  const showAlert = useAppAlert();
  const [deleting, setDeleting] = useState(false);
  // Los errores de los campos se muestran después del primer intento de guardar
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState<Step>('codigo');
  const [draft, setDraft] = useState<Product>(blank());
  const [isNew, setIsNew] = useState(true);
  const [notice, setNotice] = useState('');
  // Aviso de que el producto cambió en vivo mientras estaba abierto (otro trabajador, la caja, un pedido)
  const [live, setLive] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const [code, setCode] = useState('');
  const codeInput = useRef<HTMLInputElement>(null);
  const barcodeInput = useRef<HTMLInputElement>(null);
  const modal = useRef<HTMLIonModalElement>(null);
  // El producto como estaba la última vez que se vio del servidor: contra él se sabe qué tocó la persona
  // (si cambió algo, cerrar pide confirmación) y qué cambió en vivo
  const base = useRef<Product>(blank());
  // Texto de los campos numéricos tal como se escribe ("14." no debe volverse 14 a medio teclear)
  const [nums, setNums] = useState({ cost: '', price: '', stock: '', minStock: '' });
  // Búsqueda del código en la base pública de productos, la misma que usa la app móvil al escanear
  const finder = useProductAutofill();
  // Lo que llenó la búsqueda y nadie ha tocado: lleva la etiqueta «Autocompletado»
  const [auto, setAuto] = useState<{ name?: string; description?: string; photo?: string }>({});
  // Último código que se buscó solo; si el código cambia, se vuelve a evaluar
  const autoTried = useRef('');
  const nameInput = useRef<HTMLInputElement>(null);
  const priceInput = useRef<HTMLInputElement>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    setNums({
      cost: draft.cost ? String(draft.cost) : '',
      price: draft.price ? String(draft.price) : '',
      stock: String(draft.stock),
      minStock: String(draft.minStock),
    });
  }, [draft.id]);

  useEffect(() => {
    if (!isOpen) return;
    setTried(false);
    setNotice('');
    setLive(null);
    setCode('');
    if (product) {
      const { sync: _sync, ...p } = product;
      start(p);
      setIsNew(false);
      setStep('form');
    } else if (barcode) {
      start(blank(barcode));
      setIsNew(true);
      setStep('form');
    } else {
      start(blank());
      setIsNew(true);
      setStep('codigo');
    }
    // Solo al abrir o al cambiar de producto: las actualizaciones en vivo del mismo producto se mezclan abajo
  }, [isOpen, product?.id, barcode]);

  // Cada vez que se abre o se cierra, la búsqueda empieza de cero (sin respuestas guardadas ni etiquetas)
  useEffect(() => {
    finder.reset();
    setAuto({});
    autoTried.current = '';
  }, [isOpen, product?.id, barcode]);

  const start = (p: Product) => {
    base.current = p;
    setDraft(p);
  };

  // El producto abierto cambió en vivo (otro trabajador sumó existencia, cambió el precio…). Lo que la persona no
  // ha tocado se actualiza solo; lo que ya cambió se respeta y se le avisa.
  useEffect(() => {
    if (!isOpen || !product || isNew || step !== 'form' || base.current.id !== product.id) return;
    const { sync: _sync, ...remote } = product;
    const before = base.current;
    const changed = (Object.keys({ ...before, ...remote }) as (keyof Product)[]).filter((k) => !same(before[k], remote[k]));
    if (!changed.length) return;
    const d = draftRef.current;
    // Tocado por la persona y distinto de lo nuevo: se respeta lo suyo. Si coincide (p. ej. justo guardó eso), no hay nada que avisar.
    const kept = changed.filter((k) => !same(d[k], before[k]) && !same(d[k], remote[k]));
    const taken = changed.filter((k) => same(d[k], before[k]));
    const next: Record<string, unknown> = { ...d };
    for (const k of taken) next[k] = remote[k];
    base.current = remote;
    setDraft(next as unknown as Product);
    const nums = NUM_KEYS.filter((k) => taken.includes(k));
    if (nums.length) setNums((n) => ({ ...n, ...Object.fromEntries(nums.map((k) => [k, String(remote[k])])) }));
    if (changed.includes('stock')) movementsFor(product.id, true);

    const qty = isWeighed(remote) ? qtyText(remote.stock, 'peso') : `${remote.stock} ${remote.stock === 1 ? 'pieza' : 'piezas'}`;
    const names = (ks: (keyof Product)[]) => ks.map((k) => FIELD_LABEL[k]).filter(Boolean).join(', ');
    if (kept.includes('stock'))
      setLive({ tone: 'warning', text: `Mientras editabas, la existencia cambió a ${qty}. Si guardas, se queda la que escribiste.` });
    else if (kept.length)
      setLive({ tone: 'warning', text: `Alguien más cambió ${names(kept)} mientras editabas. Si guardas, se queda lo que escribiste.` });
    else if (taken.includes('stock'))
      setLive({ tone: 'info', text: `Se actualizó la existencia: ahora hay ${qty}.` });
    else if (names(taken))
      setLive({ tone: 'info', text: `Se actualizó ${names(taken)}.` });
  }, [product]);

  const lookup = (value: string) => {
    const c = value.trim();
    if (!c) return;
    const found = findByBarcode(c);
    if (found) {
      const { sync: _sync, ...p } = found;
      start(p);
      setIsNew(false);
      setNotice(`El código ${c} ya está registrado. Puedes actualizar sus datos o su existencia.`);
    } else {
      start(blank(c));
      setIsNew(true);
    }
    setStep('form');
  };

  const set = <K extends keyof Product>(k: K, v: Product[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setNum = (k: keyof typeof nums, text: string) => {
    setNums((n) => ({ ...n, [k]: text }));
    set(k, Number(text) || 0);
  };
  const weighed = isWeighed(draft);
  // Existencia: piezas enteras, o kilos con hasta 3 decimales
  const qtyInput = (text: string) => (weighed ? (/^\d*[.,]?\d{0,3}$/.test(text) ? text.replace(',', '.') : null) : text.replace(/\D/g, ''));
  const setQtyNum = (k: 'stock' | 'minStock', text: string) => {
    const clean = qtyInput(text);
    if (clean === null) return;
    setNums((n) => ({ ...n, [k]: clean }));
    set(k, roundQty(Number(clean) || 0));
  };
  // Al cambiar de peso a pieza, la existencia se queda en piezas enteras
  const setSaleType = (v: SaleType) =>
    setDraft((d) => {
      const next = { ...d, saleType: v === 'peso' ? ('peso' as const) : undefined };
      if (v !== 'peso') {
        next.stock = Math.floor(d.stock);
        next.minStock = Math.floor(d.minStock);
        setNums((n) => ({ ...n, stock: String(next.stock), minStock: String(next.minStock) }));
      }
      return next;
    });
  const dup = draft.barcode ? findByBarcode(draft.barcode) : undefined;
  const dupOther = dup && dup.id !== draft.id;
  const errors: Record<'name' | 'price' | 'barcode', string | false> = {
    name: !draft.name.trim() && 'Escribe el nombre del producto',
    price: !(draft.price > 0) && 'Pon un precio mayor a $0',
    barcode: !draft.barcode.trim() ? 'Escribe o genera un código' : dupOther ? `Ya lo usa ${dup?.name}` : false,
  };
  const valid = !errors.name && !errors.price && !errors.barcode;
  const margin = draft.price - draft.cost;
  const dirty =
    step === 'form' && canEdit && (Object.keys({ ...draft, ...base.current }) as (keyof Product)[]).some((k) => !same(draft[k], base.current[k]));

  // Busca el código y llena solo los campos vacíos, con el mismo mapeo que la app móvil: el nombre sugerido
  // (nombre, marca y presentación), la descripción (ingredientes, alérgenos y nutrición) y la foto. Precio, costo y existencia siempre los captura la persona.
  const findCode = async (raw: string) => {
    const c = cleanBarcode(raw);
    autoTried.current = c;
    const r = await finder.search(c);
    if (!r || r.status !== 'listo') return;
    const filled: { name?: string; description?: string } = {};
    if (!draftRef.current.name.trim()) {
      filled.name = r.draft.name;
      set('name', r.draft.name);
    }
    if (r.draft.description && !draftRef.current.description?.trim()) {
      filled.description = r.draft.description;
      set('description', r.draft.description);
    }
    setAuto(filled);
    const image = r.draft.image;
    if (image && !draftRef.current.photo) {
      readPhoto(new File([image], 'foto', { type: image.type }))
        .then((photo) => {
          if (cleanBarcode(draftRef.current.barcode) !== c || draftRef.current.photo) return;
          set('photo', photo);
          setAuto((a) => ({ ...a, photo }));
        })
        .catch(() => undefined);
    }
    // El foco pasa al primer dato obligatorio que falta (casi siempre el precio), salvo que la persona ya esté escribiendo en otro campo
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== barcodeInput.current && active.matches('input, textarea, select')) return;
      const d = draftRef.current;
      // El nombre recién puesto puede no estar todavía en `draftRef`
      (!d.name.trim() && !filled.name ? nameInput.current : !(d.price > 0) ? priceInput.current : null)?.focus();
    });
  };

  // Un código comercial completo se busca solo tras 400 ms sin escribir, una vez por código.
  // Si el código ya es de otro producto, manda el aviso de siempre y no se busca.
  useEffect(() => {
    if (!isOpen || step !== 'form' || !isNew || !canEdit) return;
    const c = cleanBarcode(draft.barcode);
    if (!isSearchableBarcode(c) || c === autoTried.current || findByBarcode(draft.barcode)) return;
    const t = setTimeout(() => void findCode(c), 400);
    return () => clearTimeout(t);
  }, [isOpen, step, isNew, draft.barcode]);

  // Si cambia el código: se cancela lo que estaba buscando y se quita lo que trajo la búsqueda anterior
  // y nadie tocó; lo escrito a mano se queda
  useEffect(() => {
    if (!finder.code || cleanBarcode(draft.barcode) === finder.code) return;
    finder.cancel();
    setDraft((d) => {
      const next = { ...d };
      if (auto.name !== undefined && d.name === auto.name) next.name = '';
      if (auto.description !== undefined && d.description === auto.description) next.description = '';
      if (auto.photo !== undefined && d.photo === auto.photo) delete next.photo;
      return next;
    });
    setAuto({});
  }, [draft.barcode]);

  // Al editar un campo autocompletado, pierde la etiqueta
  useEffect(() => {
    if (auto.name !== undefined && draft.name !== auto.name) setAuto((a) => ({ ...a, name: undefined }));
    if (auto.description !== undefined && draft.description !== auto.description) setAuto((a) => ({ ...a, description: undefined }));
    if (auto.photo !== undefined && draft.photo !== auto.photo) setAuto((a) => ({ ...a, photo: undefined }));
  }, [draft.name, draft.description, draft.photo]);

  const searching = finder.status === 'buscando';
  const canFind = canEdit && canSearchBarcode(draft.barcode) && !dupOther && !searching;
  // Mientras busca, los campos que va a llenar (los vacíos) se ven como esqueleto y no se editan
  const fillingName = searching && !draft.name.trim();
  const fillingPhoto = searching && !draft.photo;
  const FIND_TEXT = {
    encontrado: 'Producto encontrado',
    'no-encontrado': 'No encontramos este código. Llena los datos a mano.',
    error: 'No pudimos buscar ahora.',
  } as const;
  const findText = finder.status === 'encontrado' || finder.status === 'no-encontrado' || finder.status === 'error' ? FIND_TEXT[finder.status] : '';

  // Cancelar cierra como la X: con cambios sin guardar, PanelModal pregunta antes (al guardar o borrar se cierra sin preguntar)
  const close = () => void modal.current?.dismiss(undefined, 'cancel');

  const save = () => {
    setTried(true);
    if (!valid) {
      // Lleva la vista al primer campo con error
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.pm-form [aria-invalid="true"]')?.focus());
      return;
    }
    const p = { ...draft, name: draft.name.trim(), barcode: draft.barcode.trim() };
    // La existencia que se tenía a la vista: si no se cambió, se conserva la que haya en ese momento
    const r = saveProduct(p, isNew, isNew ? undefined : base.current.stock);
    toast({
      message:
        r === 'pendiente'
          ? 'Sin conexión: el producto quedó guardado en este equipo y se subirá solo.'
          : isNew
            ? `${p.name} agregado al inventario`
            : 'Cambios guardados',
      duration: r === 'pendiente' ? 3000 : 1600,
      color: r === 'pendiente' ? 'warning' : 'success',
      position: 'top',
      cssClass: 'toast-app',
    });
    onSaved?.(p, isNew);
    onClose();
  };

  // Borrado lógico: deja de venderse y de verse, pero las ventas y cortes que lo nombran no cambian
  const askDelete = async () => {
    const yes = await showAlert({
      tone: 'warning',
      title: `¿Borrar ${draft.name}?`,
      message: 'Deja de aparecer en el inventario, en la caja y en la app de clientes. Las ventas y cortes que ya lo incluyen no cambian.',
      primary: { text: 'Borrar producto', danger: true },
      secondary: 'Cancelar',
    });
    if (!yes) return;
    setDeleting(true);
    const r = await deleteProduct(draft.id);
    setDeleting(false);
    if (!r.ok) {
      await showAlert({ tone: 'error', title: 'No se pudo borrar', message: r.message, primary: 'Entendido' });
      return;
    }
    void toast({ message: `${draft.name} se borró del inventario`, duration: 2000, color: 'success', position: 'top', cssClass: 'toast-app' });
    onClose();
  };

  const moves = !isNew ? movementsFor(draft.id) : [];
  // Paso del código: si lo escrito ya es de un producto, se muestra antes de continuar
  const existing = step === 'codigo' && code.trim() ? findByBarcode(code.trim()) : undefined;

  const title =
    step === 'codigo' ? (
      <>
        Agregar producto <span className="pm-step">Paso 1 de 2</span>
      </>
    ) : isNew ? (
      'Producto nuevo'
    ) : (
      'Editar producto'
    );
  const unit = weighed ? 'kg' : 'pzas';
  const description = draft.description ?? '';

  return (
    <PanelModal
      modalRef={modal}
      isOpen={isOpen}
      onClose={onClose}
      dirty={dirty}
      onDidPresent={() => step === 'codigo' && codeInput.current?.focus()}
      size={step === 'form' ? 'wide' : 'detail'}
      title={title}
      subtitle={step === 'form' ? 'Los cambios se ven al instante en la tienda y en la app' : undefined}
      className="pm-modal"
    >
      {step === 'codigo' ? (
        <>
          <form
            className="pmodal-body pm-lookup"
            onSubmit={(e) => {
              e.preventDefault();
              lookup(code);
            }}
          >
            {/* Código de barras con la línea del lector, solo decorativo */}
            <div className="pm-art" aria-hidden="true">
              <span className="pm-art-bars">
                {[3, 1, 2, 1, 3, 2, 1].map((w, i) => (
                  <i key={i} style={{ width: w * 3 }} />
                ))}
              </span>
              <span className="pm-art-line" />
            </div>
            <div className="pm-hero">
              <h3>¿Qué código tiene?</h3>
              <p>Escanéalo con el lector o escríbelo. Si el producto ya existe, te llevamos a sus datos.</p>
            </div>

            <div className="pm-code">
              <label className="pm-code-label" htmlFor="pm-code">Código de barras</label>
              <div className={`pm-code-box ${existing ? 'is-found' : ''}`}>
                <IonIcon className="pm-code-icon" icon={barcodeOutline} aria-hidden="true" />
                <input
                  id="pm-code"
                  ref={codeInput}
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Ej. 7501234567890"
                  aria-label="Código de barras"
                  aria-describedby="pm-code-status"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
                />
                {existing ? (
                  <span className="pm-code-ok"><IonIcon icon={checkmark} aria-hidden="true" /></span>
                ) : (
                  <span className="pm-code-ready"><i aria-hidden="true" />Lector listo</span>
                )}
              </div>
              <span id="pm-code-status" className="sr-only" aria-live="polite">
                {existing ? `Ya tienes registrado ${existing.name}` : ''}
              </span>
            </div>

            {existing && (
              <div className="pm-found">
                <ProductThumb product={existing} size={56} />
                <span className="pm-found-text">
                  <small>Ya lo tienes registrado</small>
                  <strong>{existing.name}</strong>
                  <span>
                    {isWeighed(existing) ? qtyText(existing.stock, 'peso') : `${existing.stock} pzas`} en tienda · <span className="money">{money(existing.price)}</span>
                    {isWeighed(existing) ? ' por kg' : ''}
                  </span>
                </span>
              </div>
            )}

            <div className="pm-or">
              <span>o</span>
            </div>
            <button
              type="button"
              className="pm-internal"
              disabled={!!existing}
              onClick={() => lookup(generateInternalEan13((c) => !!findByBarcode(c)))}
            >
              <span className="pm-internal-icon"><IonIcon icon={sparklesOutline} aria-hidden="true" /></span>
              <span>
                <strong>No tiene código</strong>
                <small>Generamos uno interno para imprimirlo o escribirlo en caja</small>
              </span>
            </button>
          </form>
          <div className="pmodal-foot pm-code-foot">
            <p className="pm-code-help">
              {existing ? 'Te llevamos a sus datos para editarlo' : code.trim() ? 'Producto nuevo: en el siguiente paso pones sus datos' : 'Escanea o escribe el código'}
            </p>
            <IonButton fill="outline" className="pm-code-cancel" onClick={close}>Cancelar</IonButton>
            <IonButton className={`pm-code-next ${code.trim() ? 'is-ready' : ''}`} disabled={!code.trim()} onClick={() => lookup(code)}>
              {existing ? (
                <>
                  <IonIcon slot="start" icon={eyeOutline} />
                  Ver producto
                </>
              ) : (
                <>
                  Continuar
                  <IonIcon slot="end" icon={arrowForward} />
                </>
              )}
            </IonButton>
          </div>
        </>
      ) : (
        <>
          <div className="pmodal-body pm-body">
            {(notice || live || (tried && !valid) || product?.sync === 'pendiente') && (
              <div className="pm-notices">
                {notice && <Notice tone="info" title="Este producto ya existe">{notice}</Notice>}
                {live && <Notice tone={live.tone} title="Este producto se actualizó">{live.text}</Notice>}
                {tried && !valid && (
                  <Notice tone="error" title="Faltan datos">
                    Revisa los campos marcados en rojo.
                  </Notice>
                )}
                {product?.sync === 'pendiente' && (
                  <p className="pm-sync is-pendiente" role="status">
                    Cambios guardados en este equipo; se suben solos al volver la conexión.
                  </p>
                )}
              </div>
            )}

            <div className="pm-grid pm-form">
              {/* Columna izquierda: datos del producto */}
              <div className="pm-col">
                <FormSection title="Datos del producto" icon={pricetagsOutline}>
                  <div className="pm-top is-wide">
                    <div className={`pm-photo ${fillingPhoto ? 'is-filling' : ''}`}>
                      <PhotoPicker value={draft.photo} onChange={(photo) => set('photo', photo)} busy={uploading ? 'Subiendo…' : fillingPhoto ? 'Buscando…' : undefined} withButton />
                      {/* Lugar fijo para la etiqueta: aparezca o no, el formulario no se mueve */}
                      <span className="pm-photo-tag">{auto.photo !== undefined && <span className="pm-auto-tag">Autocompletado</span>}</span>
                    </div>
                    <div className="pm-top-fields">
                      <TextField
                        className={fillingName ? 'pm-filling' : undefined}
                        label="Nombre del producto"
                        placeholder="Ej. Café Legal 200 g"
                        inputRef={nameInput}
                        readOnly={fillingName}
                        aria-busy={fillingName || undefined}
                        hint={auto.name !== undefined ? <span className="pm-auto-tag">Autocompletado</span> : undefined}
                        value={draft.name}
                        error={tried && errors.name}
                        onChange={(v) => set('name', v)}
                      />
                      <p className="pm-price">
                        <strong>{draft.price > 0 ? money(draft.price) : '$—'}</strong>
                        <span>{weighed ? 'por kg' : 'por pieza'}</span>
                      </p>
                    </div>
                  </div>

                  {/* Código de barras con «Buscar»: trae el nombre y la foto como la app móvil al escanear */}
                  <div className="is-wide pm-code-row">
                    <TextField
                      className="pm-barcode"
                      label="Código de barras"
                      icon={barcodeOutline}
                      inputMode="numeric"
                      inputRef={barcodeInput}
                      value={draft.barcode}
                      error={tried || dupOther ? errors.barcode : undefined}
                      onChange={(v) => set('barcode', v.replace(/\s/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        if (canFind) void findCode(draft.barcode);
                      }}
                    />
                    <button type="button" className="pm-find" disabled={!canFind} onClick={() => void findCode(draft.barcode)}>
                      {searching ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={searchOutline} aria-hidden="true" />}
                      {searching ? 'Buscando…' : 'Buscar'}
                    </button>
                    {findText && (
                      <p className={`pm-find-status is-${finder.status}`}>
                        <IonIcon
                          icon={finder.status === 'encontrado' ? checkmarkCircle : finder.status === 'error' ? alertCircleOutline : informationCircleOutline}
                          aria-hidden="true"
                        />
                        <span>{findText}</span>
                        {finder.status === 'error' && (
                          <button type="button" className="pm-find-retry" onClick={() => void findCode(finder.code)}>
                            Reintentar
                          </button>
                        )}
                      </p>
                    )}
                    <span className="sr-only" aria-live="polite">
                      {finder.status === 'no-encontrado' ? 'No encontramos este código' : findText}
                    </span>
                  </div>

                  <div className="is-wide pm-saletype">
                    <span className="fld-label">Se vende por</span>
                    <SaleTypeField value={draft.saleType} onChange={setSaleType} />
                  </div>

                  <CategoryField className="is-wide" value={draft.category} onChange={(v) => set('category', v)} />
                </FormSection>
              </div>

              {/* Columna derecha: precio e inventario, y lo que ve el cliente */}
              <div className="pm-col">
                <FormSection title="Precio e inventario" icon={pricetagOutline}>
                  <MoneyField label="Precio de compra" hint="Lo que te cuesta" value={nums.cost} onChange={(v) => setNum('cost', v)} />
                  <MoneyField
                    inputRef={priceInput}
                    label={weighed ? 'Precio de venta por kg' : 'Precio de venta'}
                    hint="Lo que cobras"
                    value={nums.price}
                    error={tried && errors.price}
                    onChange={(v) => setNum('price', v)}
                  />
                  {draft.price > 0 && draft.cost > 0 && (
                    <p className={`form-note pm-margin ${margin > 0 ? 'is-ok' : 'is-bad'}`} role="status">
                      {margin > 0 ? (
                        <>
                          Ganas <strong>{money(margin)}</strong> por {weighed ? 'kilo' : 'pieza'} · {Math.round((margin / draft.price) * 100)} % de margen
                        </>
                      ) : margin < 0 ? (
                        'Estás vendiendo por debajo de tu costo'
                      ) : (
                        'Vendes al mismo precio que te cuesta'
                      )}
                    </p>
                  )}
                  <TextField
                    label={weighed ? 'Kilos en tienda' : 'Piezas en tienda'}
                    inputMode={weighed ? 'decimal' : 'numeric'}
                    value={nums.stock}
                    suffix={unit}
                    onChange={(v) => setQtyNum('stock', v)}
                  />
                  <TextField
                    label="Avisar cuando queden"
                    hint="Se marca como poco stock"
                    inputMode={weighed ? 'decimal' : 'numeric'}
                    value={nums.minStock}
                    suffix={unit}
                    onChange={(v) => setQtyNum('minStock', v)}
                  />
                </FormSection>

                <FormSection title="Pide y recoge" icon={phonePortraitOutline} text="Lo que ven tus clientes en su app">
                  <SwitchField
                    label="Mostrar en la app"
                    hint={
                      weighed
                        ? 'Los productos por peso no se piden desde la app: se venden en caja'
                        : draft.showInApp === false
                          ? 'Tus clientes no lo ven en el catálogo'
                          : draft.stock > 0
                            ? 'Tus clientes pueden pedirlo desde su celular'
                            : 'Aparece como agotado hasta que haya existencia'
                    }
                    disabled={weighed}
                    checked={!weighed && draft.showInApp !== false}
                    onChange={(v) => set('showInApp', v)}
                  />
                  <AreaField
                    className="is-wide pm-description"
                    label="Descripción"
                    optional
                    hint={
                      <>
                        <span>
                          La ven tus clientes en el detalle del producto
                          {auto.description !== undefined && <span className="pm-auto-tag">Autocompletado</span>}
                        </span>
                        <span className="pm-count">
                          {description.length}/{DESCRIPTION_MAX}
                        </span>
                      </>
                    }
                    placeholder="Ej. Café soluble clásico, frasco de 200 g."
                    maxLength={DESCRIPTION_MAX}
                    value={description}
                    onChange={(v) => set('description', v)}
                  />
                </FormSection>
              </div>

              {!isNew && (
                <section className="form-section is-card pm-wide pm-history">
                  <header>
                    <span className="form-section-icon">
                      <IonIcon icon={swapVerticalOutline} aria-hidden="true" />
                    </span>
                    <span>
                      <h3>Movimientos</h3>
                    </span>
                  </header>
                  {moves.length === 0 ? (
                    <p className="muted">Sin movimientos todavía.</p>
                  ) : (
                    <ul>
                      {moves.map((m) => (
                        <li key={m.id}>
                          <span className={`pm-move-icon type-${m.type}`}><IonIcon icon={MOVE_ICON[m.type]} /></span>
                          <span className="pm-move-text">
                            <strong>{MOVE_LABEL[m.type]}</strong>
                            <span className="muted">{m.note} · {shortDate(m.date)}</span>
                          </span>
                          <span className={`pm-move-qty ${m.qty > 0 ? 'is-in' : 'is-out'}`}>{m.qty > 0 ? '+' : ''}{qtyText(m.qty, draft.saleType)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
          </div>

          <div className="pmodal-foot pm-foot">
            {!canEdit && <span className="muted">Solo el dueño o Inventario pueden cambiar productos.</span>}
            {!isNew && canEdit && (
              <IonButton fill="clear" color="danger" className="pmodal-delete" disabled={deleting} onClick={() => void askDelete()}>
                <IonIcon slot="start" icon={trashOutline} />
                Borrar
              </IonButton>
            )}
            <IonButton fill="outline" onClick={close}>Cancelar</IonButton>
            <IonButton className="pm-save" disabled={!canEdit || uploading} onClick={() => save()}>
              {uploading ? <IonSpinner slot="start" name="crescent" /> : <IonIcon slot="start" icon={saveOutline} />}
              {uploading ? 'Guardando…' : isNew ? 'Agregar producto' : 'Guardar cambios'}
            </IonButton>
          </div>
        </>
      )}
    </PanelModal>
  );
}
