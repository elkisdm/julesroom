import { describe, expect, it } from 'vitest';
import type { SalidaMascota } from './seguir';
import { crearPerfil, PERFIL_BASE } from './perfil';
import type { PerfilMascota } from './perfil';
import {
  avanzarPose,
  crearEstadoPose,
  crearPose,
  duracionSalto,
  PARAMETROS_POSE as P,
  poseDeAccion,
} from './pose';
import type { EntradaPose, IdAccion, PoseMascota } from './pose';

const ALTO = 0.5;
const TODAS: IdAccion[] = [
  'mirarAlrededor',
  'olfatear',
  'saltito',
  'sacudirse',
  'girar',
  'curiosear',
  'mirarPersonaje',
  'esconderse',
  'saltar',
  'alegria',
  'respingo',
  'rodar',
];
const CANALES = [
  'y',
  'cabeceo',
  'alabeo',
  'guinada',
  'cabezaYaw',
  'cabezaCabeceo',
  'cola',
  'aleteo',
] as const;

const de = (id: IdAccion, fase: number, perfil: PerfilMascota = PERFIL_BASE, mirada = 0.5) => {
  const p = crearPose();
  poseDeAccion(id, fase, perfil, ALTO, mirada, p);
  return p;
};
const volumen = (p: PoseMascota) => p.sx * p.sy * p.sz;
const muestras = (n = 200) => Array.from({ length: n + 1 }, (_, i) => i / n);

describe('pose de cada acción', () => {
  it.each(TODAS)('%s empieza y termina en la pose neutra, sin deriva', (id) => {
    for (const fase of [0, 1]) {
      const p = de(id, fase);
      for (const canal of CANALES) expect(Math.abs(p[canal])).toBeLessThan(1e-9);
      expect(p.sx).toBeCloseTo(1, 9);
      expect(p.sy).toBeCloseTo(1, 9);
      expect(p.sz).toBeCloseTo(1, 9);
    }
  });

  it.each(TODAS)('%s nunca hunde el cuerpo bajo el piso', (id) => {
    for (const fase of muestras()) expect(de(id, fase).y).toBeGreaterThanOrEqual(0);
  });

  it.each(TODAS)('%s conserva el volumen mientras aplasta y estira', (id) => {
    for (const fase of muestras()) expect(volumen(de(id, fase))).toBeCloseTo(1, 6);
  });
});

describe('salto', () => {
  const perfil = crearPerfil({ alturaSalto: 0.5 });

  it('sube a la altura del perfil y vuelve exactamente a 0', () => {
    const ys = muestras(400).map((f) => de('saltar', f, perfil).y);
    expect(Math.max(...ys)).toBeGreaterThan(0.5 * 0.97);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.5 + 1e-9);
    expect(ys[0]).toBe(0);
    expect(ys[ys.length - 1]).toBe(0);
  });

  it('se agacha antes de despegar, se estira en el aire y se aplasta al caer', () => {
    const { anticipacion, aterrizaje } = P;
    const total = duracionSalto(0.5);
    const faseAire = (anticipacion + (total - anticipacion - aterrizaje) * 0.3) / total;
    const faseAntes = (anticipacion * 0.95) / total;
    const faseContacto = (total - aterrizaje * 0.98) / total;
    expect(de('saltar', faseAntes, perfil).sy).toBeLessThan(0.85);
    expect(de('saltar', faseAntes, perfil).y).toBe(0);
    expect(de('saltar', faseAire, perfil).sy).toBeGreaterThan(1.05);
    expect(de('saltar', faseAire, perfil).y).toBeGreaterThan(0.1);
    expect(de('saltar', faseContacto, perfil).sy).toBeLessThan(0.85);
    expect(de('saltar', faseContacto, perfil).y).toBe(0);
  });

  it('con poca elasticidad el salto es seco: casi no se aplasta ni se estira, y sin ninguna, nada', () => {
    const rango = (elasticidad: number) => {
      const sy = muestras(400).map((f) => de('saltar', f, crearPerfil({ elasticidad })).sy);
      return Math.max(...sy) - Math.min(...sy);
    };
    expect(rango(1)).toBeGreaterThan(0.3);
    expect(rango(0.25)).toBeLessThan(rango(1) * 0.3);
    expect(rango(0)).toBeLessThan(1e-9);
  });

  it('un salto más alto dura más; el saltito es más bajo que el salto de alegría', () => {
    expect(duracionSalto(0.8)).toBeGreaterThan(duracionSalto(0.3));
    const pico = (id: IdAccion) => Math.max(...muestras().map((f) => de(id, f, perfil).y));
    expect(pico('saltito')).toBeLessThan(pico('alegria'));
    expect(pico('respingo')).toBeLessThan(pico('alegria'));
  });
});

