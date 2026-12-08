import { describe, expect, it } from 'vitest';
import { crearMapaDeCajas, lineaLibre, puntoLibre } from '../../animacion/colision';
import { crearNavegacion } from '../../animacion/navegacion';
import { envolverAngulo } from '../../animacion/resorte';
import { crearAzar } from '../../azar';
import { avanzarConducta, crearConducta, mundoDeMapa, PARAMETROS_CONDUCTA as C } from './conducta';
import type { AvatarConducta, Conducta } from './conducta';
import { crearPerfil, PERFIL_BASE } from './perfil';
import type { PerfilMascota } from './perfil';
import { avanzarMascota, crearMascota, PARAMETROS_MASCOTA as P } from './seguir';
import type { IdAccion } from './pose';

const DT = 1 / 60;
const LIMITES = { x0: -30, x1: 30, z0: -30, z1: 30 };
type Caja = { x0: number; x1: number; z0: number; z1: number };

interface Mundo {
  nav: ReturnType<typeof crearNavegacion>;
  e: ReturnType<typeof crearMascota>;
  c: Conducta;
  avatar: AvatarConducta;
  t: number;
  caricias: number;
  reducido: boolean;
  /** Avanza `segundos`; `cuadro` se llama tras cada paso. */
  correr(segundos: number, cuadro?: (m: Mundo) => void): void;
}

function mundo(
  perfil: PerfilMascota = PERFIL_BASE,
  { cajas = [] as Caja[], semilla = 7, rumbo = 0 } = {},
): Mundo {
  const nav = crearNavegacion(crearMapaDeCajas(cajas, LIMITES), P.celda, P.radioRuta);
  const e = crearMascota(nav, { x: 0, y: 0, z: 0 });
  const avatar: AvatarConducta = {
    x: 0,
    y: 0,
    z: 0,
    rumbo,
    velocidad: 0,
    estado: 'de-pie',
    saltos: 0,
  };
  const c = crearConducta(perfil, crearAzar(semilla));
  const m: Mundo = {
    nav,
    e,
    c,
    avatar,
    t: 0,
    caricias: 0,
    reducido: false,
    correr(segundos, cuadro) {
      const n = Math.round(segundos / DT);
      for (let i = 0; i < n; i++) {
        const s = avanzarMascota(e, avatar, DT, c.orden);
        avanzarConducta(
          c,
          {
            avatar,
            seg: s,
            caricias: m.caricias,
            mundo: mundoDeMapa(nav.mapa),
            reducido: m.reducido,
          },
          DT,
        );
        m.t += DT;
        cuadro?.(m);
      }
    },
  };
  m.correr(0.1);
  return m;
}

/** Mueve al avatar a `x` a la rapidez dada durante `segundos` (rumbo hacia +x). */
const caminar = (m: Mundo, rapidez: number, segundos: number, cuadro?: (m: Mundo) => void) => {
  m.avatar.rumbo = Math.PI / 2;
  m.avatar.velocidad = rapidez;
  m.correr(segundos, (q) => {
    q.avatar.x += rapidez * DT;
    cuadro?.(q);
  });
  m.avatar.velocidad = 0;
};

const unica = (...ids: (keyof PerfilMascota['pesos'])[]) =>
  crearPerfil({
    pesos: {
      mirarAlrededor: 0,
      olfatear: 0,
      saltito: 0,
      sacudirse: 0,
      girar: 0,
      curiosear: 0,
      mirarPersonaje: 0,
      esconderse: 0,
      ...Object.fromEntries(ids.map((i) => [i, 1])),
    },
  });

const accionesVistas = (m: Mundo, segundos: number) => {
  const vistas: IdAccion[] = [];
  let previa: IdAccion | null = null;
  m.correr(segundos, (q) => {
    if (q.c.accion && q.c.accion !== previa) vistas.push(q.c.accion);
    previa = q.c.accion;
  });
  return vistas;
};

