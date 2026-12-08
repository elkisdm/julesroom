import { describe, expect, it } from 'vitest';
import type { RolClip } from '../modelos/clips';
import {
  alturaDelGrupo,
  caderaDelAsiento,
  elegirAnimacionPersonaje,
  PARAMETROS_PERSONAJE as P,
  planSentado,
} from './animacionModelo';
import type { EntradaAnimacion } from './animacionModelo';

const TODOS: ReadonlySet<RolClip> = new Set<RolClip>([
  'reposo',
  'caminar',
  'correr',
  'saltar',
  'caer',
  'sentar',
]);
const sin = (...roles: RolClip[]): ReadonlySet<RolClip> =>
  new Set([...TODOS].filter((r) => !roles.includes(r)));

const suelo = (rapidez: number): EntradaAnimacion => ({
  rapidez,
  enSuelo: true,
  vy: 0,
  sentado: false,
});
const aire = (vy: number, rapidez = 0): EntradaAnimacion => ({
  rapidez,
  enSuelo: false,
  vy,
  sentado: false,
});
const sentado: EntradaAnimacion = { rapidez: 0, enSuelo: true, vy: 0, sentado: true };

const plan = (
  e: EntradaAnimacion,
  disponibles = TODOS,
  anterior: RolClip | null = null,
  pasos?: Parameters<typeof elegirAnimacionPersonaje>[3],
) => elegirAnimacionPersonaje(e, disponibles, anterior, pasos);

describe('elegirAnimacionPersonaje: en el suelo', () => {
  it('quieto: reposo en bucle a ritmo normal', () => {
    expect(plan(suelo(0))).toMatchObject({
      rol: 'reposo',
      enBucle: true,
      escalaTiempo: 1,
      congelada: false,
      fundido: P.fundido.movimiento,
    });
    // Justo bajo el umbral sigue quieto.
    expect(plan(suelo(P.umbralQuieto - 0.01))?.rol).toBe('reposo');
  });

  it('camina: la zancada sigue la rapidez real, con tope', () => {
    const lento = plan(suelo(1));
    expect(lento).toMatchObject({ rol: 'caminar', enBucle: true });
    expect(lento?.escalaTiempo).toBeCloseTo(1 / P.caminar.velocidadPaso);
    // A la rapidez máxima de caminar (2,3 m/s) la zancada llega al tope y no se desboca.
    expect(plan(suelo(2.3))?.escalaTiempo).toBe(P.caminar.escalaMax);
  });

  it('camina más rápido cuanto más rápido avanza el avatar', () => {
    const a = plan(suelo(0.8))!.escalaTiempo;
    const b = plan(suelo(1.4))!.escalaTiempo;
    expect(b).toBeGreaterThan(a);
  });

  it('una rapidez muy baja no pone el ciclo por debajo del mínimo', () => {
    expect(plan(suelo(P.umbralQuieto + 0.001))?.escalaTiempo).toBe(P.caminar.escalaMin);
  });

  it('corre desde el umbral de correr, con su propia zancada y tope', () => {
    expect(plan(suelo(P.umbralCorrer + 0.1))?.rol).toBe('correr');
    const r = plan(suelo(4.8));
    expect(r).toMatchObject({ rol: 'correr', enBucle: true });
    expect(r?.escalaTiempo).toBe(P.correr.escalaMax);
  });

  it('el paso de caminar a correr tiene histéresis: no parpadea cerca del umbral', () => {
    const justoBajo = suelo(P.umbralCorrer - P.histeresisCorrer / 2);
    expect(plan(justoBajo, TODOS, 'caminar')?.rol).toBe('caminar');
    expect(plan(justoBajo, TODOS, 'correr')?.rol).toBe('correr');
    // Bien por debajo, aunque venga corriendo, vuelve a caminar.
    expect(plan(suelo(P.umbralCorrer - P.histeresisCorrer - 0.1), TODOS, 'correr')?.rol).toBe(
      'caminar',
    );
  });
});

