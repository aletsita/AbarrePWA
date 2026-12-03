import { suggestedDescription, suggestedName, type LookupResult, type ProductLookup } from '../domain/productLookup';
import { openFoodFacts } from '../infrastructure/openFoodFacts';

// Caso de uso: autocompletar el alta de un producto con su código de barras (el mismo de la app móvil).
// Las pantallas llaman aquí y no al adaptador; para cambiar de fuente basta con pasar otro `ProductLookup`.
const TIMEOUT_MS = 6000;

export interface ProductDraft {
  name: string;
  // Ingredientes, alérgenos y nutrición, ya recortados al largo de la descripción
  description?: string;
  image?: Blob;
  source: string;
}

export type AutofillResult = { status: 'listo'; draft: ProductDraft } | Exclude<LookupResult, { status: 'encontrado' }>;

// `signal`: quien llama puede cancelar la búsqueda (por ejemplo, si cambió el código mientras buscaba)
export async function autofillProduct(barcode: string, source: ProductLookup = openFoodFacts, signal?: AbortSignal): Promise<AutofillResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const cancel = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener('abort', cancel);
  try {
    const r = await source.find(barcode, ctrl.signal);
    if (r.status !== 'encontrado') return r;
    const image = r.info.imageUrl ? await downloadImage(r.info.imageUrl, ctrl.signal) : undefined;
    return { status: 'listo', draft: { name: suggestedName(r.info), description: suggestedDescription(r.info), image, source: r.source } };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

// Solo la descripción (sin bajar la foto): para completar en lote los productos que ya existen.
// `sin-datos`: el código existe en la fuente, pero sin ingredientes, alérgenos ni nutrición.
export type DescriptionResult = { status: 'listo'; description: string } | { status: 'sin-datos' } | Exclude<LookupResult, { status: 'encontrado' }>;

export async function lookupDescription(barcode: string, source: ProductLookup = openFoodFacts, signal?: AbortSignal): Promise<DescriptionResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const cancel = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener('abort', cancel);
  try {
    const r = await source.find(barcode, ctrl.signal);
    if (r.status !== 'encontrado') return r;
    const description = suggestedDescription(r.info);
    return description ? { status: 'listo', description } : { status: 'sin-datos' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

// La foto es opcional: si no baja (sin permiso CORS, lenta), el alta sigue sin ella
async function downloadImage(url: string, signal: AbortSignal): Promise<Blob | undefined> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return blob.type.startsWith('image/') ? blob : undefined;
  } catch {
    return undefined;
  }
}
