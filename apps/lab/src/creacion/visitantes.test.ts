import { describe, expect, it } from 'vitest';
import { puestoDelVisitante, visitanteDeBusqueda } from './visitantes';
import type { DatosVisitante } from './visitantes';

const CATALOGO: readonly DatosVisitante[] = [
  { id: 'demo', nombre: 'Demo', archivo: 'demo.glb', alto: 1.7 },
];

describe('visitanteDeBusqueda', () => {
  it('sin parámetro no hay visitante', () => {
    expect(visitanteDeBusqueda('', CATALOGO)).toBeUndefined();
    expect(visitanteDeBusqueda('?mascota=husky', CATALOGO)).toBeUndefined();
  });

  it('resuelve un visitante con su modelo y su altura', () => {
    expect(visitanteDeBusqueda('?visitante=demo', CATALOGO)).toEqual({
      id: 'demo',
      nombre: 'Demo',
      url: '/modelos-generados/demo.glb',
      alto: 1.7,
    });
  });

  it('un id desconocido no da visitante', () => {
    expect(visitanteDeBusqueda('?visitante=otro', CATALOGO)).toBeUndefined();
    expect(visitanteDeBusqueda('?visitante=demo')).toBeUndefined();
  });
});

describe('puestoDelVisitante', () => {
  const entrada = { x: 10, z: 20 };
  const distancia = (p: { x: number; z: number }) => Math.hypot(p.x - entrada.x, p.z - entrada.z);

  it('queda cerca de la entrada, mirando hacia ella', () => {
    const p = puestoDelVisitante(entrada, () => true)!;
    expect(distancia(p)).toBeGreaterThan(4.5);
    expect(distancia(p)).toBeLessThan(8);
    const haciaEntrada = Math.atan2(entrada.x - p.x, entrada.z - p.z);
    expect(p.rumbo).toBeCloseTo(haciaEntrada);
  });

  it('salta los puntos ocupados y elige otro libre', () => {
    const primero = puestoDelVisitante(entrada, () => true)!;
    const otro = puestoDelVisitante(
      entrada,
      (x, z) => Math.hypot(x - primero.x, z - primero.z) > 0.5,
    )!;
    expect(Math.hypot(otro.x - primero.x, otro.z - primero.z)).toBeGreaterThan(0.5);
    expect(distancia(otro)).toBeLessThan(8);
  });

  it('empieza a 5 m de la entrada para quedar fuera del alcance de Jules', () => {
    const p = puestoDelVisitante(entrada, () => true)!;
    expect(distancia(p)).toBeCloseTo(5);
  });

  it('sin ningún punto libre devuelve undefined: la sala no se rompe', () => {
    expect(puestoDelVisitante(entrada, () => false)).toBeUndefined();
  });
});