describe('elegirAnimacionPersonaje: en el aire', () => {
  it('subiendo (vy > 0): salto, una sola vez y con fundido corto', () => {
    expect(plan(aire(5.5))).toMatchObject({
      rol: 'saltar',
      enBucle: false,
      escalaTiempo: P.saltar.escala,
      inicio: P.saltar.inicio,
      tope: P.saltar.tope,
      fundido: P.fundido.aire,
    });
  });

  it('cayendo (vy < 0): caída, una sola vez', () => {
    expect(plan(aire(-3))).toMatchObject({
      rol: 'caer',
      enBucle: false,
      inicio: P.caer.inicio,
      tope: P.caer.tope,
      fundido: P.fundido.aire,
    });
  });

  it('en el aire sin velocidad vertical (salió de un borde) es una caída', () => {
    expect(plan(aire(0))?.rol).toBe('caer');
  });

  it('el salto en carrera sigue siendo salto: el aire manda sobre la rapidez', () => {
    expect(plan(aire(5.5, 4.8))?.rol).toBe('saltar');
    expect(plan(aire(-4, 4.8))?.rol).toBe('caer');
  });

  it('al aterrizar vuelve a reposo o a caminar según la rapidez', () => {
    expect(plan(suelo(0), TODOS, 'caer')?.rol).toBe('reposo');
    expect(plan(suelo(2.2), TODOS, 'caer')?.rol).toBe('caminar');
  });

  it('sin clip de caída, cae con el de salto; sin el de salto, sube con el de caída', () => {
    expect(plan(aire(-3), sin('caer'))?.rol).toBe('saltar');
    expect(plan(aire(5), sin('saltar'))?.rol).toBe('caer');
  });

  it('sin clips de aire se queda con el de caminar o reposo', () => {
    expect(plan(aire(5, 2), sin('saltar', 'caer'))?.rol).toBe('caminar');
    expect(plan(aire(-5, 0), sin('saltar', 'caer'))?.rol).toBe('reposo');
  });
});

describe('elegirAnimacionPersonaje: sentado', () => {
  it('sentado la base es el reposo: la postura de sentarse va aparte, mezclada con `bajada`', () => {
    expect(plan(sentado)).toMatchObject({ rol: 'reposo', enBucle: true });
    expect(plan({ ...sentado, rapidez: 3, enSuelo: false, vy: -2 })?.rol).toBe('reposo');
  });

  it('sin clip de reposo la base sentada es el primer cuadro de caminar', () => {
    expect(plan(sentado, sin('reposo'))).toMatchObject({ rol: 'caminar', congelada: true });
  });
});

describe('planSentado', () => {
  it('es el clip de sentarse una sola vez, que se queda en su tramo estable y sin fundido propio', () => {
    expect(planSentado(TODOS)).toMatchObject({
      rol: 'sentar',
      enBucle: false,
      escalaTiempo: 1,
      inicio: P.sentar.inicio,
      tope: P.sentar.tope,
      fundido: 0,
    });
  });

  it('un modelo sin clip de sentarse no da plan', () => {
    expect(planSentado(sin('sentar'))).toBeNull();
  });
});

describe('elegirAnimacionPersonaje: modelos incompletos', () => {
  it('sin clip de correr corre con el de caminar', () => {
    expect(plan(suelo(4.8), sin('correr'))?.rol).toBe('caminar');
  });

  it('sin clip de caminar camina con el de reposo', () => {
    expect(plan(suelo(1.5), sin('caminar', 'correr'))?.rol).toBe('reposo');
  });

  it('sin reposo se queda en el primer cuadro del de caminar', () => {
    expect(plan(suelo(0), sin('reposo'))).toMatchObject({
      rol: 'caminar',
      congelada: true,
      escalaTiempo: 0,
    });
  });

  it('un modelo sin ningún clip utilizable no da plan', () => {
    expect(plan(suelo(1), new Set())).toBeNull();
    expect(plan(aire(3), new Set())).toBeNull();
    expect(plan(sentado, new Set())).toBeNull();
    expect(planSentado(new Set())).toBeNull();
  });
});

