import { describe, expect, it, vi } from 'vitest';
import {
  borrarPersonaje,
  confirmarPersonaje,
  consultarEstadoPersonajes,
  crearPersonaje,
  ErrorPersonaje,
  listarPersonajes,
  obtenerPersonaje,
  repetirBoceto,
  seguirPersonaje,
  validarDimensiones,
  validarImagenLocal,
  type VistaPersonaje,
} from './cliente';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const BASE = `/api/tripo/personajes/${ID}`;

type Respuesta = { status: number; cuerpo?: unknown } | Error;

/** `fetch` falso: cada ruta consume su cola de respuestas y la última se repite. */
function fetchFalso(rutas: Record<string, Respuesta[]>) {
  const llamadas: { clave: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const clave = `${init?.method ?? 'GET'} ${url}`;
    llamadas.push({ clave, init });
    const cola = rutas[clave];
    const r = cola && cola.length > 1 ? cola.shift() : cola?.[0];
    if (!r) return new Response('{}', { status: 404 });
    if (r instanceof Error) throw r;
    const sinCuerpo = r.status === 204;
    return new Response(sinCuerpo ? null : JSON.stringify(r.cuerpo ?? {}), { status: r.status });
  });
  return { fn: fn as unknown as typeof fetch, llamadas };
}

const vista = (parcial: Record<string, unknown> = {}) => ({
  id: ID,
  estado: 'estilizando',
  etapa: 'boceto',
  avance: 20,
  ...parcial,
});
const sinEspera = () => Promise.resolve();

describe('consultarEstadoPersonajes', () => {
  it('lee disponibilidad, modo simulado y los cupos de personajes', async () => {
    const { fn } = fetchFalso({
      'GET /api/tripo/estado': [
        {
          status: 200,
          cuerpo: {
            disponible: true,
            restantesHoy: 10,
            simulado: true,
            personajes: { restantesHoy: 2, bocetosRestantesHoy: 11, costoEstimado: 140 },
          },
        },
      ],
    });
    await expect(consultarEstadoPersonajes({ fetch: fn })).resolves.toEqual({
      disponible: true,
      simulado: true,
      personajesRestantes: 2,
      bocetosRestantes: 11,
      costoEstimado: 140,
    });
  });

  it('un servidor sin la sección de personajes cuenta como no disponible', async () => {
    const { fn } = fetchFalso({
      'GET /api/tripo/estado': [
        { status: 200, cuerpo: { disponible: true, restantesHoy: 1, simulado: false } },
      ],
    });
    await expect(consultarEstadoPersonajes({ fetch: fn })).rejects.toMatchObject({
      codigo: 'sin-servidor',
    });
  });

  it('sin servidor responde un error en español', async () => {
    const { fn } = fetchFalso({ 'GET /api/tripo/estado': [new TypeError('x')] });
    await expect(consultarEstadoPersonajes({ fetch: fn })).rejects.toMatchObject({
      codigo: 'sin-servidor',
      message: expect.stringContaining('servidor'),
    });
  });
});

