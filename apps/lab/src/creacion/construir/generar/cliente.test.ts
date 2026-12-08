import { describe, expect, it, vi } from 'vitest';
import {
  consultarEstado,
  esperarObjeto,
  ErrorGeneracion,
  pedirObjeto,
  type Avance,
} from './cliente';

const ID = 'a1b2c3d4e5f60718293a4b5c';

type Respuesta = { status: number; cuerpo?: unknown } | Error;

/** `fetch` falso que distingue la ruta y el método; cada ruta consume su cola de respuestas. */
function fetchFalso(rutas: Record<string, Respuesta[]>) {
  const llamadas: string[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const clave = `${init?.method ?? 'GET'} ${url}`;
    llamadas.push(clave);
    const cola = rutas[clave];
    const r = cola && cola.length > 1 ? cola.shift() : cola?.[0];
    if (!r) return new Response('{}', { status: 404 });
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.cuerpo ?? {}), { status: r.status });
  });
  return { fn: fn as unknown as typeof fetch, llamadas };
}

const sinEspera = () => Promise.resolve();

describe('consultarEstado', () => {
  it('lee disponibilidad, cupo y modo simulado', async () => {
    const { fn } = fetchFalso({
      'GET /api/tripo/estado': [
        { status: 200, cuerpo: { disponible: true, restantesHoy: 7, simulado: false } },
      ],
    });
    await expect(consultarEstado({ fetch: fn })).resolves.toEqual({
      disponible: true,
      restantesHoy: 7,
      simulado: false,
    });
  });

  it('sin servidor responde un error en español', async () => {
    const { fn } = fetchFalso({ 'GET /api/tripo/estado': [new TypeError('fallo')] });
    await expect(consultarEstado({ fetch: fn })).rejects.toMatchObject({
      codigo: 'sin-servidor',
      message: expect.stringContaining('servidor de objetos'),
    });
  });
});

describe('pedirObjeto', () => {
  it('devuelve el id con 202', async () => {
    const { fn, llamadas } = fetchFalso({
      'POST /api/tripo/objetos': [{ status: 202, cuerpo: { id: ID, estado: 'imagen' } }],
    });
    await expect(pedirObjeto('una máquina de café', { fetch: fn })).resolves.toBe(ID);
    expect(llamadas).toEqual(['POST /api/tripo/objetos']);
  });

  it.each([
    [
      400,
      { error: 'texto-invalido', mensaje: 'Describe el objeto en 3 a 200 caracteres.' },
      'texto-invalido',
      'Describe el objeto en 3 a 200 caracteres.',
    ],
    [413, { error: 'cuerpo-demasiado-grande' }, 'cuerpo-grande', 'demasiado larga'],
    [
      429,
      { error: 'tope-diario', mensaje: 'Llegaste al tope de 10 objetos por hoy. Vuelve mañana.' },
      'tope-diario',
      'tope de 10',
    ],
    [503, { error: 'sin-clave' }, 'sin-clave', 'clave de generación'],
    [503, { error: 'registro-no-disponible' }, 'sin-servicio', 'no está disponible'],
    [500, { error: 'interno' }, 'servidor', 'Inténtalo de nuevo'],
  ])('traduce el %s a un mensaje en español', async (status, cuerpo, codigo, texto) => {
    const { fn } = fetchFalso({ 'POST /api/tripo/objetos': [{ status, cuerpo }] });
    const e = await pedirObjeto('algo', { fetch: fn }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorGeneracion);
    expect(e).toMatchObject({ codigo });
    expect((e as Error).message).toContain(texto);
  });

  it('una caída de red avisa que no hay servidor', async () => {
    const { fn } = fetchFalso({ 'POST /api/tripo/objetos': [new TypeError('x')] });
    await expect(pedirObjeto('algo', { fetch: fn })).rejects.toMatchObject({
      codigo: 'sin-servidor',
    });
  });

  it('una respuesta 202 sin id válido es un error, no un objeto', async () => {
    const { fn } = fetchFalso({
      'POST /api/tripo/objetos': [{ status: 202, cuerpo: { id: '../x' } }],
    });
    await expect(pedirObjeto('algo', { fetch: fn })).rejects.toMatchObject({ codigo: 'servidor' });
  });
});