describe('orientación', () => {
  it('al detenerse, tras un instante, gira hasta mirar hacia donde mira el personaje', () => {
    const m = mundo(PERFIL_BASE, { rumbo: 2.2 });
    m.correr(5);
    expect(Math.abs(envolverAngulo(m.c.rumbo - 2.2))).toBeLessThan(0.05);
  });

  it('no gira de golpe: tarda un instante en empezar a alinearse', () => {
    const m = mundo(PERFIL_BASE, { rumbo: 2.2 });
    m.c.rumbo = 0;
    m.correr(C.esperaAlinear * 0.5);
    expect(Math.abs(envolverAngulo(m.c.rumbo))).toBeLessThan(0.01);
  });

  it('mientras camina mira hacia donde avanza, no hacia donde mira el personaje', () => {
    const m = mundo();
    let maxError = 0;
    caminar(m, 2.2, 4, (q) => {
      if (q.t > 2 && q.e.salida.estado !== 'quieto')
        maxError = Math.max(maxError, Math.abs(envolverAngulo(q.c.rumbo - q.e.salida.rumbo)));
    });
    expect(maxError).toBeLessThan(0.3);
  });

  it('con pasoGiro gira en ángulos marcados (robot)', () => {
    const m = mundo(crearPerfil({ pasoGiro: Math.PI / 2 }), { rumbo: 2.0 });
    m.c.rumbo = 0;
    const rumbos = new Set<number>();
    m.correr(4, (q) => rumbos.add(Math.round(q.c.rumbo * 10)));
    // pasa por escalones (π/2 ≈ 1,57) y llega al rumbo del personaje (2,0) con el último
    expect(rumbos.has(16)).toBe(true);
  });

  it('cada cierto tiempo mira al personaje y vuelve', () => {
    const m = mundo(unica('mirarPersonaje'));
    const vistas = accionesVistas(m, 20);
    expect(vistas.filter((a) => a === 'mirarPersonaje').length).toBeGreaterThanOrEqual(3);
    expect(m.c.haciaPersonaje).toBeGreaterThan(-Math.PI);
  });
});

describe('imitar el salto', () => {
  const retrasos = [0.12, 0.25];

  it.each(retrasos)('salta con %s s de retraso, no antes', (retraso) => {
    const m = mundo(crearPerfil({ retrasoImitar: retraso }));
    m.correr(3);
    m.avatar.saltos++;
    const t0 = m.t;
    let inicio = -1;
    m.correr(1, (q) => {
      if (inicio < 0 && q.c.accion === 'saltar') inicio = q.t - t0;
    });
    expect(inicio).toBeGreaterThanOrEqual(retraso - DT);
    expect(inicio).toBeLessThanOrEqual(retraso + 3 * DT);
  });

  it('sin salto del personaje no salta nunca', () => {
    const m = mundo();
    expect(accionesVistas(m, 30)).not.toContain('saltar');
  });

  it('un salto por cada salto del personaje', () => {
    const m = mundo();
    m.correr(3);
    m.avatar.saltos++;
    const a = accionesVistas(m, 2.5);
    m.avatar.saltos++;
    const b = accionesVistas(m, 2.5);
    expect(a.filter((x) => x === 'saltar')).toHaveLength(1);
    expect(b.filter((x) => x === 'saltar')).toHaveLength(1);
  });

  it('sentado el personaje o echada la mascota no imita', () => {
    const m = mundo();
    m.avatar.estado = 'sentado';
    m.correr(6);
    expect(m.c.echada).toBe(true);
    m.avatar.saltos++;
    expect(accionesVistas(m, 2)).not.toContain('saltar');
  });
});

describe('sentarse el personaje', () => {
  it('se acerca y se echa a su lado, y se levanta cuando él se levanta', () => {
    const m = mundo(crearPerfil({ acercamiento: 0.7 }));
    m.avatar.x = 3;
    m.avatar.z = 2;
    m.correr(2);
    m.avatar.estado = 'sentado';
    m.avatar.velocidad = 0;
    m.correr(8);
    expect(m.c.echada).toBe(true);
    expect(Math.hypot(m.e.salida.x - m.avatar.x, m.e.salida.z - m.avatar.z)).toBeLessThan(1.3);
    m.avatar.estado = 'de-pie';
    m.correr(DT * 2);
    expect(m.c.echada).toBe(false);
  });

  it('no deja de buscar su lugar si el punto de al lado es un sólido', () => {
    const m = mundo(PERFIL_BASE, { cajas: [{ x0: -0.5, x1: 0.5, z0: 0.3, z1: 1.2 }] });
    m.avatar.estado = 'sentado';
    m.correr(10);
    expect(m.c.echada).toBe(true);
    expect(puntoLibre(m.nav.mapa, m.e.salida.x, m.e.salida.z, P.radio, m.e.salida.y)).toBe(true);
  });
});

