import { useCallback, useEffect, useRef, useState } from 'react';
import { autofillProduct, type AutofillResult } from '../application/lookupProduct';
import { isInternalEan13 } from '../domain/ean13';

export type AutofillStatus = 'inactivo' | 'buscando' | 'encontrado' | 'no-encontrado' | 'error';

// Solo dígitos: el lector o la persona pueden dejar espacios o guiones
export const cleanBarcode = (raw: string) => raw.replace(/[\s-]/g, '');
// Se puede buscar a mano desde 8 caracteres
export const canSearchBarcode = (raw: string) => cleanBarcode(raw).length >= 8;
// Largo de un código comercial (EAN-8, UPC-A, EAN-13, GTIN-14). Los internos de la tienda (prefijo 2) no están
// en ninguna base pública, así que no se buscan solos
export const isSearchableBarcode = (raw: string) => {
  const c = cleanBarcode(raw);
  return /^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(c) && !isInternalEan13(c);
};

// Busca los datos de un producto por su código con el mismo caso de uso que la app móvil.
// Cancela la búsqueda anterior al empezar otra y guarda las respuestas mientras el formulario está abierto.
export function useProductAutofill() {
  const [status, setStatus] = useState<AutofillStatus>('inactivo');
  // Código de la última búsqueda (en curso o terminada)
  const [code, setCode] = useState('');
  const cache = useRef(new Map<string, AutofillResult>());
  const ctrl = useRef<AbortController>();

  const cancel = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = undefined;
    setStatus('inactivo');
    setCode('');
  }, []);

  const reset = useCallback(() => {
    cancel();
    cache.current.clear();
  }, [cancel]);

  useEffect(() => () => ctrl.current?.abort(), []);

  // Devuelve `undefined` si otra búsqueda o un cambio de código la dejó sin efecto
  const search = useCallback(async (raw: string): Promise<AutofillResult | undefined> => {
    const c = cleanBarcode(raw);
    ctrl.current?.abort();
    setCode(c);
    const hit = cache.current.get(c);
    if (hit) {
      ctrl.current = undefined;
      setStatus(hit.status === 'listo' ? 'encontrado' : 'no-encontrado');
      return hit;
    }
    const mine = new AbortController();
    ctrl.current = mine;
    setStatus('buscando');
    const r = await autofillProduct(c, undefined, mine.signal);
    if (mine.signal.aborted || ctrl.current !== mine) return undefined;
    ctrl.current = undefined;
    // Los errores no se guardan: «Reintentar» vuelve a preguntar
    if (r.status === 'listo' || r.status === 'no-encontrado') cache.current.set(c, r);
    setStatus(r.status === 'listo' ? 'encontrado' : r.status === 'no-encontrado' ? 'no-encontrado' : 'error');
    return r;
  }, []);

  return { status, code, search, cancel, reset };
}
