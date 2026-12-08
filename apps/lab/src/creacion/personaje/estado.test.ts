import { describe, expect, it } from 'vitest';
import type { VistaPersonaje } from './cliente';
import {
  accionDeReintento,
  enCurso,
  estadoInicial,
  pasosDeGeneracion,
  reducirProceso,
  seguirConsultando,
  textoDeEspera,
  type EstadoProceso,
} from './estado';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const BASE = `/api/tripo/personajes/${ID}`;
const vista = (parcial: Partial<VistaPersonaje> = {}): VistaPersonaje => ({
  id: ID,
  estado: 'estilizando',
  etapa: 'boceto',
  avance: 10,
  ...parcial,
});
const en = (...acciones: Parameters<typeof reducirProceso>[1][]): EstadoProceso =>
  acciones.reduce(reducirProceso, estadoInicial);

describe('reducirProceso: subir y boceto', () => {
  it('pasa de subir a boceto listo con la vista del servidor', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ avance: 40 }) },
      {
        tipo: 'vista',
        vista: vista({ estado: 'boceto-listo', avance: 100, bocetoUrl: `${BASE}/boceto.png` }),
      },
    );
    expect(e.fase).toBe('boceto');
    expect(e.vista?.bocetoUrl).toBe(`${BASE}/boceto.png`);
    expect(e.modo).toBe('foto');
  });

  it('no sube dos veces a la vez', () => {
    const e = en({ tipo: 'subir', modo: 'foto' });
    expect(reducirProceso(e, { tipo: 'subir', modo: 'dibujo' })).toBe(e);
    expect(e.fase).toBe('subiendo');
  });

  it('un error al subir vuelve al reposo con su mensaje, sin id', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'error-subida', mensaje: 'Llegaste al tope de bocetos.' },
    );
    expect(e).toMatchObject({ fase: 'reposo', id: null, mensaje: 'Llegaste al tope de bocetos.' });
  });

  it('el avance de una etapa no retrocede con una vista atrasada', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ avance: 66 }) },
      { tipo: 'vista', vista: vista({ avance: 34 }) },
    );
    expect(e.vista?.avance).toBe(66);
  });

  it('una vista de otro personaje se ignora', () => {
    const e = en({ tipo: 'subir', modo: 'foto' }, { tipo: 'creado', id: ID });
    const otra = reducirProceso(e, {
      tipo: 'vista',
      vista: vista({ id: 'ffffffffffffffffffffffff', estado: 'listo' }),
    });
    expect(otra).toBe(e);
  });

  it('repetir el boceto reinicia el avance y vuelve a estilizar', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      {
        tipo: 'vista',
        vista: vista({ estado: 'boceto-listo', avance: 100, bocetoUrl: `${BASE}/boceto.png` }),
      },
      { tipo: 'repetir' },
    );
    expect(e.fase).toBe('estilizando');
    expect(e.vista?.avance).toBe(0);
    expect(e.vista?.bocetoUrl).toBeUndefined();
  });

  it('el tope de bocetos al repetir deja el boceto a la vista con el aviso', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ estado: 'boceto-listo', avance: 100 }) },
      { tipo: 'error-accion', mensaje: 'Llegaste al tope de 15 bocetos.' },
    );
    expect(e.fase).toBe('boceto');
    expect(e.mensaje).toBe('Llegaste al tope de 15 bocetos.');
  });
});

describe('reducirProceso: aprobar y generar', () => {
  const conBoceto = en(
    { tipo: 'subir', modo: 'foto' },
    { tipo: 'creado', id: ID },
    {
      tipo: 'vista',
      vista: vista({ estado: 'boceto-listo', avance: 100, bocetoUrl: `${BASE}/boceto.png` }),
    },
  );

  it('aprobar pasa a generar con el nombre elegido, sin esperar al servidor', () => {
    const e = reducirProceso(conBoceto, { tipo: 'aprobar', nombre: 'Lía' });
    expect(e.fase).toBe('generando');
    expect(e.nombre).toBe('Lía');
    expect(e.mensaje).toBeNull();
    expect(e.vista?.estado).toBe('modelando');
  });

  it('sigue las etapas del servidor y termina en listo', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ estado: 'boceto-listo', avance: 100 }) },
      { tipo: 'aprobar', nombre: 'Lía' },
      { tipo: 'vista', vista: vista({ estado: 'esqueleto', etapa: 'esqueleto', avance: 50 }) },
      { tipo: 'vista', vista: vista({ estado: 'animando', etapa: 'animaciones', avance: 70 }) },
      {
        tipo: 'vista',
        vista: vista({
          estado: 'listo',
          etapa: 'animaciones',
          avance: 100,
          nombre: 'Lía',
          personaje: { url: `${BASE}/modelo.glb`, alto: 1.7 },
        }),
      },
    );
    expect(e.fase).toBe('listo');
    expect(e.vista?.personaje?.url).toBe(`${BASE}/modelo.glb`);
  });

  it('el avance global no retrocede entre etapas (aprobar parte de 0, no vuelve a 0)', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ estado: 'boceto-listo', avance: 100 }) },
      { tipo: 'aprobar', nombre: 'Lía' },
      { tipo: 'vista', vista: vista({ estado: 'modelando', etapa: 'modelo', avance: 30 }) },
      { tipo: 'vista', vista: vista({ estado: 'modelando', etapa: 'modelo', avance: 10 }) },
    );
    expect(e.vista?.avance).toBe(30);
  });

  it('un fallo conserva la etapa y se reintenta confirmando, no subiendo otra vez', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ estado: 'boceto-listo', avance: 100 }) },
      { tipo: 'aprobar', nombre: 'Lía' },
      {
        tipo: 'vista',
        vista: vista({
          estado: 'fallido',
          etapa: 'esqueleto',
          avance: 45,
          error: 'Tripo tardó demasiado.',
        }),
      },
    );
    expect(e.fase).toBe('fallido');
    expect(accionDeReintento(e)).toBe('confirmar');
    expect(e.vista?.error).toBe('Tripo tardó demasiado.');
  });

  it('un boceto fallido se reintenta repitiendo el boceto', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      {
        tipo: 'vista',
        vista: vista({
          estado: 'fallido',
          etapa: 'boceto',
          avance: 20,
          error: 'Tripo no aceptó la imagen.',
        }),
      },
    );
    expect(accionDeReintento(e)).toBe('boceto');
  });

  it('reintentar vuelve a la etapa que iba, sin reiniciar el avance', () => {
    const fallido = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ estado: 'boceto-listo', avance: 100 }) },
      { tipo: 'aprobar', nombre: 'Lía' },
      {
        tipo: 'vista',
        vista: vista({ estado: 'fallido', etapa: 'esqueleto', avance: 45, error: 'x' }),
      },
    );
    const e = reducirProceso(fallido, { tipo: 'reintentar' });
    expect(e.fase).toBe('generando');
    expect(e.vista?.avance).toBe(45);
    expect(e.vista?.error).toBeUndefined();
  });
});

