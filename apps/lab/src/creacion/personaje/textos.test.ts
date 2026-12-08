import { describe, expect, it } from 'vitest';
import type { ServicioPersonajes } from './usePersonajes';
import { avisoDeEnvio, plural, razonNoDisponible, textoDeProgreso } from './textos';

const ok = (
  parcial: Partial<Extract<ServicioPersonajes, { tipo: 'ok' }>> = {},
): ServicioPersonajes => ({
  tipo: 'ok',
  disponible: true,
  simulado: false,
  personajesRestantes: 3,
  bocetosRestantes: 15,
  costoEstimado: 140,
  ...parcial,
});

describe('plural', () => {
  it('usa singular solo con uno', () => {
    expect(plural(1, 'personaje', 'personajes')).toBe('1 personaje');
    expect(plural(0, 'personaje', 'personajes')).toBe('0 personajes');
    expect(plural(15, 'boceto', 'bocetos')).toBe('15 bocetos');
  });
});

describe('razonNoDisponible', () => {
  it('con el servicio listo y cupo no hay razón', () => {
    expect(razonNoDisponible(ok(), 'foto')).toBeNull();
  });

  it('mientras carga no se puede crear, pero no se acusa a nadie', () => {
    expect(razonNoDisponible({ tipo: 'cargando' }, 'foto')).toMatch(/Revisando/);
  });

  it('explica un servidor caído con su razón', () => {
    expect(razonNoDisponible({ tipo: 'caido', razon: 'No se encontró el servidor.' }, 'foto')).toBe(
      'No se encontró el servidor.',
    );
  });

  it('explica la falta de clave y que lo demás sigue funcionando', () => {
    const r = razonNoDisponible(ok({ disponible: false }), 'foto');
    expect(r).toMatch(/clave/);
    expect(r).toMatch(/avatar de bloques/);
  });

  it('el tope de personajes bloquea ambos modos; el de bocetos solo la foto', () => {
    expect(razonNoDisponible(ok({ personajesRestantes: 0 }), 'foto')).toMatch(/tope de personajes/);
    expect(razonNoDisponible(ok({ personajesRestantes: 0 }), 'dibujo')).toMatch(
      /tope de personajes/,
    );
    expect(razonNoDisponible(ok({ bocetosRestantes: 0 }), 'foto')).toMatch(/bocetos/);
    expect(razonNoDisponible(ok({ bocetosRestantes: 0 }), 'dibujo')).toBeNull();
  });

  it('en modo de prueba no hay topes: no se gasta nada', () => {
    expect(
      razonNoDisponible(
        ok({ simulado: true, personajesRestantes: 0, bocetosRestantes: 0 }),
        'foto',
      ),
    ).toBeNull();
  });
});

describe('avisoDeEnvio', () => {
  const ENVIO = 'Tu imagen se envía a Tripo, un servicio externo, para crear el personaje.';

  it('con foto dice adónde va la imagen y cuenta personajes y bocetos', () => {
    expect(avisoDeEnvio(ok(), 'foto')).toBe(`${ENVIO} Hoy te quedan 3 personajes y 15 bocetos.`);
    expect(avisoDeEnvio(ok({ personajesRestantes: 1, bocetosRestantes: 1 }), 'foto')).toBe(
      `${ENVIO} Hoy te queda 1 personaje y 1 boceto.`,
    );
  });

  it('con dibujo solo cuenta personajes (el dibujo es su propio boceto)', () => {
    expect(avisoDeEnvio(ok(), 'dibujo')).toBe(`${ENVIO} Hoy te quedan 3 personajes.`);
  });

  it('mientras no se sabe el cupo igual avisa adónde va la imagen', () => {
    expect(avisoDeEnvio({ tipo: 'cargando' }, 'foto')).toBe(ENVIO);
  });

  it('en modo de prueba no dice que se envía: no sale del equipo', () => {
    const aviso = avisoDeEnvio(ok({ simulado: true }), 'foto');
    expect(aviso).toMatch(/Modo de prueba/);
    expect(aviso).not.toMatch(/se envía/);
  });
});

describe('textoDeProgreso', () => {
  it('dice la etapa en lenguaje llano', () => {
    expect(textoDeProgreso('modelando')).toBe('Modelando tu personaje');
    expect(textoDeProgreso('esqueleto')).toBe('Armando su esqueleto');
    expect(textoDeProgreso('animando')).toBe('Enseñándole a moverse');
  });
});
