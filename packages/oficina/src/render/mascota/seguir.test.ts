import { describe, expect, it } from 'vitest';
import {
  avanzarAvatar,
  crearAvatar,
  crearMando,
  fijarDestino,
  PARAMETROS_AVATAR,
} from '../../animacion/avatar';
import {
  crearMapaDeCajas,
  crearMapaDeSuelo,
  lineaLibre,
  puntoLibre,
} from '../../animacion/colision';
import { crearNavegacion } from '../../animacion/navegacion';
import { sueloDe } from '../../escenarios/suelo';
import '../../escenarios/oficina';
import { escenarioPorId } from '../../escenarios/registro';
import { avanzarMascota, crearMascota, fijarTopes, PARAMETROS_MASCOTA as P } from './seguir';
import type { UsuarioMascota } from './seguir';

const DT = 1 / 60;
const LIMITES = { x0: -30, x1: 30, z0: -30, z1: 30 };

const sala = (cajas: { x0: number; x1: number; z0: number; z1: number }[] = []) =>
  crearNavegacion(crearMapaDeCajas(cajas, LIMITES), P.celda, P.radioRuta);
const muro = { x0: -0.5, x1: 0.5, z0: -3, z1: 3 };
const usuarioEn = (x: number, z: number, rumbo = 0, velocidad = 0): UsuarioMascota => ({
  x,
  y: 0,
  z,
  rumbo,
  velocidad,
});
const distancia = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** Mascota ya colocada junto al usuario (el primer cuadro la deja en su puesto). */
function conMascota(nav = sala(), usuario = usuarioEn(0, 0)) {
  const e = crearMascota(nav, { x: 0, y: 0, z: 0 });
  avanzarMascota(e, usuario, DT);
  return e;
}

describe('puesto de la mascota', () => {
  it('aparece a ~1,2 m del avatar, detrás y a un costado', () => {
    const rumbo = Math.PI / 2; // el avatar mira hacia +x
    const usuario = usuarioEn(5, 5, rumbo);
    const e = crearMascota(sala(), { x: 0, y: 0, z: 0 });
    const s = avanzarMascota(e, usuario, DT);
    expect(distancia(s, usuario)).toBeGreaterThan(P.distancia - 0.15);
    expect(distancia(s, usuario)).toBeLessThan(P.distancia + 0.15);
    const haciaDelante = (s.x - usuario.x) * Math.sin(rumbo) + (s.z - usuario.z) * Math.cos(rumbo);
    const haciaCostado = (s.x - usuario.x) * Math.cos(rumbo) - (s.z - usuario.z) * Math.sin(rumbo);
    expect(haciaDelante).toBeLessThan(-0.3);
    expect(Math.abs(haciaCostado)).toBeGreaterThan(0.3);
    expect(s.estado).toBe('quieto');
  });

  it('busca otro costado si el primero es un sólido', () => {
    // El puesto preferido queda dentro del muro; el avatar mira a −z y el muro está a su espalda-derecha.
    const nav = sala([{ x0: 0.4, x1: 2, z0: 0.2, z1: 2 }]);
    const usuario = usuarioEn(0, 0, Math.PI);
    const s = avanzarMascota(crearMascota(nav, { x: -5, y: 0, z: 0 }), usuario, DT);
    expect(puntoLibre(nav.mapa, s.x, s.z, P.radio, s.y)).toBe(true);
    expect(distancia(s, usuario)).toBeLessThan(P.distancia + 0.3);
  });
});

