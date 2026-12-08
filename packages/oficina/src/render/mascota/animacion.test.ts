import { describe, expect, it } from 'vitest';
import type { RolClip } from '../modelos/clips';
import type { ZancadaMedida } from '../modelos/zancada';
import {
  elegirAnimacion,
  PARAMETROS_ANIMACION as P,
  respiracion,
  velocidadesMaximas,
} from './animacion';
import type { MedidasMascota } from './animacion';

const con = (...roles: RolClip[]) => new Set<RolClip>(roles);
const completo = con('reposo', 'caminar', 'correr');
const medida = (velocidadNatural: number | null, tiempoPose = 0): ZancadaMedida => ({
  velocidadNatural,
  tiempoPose,
  pies: 2,
  deslizamiento: 0.3,
  fraccionAnimada: 1,
});
/** Camina a 0,2 m/s a ritmo normal y corre a 0,6. */
const medidas: MedidasMascota = { caminar: medida(0.2, 0.7), correr: medida(0.6) };
const BASE = { velMax: 2.3, velCorrer: 4.8 };

describe('elegirAnimacion', () => {
  it('usa el reposo cuando está quieta', () => {
    expect(elegirAnimacion('quieto', 0, completo, medidas)).toEqual({
      rol: 'reposo',
      congelada: false,
      escalaTiempo: 1,
      tiempoPose: 0,
    });
  });

  it('sin reposo se queda en la pose apoyada medida del paso, no en su primer cuadro', () => {
    expect(elegirAnimacion('quieto', 0, con('caminar'), medidas)).toEqual({
      rol: 'caminar',
      congelada: true,
      escalaTiempo: 0,
      tiempoPose: 0.7,
    });
  });

  it('la escala de tiempo es rapidez real / rapidez natural medida', () => {
    expect(elegirAnimacion('camina', 0.2, completo, medidas)?.escalaTiempo).toBeCloseTo(1);
    expect(elegirAnimacion('camina', 0.4, completo, medidas)?.escalaTiempo).toBeCloseTo(2);
    expect(elegirAnimacion('camina', 0.3, completo, medidas)?.escalaTiempo).toBeCloseTo(1.5);
    // Otro modelo con otro paso: la misma rapidez da otra escala.
    const largo: MedidasMascota = { caminar: medida(0.6) };
    expect(elegirAnimacion('camina', 0.3, completo, largo)?.escalaTiempo).toBeCloseTo(0.5);
  });

  it('la escala se acota por arriba y por abajo', () => {
    expect(elegirAnimacion('camina', 50, completo, medidas)?.escalaTiempo).toBe(P.escalaMax);
    expect(elegirAnimacion('camina', 0.001, completo, medidas)?.escalaTiempo).toBe(P.escalaMin);
  });

  it('corre con el clip de correr medido, o acelera el de caminar si no lo trae', () => {
    expect(elegirAnimacion('corre', 0.9, completo, medidas)).toMatchObject({
      rol: 'correr',
      congelada: false,
    });
    expect(elegirAnimacion('corre', 0.9, completo, medidas)?.escalaTiempo).toBeCloseTo(1.5);
    const sinCorrer = elegirAnimacion('corre', 0.6, con('caminar'), medidas);
    expect(sinCorrer).toMatchObject({ rol: 'caminar', congelada: false });
    expect(sinCorrer?.escalaTiempo).toBeCloseTo(3);
  });

  it('sin medida del clip (no mueve pies) lo deja a su ritmo, sin dividir por cero', () => {
    expect(elegirAnimacion('camina', 1, completo, { caminar: medida(null) })?.escalaTiempo).toBe(1);
    expect(elegirAnimacion('camina', 1, completo, {})?.escalaTiempo).toBe(1);
    expect(elegirAnimacion('camina', 1, completo, { caminar: medida(0) })?.escalaTiempo).toBe(1);
  });

  it('no inventa clips: sin ninguno devuelve null; sin caminar en movimiento usa el reposo', () => {
    expect(elegirAnimacion('camina', 1, con(), medidas)).toBeNull();
    expect(elegirAnimacion('quieto', 0, con('correr'), medidas)).toBeNull();
    expect(elegirAnimacion('camina', 1, con('reposo'), medidas)).toMatchObject({
      rol: 'reposo',
      escalaTiempo: 1,
    });
  });
});

describe('velocidadesMaximas', () => {
  it('limita la rapidez a lo que el paso del clip permite sin patinar', () => {
    const v = velocidadesMaximas(completo, medidas, BASE);
    expect(v.velMax).toBeCloseTo(0.2 * P.escalaMax);
    expect(v.velCorrer).toBeCloseTo(0.6 * P.escalaMax);
    // A esas rapideces la escala llega justo al tope: ni un metro por segundo más.
    expect(elegirAnimacion('camina', v.velMax, completo, medidas)?.escalaTiempo).toBeCloseTo(
      P.escalaMax,
    );
    expect(elegirAnimacion('corre', v.velCorrer, completo, medidas)?.escalaTiempo).toBeCloseTo(
      P.escalaMax,
    );
  });

  it('no sube lo que el avatar ya limita, y sin medidas deja la base', () => {
    const rapido: MedidasMascota = { caminar: medida(5), correr: medida(10) };
    expect(velocidadesMaximas(completo, rapido, BASE)).toEqual(BASE);
    expect(velocidadesMaximas(completo, {}, BASE)).toEqual(BASE);
    expect(velocidadesMaximas(completo, { caminar: medida(null) }, BASE)).toEqual(BASE);
  });

  it('sin clip de correr, correr usa el paso de caminar', () => {
    const v = velocidadesMaximas(con('caminar'), { caminar: medida(0.3) }, BASE);
    expect(v.velMax).toBeCloseTo(0.3 * P.escalaMax);
    expect(v.velCorrer).toBeCloseTo(v.velMax);
  });

  it('correr nunca queda por debajo de caminar', () => {
    const v = velocidadesMaximas(completo, { caminar: medida(0.5), correr: medida(0.1) }, BASE);
    expect(v.velCorrer).toBeGreaterThanOrEqual(v.velMax);
  });
});

describe('respiracion', () => {
  it('oscila sutilmente en torno a 1 y conserva el volumen', () => {
    for (let t = 0; t < 6; t += 0.1) {
      const r = respiracion(t);
      expect(Math.abs(r.y - 1)).toBeLessThanOrEqual(P.respiracion.amplitud + 1e-9);
      expect(r.xz).toBeCloseTo(1 / Math.sqrt(r.y), 9);
    }
    expect(respiracion(0).y).toBeCloseTo(1);
    const periodo = 1 / P.respiracion.frecuencia;
    expect(respiracion(periodo / 4).y).toBeCloseTo(1 + P.respiracion.amplitud);
  });
});