describe('reducirProceso: retoma, pérdida y red', () => {
  it('retomar toma la vista que ya existe en el servidor', () => {
    const e = reducirProceso(estadoInicial, {
      tipo: 'retomar',
      vista: vista({ estado: 'animando', etapa: 'animaciones', avance: 70, nombre: 'Lía' }),
    });
    expect(e).toMatchObject({ fase: 'generando', id: ID, nombre: 'Lía' });
  });

  it('retomar un personaje listo lo deja listo para usar', () => {
    const e = reducirProceso(estadoInicial, {
      tipo: 'retomar',
      vista: vista({
        estado: 'listo',
        avance: 100,
        personaje: { url: `${BASE}/modelo.glb`, alto: 1.7 },
      }),
    });
    expect(e.fase).toBe('listo');
  });

  it('perdido vuelve al reposo con el aviso y sin id', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'perdido', mensaje: 'El servidor perdió tu personaje.' },
    );
    expect(e).toMatchObject({
      fase: 'reposo',
      id: null,
      mensaje: 'El servidor perdió tu personaje.',
    });
  });

  it('un corte de red conserva la fase y deja avisar que se perdió la conexión', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'vista', vista: vista({ estado: 'modelando', etapa: 'modelo', avance: 20 }) },
      { tipo: 'sin-conexion', mensaje: 'Se cortó la conexión.' },
    );
    expect(e.fase).toBe('generando');
    expect(e.sinConexion).toBe(true);
    expect(seguirConsultando(e)).toBe(false);
    const de_vuelta = reducirProceso(e, {
      tipo: 'vista',
      vista: vista({ estado: 'modelando', etapa: 'modelo', avance: 40 }),
    });
    expect(de_vuelta.sinConexion).toBe(false);
  });

  it('reconectar permite volver a consultar tras un corte', () => {
    const cortado = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'sin-conexion', mensaje: 'Se cortó la conexión.' },
    );
    const e = reducirProceso(cortado, { tipo: 'reconectar' });
    expect(e).toMatchObject({ sinConexion: false, mensaje: null });
    expect(seguirConsultando(e)).toBe(true);
  });

  it('descartar vuelve al estado inicial', () => {
    const e = en(
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
      { tipo: 'descartar' },
    );
    expect(e).toEqual(estadoInicial);
  });
});

describe('ayudas de la interfaz', () => {
  it('consulta al servidor solo mientras algo corre allá', () => {
    expect(seguirConsultando(estadoInicial)).toBe(false);
    const estiliza = en({ tipo: 'subir', modo: 'foto' }, { tipo: 'creado', id: ID });
    expect(seguirConsultando(estiliza)).toBe(true);
    const boceto = reducirProceso(estiliza, {
      tipo: 'vista',
      vista: vista({ estado: 'boceto-listo', avance: 100 }),
    });
    expect(seguirConsultando(boceto)).toBe(false);
    expect(enCurso(boceto)).toBe(false);
    expect(enCurso(estiliza)).toBe(true);
  });

  it('el texto de espera del boceto cambia con el tiempo', () => {
    const textos = [0, 8, 16, 26].map(textoDeEspera);
    expect(new Set(textos).size).toBe(4);
    expect(textoDeEspera(500)).toBe(textos[3]);
  });

  it('marca las tres etapas de la generación: hechas, actual y pendientes', () => {
    const modelo = pasosDeGeneracion('modelando');
    expect(modelo.map((p) => p.estado)).toEqual(['actual', 'pendiente', 'pendiente']);
    const esqueleto = pasosDeGeneracion('esqueleto');
    expect(esqueleto.map((p) => p.estado)).toEqual(['hecho', 'actual', 'pendiente']);
    const listo = pasosDeGeneracion('listo');
    expect(listo.map((p) => p.estado)).toEqual(['hecho', 'hecho', 'hecho']);
    expect(modelo.map((p) => p.texto)).toEqual(['Modelando', 'Esqueleto', 'Animando']);
  });
});
