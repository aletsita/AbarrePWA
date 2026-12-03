import type { LookupResult, Nutrition, ProductLookup } from '../domain/productLookup';

// Adaptador de Open Food Facts (https://world.openfoodfacts.org): base pública y gratuita, sin clave.
// Solo se piden los campos que se usan para no bajar la ficha completa.
const BASE = 'https://world.openfoodfacts.org/api/v2/product';
const FIELDS = [
  'product_name', 'product_name_es', 'brands', 'quantity', 'image_front_small_url', 'image_front_url',
  'lang', 'ingredients_text', 'ingredients_text_es', 'allergens_tags', 'nutriments', 'nutriscore_grade', 'nova_group',
].join(',');

type OffProduct = {
  product_name?: string;
  product_name_es?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
  image_front_url?: string;
  lang?: string;
  ingredients_text?: string;
  ingredients_text_es?: string;
  allergens_tags?: string[];
  nutriments?: Record<string, number | string | undefined>;
  nutriscore_grade?: string;
  nova_group?: number | string;
};

interface OffResponse {
  status?: number;
  product?: OffProduct;
}

// Los 14 alérgenos de la lista europea, que es la que usa Open Food Facts en sus etiquetas
const ALLERGENS: Record<string, string> = {
  'en:gluten': 'gluten',
  'en:milk': 'leche',
  'en:eggs': 'huevo',
  'en:nuts': 'nueces',
  'en:peanuts': 'cacahuate',
  'en:soybeans': 'soya',
  'en:fish': 'pescado',
  'en:crustaceans': 'crustáceos',
  'en:molluscs': 'moluscos',
  'en:celery': 'apio',
  'en:mustard': 'mostaza',
  'en:sesame-seeds': 'ajonjolí',
  'en:sulphur-dioxide-and-sulphites': 'sulfitos',
  'en:lupin': 'altramuz',
};

export const openFoodFacts: ProductLookup = {
  source: 'Open Food Facts',
  async find(barcode, signal): Promise<LookupResult> {
    if (!/^\d{8,14}$/.test(barcode)) return { status: 'no-encontrado' };
    if (!navigator.onLine) return { status: 'sin-conexion' };
    let res: Response;
    try {
      res = await fetch(`${BASE}/${barcode}.json?fields=${FIELDS}`, { signal, headers: { Accept: 'application/json' } });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return { status: 'error' };
      return { status: 'sin-conexion' };
    }
    // Un código que no está en la base responde 404 con status 0
    if (res.status === 404) return { status: 'no-encontrado' };
    if (!res.ok) return { status: 'error' };
    const body = (await res.json().catch(() => null)) as OffResponse | null;
    const p = body?.product;
    const name = (p?.product_name_es || p?.product_name || '').trim();
    if (body?.status !== 1 || !p || !name) return { status: 'no-encontrado' };
    const grade = p.nutriscore_grade?.toUpperCase();
    const nova = Number(p.nova_group);
    return {
      status: 'encontrado',
      source: this.source,
      info: {
        name,
        brand: p.brands?.split(',')[0]?.trim() || undefined,
        quantity: p.quantity?.trim() || undefined,
        imageUrl: p.image_front_url || p.image_front_small_url || undefined,
        ingredients: ingredients(p),
        allergens: allergens(p.allergens_tags),
        nutrition: nutrition(p.nutriments),
        nutriScore: grade && /^[A-E]$/.test(grade) ? grade : undefined,
        nova: nova >= 1 && nova <= 4 ? nova : undefined,
      },
    };
  },
};

// Solo en español: el texto general puede venir en otro idioma. Se quitan los "_leche_" con que marcan los alérgenos.
function ingredients(p: OffProduct): string | undefined {
  const raw = p.ingredients_text_es || (p.lang === 'es' ? p.ingredients_text : '');
  const text = raw
    ?.replace(/_/g, '')
    .replace(/^\s*ingredientes\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.charAt(0).toLocaleLowerCase('es') + text.slice(1) : undefined;
}

// "en:milk" → "leche"; si viene ya en español ("es:trigo") se usa tal cual; las demás se omiten
function allergens(tags: string[] | undefined): string[] | undefined {
  const list = [...new Set((tags ?? []).map((t) => ALLERGENS[t] ?? (t.startsWith('es:') ? t.slice(3).replace(/-/g, ' ') : '')).filter(Boolean))];
  return list.length ? list : undefined;
}

function nutrition(n: OffProduct['nutriments']): Nutrition | undefined {
  if (!n) return undefined;
  const get = (key: string) => {
    const v = Number(n[`${key}_100g`]);
    return n[`${key}_100g`] !== undefined && n[`${key}_100g`] !== '' && Number.isFinite(v) && v >= 0 ? v : undefined;
  };
  const sodium = get('sodium') ?? (get('salt') !== undefined ? get('salt')! / 2.5 : undefined);
  const out: Nutrition = {
    kcal: get('energy-kcal'),
    fat: get('fat'),
    sugars: get('sugars'),
    proteins: get('proteins'),
    sodiumMg: sodium !== undefined ? sodium * 1000 : undefined,
  };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}