/** Mayor tiempo seguido (s) sin acción, sin caminar y sin girar. */
function maxInmovil(m: Mundo, segundos: number): number {
  let racha = 0;
  let maximo = 0;
  let rumbo = m.c.rumbo;
  m.correr(segundos, (q) => {
    const gira = Math.abs(envolverAngulo(q.c.rumbo - rumbo)) > 0.002;
    rumbo = q.c.rumbo;
    const quieta = q.c.accion === null && q.e.salida.estado === 'quieto' && !gira && !q.c.echada;
    racha = quieta ? racha + DT : 0;
    maximo = Math.max(maximo, racha);
  });
  return maximo;
}

describe('vida propia en reposo', () => {
  it.each([1, 2, 3, 4])('con la semilla %s nunca queda estatua más de ~4 s', (semilla) => {
    const m = mundo(PERFIL_BASE, { semilla, rumbo: 0.4 });
    m.correr(4);
    expect(maxInmovil(m, 90)).toBeLessThanOrEqual(4);
  });

  it.each([1, 2, 3, 4])('con la semilla %s hace acciones variadas', (semilla) => {
    const vistas = new Set(accionesVistas(mundo(PERFIL_BASE, { semilla, rumbo: 0.4 }), 90));
    expect(vistas.size).toBeGreaterThanOrEqual(4);
  });

  it('la medida detecta una estatua: con pausas de 9 s sí supera los 4 s', () => {
    const m = mundo(crearPerfil({ pausa: { min: 9, max: 9 } }), { rumbo: 0.4 });
    m.correr(4);
    expect(maxInmovil(m, 60)).toBeGreaterThan(4);
  });

  it('es reproducible: la misma semilla da las mismas acciones', () => {
    const a = accionesVistas(mundo(PERFIL_BASE, { semilla: 11 }), 60);
    const b = accionesVistas(mundo(PERFIL_BASE, { semilla: 11 }), 60);
    const otra = accionesVistas(mundo(PERFIL_BASE, { semilla: 12 }), 60);
    expect(a).toEqual(b);
    expect(a).not.toEqual(otra);
  });

  it('no empieza a hacer cosas mientras el personaje camina', () => {
    const m = mundo();
    expect(accionesVistas(m, 1)).toEqual([]);
    const vistas: IdAccion[] = [];
    caminar(m, 1.6, 12, (q) => q.c.accion && vistas.push(q.c.accion));
    expect(vistas).toEqual([]);
  });

  it('curiosear: va a un punto libre a 1–2 m, vuelve junto al personaje y nunca entra en un sólido', () => {
    const cajas = [
      { x0: 1.0, x1: 2.2, z0: -1, z1: 1 },
      { x0: -2.2, x1: -1.0, z0: -1, z1: 1 },
    ];
    for (let semilla = 1; semilla <= 12; semilla++) {
      const m = mundo(unica('curiosear'), { cajas, semilla });
      let salio = false;
      m.correr(40, (q) => {
        const { x, z, y } = q.e.salida;
        expect(puntoLibre(q.nav.mapa, x, z, P.radio, y)).toBe(true);
        if (q.c.orden.tipo === 'ir') {
          salio = true;
          expect(puntoLibre(q.nav.mapa, q.c.orden.x, q.c.orden.z, P.radio, y)).toBe(true);
          expect(Math.hypot(q.c.orden.x - q.avatar.x, q.c.orden.z - q.avatar.z)).toBeLessThan(3.2);
          expect(lineaLibre(q.nav.mapa, x, z, q.c.orden.x, q.c.orden.z, P.radio, y)).toBe(true);
        }
      });
      expect(salio).toBe(true);
      expect(Math.hypot(m.e.salida.x - m.avatar.x, m.e.salida.z - m.avatar.z)).toBeLessThan(2.4);
    }
  });

  it('esconderse: va detrás del personaje (el bug nervioso)', () => {
    const m = mundo(unica('esconderse'), { rumbo: 0 });
    let detras = false;
    m.correr(30, (q) => {
      if (q.c.accion === 'esconderse' && q.c.tramo === 'estar') {
        const dz = q.e.salida.z - q.avatar.z;
        if (dz < -0.3 && Math.hypot(q.e.salida.x - q.avatar.x, dz) < 0.9) detras = true;
      }
    });
    expect(detras).toBe(true);
  });

  it('si el personaje se echa a andar, abandona lo que hacía y lo sigue', () => {
    const m = mundo(unica('curiosear'));
    m.correr(5);
    caminar(m, 2, 6);
    m.avatar.velocidad = 0;
    m.correr(3);
    expect(Math.hypot(m.e.salida.x - m.avatar.x, m.e.salida.z - m.avatar.z)).toBeLessThan(2.6);
  });
});

