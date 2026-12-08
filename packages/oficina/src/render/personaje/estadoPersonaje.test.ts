import { afterEach, describe, expect, it } from 'vitest';
import {
  avanzarAvatar,
  crearAvatar,
  crearMando,
  PARAMETROS_AVATAR,
  RADIO_AVATAR,
  saltar,
  sentarEn,
} from '../../animacion/avatar';
import type { Avatar, Mando } from '../../animacion/avatar';
import { crearMapaDeSuelo } from '../../animacion/colision';
import { crearNavegacion } from '../../animacion/navegacion';
import { encenderTodo } from '../../animacion/opciones';
import { PELVIS_SENTADA } from '../../animacion/sentarse';
import { accionesDe } from '../../escenarios/acciones';
import { sueloDe } from '../../escenarios/suelo';
import { escenarioTrading } from '../../escenarios/trading';
import type { AccionSentarse } from '../../escenarios/tipos';
import type { RolClip } from '../modelos/clips';
import { elegirAnimacionPersonaje } from './animacionModelo';
import { crearEstadoPersonaje, leerEstadoPersonaje } from './estadoPersonaje';

const DT = 1 / 60;
const mapa = crearMapaDeSuelo(sueloDe(escenarioTrading));
const nav = crearNavegacion(mapa, 0.25, RADIO_AVATAR);
const sofa = accionesDe(escenarioTrading).find(
  (a): a is AccionSentarse => a.tipo === 'sentarse' && a.id === 'sentarse:sofa:1',
)!;
const TODOS: ReadonlySet<RolClip> = new Set<RolClip>([
  'reposo',
  'caminar',
  'correr',
  'saltar',
  'caer',
  'sentar',
]);

const paso = (a: Avatar, m: Mando, n = 1) => {
  for (let i = 0; i < n; i++) avanzarAvatar(a, m, 0, mapa, nav, PARAMETROS_AVATAR, DT);
};
const crearEn = (x: number, z: number): Avatar => {
  const a = crearAvatar(x, z, Math.PI, 0);
  paso(a, crearMando(), 3);
  return a;
};

afterEach(() => encenderTodo());

describe('leerEstadoPersonaje', () => {
  it('copia posición, rumbo, rapidez y postura del avatar', () => {
    const a = crearEn(0, 0);
    const m = crearMando();
    m.adelante = 1;
    paso(a, m, 40);
    const e = crearEstadoPersonaje();
    leerEstadoPersonaje(a, e);
    expect(e).toMatchObject({
      x: a.x,
      z: a.z,
      rumbo: a.rumbo,
      rapidez: a.velocidad,
      enSuelo: true,
      vy: 0,
      sentado: false,
      bajada: 0,
      pelvisAsiento: 0,
    });
    expect(e.y).toBeCloseTo(a.yCuerpo);
    expect(e.rapidez).toBeGreaterThan(1);
  });

  it('un salto da despegue → «saltar» y caída → «caer», y al aterrizar vuelve al suelo', () => {
    const a = crearEn(0, 0);
    const m = crearMando();
    const e = crearEstadoPersonaje();
    const roles: RolClip[] = [];
    let anterior: RolClip | null = null;
    saltar(m);
    for (let i = 0; i < 120; i++) {
      paso(a, m);
      leerEstadoPersonaje(a, e);
      const plan = elegirAnimacionPersonaje(e, TODOS, anterior);
      anterior = plan?.rol ?? null;
      if (anterior && roles[roles.length - 1] !== anterior) roles.push(anterior);
    }
    // Reposo antes del impulso, salto al despegar, caída al descender y reposo al aterrizar.
    expect(roles).toEqual(['reposo', 'saltar', 'caer', 'reposo']);
  });

  it('al sentarse el modelo baja hasta el piso bajo el asiento y queda sentado', () => {
    const ap = sofa.asiento.aproximacion;
    const a = crearEn(ap.x - 1.5, ap.z);
    const m = crearMando();
    sentarEn(m, sofa);
    const e = crearEstadoPersonaje();
    for (let i = 0; i < 60 * 12 && !(a.sentarse.fase === 'sentado'); i++) paso(a, m);
    paso(a, m, 60);
    leerEstadoPersonaje(a, e);
    expect(e.sentado).toBe(true);
    expect(e.bajada).toBeCloseTo(1);
    expect(e.rapidez).toBe(0);
    // Los pies del modelo quedan en el piso bajo el asiento.
    expect(e.y).toBeCloseTo(sofa.asiento.y - PELVIS_SENTADA, 3);
    // Y el asiento deja saber a qué altura va la pelvis sentada (para apoyar al modelo en él).
    expect(e.pelvisAsiento).toBe(sofa.asiento.y);
    expect(elegirAnimacionPersonaje(e, TODOS, null)?.rol).toBe('reposo');
  });
});

describe('invariante: el modelo no cambia la física ni lo que se envía a la red', () => {
  /** Guion de mandos: camina, corre, salta, gira, se detiene, va a sentarse. */
  function recorrer(leer: boolean): Avatar {
    const a = crearEn(1, 2);
    const m = crearMando();
    const e = crearEstadoPersonaje();
    const guion: Array<[number, (m: Mando) => void]> = [
      [0, (q) => (q.adelante = 1)],
      [60, (q) => (q.correr = true)],
      [120, (q) => saltar(q)],
      [150, (q) => (q.lateral = 1)],
      [200, (q) => ((q.adelante = 0), (q.lateral = 0), (q.correr = false))],
      [260, (q) => sentarEn(q, sofa)],
    ];
    for (let i = 0; i < 700; i++) {
      for (const [cuadro, orden] of guion) if (cuadro === i) orden(m);
      paso(a, m);
      if (leer) leerEstadoPersonaje(a, e);
    }
    return a;
  }

  it('con el modelo leyendo el estado o sin leerlo, el avatar termina idéntico', () => {
    const sin = recorrer(false);
    const con = recorrer(true);
    expect({ x: con.x, y: con.y, z: con.z, rumbo: con.rumbo, v: con.velocidad }).toEqual({
      x: sin.x,
      y: sin.y,
      z: sin.z,
      rumbo: sin.rumbo,
      v: sin.velocidad,
    });
    expect(con.estado).toBe(sin.estado);
    expect(con.asiento).toBe(sin.asiento);
    expect(con.yRaiz).toBe(sin.yRaiz);
  });

  it('lo que lee el modelo es exactamente lo que el avatar entrega a la física y a la red', () => {
    const a = crearEn(0, 0);
    const m = crearMando();
    m.adelante = 1;
    m.correr = true;
    const e = crearEstadoPersonaje();
    for (let i = 0; i < 90; i++) {
      paso(a, m);
      leerEstadoPersonaje(a, e);
      expect([e.x, e.z, e.rumbo, e.rapidez]).toEqual([a.x, a.z, a.rumbo, a.velocidad]);
    }
  });
});