describe('otras acciones', () => {
  it('olfatear baja la cabeza y vuelve', () => {
    const medio = de('olfatear', 0.5);
    expect(medio.cabezaCabeceo).toBeGreaterThan(0.4);
    expect(medio.cabeceo).toBeGreaterThan(0);
  });

  it('mirar alrededor gira la cabeza a los dos lados', () => {
    const yaws = muestras().map((f) => de('mirarAlrededor', f).cabezaYaw);
    expect(Math.max(...yaws)).toBeGreaterThan(0.4);
    expect(Math.min(...yaws)).toBeLessThan(-0.4);
  });

  it('mirar al personaje gira la cabeza y acompaña con el cuerpo, sin pasar el límite de cuello', () => {
    const cerca = de('mirarPersonaje', 0.5, PERFIL_BASE, 0.5);
    expect(cerca.cabezaYaw).toBeGreaterThan(0.25);
    expect(cerca.guinada).toBeGreaterThan(0.05);
    expect(cerca.cabezaYaw + cerca.guinada).toBeCloseTo(0.5, 6);
    const lejos = de('mirarPersonaje', 0.5, PERFIL_BASE, -2);
    expect(Math.abs(lejos.cabezaYaw)).toBeLessThanOrEqual(P.limiteCabeza + 1e-9);
    expect(lejos.cabezaYaw + lejos.guinada).toBeCloseTo(-2, 6);
  });

  it('girar da una vuelta completa; con pasoGiro lo hace en ángulos marcados', () => {
    const continuo = muestras(100).map((f) => de('girar', f, crearPerfil({ pasoGiro: 0 })).guinada);
    expect(continuo[99]!).toBeGreaterThan(5.5);
    const paso = Math.PI / 2;
    const robot = crearPerfil({ pasoGiro: paso });
    const enLaMarca = (g: number) => {
      const resto = Math.abs(g / paso - Math.round(g / paso)) * paso;
      return resto < 0.12;
    };
    const huella = (perfil: PerfilMascota) => {
      const g = muestras(200).map((f) => de('girar', f, perfil).guinada);
      return g.filter(enLaMarca).length / g.length;
    };
    expect(huella(robot)).toBeGreaterThan(0.6);
    expect(huella(crearPerfil({ pasoGiro: 0 }))).toBeLessThan(0.45);
  });

  it('rodar deja al animal panza arriba y lo devuelve', () => {
    const roles = muestras().map((f) => Math.abs(de('rodar', f).alabeo));
    expect(Math.max(...roles)).toBeCloseTo(Math.PI, 1);
  });

  it('sacudirse oscila rápido y se apaga', () => {
    const g = muestras(400).map((f) => de('sacudirse', f).guinada);
    const cambios = g.slice(1).filter((v, i) => Math.sign(v) !== Math.sign(g[i]!)).length;
    expect(cambios).toBeGreaterThan(6);
    expect(Math.abs(g[380]!)).toBeLessThan(Math.max(...g.map(Math.abs)) * 0.3);
  });

  it('con aleteo en el perfil, el salto de alegría mueve los brazos', () => {
    const pato = crearPerfil({ aleteo: 0.8 });
    expect(Math.max(...muestras().map((f) => de('alegria', f, pato).aleteo))).toBeGreaterThan(0.3);
    expect(Math.max(...muestras().map((f) => de('alegria', f, PERFIL_BASE).aleteo))).toBe(0);
  });
});

const seg = (rapidez: number, rumbo = 0): SalidaMascota => ({
  x: 0,
  y: 0,
  z: 0,
  rumbo,
  estado: rapidez < 0.08 ? 'quieto' : rapidez > 2.5 ? 'corre' : 'camina',
  rapidez,
});
const entrada = (cambios: Partial<EntradaPose> = {}): EntradaPose => ({
  accion: null,
  fase: 0,
  echada: false,
  animo: 0,
  haciaPersonaje: 0,
  rumbo: 0,
  t: 0,
  ...cambios,
});
const DT = 1 / 60;

