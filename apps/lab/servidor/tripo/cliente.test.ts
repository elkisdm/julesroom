import { describe, expect, it } from 'vitest';
import { crearClienteTripo, ErrorTripo } from './cliente';
import { configurarTripo } from './config';
import {
  crearTripoFalso,
  pngFalso,
  TAREA_IMAGEN,
  TAREA_MODELO,
  URL_BOCETO,
  URL_MODELO,
  type GuionFalso,
} from './tripoFalso';

const CLAVE = 'tsk_prueba-NO-REAL-6b1f0c2e9a';

function montar(guion: Partial<GuionFalso> = {}, maxModeloBytes = 1000) {
  const falso = crearTripoFalso({ clave: CLAVE, ...guion });
  const cliente = crearClienteTripo({
    clave: CLAVE,
    fetch: falso.fetch,
    config: configurarTripo({ maxModeloBytes }),
  });
  return { falso, cliente };
}

async function fallo(promesa: Promise<unknown>): Promise<ErrorTripo> {
  try {
    await promesa;
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorTripo);
    return e as ErrorTripo;
  }
  throw new Error('se esperaba un ErrorTripo');
}

const errorTripo = (code: number, message = 'detalle') => ({
  crearImagen: { http: 400, json: { code, message } },
});

describe('crearClienteTripo: creación de tareas', () => {
  it('pide la imagen con el texto más el bloque de estilo y devuelve su tarea', async () => {
    const { cliente, falso } = montar();
    expect(await cliente.crearImagen('una lámpara')).toBe(TAREA_IMAGEN);
    expect(falso.llamadas[0]!.autorizacion).toBe(`Bearer ${CLAVE}`);
    expect((falso.llamadas[0]!.cuerpo as { prompt: string }).prompt).toMatch(/^una lámpara\. /);
  });

  it('pide el modelo a partir de la tarea de imagen', async () => {
    const { cliente } = montar();
    expect(await cliente.crearModelo(TAREA_IMAGEN)).toBe(TAREA_MODELO);
  });

  it.each([
    [2010, 'sin-creditos'],
    [2008, 'contenido'],
    [1007, 'saturado'],
    [2000, 'saturado'],
    [1002, 'rechazo'],
  ] as const)(
    'traduce el código %i de Tripo a %s y lo marca como rechazo',
    async (code, codigo) => {
      const e = await fallo(montar(errorTripo(code)).cliente.crearImagen('una lámpara'));
      expect(e.codigo).toBe(codigo);
      expect(e.rechazo).toBe(true);
    },
  );

  it('el mensaje del error nunca trae el texto de Tripo (solo el detalle, para el registro)', async () => {
    const e = await fallo(
      montar(errorTripo(1002, `invalid key ${CLAVE}`)).cliente.crearImagen('una lámpara'),
    );
    expect(e.message).not.toContain(CLAVE);
    expect(e.detalle).toContain('1002');
  });

  it('una respuesta mal formada o con task_id raro no es rechazo (no devuelve cupo)', async () => {
    for (const json of [{ code: 0, data: {} }, { code: 0, data: { task_id: '../x' } }, 'hola']) {
      const e = await fallo(
        montar({ crearImagen: { http: 200, json } }).cliente.crearImagen('una lámpara'),
      );
      expect(e.codigo).toBe('mal-formada');
      expect(e.rechazo).toBe(false);
    }
    const e = await fallo(
      montar({ crearImagen: new Response('<html>', { status: 502 }) }).cliente.crearImagen('xyz'),
    );
    expect(e.codigo).toBe('mal-formada');
  });

  it('un fallo de red no es rechazo', async () => {
    const cliente = crearClienteTripo({
      clave: CLAVE,
      fetch: (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch,
      config: configurarTripo(),
    });
    const e = await fallo(cliente.crearImagen('una lámpara'));
    expect(e.codigo).toBe('red');
    expect(e.rechazo).toBe(false);
  });
});

describe('crearClienteTripo: consultar', () => {
  it('sigue, termina con la URL del modelo y los créditos', async () => {
    const { cliente } = montar();
    expect(await cliente.consultar(TAREA_MODELO)).toEqual({ estado: 'sigue', progreso: 40 });
    expect(await cliente.consultar(TAREA_MODELO)).toEqual({
      estado: 'exito',
      progreso: 100,
      modeloUrl: URL_MODELO,
      creditos: 30,
    });
  });

  it.each(['failed', 'cancelled', 'banned', 'expired'])('%s es fallo terminal', async (status) => {
    const { cliente } = montar({ sondeos: { [TAREA_IMAGEN]: [{ status, progress: 10 }] } });
    expect((await cliente.consultar(TAREA_IMAGEN)).estado).toBe('fallo');
  });

  it('un estado sin status es mal formado', async () => {
    const { cliente } = montar({ sondeos: { [TAREA_IMAGEN]: [{} as never] } });
    expect((await fallo(cliente.consultar(TAREA_IMAGEN))).codigo).toBe('mal-formada');
  });
});

describe('crearClienteTripo: descargar', () => {
  it('descarga sin autorización y devuelve los bytes', async () => {
    const { cliente, falso } = montar();
    expect((await cliente.descargar(URL_MODELO)).byteLength).toBe(8);
    expect(falso.llamadas.at(-1)!.autorizacion).toBeNull();
  });

  it('rechaza una URL que no es https sin pedirla', async () => {
    for (const url of ['http://cdn.tripo-falso.test/a.glb', 'file:///etc/passwd', 'no-es-url']) {
      const { cliente, falso } = montar({ modeloUrl: url });
      expect((await fallo(cliente.descargar(url))).codigo).toBe('descarga');
      expect(falso.llamadas).toHaveLength(0);
    }
  });

  it('corta si el largo declarado o el real supera el tope', async () => {
    const declarado = montar({
      descarga: () => new Response(new Uint8Array(10), { headers: { 'content-length': '5000' } }),
    });
    expect((await fallo(declarado.cliente.descargar(URL_MODELO))).codigo).toBe('descarga');

    const real = montar({
      descarga: () =>
        new Response(
          new ReadableStream({
            start(c) {
              for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(400));
              c.close();
            },
          }),
        ),
    });
    expect((await fallo(real.cliente.descargar(URL_MODELO))).codigo).toBe('descarga');
  });

  it('una URL vencida (403) es error de descarga', async () => {
    const { cliente } = montar({ descarga: () => new Response('expired', { status: 403 }) });
    expect((await fallo(cliente.descargar(URL_MODELO))).codigo).toBe('descarga');
  });
});