describe('esperarObjeto', () => {
  const ruta = `GET /api/tripo/objetos/${ID}`;

  it('sondea hasta listo y avisa cada avance', async () => {
    const { fn, llamadas } = fetchFalso({
      [ruta]: [
        { status: 200, cuerpo: { id: ID, estado: 'imagen', progreso: 10 } },
        { status: 200, cuerpo: { id: ID, estado: 'modelo', progreso: 55 } },
        {
          status: 200,
          cuerpo: {
            id: ID,
            estado: 'listo',
            progreso: 100,
            url: `/api/tripo/objetos/${ID}/modelo.glb`,
          },
        },
      ],
    });
    const avances: Avance[] = [];
    const r = await esperarObjeto(ID, {
      fetch: fn,
      dormir: sinEspera,
      alAvance: (a) => avances.push(a),
    });
    expect(r).toEqual({ url: `/api/tripo/objetos/${ID}/modelo.glb` });
    expect(avances).toEqual([
      { estado: 'imagen', progreso: 10 },
      { estado: 'modelo', progreso: 55 },
    ]);
    expect(llamadas).toHaveLength(3);
  });

  it('un trabajo fallido entrega el mensaje en español del servidor', async () => {
    const { fn } = fetchFalso({
      [ruta]: [
        {
          status: 200,
          cuerpo: {
            id: ID,
            estado: 'error',
            progreso: 20,
            error: 'Tripo no tiene créditos suficientes.',
          },
        },
      ],
    });
    await expect(esperarObjeto(ID, { fetch: fn, dormir: sinEspera })).rejects.toMatchObject({
      codigo: 'fallo',
      message: 'Tripo no tiene créditos suficientes.',
    });
  });

  it('si el servidor perdió el trabajo (404) lo dice', async () => {
    const { fn } = fetchFalso({ [ruta]: [{ status: 404, cuerpo: { error: 'no-existe' } }] });
    await expect(esperarObjeto(ID, { fetch: fn, dormir: sinEspera })).rejects.toMatchObject({
      codigo: 'perdido',
    });
  });

  it('un listo sin la url esperada se rechaza', async () => {
    const { fn } = fetchFalso({
      [ruta]: [
        {
          status: 200,
          cuerpo: { id: ID, estado: 'listo', progreso: 100, url: 'https://otro.host/x.glb' },
        },
      ],
    });
    await expect(esperarObjeto(ID, { fetch: fn, dormir: sinEspera })).rejects.toMatchObject({
      codigo: 'servidor',
    });
  });

  it('cancelar corta el sondeo sin otra consulta', async () => {
    const { fn, llamadas } = fetchFalso({
      [ruta]: [{ status: 200, cuerpo: { id: ID, estado: 'modelo', progreso: 30 } }],
    });
    const control = new AbortController();
    const dormir = vi.fn(async () => {
      control.abort();
    });
    await expect(
      esperarObjeto(ID, { fetch: fn, dormir, senal: control.signal }),
    ).rejects.toMatchObject({ codigo: 'cancelado' });
    expect(llamadas).toHaveLength(1);
  });

  it('con la señal ya cancelada ni siquiera consulta', async () => {
    const { fn, llamadas } = fetchFalso({});
    const control = new AbortController();
    control.abort();
    await expect(
      esperarObjeto(ID, { fetch: fn, dormir: sinEspera, senal: control.signal }),
    ).rejects.toMatchObject({ codigo: 'cancelado' });
    expect(llamadas).toHaveLength(0);
  });

  it('cancelar mientras el pedido viaja se reporta como cancelado', async () => {
    const control = new AbortController();
    const fn = vi.fn(async (_u: string, init?: RequestInit) => {
      control.abort();
      if (init?.signal?.aborted) throw new DOMException('abortado', 'AbortError');
      return new Response('{}');
    }) as unknown as typeof fetch;
    await expect(pedirObjeto('algo', { fetch: fn, senal: control.signal })).rejects.toMatchObject({
      codigo: 'cancelado',
    });
  });
});
