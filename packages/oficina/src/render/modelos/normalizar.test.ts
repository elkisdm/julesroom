import { BoxGeometry, Box3, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { normalizar } from './normalizar';

function cubo(x: number, y: number, z: number, px = 5, py = 7, pz = -3) {
  const m = new Mesh(new BoxGeometry(x, y, z), new MeshBasicMaterial());
  m.position.set(px, py, pz);
  return m;
}

function caja(raiz: ReturnType<typeof normalizar>['raiz']) {
  raiz.updateMatrixWorld(true);
  return new Box3().setFromObject(raiz);
}

describe('normalizar', () => {
  it('deja la base en y=0, centrado y con la altura pedida', () => {
    const { raiz, medida } = normalizar(cubo(2, 4, 2), { alto: 1, giroBase: 0 });
    const c = caja(raiz);
    expect(c.min.y).toBeCloseTo(0);
    expect(c.max.y).toBeCloseTo(1);
    expect((c.min.x + c.max.x) / 2).toBeCloseTo(0);
    expect((c.min.z + c.max.z) / 2).toBeCloseTo(0);
    expect(medida.alto).toBeCloseTo(1);
    expect(medida.ancho).toBeCloseTo(0.5);
  });

  it('el grupo devuelto queda en escala 1 y posición 0', () => {
    const { raiz } = normalizar(cubo(2, 4, 2), { alto: 1 });
    expect(raiz.scale.toArray()).toEqual([1, 1, 1]);
    expect(raiz.position.toArray()).toEqual([0, 0, 0]);
  });

  it('ladoMaximo escala hasta que el lado mayor mida eso', () => {
    const { medida } = normalizar(cubo(8, 2, 4), { ladoMaximo: 2, giroBase: 0 });
    expect(medida.ancho).toBeCloseTo(2);
    expect(medida.alto).toBeCloseTo(0.5);
  });

  it('sin alto ni ladoMaximo conserva la escala', () => {
    const { medida } = normalizar(cubo(2, 4, 2), { giroBase: 0 });
    expect(medida.alto).toBeCloseTo(4);
  });

  it('el giro base por defecto lleva +X a +Z: ancho y fondo se intercambian', () => {
    const { raiz, medida } = normalizar(cubo(4, 1, 1));
    expect(medida.ancho).toBeCloseTo(1);
    expect(medida.fondo).toBeCloseTo(4);
    const c = caja(raiz);
    expect(c.max.z - c.min.z).toBeCloseTo(4);
  });

  it('rechaza un modelo sin volumen', () => {
    expect(() => normalizar(new Mesh(new BoxGeometry(0, 0, 0)))).toThrow(/sin volumen/);
  });
});
