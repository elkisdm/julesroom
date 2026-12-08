import { describe, expect, it } from 'vitest';
import {
  corazon,
  crearCorazones,
  hayCorazones,
  PARAMETROS_CORAZONES as C,
  soltarCorazones,
} from './corazones';
import type { PuntoCorazon } from './corazones';

const punto = (): PuntoCorazon => ({ x: 0, y: 0, escala: 0 });

describe('corazones flotando', () => {
  it('sin caricia no hay ninguno', () => {
    const e = crearCorazones();
    expect(hayCorazones(e, 100, C.maximo)).toBe(false);
    expect(corazon(e, 0, 100, punto())).toBe(false);
  });

  it('tras la caricia suben escalonados, uno tras otro, y duran un par de segundos', () => {
    const e = crearCorazones();
    soltarCorazones(e, 10);
    expect(corazon(e, 0, 10.2, punto())).toBe(true);
    expect(corazon(e, 5, 10.2, punto())).toBe(false);
    expect(corazon(e, 5, 10 + 5 * C.escalonado + 0.3, punto())).toBe(true);
    expect(hayCorazones(e, 10.5, C.maximo)).toBe(true);
    const fin = 10 + C.vida + (C.maximo - 1) * C.escalonado;
    expect(hayCorazones(e, fin + 0.01, C.maximo)).toBe(false);
    expect(fin - 10).toBeGreaterThan(1.5);
    expect(fin - 10).toBeLessThan(3);
  });

  it('nacen y mueren con tamaño 0, suben y se mecen', () => {
    const e = crearCorazones();
    soltarCorazones(e, 0);
    const p = punto();
    corazon(e, 0, 1e-6, p);
    expect(p.escala).toBeLessThan(0.01);
    corazon(e, 0, C.vida - 1e-6, p);
    expect(p.escala).toBeLessThan(0.01);
    const ys: number[] = [];
    for (let t = 0.05; t < C.vida; t += 0.05) {
      corazon(e, 0, t, p);
      ys.push(p.y);
    }
    expect(ys.every((y, i) => i === 0 || y >= ys[i - 1]!)).toBe(true);
    const medio = punto();
    corazon(e, 0, C.vida / 2, medio);
    expect(medio.escala).toBeGreaterThan(C.tamano * 0.8);
    const otro = punto();
    corazon(e, 1, C.escalonado + C.vida / 2, otro);
    expect(otro.x).not.toBeCloseTo(medio.x, 3);
  });

  it('una caricia nueva reinicia la ráfaga', () => {
    const e = crearCorazones();
    soltarCorazones(e, 0);
    soltarCorazones(e, 1);
    expect(corazon(e, 0, 1.1, punto())).toBe(true);
    expect(hayCorazones(e, C.vida + 0.5, C.maximo)).toBe(true);
  });

  it('con menos corazones (calidad baja) termina antes', () => {
    const e = crearCorazones();
    soltarCorazones(e, 0);
    const t = C.vida + 3 * C.escalonado + 0.05;
    expect(hayCorazones(e, t, 3)).toBe(false);
    expect(hayCorazones(e, t, C.maximo)).toBe(true);
  });
});
