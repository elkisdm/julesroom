import { describe, expect, it } from 'vitest';
import type { Almacen } from '@oficina/motor';
import { CLAVE_PENDIENTE, borrarPendiente, guardarPendiente, leerPendiente } from './pendiente';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const memoria = (): Almacen & { datos: Map<string, string> } => {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
  };
};

describe('personaje pendiente', () => {
  it('guarda y lee el id del proceso en curso', () => {
    const a = memoria();
    guardarPendiente(a, ID);
    expect(leerPendiente(a)).toBe(ID);
  });

  it('sin nada guardado no hay pendiente', () => {
    expect(leerPendiente(memoria())).toBeNull();
  });

  it('borrar lo deja vacío', () => {
    const a = memoria();
    guardarPendiente(a, ID);
    borrarPendiente(a);
    expect(leerPendiente(a)).toBeNull();
  });

  it('un valor corrupto o con un id ajeno se descarta y se limpia', () => {
    for (const crudo of ['{no es json', '{"id":"../etc"}', '{"id":7}', 'null']) {
      const a = memoria();
      a.setItem(CLAVE_PENDIENTE, crudo);
      expect(leerPendiente(a)).toBeNull();
      expect(a.datos.has(CLAVE_PENDIENTE)).toBe(false);
    }
  });

  it('si el almacén no deja escribir, no rompe', () => {
    const lleno: Almacen = {
      getItem: () => null,
      setItem: () => {
        throw new Error('cuota');
      },
      removeItem: () => undefined,
    };
    expect(() => guardarPendiente(lleno, ID)).not.toThrow();
  });
});