describe('seguimiento', () => {
  it('se queda quieta mientras el avatar esté dentro del radio', () => {
    const e = conMascota();
    const antes = { ...e.salida };
    const usuario = usuarioEn(0, 0);
    for (let i = 0; i < 120; i++) {
      usuario.x = Math.sin(i / 20) * 0.5;
      usuario.z = Math.cos(i / 20) * 0.5;
      avanzarMascota(e, usuario, DT);
      expect(e.salida.estado).toBe('quieto');
    }
    expect(e.salida.x).toBeCloseTo(antes.x, 6);
    expect(e.salida.z).toBeCloseTo(antes.z, 6);
  });

  it('camina cuando el avatar se aleja y corre si la distancia o su ritmo son grandes', () => {
    const e = conMascota();
    const usuario = usuarioEn(0, 0, Math.PI / 2, 2.3);
    const vistos = new Set<string>();
    for (let i = 0; i < 360; i++) {
      usuario.x += 2.3 * DT;
      avanzarMascota(e, usuario, DT);
      vistos.add(e.salida.estado);
    }
    expect(vistos.has('camina')).toBe(true);
    expect(vistos.has('corre')).toBe(false);

    const veloz = usuarioEn(usuario.x, 0, Math.PI / 2, 4.8);
    for (let i = 0; i < 240; i++) {
      veloz.x += 4.8 * DT;
      avanzarMascota(e, veloz, DT);
      vistos.add(e.salida.estado);
    }
    expect(vistos.has('corre')).toBe(true);
    expect(distancia(e.salida, veloz)).toBeLessThan(P.distanciaReaparicion);
  });

  it('reaparece junto al avatar si queda muy lejos', () => {
    const e = conMascota();
    const lejos = usuarioEn(20, 20);
    const s = avanzarMascota(e, lejos, DT);
    expect(distancia(s, lejos)).toBeLessThan(P.distancia + 0.3);
    expect(s.estado).toBe('quieto');
  });

  it('gira hacia donde camina', () => {
    const e = conMascota();
    const usuario = usuarioEn(0, 0, Math.PI / 2, 2.3);
    let comprobados = 0;
    for (let i = 0; i < 300; i++) {
      usuario.x += 2.3 * DT;
      const { x, z } = e.salida;
      avanzarMascota(e, usuario, DT);
      if (e.salida.estado !== 'quieto' && i > 60) {
        const dx = e.salida.x - x;
        const dz = e.salida.z - z;
        if (Math.hypot(dx, dz) > 0.01) {
          const esperado = Math.atan2(dx, dz);
          const dif = Math.atan2(
            Math.sin(e.salida.rumbo - esperado),
            Math.cos(e.salida.rumbo - esperado),
          );
          expect(Math.abs(dif)).toBeLessThan(0.6);
          comprobados++;
        }
      }
    }
    expect(comprobados).toBeGreaterThan(50);
  });

  it('se detiene sin oscilar cuando el avatar para', () => {
    const e = conMascota();
    const usuario = usuarioEn(0, 0, Math.PI / 2, 2.3);
    for (let i = 0; i < 240; i++) {
      usuario.x += 2.3 * DT;
      avanzarMascota(e, usuario, DT);
    }
    usuario.velocidad = 0;
    for (let i = 0; i < 300; i++) avanzarMascota(e, usuario, DT);
    const parada = { ...e.salida };
    expect(parada.estado).toBe('quieto');
    expect(parada.rapidez).toBeLessThan(0.01);
    // Ni vuelve atrás ni se sacude: tres segundos más y no se movió.
    for (let i = 0; i < 180; i++) avanzarMascota(e, usuario, DT);
    expect(distancia(e.salida, parada)).toBeLessThan(0.01);
    expect(distancia(e.salida, usuario)).toBeLessThan(P.umbralInicio);
  });
});

describe('topes de rapidez (el paso del clip)', () => {
  it('nunca supera el tope aunque el avatar corra, y lo alcanza cuando frena', () => {
    const e = conMascota();
    fijarTopes(e, { velMax: 0.8, velCorrer: 1.4 });
    const usuario = usuarioEn(0, 0, Math.PI / 2, 4.8);
    let tope = 0;
    for (let i = 0; i < 120; i++) {
      usuario.x += 4.8 * DT;
      const antes = { x: e.salida.x, z: e.salida.z };
      avanzarMascota(e, usuario, DT);
      tope = Math.max(tope, e.salida.rapidez);
      // Sin teletransportes: el tope se cumple a ras de cada cuadro.
      expect(distancia(e.salida, antes) / DT).toBeLessThan(1.5);
    }
    expect(tope).toBeLessThanOrEqual(1.4 + 1e-6);
    expect(tope).toBeGreaterThan(1);
    usuario.velocidad = 0;
    for (let i = 0; i < 60 * 14; i++) avanzarMascota(e, usuario, DT);
    expect(distancia(e.salida, usuario)).toBeLessThan(P.umbralInicio);
    expect(e.salida.estado).toBe('quieto');
  });

  it('con tope de caminar bajo, corre (estado) solo cuando pasa de ese tope', () => {
    const e = conMascota();
    fijarTopes(e, { velMax: 0.4, velCorrer: 1.2 });
    const usuario = usuarioEn(0, 0, Math.PI / 2, 4.8);
    const vistos = new Set<string>();
    for (let i = 0; i < 240; i++) {
      usuario.x += 4.8 * DT * (i < 60 ? 1 : 0);
      avanzarMascota(e, usuario, DT);
      if (e.salida.rapidez > 1.1) expect(e.salida.estado).toBe('corre');
      vistos.add(e.salida.estado);
    }
    expect(vistos.has('corre')).toBe(true);
  });

  it('un tope mayor que el del avatar no lo sube', () => {
    const e = conMascota();
    fijarTopes(e, { velMax: 50, velCorrer: 50 });
    expect(e.locomocion.velMax).toBe(P.locomocion.velMax);
    expect(e.locomocion.velCorrer).toBe(P.locomocion.velCorrer);
  });
});