describe('crearClienteTripo: personajes', () => {
  it('sube la imagen como multipart con la clave y devuelve el file_token', async () => {
    const { cliente, falso } = montar();
    const bytes = pngFalso(300, 400);
    expect(await cliente.subirImagen(bytes, 'image/png')).toBe('file_1');
    const llamada = falso.llamadas[0]!;
    expect(llamada.url).toBe(`${configurarTripo().baseApi}/files`);
    expect(llamada.autorizacion).toBe(`Bearer ${CLAVE}`);
    expect(llamada.archivo).toMatchObject({ nombre: 'imagen.png', tipo: 'image/png' });
    expect([...llamada.archivo!.bytes]).toEqual([...bytes]);
  });

  it('una imagen que Tripo rechaza es `imagen` y devuelve el cupo; una respuesta sin token no', async () => {
    const rechazada = montar({
      forzar: { '/files': () => ({ http: 400, json: { code: 1004, message: 'bad image' } }) },
    });
    const e = await fallo(rechazada.cliente.subirImagen(pngFalso(), 'image/png'));
    expect(e).toMatchObject({ codigo: 'imagen', rechazo: true });

    const sinToken = montar({
      forzar: { '/files': () => ({ http: 200, json: { code: 0, data: {} } }) },
    });
    const f = await fallo(sinToken.cliente.subirImagen(pngFalso(), 'image/png'));
    expect(f).toMatchObject({ codigo: 'mal-formada', rechazo: false });

    const sinCreditos = montar({
      forzar: { '/files': () => ({ http: 403, json: { code: 2010, message: 'no credits' } }) },
    });
    expect((await fallo(sinCreditos.cliente.subirImagen(pngFalso(), 'image/png'))).codigo).toBe(
      'sin-creditos',
    );
  });

  it('el boceto lleva foto y ancla en `inputs`, o solo la foto en `input` sin ancla', async () => {
    const { cliente, falso } = montar();
    await cliente.crearBoceto({ foto: 'file_a', ancla: 'file_b', prompt: 'p' });
    await cliente.crearBoceto({ foto: 'file_a', prompt: 'q' });
    const base = { model: 'seedream_v5', size: '2048x2048' };
    expect(falso.llamadas[0]!.cuerpo).toEqual({
      inputs: ['file_a', 'file_b'],
      prompt: 'p',
      ...base,
    });
    expect(falso.llamadas[1]!.cuerpo).toEqual({ input: 'file_a', prompt: 'q', ...base });
  });

  it('modelo, esqueleto y animaciones llevan los cuerpos que Tripo aceptó en las pruebas', async () => {
    const { cliente, falso } = montar();
    expect(await cliente.crearModeloDeImagen('file_7')).toBe('pm-1');
    expect(await cliente.crearEsqueleto('pm-1')).toBe('pr-1');
    expect(await cliente.crearAnimaciones('pr-1', ['preset:biped:idle'], true)).toBe('pa-1');
    expect(await cliente.crearAnimaciones('pr-1', ['preset:biped:sit'], false)).toBe('px-1');
    const [modelo, esqueleto, base, extra] = falso.llamadas.map((l) => l.cuerpo);
    expect(modelo).toEqual({
      input: 'file_7',
      model: 'v3.1-20260211',
      face_limit: 30000,
      texture: true,
      pbr: true,
      texture_version: 'v3.5-20260815',
    });
    expect(esqueleto).toEqual({ input: 'pm-1', model: 'v1.0-20240301', out_format: 'glb' });
    expect(base).toEqual({
      input: 'pr-1',
      animations: ['preset:biped:idle'],
      out_format: 'glb',
      animate_in_place: true,
    });
    expect(extra).toEqual({
      input: 'pr-1',
      animations: ['preset:biped:sit'],
      out_format: 'glb',
      animate_in_place: true,
      export_with_geometry: false,
    });
  });

  it('consultar entrega la imagen generada de una tarea de boceto', async () => {
    const { cliente } = montar();
    await cliente.consultar('pb-1');
    expect(await cliente.consultar('pb-1')).toEqual({
      estado: 'exito',
      progreso: 100,
      imagenUrl: URL_BOCETO,
      creditos: 5,
    });
  });
});