describe('crearPersonaje', () => {
  it('envía la imagen y el modo en un formulario y devuelve el id', async () => {
    const { fn, llamadas } = fetchFalso({
      'POST /api/tripo/personajes': [{ status: 202, cuerpo: { id: ID } }],
    });
    const imagen = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const id = await crearPersonaje(
      { imagen, modo: 'foto', descripcion: ' con lentes ' },
      { fetch: fn },
    );
    expect(id).toBe(ID);
    const cuerpo = llamadas[0]!.init!.body as FormData;
    expect(cuerpo.get('modo')).toBe('foto');
    expect(cuerpo.get('descripcion')).toBe('con lentes');
    expect(cuerpo.get('imagen')).toBeInstanceOf(Blob);
  });

  it('sin descripción no la envía', async () => {
    const { fn, llamadas } = fetchFalso({
      'POST /api/tripo/personajes': [{ status: 202, cuerpo: { id: ID } }],
    });
    await crearPersonaje(
      { imagen: new Blob(['x']), modo: 'dibujo', descripcion: '  ' },
      { fetch: fn },
    );
    expect((llamadas[0]!.init!.body as FormData).has('descripcion')).toBe(false);
  });

  it('el tope diario conserva el cupo y el mensaje del servidor', async () => {
    const { fn } = fetchFalso({
      'POST /api/tripo/personajes': [
        {
          status: 429,
          cuerpo: {
            error: 'tope-diario',
            cupo: 'bocetos',
            mensaje: 'Llegaste al tope de 15 bocetos.',
          },
        },
      ],
    });
    await expect(
      crearPersonaje({ imagen: new Blob(['x']), modo: 'foto' }, { fetch: fn }),
    ).rejects.toMatchObject({
      codigo: 'tope-diario',
      cupo: 'bocetos',
      message: 'Llegaste al tope de 15 bocetos.',
    });
  });

  it('sin clave y servicio caído se explican distinto', async () => {
    const sinClave = fetchFalso({
      'POST /api/tripo/personajes': [{ status: 503, cuerpo: { error: 'sin-clave' } }],
    });
    await expect(
      crearPersonaje({ imagen: new Blob(['x']), modo: 'foto' }, { fetch: sinClave.fn }),
    ).rejects.toMatchObject({ codigo: 'sin-clave' });
    const caido = fetchFalso({
      'POST /api/tripo/personajes': [{ status: 503, cuerpo: { error: 'registro-no-disponible' } }],
    });
    await expect(
      crearPersonaje({ imagen: new Blob(['x']), modo: 'foto' }, { fetch: caido.fn }),
    ).rejects.toMatchObject({ codigo: 'sin-servicio' });
  });

  it('una imagen rechazada muestra el mensaje del servidor', async () => {
    const { fn } = fetchFalso({
      'POST /api/tripo/personajes': [
        { status: 400, cuerpo: { error: 'imagen-invalida', mensaje: 'La imagen es muy pequeña.' } },
      ],
    });
    await expect(
      crearPersonaje({ imagen: new Blob(['x']), modo: 'foto' }, { fetch: fn }),
    ).rejects.toMatchObject({ codigo: 'rechazado', message: 'La imagen es muy pequeña.' });
  });

  it('un id que no es el esperado no se acepta', async () => {
    const { fn } = fetchFalso({
      'POST /api/tripo/personajes': [{ status: 202, cuerpo: { id: '../x' } }],
    });
    await expect(
      crearPersonaje({ imagen: new Blob(['x']), modo: 'foto' }, { fetch: fn }),
    ).rejects.toMatchObject({ codigo: 'servidor' });
  });
});

describe('obtenerPersonaje y listarPersonajes', () => {
  it('lee la vista con sus archivos propios', async () => {
    const { fn } = fetchFalso({
      [`GET ${BASE}`]: [
        {
          status: 200,
          cuerpo: vista({
            estado: 'listo',
            etapa: 'animaciones',
            avance: 100,
            nombre: 'Lía',
            bocetoUrl: `${BASE}/boceto.png`,
            personaje: { url: `${BASE}/modelo.glb`, clipsExtra: `${BASE}/extras.glb`, alto: 1.7 },
          }),
        },
      ],
    });
    await expect(obtenerPersonaje(ID, { fetch: fn })).resolves.toEqual({
      id: ID,
      nombre: 'Lía',
      estado: 'listo',
      etapa: 'animaciones',
      avance: 100,
      bocetoUrl: `${BASE}/boceto.png`,
      personaje: { url: `${BASE}/modelo.glb`, clipsExtra: `${BASE}/extras.glb`, alto: 1.7 },
    });
  });

  it('un 404 devuelve null: el servidor ya no lo conoce', async () => {
    const { fn } = fetchFalso({
      [`GET ${BASE}`]: [{ status: 404, cuerpo: { error: 'no-existe' } }],
    });
    await expect(obtenerPersonaje(ID, { fetch: fn })).resolves.toBeNull();
  });

  it('descarta un GLB que no apunta a la ruta propia del personaje', async () => {
    const { fn } = fetchFalso({
      [`GET ${BASE}`]: [
        {
          status: 200,
          cuerpo: vista({
            estado: 'listo',
            personaje: { url: 'https://otro.example/modelo.glb', alto: 1.7 },
          }),
        },
      ],
    });
    await expect(obtenerPersonaje(ID, { fetch: fn })).rejects.toMatchObject({ codigo: 'servidor' });
  });

  it('el listado es un arreglo directo y omite lo que no es válido', async () => {
    const ok = vista({
      estado: 'listo',
      personaje: { url: `${BASE}/modelo.glb`, alto: 1.7 },
    });
    const { fn } = fetchFalso({
      'GET /api/tripo/personajes': [{ status: 200, cuerpo: [ok, { id: 'x' }, 7] }],
    });
    const lista = await listarPersonajes({ fetch: fn });
    expect(lista.map((p) => p.id)).toEqual([ID]);
  });
});