describe('colisión', () => {
  it('rodea un muro sin atravesarlo y llega junto al avatar', () => {
    const nav = sala([muro]);
    const usuario = usuarioEn(-4, 0, Math.PI / 2);
    const e = conMascota(nav, usuario);
    // El rodeo es necesario: la recta del punto de partida al de llegada cruza el muro.
    expect(lineaLibre(nav.mapa, -4, 0, 4, 0, P.radio)).toBe(false);
    usuario.x = 4;
    let cruzo = false;
    for (let i = 0; i < 1200; i++) {
      const { x, z } = e.salida;
      avanzarMascota(e, usuario, DT);
      expect(puntoLibre(nav.mapa, e.salida.x, e.salida.z, P.radio, e.salida.y)).toBe(true);
      expect(lineaLibre(nav.mapa, x, z, e.salida.x, e.salida.z, P.radio, e.salida.y)).toBe(true);
      if (e.salida.x > 1 && x < 1) cruzo = true;
    }
    expect(cruzo).toBe(true);
    expect(distancia(e.salida, usuario)).toBeLessThan(P.umbralInicio + 0.5);
  });

  it('nunca atraviesa un muro aunque el avatar esté justo al otro lado', () => {
    const nav = sala([muro]);
    const usuario = usuarioEn(-1.2, 0, Math.PI / 2);
    const e = conMascota(nav, usuario);
    usuario.x = 1.2;
    for (let i = 0; i < 600; i++) {
      const { x, z } = e.salida;
      avanzarMascota(e, usuario, DT);
      expect(lineaLibre(nav.mapa, x, z, e.salida.x, e.salida.z, P.radio, e.salida.y)).toBe(true);
    }
  });
});

describe('sala real', () => {
  it('sigue a un avatar por la oficina sin entrar en un sólido y a su altura', () => {
    const escenario = escenarioPorId('oficina');
    const entrada = escenario.entradas[0]!;
    const mapa = crearMapaDeSuelo(sueloDe(escenario));
    const nav = crearNavegacion(mapa, P.celda, P.radioRuta);
    const avatar = crearAvatar(entrada.x, entrada.z, 0, entrada.y);
    const mando = crearMando();
    const e = crearMascota(nav, entrada);
    for (const zona of escenario.zonas.slice(0, 4)) {
      fijarDestino(mando, (zona.x0 + zona.x1) / 2, (zona.z0 + zona.z1) / 2, true, zona.y);
      for (let i = 0; i < 600; i++) {
        avanzarAvatar(avatar, mando, 0, mapa, nav, PARAMETROS_AVATAR, DT);
        const { x, z, y } = e.salida;
        avanzarMascota(
          e,
          {
            x: avatar.x,
            y: avatar.y,
            z: avatar.z,
            rumbo: avatar.rumbo,
            velocidad: avatar.velocidad,
          },
          DT,
        );
        if (i > 0 && distancia(e.salida, { x, z }) < 1) {
          expect(puntoLibre(mapa, e.salida.x, e.salida.z, P.radio, e.salida.y)).toBe(true);
          expect(lineaLibre(mapa, x, z, e.salida.x, e.salida.z, P.radio, y)).toBe(true);
        }
        expect(Number.isFinite(e.salida.y)).toBe(true);
      }
      expect(Math.abs(e.salida.y - avatar.y)).toBeLessThan(P.toleranciaPiso + 0.01);
    }
  });
});

describe('órdenes de la conducta', () => {
  it('«ir» la lleva a un punto libre y se queda ahí, aunque esté dentro del radio del avatar', () => {
    const usuario = usuarioEn(0, 0);
    const e = conMascota(sala(), usuario);
    const destino = { tipo: 'ir', x: e.salida.x + 1.2, z: e.salida.z + 0.6 } as const;
    for (let i = 0; i < 240; i++) avanzarMascota(e, usuario, DT, destino);
    expect(distancia(e.salida, destino)).toBeLessThan(P.llegada + 0.05);
    expect(e.salida.estado).toBe('quieto');
  });

  it('«ir» no atraviesa un sólido: rodea el muro o se queda sin cruzarlo', () => {
    const nav = sala([muro]);
    const usuario = usuarioEn(-1.5, 0);
    const e = conMascota(nav, usuario);
    for (let i = 0; i < 900; i++) {
      avanzarMascota(e, usuario, DT, { tipo: 'ir', x: 1.5, z: 0 });
      expect(puntoLibre(nav.mapa, e.salida.x, e.salida.z, P.radio, e.salida.y)).toBe(true);
    }
  });

  it('«puesto» la hace volver a su lugar junto al avatar aunque esté dentro del umbral', () => {
    const usuario = usuarioEn(0, 0);
    const e = conMascota(sala(), usuario);
    const lejosDelPuesto = { tipo: 'ir', x: e.salida.x + 1.2, z: e.salida.z } as const;
    for (let i = 0; i < 240; i++) avanzarMascota(e, usuario, DT, lejosDelPuesto);
    for (let i = 0; i < 360; i++) avanzarMascota(e, usuario, DT, { tipo: 'puesto', x: 0, z: 0 });
    expect(Math.abs(distancia(e.salida, usuario) - P.distancia)).toBeLessThan(0.3);
  });

  it('sin orden se comporta como siempre', () => {
    const usuario = usuarioEn(0, 0);
    const e = conMascota(sala(), usuario);
    const antes = { ...e.salida };
    for (let i = 0; i < 120; i++) avanzarMascota(e, usuario, DT, { tipo: 'ninguna', x: 5, z: 5 });
    expect(e.salida.x).toBeCloseTo(antes.x, 6);
    expect(e.salida.z).toBeCloseTo(antes.z, 6);
  });
});
