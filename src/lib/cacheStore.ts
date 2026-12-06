// Datos para trabajar sin conexión (productos, ventas, cola por subir, sesión) en Cache Storage, igual que el
// app shell: cada clave se guarda como una respuesta JSON en una dirección propia (/__datos/<clave>) que nunca
// se pide a la red. Cache Storage es asíncrono; para que el resto de la caja siga leyendo al momento, al arrancar
// se carga todo en memoria (cargarDatos) y cada escritura actualiza la memoria y luego la caché.

const CACHE = 'abarre-datos-v1';
const urlDe = (key: string) => `/__datos/${encodeURIComponent(key)}`;

const memoria = new Map<string, string>();
const pendientes = new Map<string, Promise<void>>();

// Sin contexto seguro (http fuera de localhost) no hay Cache Storage ni service worker: se usa localStorage
const hayCache = () => typeof caches !== 'undefined' && window.isSecureContext;

export async function cargarDatos(keys: string[]): Promise<void> {
  if (!hayCache()) {
    for (const k of keys) {
      const v = localStorage.getItem(k);
      if (v !== null) memoria.set(k, v);
    }
    return;
  }
  try {
    const cache = await caches.open(CACHE);
    await Promise.all(
      keys.map(async (k) => {
        const res = await cache.match(urlDe(k));
        if (res) {
          memoria.set(k, await res.text());
          localStorage.removeItem(k);
          return;
        }
        // Versión anterior: lo que estaba en localStorage (incluida la cola sin subir) se pasa a la caché
        const viejo = localStorage.getItem(k);
        if (viejo === null) return;
        memoria.set(k, viejo);
        await cache.put(urlDe(k), respuesta(viejo));
        localStorage.removeItem(k);
      }),
    );
  } catch {
    // caché bloqueada o sin espacio: se arranca con lo que haya
  }
}

export function leerDato(key: string): string | null {
  return memoria.get(key) ?? null;
}

export function guardarDato(key: string, raw: string | null) {
  if (raw === null) memoria.delete(key);
  else memoria.set(key, raw);

  if (!hayCache()) {
    try {
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
    } catch {
      // sin espacio o almacenamiento bloqueado
    }
    return;
  }
  // Por clave, en orden: una escritura vieja nunca termina después de una nueva
  const antes = pendientes.get(key) ?? Promise.resolve();
  const p = antes
    .then(async () => {
      const cache = await caches.open(CACHE);
      if (raw === null) await cache.delete(urlDe(key));
      else await cache.put(urlDe(key), respuesta(raw));
    })
    .catch(() => {
      // sin espacio o caché bloqueada
    });
  pendientes.set(key, p);
}

const respuesta = (raw: string) => new Response(raw, { headers: { 'Content-Type': 'application/json' } });