describe('acciones sobre un personaje', () => {
  it('repetir el boceto envía la descripción', async () => {
    const { fn, llamadas } = fetchFalso({
      [`POST ${BASE}/boceto`]: [{ status: 202, cuerpo: vista() }],
    });
    await repetirBoceto(ID, 'más sonriente', { fetch: fn });
    expect(JSON.parse(llamadas[0]!.init!.body as string)).toEqual({ descripcion: 'más sonriente' });
  });

  it('un tope de bocetos al repetir llega como tope-diario', async () => {
    const { fn } = fetchFalso({
      [`POST ${BASE}/boceto`]: [
        { status: 429, cuerpo: { error: 'tope-diario', cupo: 'bocetos', mensaje: 'Tope.' } },
      ],
    });
    await expect(repetirBoceto(ID, undefined, { fetch: fn })).rejects.toMatchObject({
      codigo: 'tope-diario',
      cupo: 'bocetos',
    });
  });

  it('confirmar envía el nombre; reintentar una etapa no lo pide', async () => {
    const { fn, llamadas } = fetchFalso({
      [`POST ${BASE}/confirmar`]: [{ status: 202, cuerpo: vista({ estado: 'modelando' }) }],
    });
    await confirmarPersonaje(ID, 'Lía', { fetch: fn });
    await confirmarPersonaje(ID, undefined, { fetch: fn });
    expect(JSON.parse(llamadas[0]!.init!.body as string)).toEqual({ nombre: 'Lía' });
    expect(JSON.parse(llamadas[1]!.init!.body as string)).toEqual({});
  });

  it('un conflicto de estado muestra el mensaje del servidor', async () => {
    const { fn } = fetchFalso({
      [`POST ${BASE}/confirmar`]: [
        { status: 409, cuerpo: { error: 'en-curso', mensaje: 'Todavía se está generando.' } },
      ],
    });
    await expect(confirmarPersonaje(ID, 'Lía', { fetch: fn })).rejects.toMatchObject({
      codigo: 'conflicto',
      message: 'Todavía se está generando.',
    });
  });

  it('borrar acepta 204 y también un personaje que ya no está', async () => {
    const { fn } = fetchFalso({ [`DELETE ${BASE}`]: [{ status: 204 }] });
    await expect(borrarPersonaje(ID, { fetch: fn })).resolves.toBeUndefined();
    const perdido = fetchFalso({ [`DELETE ${BASE}`]: [{ status: 404 }] });
    await expect(borrarPersonaje(ID, { fetch: perdido.fn })).resolves.toBeUndefined();
  });

  it('borrar mientras corre una etapa explica por qué no se puede', async () => {
    const { fn } = fetchFalso({
      [`DELETE ${BASE}`]: [
        { status: 409, cuerpo: { error: 'en-curso', mensaje: 'Se está generando.' } },
      ],
    });
    await expect(borrarPersonaje(ID, { fetch: fn })).rejects.toMatchObject({ codigo: 'conflicto' });
  });
});

