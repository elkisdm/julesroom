import { describe, expect, it } from 'vitest';
import type { Almacen } from '@oficina/motor';
import type { VistaPersonaje } from './cliente';
import {
  CLAVE_ELEGIDO,
  guardarElegido,
  leerElegido,
  personajeDeCatalogoGuardable,
  personajeDeVista,
  personajeEfectivo,
  reconciliarElegido,
} from './elegido';
import type { DatosPersonaje } from '../personajes';

const CATALOGO: readonly DatosPersonaje[] = [
  { id: 'demo', nombre: 'Demo', archivo: 'demo.glb', clipsExtra: 'demo-extras.glb', alto: 1.7 },
  {
    id: 'demo-2',
    nombre: 'Demo 2',
    archivo: 'demo-2.glb',
    clipsExtra: 'demo-2-extras.glb',
    alto: 1.6,
  },
];

const ID = 'a1b2c3d4e5f60718293a4b5c';
const BASE = `/api/tripo/personajes/${ID}`;
const memoria = (): Almacen & { datos: Map<string, string> } => {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
  };
};
const listo = (parcial: Partial<VistaPersonaje> = {}): VistaPersonaje => ({
  id: ID,
  nombre: 'Lía',
  estado: 'listo',
  etapa: 'animaciones',
  avance: 100,
  personaje: { url: `${BASE}/modelo.glb`, clipsExtra: `${BASE}/extras.glb`, alto: 1.7 },
  ...parcial,
});

describe('personajeDeVista', () => {
  it('arma el personaje elegido desde uno listo del servidor', () => {
    expect(personajeDeVista(listo())).toEqual({
      origen: 'generado',
      id: ID,
      nombre: 'Lía',
      url: `${BASE}/modelo.glb`,
      clipsExtra: `${BASE}/extras.glb`,
      alto: 1.7,
    });
  });

  it('sin nombre usa uno por defecto y sin clips extra no los inventa', () => {
    const p = personajeDeVista(
      listo({ nombre: undefined, personaje: { url: `${BASE}/modelo.glb`, alto: 1.7 } }),
    );
    expect(p?.nombre).toBe('Mi personaje');
    expect(p).not.toHaveProperty('clipsExtra');
  });

  it('uno que todavía no está listo no se puede elegir', () => {
    expect(personajeDeVista(listo({ estado: 'animando', personaje: undefined }))).toBeNull();
  });
});

describe('persistencia del personaje elegido', () => {
  it('guarda y vuelve a leer uno generado', () => {
    const a = memoria();
    const p = personajeDeVista(listo())!;
    guardarElegido(a, p);
    expect(leerElegido(a)).toEqual(p);
  });

  it('uno del catálogo se reconstruye desde el catálogo, no desde lo guardado', () => {
    const a = memoria();
    a.setItem(
      CLAVE_ELEGIDO,
      JSON.stringify({
        origen: 'catalogo',
        id: 'demo',
        url: 'https://otro.example/x.glb',
        alto: 9,
      }),
    );
    expect(leerElegido(a, CATALOGO)).toMatchObject({
      origen: 'catalogo',
      id: 'demo',
      url: '/modelos-generados/demo.glb',
      alto: 1.7,
    });
  });

  it('guardar null quita la elección (vuelve al avatar de bloques)', () => {
    const a = memoria();
    guardarElegido(a, personajeDeVista(listo())!);
    guardarElegido(a, null);
    expect(leerElegido(a)).toBeNull();
    expect(a.datos.has(CLAVE_ELEGIDO)).toBe(false);
  });

  it('descarta lo corrupto o lo que apunta a otro lugar', () => {
    const casos = [
      '{no es json',
      'null',
      '{"origen":"generado","id":"../x","nombre":"x","url":"/a.glb","alto":1.7}',
      JSON.stringify({
        origen: 'generado',
        id: ID,
        nombre: 'Lía',
        url: 'https://otro.example/m.glb',
        alto: 1.7,
      }),
      JSON.stringify({
        origen: 'generado',
        id: ID,
        nombre: 'Lía',
        url: `${BASE}/modelo.glb`,
        alto: 99,
      }),
      JSON.stringify({ origen: 'catalogo', id: 'no-existe' }),
    ];
    for (const crudo of casos) {
      const a = memoria();
      a.setItem(CLAVE_ELEGIDO, crudo);
      expect(leerElegido(a)).toBeNull();
      expect(a.datos.has(CLAVE_ELEGIDO)).toBe(false);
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
    expect(() => guardarElegido(lleno, personajeDeVista(listo())!)).not.toThrow();
  });
});

describe('reconciliarElegido con lo que sabe el servidor', () => {
  const guardado = personajeDeVista(listo())!;

  it('uno del catálogo no depende del servidor', () => {
    const c = personajeDeCatalogoGuardable('demo-2', CATALOGO)!;
    expect(reconciliarElegido(c, null)).toEqual({ tipo: 'conservar' });
  });

  it('un generado que el servidor ya no tiene (404) se quita', () => {
    expect(reconciliarElegido(guardado, null)).toEqual({ tipo: 'quitar' });
  });

  it('un generado que ya no está listo se quita', () => {
    expect(
      reconciliarElegido(guardado, listo({ estado: 'fallido', personaje: undefined })),
    ).toEqual({
      tipo: 'quitar',
    });
  });

  it('un generado vigente se actualiza con lo que dice el servidor (nombre, altura)', () => {
    const r = reconciliarElegido(
      guardado,
      listo({ nombre: 'Lía Pérez', personaje: { url: `${BASE}/modelo.glb`, alto: 1.65 } }),
    );
    expect(r).toMatchObject({ tipo: 'actualizar', personaje: { nombre: 'Lía Pérez', alto: 1.65 } });
  });
});

describe('personajeEfectivo', () => {
  const guardado = personajeDeVista(listo())!;

  it('sin parámetro manda lo guardado', () => {
    expect(personajeEfectivo('', guardado)?.id).toBe(ID);
  });

  it('?personaje=<id> gana sobre lo guardado', () => {
    expect(personajeEfectivo('?personaje=demo-2', guardado, CATALOGO)?.id).toBe('demo-2');
  });

  it('un id desconocido en la URL no tapa lo guardado', () => {
    expect(personajeEfectivo('?personaje=otro', guardado)?.id).toBe(ID);
  });

  it('sin nada, avatar de bloques', () => {
    expect(personajeEfectivo('', null)).toBeUndefined();
  });

  it('devuelve el personaje sin el campo de origen', () => {
    expect(personajeEfectivo('', guardado)).not.toHaveProperty('origen');
  });
});