function correr(
  perfil: PerfilMascota,
  segundos: number,
  rapidez: (t: number) => number,
  ent: (t: number) => Partial<EntradaPose> = () => ({}),
) {
  const e = crearEstadoPose();
  const out = crearPose();
  const salidas: PoseMascota[] = [];
  for (let t = 0; t < segundos; t += DT) {
    avanzarPose(e, entrada({ t, ...ent(t) }), seg(rapidez(t)), perfil, ALTO, DT, out);
    salidas.push({ ...out });
  }
  return salidas;
}

describe('dinámica de la pose (peso y jugo)', () => {
  it('quieta no se mueve: la pose queda neutra, sin temblar', () => {
    const s = correr(PERFIL_BASE, 3, () => 0);
    for (const p of s) {
      expect(Math.abs(p.y) + Math.abs(p.alabeo) + Math.abs(p.cabeceo)).toBeLessThan(1e-9);
      expect(p.sz).toBeCloseTo(1, 9);
    }
  });

  it('trota con rebote vertical; al frenar vuelve a la pose neutra sin oscilar', () => {
    const perfil = crearPerfil({ rebote: 0.06 });
    const s = correr(perfil, 5, (t) => (t < 2 ? 1.6 : 0));
    expect(Math.max(...s.slice(60, 120).map((p) => p.y))).toBeGreaterThan(0.01);
    const cola = s.slice(-60);
    for (const p of cola) {
      expect(Math.abs(p.y)).toBeLessThan(1e-3);
      expect(Math.abs(p.alabeo)).toBeLessThan(1e-3);
      expect(Math.abs(p.cabeceo)).toBeLessThan(1e-3);
      expect(Math.abs(p.sz - 1)).toBeLessThan(1e-3);
    }
  });

  it('se estira al arrancar y se aplasta al frenar, con el volumen casi igual', () => {
    const s = correr(PERFIL_BASE, 4, (t) => (t < 0.3 ? 0 : t < 1.8 ? 1.8 : 0));
    const arranque = s.slice(18, 40);
    const freno = s.slice(108, 135);
    expect(Math.max(...arranque.map((p) => p.sz))).toBeGreaterThan(1.02);
    expect(Math.min(...freno.map((p) => p.sz))).toBeLessThan(0.99);
    for (const p of s) expect(volumen(p)).toBeCloseTo(1, 6);
  });

  it('el balanceo de lado a lado depende del perfil (el pato se mece, el husky casi no)', () => {
    const amplitud = (meneo: number) => {
      const s = correr(crearPerfil({ meneo }), 3, () => 1.4);
      return Math.max(...s.slice(60).map((p) => Math.abs(p.alabeo)));
    };
    expect(amplitud(0.15)).toBeGreaterThan(amplitud(0.02) * 3);
  });

  it('se inclina hacia el giro', () => {
    let rumbo = 0;
    const e = crearEstadoPose();
    const out = crearPose();
    let alabeo = 0;
    for (let t = 0; t < 1; t += DT) {
      rumbo += 2 * DT;
      avanzarPose(e, entrada({ t, rumbo }), seg(1.5, rumbo), PERFIL_BASE, ALTO, DT, out);
      alabeo = out.alabeo;
    }
    expect(Math.abs(alabeo)).toBeGreaterThan(0.03);
  });

  it('echada baja el cuerpo y lo ensancha sin perder volumen; al levantarse vuelve a neutra', () => {
    const perfil = crearPerfil({ alturaEchada: 0.6 });
    const s = correr(
      perfil,
      4,
      () => 0,
      (t) => ({ echada: t < 2 }),
    );
    const echada = s[110]!;
    expect(echada.sy).toBeCloseTo(0.6, 1);
    expect(echada.sx).toBeGreaterThan(1.1);
    expect(volumen(echada)).toBeCloseTo(1, 6);
    expect(s[s.length - 1]!.sy).toBeCloseTo(1, 3);
  });

  it('con ánimo mueve la cola; sin ánimo, no', () => {
    const colas = (animo: number) =>
      Math.max(
        ...correr(
          PERFIL_BASE,
          1,
          () => 0,
          () => ({ animo }),
        ).map((p) => Math.abs(p.cola)),
      );
    expect(colas(1)).toBeGreaterThan(0.3);
    expect(colas(0)).toBe(0);
  });

  it('una acción puesta en la entrada se refleja en la pose y suma con lo demás', () => {
    const s = correr(
      PERFIL_BASE,
      1,
      () => 0,
      () => ({ accion: 'olfatear', fase: 0.5 }),
    );
    expect(s[30]!.cabezaCabeceo).toBeGreaterThan(0.4);
  });
});
