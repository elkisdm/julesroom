import { describe, expect, it } from 'vitest';
import type { Almacen } from '@oficina/motor';
import { CLAVE_PENDIENTE, borrarPendiente, guardarPendiente, leerPendiente } from './pendiente';

const ID = 'a1b2c3d4e5f60718293a4b5c';

function almacen(): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
  };
}

describe('generación pendiente', () => {
  it('guarda y lee el id, el texto y el tamaño', () => {
    const a = almacen();
    guardarPendiente(a, { id: ID, texto: 'una lámpara', tamano: 'grande' });
    expect(leerPendiente(a)).toEqual({ id: ID, texto: 'una lámpara', tamano: 'grande' });
  });

  it('sin nada guardado devuelve null', () => {
    expect(leerPendiente(almacen())).toBeNull();
  });

  it('borrar la deja vacía', () => {
    const a = almacen();
    guardarPendiente(a, { id: ID, texto: 'x', tamano: 'chico' });
    borrarPendiente(a);
    expect(leerPendiente(a)).toBeNull();
  });

  it.each([
    ['JSON roto', '{no'],
    ['id inválido', JSON.stringify({ id: '../x', texto: 'a', tamano: 'chico' })],
    ['tamaño desconocido', JSON.stringify({ id: ID, texto: 'a', tamano: 'enorme' })],
    ['sin texto', JSON.stringify({ id: ID, tamano: 'chico' })],
  ])('un registro corrupto (%s) se descarta y se limpia', (_n, crudo) => {
    const a = almacen();
    a.setItem(CLAVE_PENDIENTE, crudo);
    expect(leerPendiente(a)).toBeNull();
    expect(a.datos.has(CLAVE_PENDIENTE)).toBe(false);
  });

  it('un almacén que falla al escribir no rompe', () => {
    const a: Almacen = {
      getItem: () => null,
      setItem: () => {
        throw new Error('cuota');
      },
      removeItem: () => undefined,
    };
    expect(() => guardarPendiente(a, { id: ID, texto: 'x', tamano: 'chico' })).not.toThrow();
  });
});
