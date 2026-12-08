import type { Almacen } from '@oficina/motor';

/** `localStorage` (como la sala); si no responde, un almacén en memoria. */
export function almacenLocal(): Almacen {
  try {
    const ls = window.localStorage;
    ls.getItem('jules-room/prueba');
    return ls;
  } catch {
    const m = new Map<string, string>();
    return {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    };
  }
}