describe('seguirPersonaje', () => {
  it('consulta hasta el boceto y avisa cada vista', async () => {
    const { fn } = fetchFalso({
      [`GET ${BASE}`]: [
        { status: 200, cuerpo: vista({ avance: 10 }) },
        { status: 200, cuerpo: vista({ avance: 70 }) },
        {
          status: 200,
          cuerpo: vista({ estado: 'boceto-listo', avance: 100, bocetoUrl: `${BASE}/boceto.png` }),
        },
      ],
    });
    const vistas: VistaPersonaje[] = [];
    const final = await seguirPersonaje(ID, {
      fetch: fn,
      dormir: sinEspera,
      alVista: (v) => vistas.push(v),
    });
    expect(vistas.map((v) => v.avance)).toEqual([10, 70, 100]);
    expect(final.estado).toBe('boceto-listo');
  });

  it('también se detiene en fallido, con su mensaje', async () => {
    const { fn } = fetchFalso({
      [`GET ${BASE}`]: [
        { status: 200, cuerpo: vista({ estado: 'fallido', error: 'Tripo tardó demasiado.' }) },
      ],
    });
    const final = await seguirPersonaje(ID, { fetch: fn, dormir: sinEspera });
    expect(final).toMatchObject({ estado: 'fallido', error: 'Tripo tardó demasiado.' });
  });

  it('un 404 es un personaje perdido', async () => {
    const { fn } = fetchFalso({ [`GET ${BASE}`]: [{ status: 404 }] });
    await expect(seguirPersonaje(ID, { fetch: fn, dormir: sinEspera })).rejects.toMatchObject({
      codigo: 'perdido',
    });
  });

  it('una señal cancelada corta la espera sin error de red', async () => {
    const control = new AbortController();
    const { fn } = fetchFalso({ [`GET ${BASE}`]: [{ status: 200, cuerpo: vista() }] });
    const espera = seguirPersonaje(ID, {
      fetch: fn,
      senal: control.signal,
      dormir: async () => control.abort(),
    });
    await expect(espera).rejects.toMatchObject({ codigo: 'cancelado' });
  });
});

describe('validación de la imagen antes de subirla', () => {
  it('acepta PNG y JPEG dentro del tope', () => {
    expect(validarImagenLocal({ tipo: 'image/png', bytes: 1000 })).toBeNull();
    expect(validarImagenLocal({ tipo: 'image/jpeg', bytes: 20 * 1024 * 1024 })).toBeNull();
  });

  it('rechaza otros formatos y lo que pesa demasiado, en español', () => {
    expect(validarImagenLocal({ tipo: 'image/gif', bytes: 10 })).toMatch(/PNG o JPG/);
    expect(validarImagenLocal({ tipo: 'application/pdf', bytes: 10 })).toMatch(/PNG o JPG/);
    expect(validarImagenLocal({ tipo: 'image/png', bytes: 21 * 1024 * 1024 })).toMatch(/pesa/);
    expect(validarImagenLocal({ tipo: 'image/png', bytes: 0 })).toMatch(/vacía/);
  });

  it('exige lado mínimo y una proporción de hasta 1 a 3', () => {
    expect(validarDimensiones({ ancho: 800, alto: 1200 })).toBeNull();
    expect(validarDimensiones({ ancho: 30, alto: 900 })).toMatch(/pequeña/);
    expect(validarDimensiones({ ancho: 100, alto: 400 })).toMatch(/proporción/);
    expect(validarDimensiones({ ancho: 400, alto: 100 })).toMatch(/proporción/);
  });
});

describe('ErrorPersonaje', () => {
  it('lleva un código para la interfaz', () => {
    const e = new ErrorPersonaje('perdido', 'Se perdió.');
    expect(e).toBeInstanceOf(Error);
    expect(e.codigo).toBe('perdido');
  });
});
