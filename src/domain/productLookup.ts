// Datos de un producto que se pueden sacar de una base pública a partir de su código de barras.
// El precio y la existencia nunca vienen de aquí: los captura la persona.
export interface ProductInfo {
  name: string;
  brand?: string;
  quantity?: string; // presentación: "600 ml", "109 g"
  imageUrl?: string;
  ingredients?: string;
  allergens?: string[]; // ya en español: "leche", "trigo"
  nutrition?: Nutrition;
  nutriScore?: string; // A a E
  nova?: number; // 1 a 4 (4 = ultraprocesado)
}

// Por cada 100 g (o 100 ml si es líquido)
export interface Nutrition {
  kcal?: number;
  fat?: number;
  sugars?: number;
  proteins?: number;
  sodiumMg?: number;
}

export type LookupResult =
  | { status: 'encontrado'; info: ProductInfo; source: string }
  | { status: 'no-encontrado' }
  | { status: 'sin-conexion' }
  | { status: 'error' };

// Puerto: cualquier fuente (Open Food Facts u otra) se conecta implementando esta interfaz
export interface ProductLookup {
  readonly source: string;
  find(barcode: string, signal?: AbortSignal): Promise<LookupResult>;
}

// Nombre sugerido para el catálogo: "Galletas Emperador 109 g", sin repetir la marca si ya viene en el nombre
export function suggestedName(info: ProductInfo): string {
  const parts = [info.name.trim()];
  if (info.brand && !info.name.toLowerCase().includes(info.brand.toLowerCase())) parts.push(info.brand.trim());
  if (info.quantity && !info.name.toLowerCase().includes(info.quantity.toLowerCase())) parts.push(info.quantity.trim());
  return parts.filter(Boolean).join(' ');
}

// Lo que cabe en la descripción del producto (la misma que ven los clientes)
export const DESCRIPTION_MAX = 300;

const num = (n: number) => String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

// Descripción sugerida: ingredientes, alérgenos, nutrición y Nutri-Score/NOVA, en ese orden.
// Si no cabe, se recortan los ingredientes (los alérgenos y la nutrición van completos).
// Ej.: "Ingredientes: harina de trigo, azúcar… Contiene: trigo, leche. Por 100 g: 480 kcal, grasas 22 g,
// azúcares 30 g, proteínas 6 g, sodio 400 mg. Nutri-Score D, NOVA 4."
export function suggestedDescription(info: ProductInfo, max = DESCRIPTION_MAX): string | undefined {
  const tail: string[] = [];
  if (info.allergens?.length) tail.push(`Contiene: ${info.allergens.join(', ')}.`);

  const n = info.nutrition;
  if (n) {
    const per = /\d\s*(ml|l|litros?)\b/i.test(info.quantity ?? '') ? '100 ml' : '100 g';
    const items = [
      n.kcal !== undefined && `${Math.round(n.kcal)} kcal`,
      n.fat !== undefined && `grasas ${num(n.fat)} g`,
      n.sugars !== undefined && `azúcares ${num(n.sugars)} g`,
      n.proteins !== undefined && `proteínas ${num(n.proteins)} g`,
      n.sodiumMg !== undefined && `sodio ${Math.round(n.sodiumMg)} mg`,
    ].filter(Boolean);
    if (items.length) tail.push(`Por ${per}: ${items.join(', ')}.`);
  }

  const scores = [info.nutriScore && `Nutri-Score ${info.nutriScore}`, info.nova && `NOVA ${info.nova}`].filter(Boolean);
  if (scores.length) tail.push(`${scores.join(', ')}.`);

  // Lo fijo no cabe ni solo: se quitan piezas desde el final
  while (tail.length && tail.join(' ').length > max) tail.pop();
  const rest = tail.join(' ');

  const ing = info.ingredients?.trim().replace(/\.+$/, '');
  // Espacio para "Ingredientes: … " antes de lo demás; con menos de 20 letras no vale la pena
  const room = max - 'Ingredientes: .'.length - (rest ? rest.length + 1 : 0);
  if (!ing || room < 20) return rest || undefined;
  return [`Ingredientes: ${clip(ing, room)}`, rest].filter(Boolean).join(' ');
}

// Corta en la última palabra completa y cierra con "…"; si cabe entero, termina en punto
function clip(text: string, room: number): string {
  if (text.length <= room) return `${text}.`;
  const head = text.slice(0, room);
  const at = head.search(/[,\s][^,\s]*$/);
  return `${(at > 0 ? head.slice(0, at) : head).replace(/[\s,;:(]+$/, '')}…`;
}