describe('caricias (E)', () => {
  it('cada pulsación seguida responde distinto y suelta corazones', () => {
    const m = mundo();
    m.correr(3);
    const respuestas: IdAccion[] = [];
    for (let i = 0; i < 3; i++) {
      m.caricias++;
      m.correr(DT * 2);
      respuestas.push(m.c.accion!);
      m.correr(0.7);
    }
    expect(new Set(respuestas).size).toBe(3);
    expect(respuestas).toEqual(['alegria', 'girar', 'sacudirse']);
    expect(m.c.corazones).toBe(3);
    expect(m.c.animo).toBeGreaterThan(0.5);
  });

  it('tras un rato sin acariciar, la secuencia vuelve a empezar', () => {
    const m = mundo();
    m.correr(3);
    m.caricias++;
    m.correr(0.7);
    m.correr(C.reinicioCaricia + 1);
    m.caricias++;
    m.correr(DT * 2);
    expect(m.c.accion).toBe('alegria');
  });

  it('con movimiento reducido responde con calma, sin saltos ni giros', () => {
    const m = mundo();
    m.reducido = true;
    m.correr(3);
    m.caricias++;
    m.correr(DT * 2);
    expect(m.c.accion).toBe('mirarPersonaje');
    const vistas = new Set(accionesVistas(m, 60));
    for (const mala of [
      'saltito',
      'girar',
      'sacudirse',
      'rodar',
      'saltar',
      'alegria',
      'respingo',
    ] as const)
      expect(vistas.has(mala)).toBe(false);
  });
});

describe('reacciones', () => {
  it('salta de alegría cuando el personaje se detiene después de correr', () => {
    const m = mundo();
    caminar(m, 4.5, 2.5);
    expect(accionesVistas(m, 3)).toContain('alegria');
  });

  it('si solo camina y se detiene no hay alegría', () => {
    const m = mundo();
    caminar(m, 1.6, 4);
    expect(accionesVistas(m, 0.6)).not.toContain('alegria');
  });

  it('se alegra al reencontrarse cuando queda lejos y lo alcanza', () => {
    const m = mundo();
    m.avatar.x = 8;
    expect(accionesVistas(m, 8)).toContain('alegria');
  });

  it('se alegra al reaparecer junto al personaje', () => {
    const m = mundo();
    m.avatar.x = 25;
    m.avatar.z = 25;
    expect(accionesVistas(m, 2)).toContain('alegria');
  });

  it('pega un respingo si el personaje pasa corriendo muy cerca', () => {
    const m = mundo();
    m.correr(2);
    m.avatar.x = m.e.salida.x - 1.7;
    m.avatar.z = m.e.salida.z + 0.6;
    const vistas = accionesVistas(m, 0.1);
    m.avatar.rumbo = Math.PI / 2;
    m.avatar.velocidad = 4.8;
    m.correr(1.2, (q) => {
      q.avatar.x += 4.8 * DT;
      if (q.c.accion) vistas.push(q.c.accion);
    });
    expect(vistas).toContain('respingo');
  });

  it('no se asusta si el personaje corre lejos', () => {
    const m = mundo();
    m.correr(2);
    m.avatar.x = m.e.salida.x - 3;
    m.avatar.z = m.e.salida.z + 5;
    m.avatar.velocidad = 4.8;
    m.avatar.rumbo = Math.PI / 2;
    const vistas: IdAccion[] = [];
    m.correr(1, (q) => {
      q.avatar.x += 4.8 * DT;
      if (q.c.accion) vistas.push(q.c.accion);
    });
    expect(vistas).not.toContain('respingo');
  });
});
