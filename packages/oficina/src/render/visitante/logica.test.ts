import { describe, expect, it } from 'vitest';
import type { RolClip } from '../modelos/clips';
import {
  accionesDeVisitantes,
  elegirClipVisitante,
  PARAMETROS_VISITANTE as P,
  rumboObjetivo,
  siguienteGesto,
} from './logica';
import type { VisitanteOficina } from './logica';

const con = (...roles: RolClip[]) => new Set<RolClip>(roles);
const visitante: VisitanteOficina = {
  id: 'elkis',
  nombre: 'Elkis',
  url: '/modelos-generados/demo.glb',
  alto: 1.7,
  x: 2,
  z: 3,
  rumbo: 1,
};

describe('rumboObjetivo', () => {
  it('mira al avatar cuando está dentro del radio', () => {
    const rumbo = rumboObjetivo(visitante, { x: 2 + P.radioMirada - 0.1, z: 3 });
    expect(rumbo).toBeCloseTo(Math.PI / 2); // el avatar está hacia +x
    expect(rumboObjetivo(visitante, { x: 2, z: 3 - 1 })).toBeCloseTo(Math.PI);
  });

  it('con el avatar fuera del radio, o sin avatar, vuelve a su rumbo', () => {
    expect(rumboObjetivo(visitante, { x: 2 + P.radioMirada + 0.1, z: 3 })).toBe(visitante.rumbo);
    expect(rumboObjetivo(visitante, null)).toBe(visitante.rumbo);
  });

  it('no gira de golpe si el avatar está justo encima', () => {
    expect(rumboObjetivo(visitante, { x: 2, z: 3 })).toBe(visitante.rumbo);
  });
});

describe('elegirClipVisitante', () => {
  const completo = con('reposo', 'saludar', 'celebrar');
  it('sin gesto, reposo en bucle', () => {
    expect(elegirClipVisitante(null, completo)).toEqual({ rol: 'reposo', unaVez: false });
  });
  it('un gesto se reproduce una vez', () => {
    expect(elegirClipVisitante('saludar', completo)).toEqual({ rol: 'saludar', unaVez: true });
    expect(elegirClipVisitante('celebrar', completo)).toEqual({ rol: 'celebrar', unaVez: true });
  });
  it('si el modelo no trae el gesto, se queda en reposo; sin reposo, nada', () => {
    expect(elegirClipVisitante('celebrar', con('reposo', 'saludar'))).toEqual({
      rol: 'reposo',
      unaVez: false,
    });
    expect(elegirClipVisitante('saludar', con())).toBeNull();
  });
});

describe('siguienteGesto', () => {
  it('empieza saludando y alterna con celebrar', () => {
    expect(siguienteGesto(null)).toBe('saludar');
    expect(siguienteGesto('saludar')).toBe('celebrar');
    expect(siguienteGesto('celebrar')).toBe('saludar');
  });
});

describe('accionesDeVisitantes', () => {
  it('ofrece E junto a cada visitante y lanza su gesto al ejecutarla', () => {
    const lanzados: string[] = [];
    const [accion] = accionesDeVisitantes([visitante], (id) => lanzados.push(id));
    expect(accion).toMatchObject({
      id: 'visitante:elkis',
      tipo: 'hablar',
      nombre: 'Elkis',
      agenteId: 'elkis',
      x: 2,
      z: 3,
      radio: P.radioAccion,
    });
    accion!.alEjecutar();
    expect(lanzados).toEqual(['elkis']);
  });
  it('sin visitantes, ninguna acción', () => {
    expect(accionesDeVisitantes([], () => {})).toEqual([]);
  });
});
