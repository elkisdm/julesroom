import { describe, expect, it } from 'vitest';
import { PERSONAJES, personajeDeBusqueda, sinVisitanteDuplicado } from './personajes';
import type { DatosPersonaje } from './personajes';
import { visitanteDeBusqueda } from './visitantes';
import type { DatosVisitante } from './visitantes';

const CATALOGO: readonly DatosPersonaje[] = [
  { id: 'demo', nombre: 'Demo', archivo: 'demo.glb', clipsExtra: 'demo-extras.glb', alto: 1.7 },
];
const VISITANTES_DEMO: readonly DatosVisitante[] = [
  { id: 'demo', nombre: 'Demo', archivo: 'demo.glb', alto: 1.7 },
];

describe('personajeDeBusqueda', () => {
  it('sin parámetro no hay personaje propio con modelo', () => {
    expect(personajeDeBusqueda('', CATALOGO)).toBeUndefined();
    expect(personajeDeBusqueda('?mascota=husky', CATALOGO)).toBeUndefined();
  });

  it('resuelve un personaje con su modelo, el archivo de clips extra y su altura', () => {
    expect(personajeDeBusqueda('?personaje=demo', CATALOGO)).toEqual({
      id: 'demo',
      nombre: 'Demo',
      url: '/modelos-generados/demo.glb',
      clipsExtra: '/modelos-generados/demo-extras.glb',
      alto: 1.7,
    });
  });

  it('convive con los demás parámetros', () => {
    expect(personajeDeBusqueda('?mascota=husky&personaje=demo&sala=x', CATALOGO)?.id).toBe('demo');
  });

  it('un id desconocido no da personaje', () => {
    expect(personajeDeBusqueda('?personaje=otro', CATALOGO)).toBeUndefined();
    expect(personajeDeBusqueda('?personaje=demo')).toBeUndefined();
  });

  it('los datos son únicos y completos', () => {
    expect(new Set(PERSONAJES.map((p) => p.id)).size).toBe(PERSONAJES.length);
    for (const p of PERSONAJES) {
      expect(p.nombre).not.toBe('');
      expect(p.archivo).toMatch(/\.glb$/);
      expect(p.clipsExtra).toMatch(/\.glb$/);
      expect(p.alto).toBeGreaterThan(1);
    }
  });
});

describe('sinVisitanteDuplicado', () => {
  const personaje = personajeDeBusqueda('?personaje=demo', CATALOGO);
  const visitante = visitanteDeBusqueda('?visitante=demo', VISITANTES_DEMO);

  it('si el visitante es el mismo modelo que el personaje propio, se omite: no hay dos iguales', () => {
    expect(visitante).toBeDefined();
    expect(sinVisitanteDuplicado(visitante, personaje)).toBeUndefined();
  });

  it('sin personaje propio con modelo, el visitante se queda', () => {
    expect(sinVisitanteDuplicado(visitante, undefined)).toBe(visitante);
  });

  it('sin visitante no hay nada que omitir', () => {
    expect(sinVisitanteDuplicado(undefined, personaje)).toBeUndefined();
  });
});