describe('caderaDelAsiento', () => {
  it('apoya lo más bajo del cuerpo sentado sobre la cara del asiento, con el hundimiento del cojín', () => {
    // La pelvis sentada del asiento es su cara + 1 cm: la cara está en 0,44 si la pelvis está en 0,45.
    expect(caderaDelAsiento(0.45, 0.1)).toBeCloseTo(0.44 + 0.1 - P.sentar.hundimiento);
  });

  it('sigue al asiento (un taburete más alto sube la cadera) y a la medida del modelo (más grueso, más arriba)', () => {
    expect(caderaDelAsiento(0.76, 0.1) - caderaDelAsiento(0.45, 0.1)).toBeCloseTo(0.31);
    expect(caderaDelAsiento(0.45, 0.2) - caderaDelAsiento(0.45, 0.1)).toBeCloseTo(0.1);
  });
});

describe('alturaDelGrupo', () => {
  const base = { yBase: 0, caderaAsiento: 0.5, caderaLocal: 0.35, caderaDePie: 0.53 };

  it('de pie (bajada 0) son los pies del avatar, sin importar la pose', () => {
    expect(alturaDelGrupo({ ...base, yBase: 3.2, bajada: 0 })).toBe(3.2);
    expect(alturaDelGrupo({ ...base, yBase: 3.2, bajada: 0, caderaLocal: 9 })).toBe(3.2);
  });

  it('sentado (bajada 1) deja la cadera de la pose exactamente a la altura del asiento', () => {
    for (const caderaLocal of [0.2, 0.35, 0.6]) {
      const y = alturaDelGrupo({ ...base, bajada: 1, caderaLocal });
      expect(y + caderaLocal).toBeCloseTo(base.caderaAsiento);
    }
  });

  it('en el tramo la cadera pasa del piso al asiento sin saltos ni rebases', () => {
    // La pose pasa de la de pie (cadera a 0,53 de los pies) a la sentada (0,35), pero la cadera del mundo
    // va en línea recta de la de pie al asiento: aunque la pose se pliegue antes que el cuerpo baje.
    let anterior = 0.53;
    for (let i = 1; i <= 10; i++) {
      const bajada = i / 10;
      const caderaLocal = 0.53 + (0.35 - 0.53) * Math.min(1, bajada * 2);
      const cadera = alturaDelGrupo({ ...base, bajada, caderaLocal }) + caderaLocal;
      expect(cadera).toBeLessThanOrEqual(anterior + 1e-9);
      expect(cadera).toBeGreaterThanOrEqual(base.caderaAsiento - 1e-9);
      anterior = cadera;
    }
  });
});

describe('elegirAnimacionPersonaje: rapidez natural medida del clip', () => {
  it('la escala de tiempo usa la rapidez natural medida del clip en vez de la constante', () => {
    const medida = plan(suelo(1), TODOS, null, { caminar: 0.5 });
    expect(medida?.escalaTiempo).toBeCloseTo(2);
    // Con otro paso natural, la misma rapidez da otra escala (en los dos sentidos).
    expect(plan(suelo(1), TODOS, null, { caminar: 1 })?.escalaTiempo).toBeCloseTo(1);
    expect(plan(suelo(3.4), TODOS, null, { correr: 3.4 })?.escalaTiempo).toBeCloseTo(1);
  });

  it('sin medida, o con una medida nula o 0, cae en la constante', () => {
    const base = plan(suelo(1))?.escalaTiempo;
    expect(plan(suelo(1), TODOS, null, {})?.escalaTiempo).toBe(base);
    expect(plan(suelo(1), TODOS, null, { caminar: null })?.escalaTiempo).toBe(base);
    expect(plan(suelo(1), TODOS, null, { caminar: 0 })?.escalaTiempo).toBe(base);
  });

  it('los topes siguen valiendo con la medida', () => {
    expect(plan(suelo(2.3), TODOS, null, { caminar: 0.1 })?.escalaTiempo).toBe(P.caminar.escalaMax);
    expect(plan(suelo(0.2), TODOS, null, { caminar: 10 })?.escalaTiempo).toBe(P.caminar.escalaMin);
  });
});
