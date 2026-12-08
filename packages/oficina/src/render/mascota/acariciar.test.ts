import { describe, expect, it } from 'vitest';
import { accionCercana } from '../../escenarios/acciones';
import type { Accion } from '../../escenarios/tipos';
import { crearControlMascota, PARAMETROS_ACARICIA as P } from './acariciar';

describe('acción de acariciar a la mascota', () => {
  it('nace sin alcance: no se ofrece hasta que la mascota esté colocada', () => {
    const c = crearControlMascota('Husky');
    expect(c.accion.radio).toBeLessThan(0);
    expect(accionCercana([c.accion], 0, 0, 0, 0)).toBeNull();
    expect(c.accion.tipo).toBe('acariciar');
    expect(c.accion.nombre).toBe('Husky');
  });

  it('cada E suma una caricia', () => {
    const c = crearControlMascota('Bug');
    expect(c.caricias).toBe(0);
    c.accion.alEjecutar();
    c.accion.alEjecutar();
    expect(c.caricias).toBe(2);
  });

  it('con la mascota a mano (radio dado) se ofrece, pero cede ante un asiento cercano', () => {
    const c = crearControlMascota('Pato');
    Object.assign(c.accion, { x: 0, z: 1, y: 0, radio: P.radio });
    expect(accionCercana([c.accion], 0, 0, 0, 0)).toBe(c.accion);
    const silla: Accion = {
      id: 'silla',
      tipo: 'sentarse',
      nombre: 'Silla',
      x: 0,
      z: 1.2,
      radio: 1.3,
      asiento: { x: 0, z: 1.2, y: 0.45, yaw: 0, aproximacion: { x: 0, y: 0, z: 2 } },
    };
    expect(accionCercana([c.accion, silla], 0, 0, 0, 0)).toBe(silla);
  });

  it('sin acción propia competidora, el alcance es el de los parámetros', () => {
    expect(P.radio).toBeGreaterThan(1.2);
    expect(P.penalizacion).toBeGreaterThan(P.radio);
  });
});
