import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearApp } from './app';
import { crearClienteTripo } from './cliente';
import { configurarTripo, type ConfigTripo } from './config';
import { glbMuestra } from './glbMuestra';
import { crearClienteSimulado } from './simulado';
import { MENSAJES } from './trabajos';
import {
  crearTripoFalso,
  SONDEOS_FELICES,
  TAREA_IMAGEN,
  TAREA_MODELO,
  URL_MODELO,
  type GuionFalso,
} from './tripoFalso';

/** Clave falsa: no calza con los patrones de la guardia del monorepo. */
const CLAVE = 'tsk_prueba-NO-REAL-6b1f0c2e9a';
const T0 = Date.parse('2026-11-17T15:00:00Z');
/** 23:59 del 16-nov en Santiago; dos minutos después ya es 17-nov allá (en UTC ambos son 17-nov). */
const ANTES_MEDIANOCHE = Date.parse('2026-11-17T02:59:00Z');
const DESPUES_MEDIANOCHE = Date.parse('2026-11-17T03:01:00Z');
const TERMINALES = new Set(['listo', 'error']);

interface Banco {
  raiz: string;
  modelos: string;
  uso: string;
}
const bancos: string[] = [];
function banco(): Banco {
  const raiz = mkdtempSync(join(tmpdir(), 'app-tripo-'));
  bancos.push(raiz);
  return { raiz, modelos: join(raiz, 'modelos'), uso: join(raiz, 'uso', 'tripo.jsonl') };
}

/** Todo lo que sale del servidor por HTTP, volcado a texto (estado, cabeceras y cuerpo). */
let salidas: Promise<string>[] = [];
let consola: string[] = [];
beforeEach(() => {
  salidas = [];
  consola = [];
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
    consola.push(a.map(String).join(' '));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of bancos.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function volcar(res: Response): Promise<string> {
  const cabeceras = [...res.headers].map(([k, v]) => `${k}: ${v}`).join('\n');
  const cuerpo = Buffer.from(await res.arrayBuffer()).toString('latin1');
  return `${res.status}\n${cabeceras}\n${cuerpo}`;
}

interface OpcionesMontar {
  guion?: Partial<GuionFalso>;
  config?: Partial<ConfigTripo>;
  sinClave?: boolean;
  simulado?: boolean;
  reloj?: { t: number };
  banco?: Banco;
  /** Si es verdadero, cada espera del sondeo queda detenida hasta que la prueba la suelte. */
  pasoAPaso?: boolean;
}

function montar(opciones: OpcionesMontar = {}) {
  const falso = crearTripoFalso({ clave: CLAVE, ...opciones.guion });
  const reloj = opciones.reloj ?? { t: T0 };
  const b = opciones.banco ?? banco();
  const pasos: (() => void)[] = [];
  const config = configurarTripo(opciones.config);
  const cliente = opciones.simulado
    ? crearClienteSimulado()
    : opciones.sinClave
      ? undefined
      : crearClienteTripo({ clave: CLAVE, fetch: falso.fetch, config });
  const app = crearApp({
    cliente,
    simulado: opciones.simulado,
    secretos: opciones.sinClave ? [] : [CLAVE],
    carpetaModelos: b.modelos,
    rutaUso: b.uso,
    config: opciones.config,
    ahora: () => reloj.t,
    dormir: (ms) => {
      reloj.t += ms;
      return opciones.pasoAPaso ? new Promise<void>((r) => pasos.push(r)) : Promise.resolve();
    },
  });
  async function pedir(ruta: string, init?: RequestInit): Promise<Response> {
    const res = await app.request(ruta, init);
    salidas.push(volcar(res.clone()));
    return res;
  }
  const crear = (texto: unknown, cabeceras: Record<string, string> = {}) =>
    pedir('/api/tripo/objetos', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...cabeceras },
      body: typeof texto === 'string' && texto.startsWith('{') ? texto : JSON.stringify({ texto }),
    });
  const estadoDe = async (id: string) =>
    (await (await pedir(`/api/tripo/objetos/${id}`)).json()) as Record<string, unknown>;
  async function esperarFin(id: string): Promise<Record<string, unknown>> {
    for (let i = 0; i < 2000; i++) {
      const e = await estadoDe(id);
      if (TERMINALES.has(e.estado as string)) return e;
      await new Promise((r) => setImmediate(r));
    }
    throw new Error('el trabajo no terminó');
  }
  return { app, falso, reloj, banco: b, pasos, pedir, crear, estadoDe, esperarFin };
}

async function crearId(h: ReturnType<typeof montar>, texto = 'una lámpara retro') {
  const res = await h.crear(texto);
  expect(res.status).toBe(202);
  return ((await res.json()) as { id: string }).id;
}

const glbsEn = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.includes('.glb')) : [];

function archivosDe(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const r = join(dir, n);
    return statSync(r).isDirectory() ? archivosDe(r) : [r];
  });
}

describe('flujo feliz', () => {
  it('pasa por imagen, modelo, descargando y listo; el GLB queda en disco y se sirve', async () => {
    let id = '';
    const vistos: Record<string, unknown>[] = [];
    const h = montar({
      pasoAPaso: true,
      guion: { alDescargar: async () => void vistos.push(await h.estadoDe(id)) },
    });
    const res = await h.crear('  una máquina de café retro  ');
    expect(res.status).toBe(202);
    const cuerpo = (await res.json()) as { id: string; estado: string };
    id = cuerpo.id;
    expect(cuerpo.estado).toBe('imagen');

    for (let i = 0; i < 50; i++) {
      const e = await h.estadoDe(id);
      vistos.push(e);
      if (TERMINALES.has(e.estado as string)) break;
      for (let j = 0; j < 200 && h.pasos.length === 0; j++) {
        await new Promise((r) => setImmediate(r));
      }
      h.pasos.shift()?.();
    }

    const estados = vistos.map((v) => v.estado).filter((e, i, a) => e !== a[i - 1]);
    expect(estados).toEqual(['imagen', 'modelo', 'descargando', 'listo']);
    const progresos = vistos.map((v) => v.progreso as number);
    expect(progresos).toEqual([...progresos].sort((a, b) => a - b));
    const final = vistos.at(-1)!;
    expect(final).toEqual({
      id,
      estado: 'listo',
      progreso: 100,
      url: `/api/tripo/objetos/${id}/modelo.glb`,
      medidas: null,
    });
    expect(vistos.slice(0, -1).every((v) => !('url' in v))).toBe(true);

    expect(existsSync(join(h.banco.modelos, `${id}.glb`))).toBe(true);
    const glb = await h.pedir(final.url as string);
    expect(glb.status).toBe(200);
    expect(glb.headers.get('content-type')).toBe('model/gltf-binary');
    expect([...new Uint8Array(await glb.arrayBuffer())]).toEqual([
      0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0,
    ]);

    const texto = (h.falso.llamadas[0]!.cuerpo as { prompt: string }).prompt;
    expect(texto.startsWith('una máquina de café retro. ')).toBe(true);
    const registro = readFileSync(h.banco.uso, 'utf8');
    expect(registro).toContain('"creditos":5');
    expect(registro).toContain('"creditos":30');
  });

  it('/estado informa disponibilidad, cupo restante y modo', async () => {
    const h = montar({ config: { topeDiario: 3 } });
    expect(await (await h.pedir('/api/tripo/estado')).json()).toEqual({
      disponible: true,
      restantesHoy: 3,
      simulado: false,
      personajes: { restantesHoy: 3, bocetosRestantesHoy: 15, costoEstimado: 140 },
    });
  });
});

describe('INVARIANTE: la clave nunca sale del servidor ni queda escrita', () => {
  it('ninguna respuesta (cuerpo ni cabeceras), registro, estado en disco ni consola contiene la clave', async () => {
    const conClaveEnMensaje = { http: 401, json: { code: 1002, message: `bad key ${CLAVE}` } };
    const escenarios: Partial<OpcionesMontar>[] = [
      {},
      { guion: { crearImagen: conClaveEnMensaje } },
      {
        guion: { crearModelo: { http: 403, json: { code: 2010, message: `no credits ${CLAVE}` } } },
      },
      { guion: { crearImagen: { http: 400, json: { code: 2008, message: `policy ${CLAVE}` } } } },
      { guion: { crearImagen: { http: 429, json: { code: 1007, message: `slow ${CLAVE}` } } } },
      {
        guion: {
          sondeos: { ...SONDEOS_FELICES(), [TAREA_IMAGEN]: [{ status: 'failed', progress: 3 }] },
        },
      },
      { guion: { crearModelo: { http: 200, json: { code: 0, data: { nada: CLAVE } } } } },
      { guion: { modeloUrl: `http://cdn.tripo-falso.test/${CLAVE}.glb` } },
      { config: { maxModeloBytes: 4 } },
      {
        guion: {
          sondeos: { ...SONDEOS_FELICES(), [TAREA_MODELO]: [{ status: 'running', progress: 1 }] },
        },
      },
    ];
    const carpetas: Banco[] = [];
    for (const escenario of escenarios) {
      const h = montar({ ...escenario, config: { topeDiario: 1, ...escenario.config } });
      carpetas.push(h.banco);
      const id = await crearId(h);
      const fin = await h.esperarFin(id);
      if (fin.estado === 'listo') await h.pedir(fin.url as string);
      await h.pedir(`/api/tripo/objetos/${id}/modelo.glb`);
      await h.pedir('/api/tripo/estado');
      await h.crear('otra cosa más'); // 429: tope de 1
      await h.crear(''); // 400
      await h.crear(JSON.stringify({ texto: 'x'.repeat(2000) })); // 413
      await h.pedir('/api/tripo/objetos/..%2Fx'); // 400
      await h.pedir(`/api/tripo/objetos/${'c'.repeat(24)}`); // 404
      await h.pedir('/api/tripo/objetos', {
        method: 'OPTIONS',
        headers: { origin: 'http://localhost:5352', 'access-control-request-method': 'POST' },
      });
    }
    const sinClave = montar({ sinClave: true });
    carpetas.push(sinClave.banco);
    await sinClave.crear('una lámpara');
    await sinClave.pedir('/api/tripo/estado');

    const textos = await Promise.all(salidas);
    expect(textos.length).toBeGreaterThan(100);
    for (const t of textos) expect(t).not.toContain(CLAVE);
    const enDisco = carpetas.flatMap((b) => archivosDe(b.raiz));
    expect(enDisco.some((r) => r.endsWith('tripo.jsonl'))).toBe(true);
    for (const r of enDisco) expect(readFileSync(r, 'latin1')).not.toContain(CLAVE);
    expect(consola.length).toBeGreaterThan(0);
    for (const l of consola) expect(l).not.toContain(CLAVE);
  });

  it('la clave solo viaja a la API de Tripo, nunca a la descarga del modelo', async () => {
    const h = montar();
    await h.esperarFin(await crearId(h));
    for (const l of h.falso.llamadas) {
      const aTripo = l.url.startsWith(configurarTripo().baseApi);
      expect(l.autorizacion).toBe(aTripo ? `Bearer ${CLAVE}` : null);
    }
    expect(h.falso.llamadas.some((l) => l.url === URL_MODELO)).toBe(true);
  });
});

describe('INVARIANTE: nunca se gasta más del tope diario', () => {
  it('con tope N, la solicitud N+1 responde 429 y no llama a Tripo', async () => {
    const h = montar({ config: { topeDiario: 2 } });
    for (let i = 0; i < 2; i++) await h.esperarFin(await crearId(h));
    expect(h.falso.creacionesImagen()).toBe(2);
    const res = await h.crear('una tercera lámpara');
    expect(res.status).toBe(429);
    expect(((await res.json()) as { mensaje: string }).mensaje).toMatch(/tope de 2 objetos/);
    expect(h.falso.creacionesImagen()).toBe(2);
    expect(h.falso.llamadas.filter((l) => l.url.includes('/generation/'))).toHaveLength(4);
  });

  it('el conteo sobrevive a recrear la app y se reinicia al cambiar el día en Santiago', async () => {
    const reloj = { t: ANTES_MEDIANOCHE };
    const b = banco();
    const uno = montar({ config: { topeDiario: 1 }, reloj, banco: b });
    await uno.esperarFin(await crearId(uno));

    const dos = montar({ config: { topeDiario: 1 }, reloj, banco: b });
    expect(
      ((await (await dos.pedir('/api/tripo/estado')).json()) as { restantesHoy: number })
        .restantesHoy,
    ).toBe(0);
    expect((await dos.crear('una lámpara')).status).toBe(429);
    expect(dos.falso.llamadas).toHaveLength(0);

    reloj.t = DESPUES_MEDIANOCHE;
    const tres = montar({ config: { topeDiario: 1 }, reloj, banco: b });
    expect((await tres.crear('una lámpara')).status).toBe(202);
  });

  it('solicitudes simultáneas no saltan el tope', async () => {
    const h = montar({ config: { topeDiario: 2 } });
    const respuestas = await Promise.all(
      Array.from({ length: 6 }, (_, i) => h.crear(`lámpara número ${i}`)),
    );
    const codigos = respuestas.map((r) => r.status).sort();
    expect(codigos).toEqual([202, 202, 429, 429, 429, 429]);
    for (const r of respuestas.filter((r) => r.status === 202)) {
      await h.esperarFin(((await r.json()) as { id: string }).id);
    }
    expect(h.falso.creacionesImagen()).toBe(2);
  });

  it('devuelve el cupo si Tripo rechaza la creación, pero no si la red falla (podría haberse creado)', async () => {
    const rechazo = montar({
      config: { topeDiario: 1 },
      guion: { crearImagen: { http: 403, json: { code: 2010, message: 'no credits' } } },
    });
    await rechazo.esperarFin(await crearId(rechazo));
    expect(
      ((await (await rechazo.pedir('/api/tripo/estado')).json()) as { restantesHoy: number })
        .restantesHoy,
    ).toBe(1);

    const red = montar({ config: { topeDiario: 1 } });
    const roto = crearApp({
      cliente: crearClienteTripo({
        clave: CLAVE,
        fetch: (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch,
        config: configurarTripo(),
      }),
      secretos: [CLAVE],
      carpetaModelos: red.banco.modelos,
      rutaUso: red.banco.uso,
      config: { topeDiario: 1 },
      ahora: () => T0,
      dormir: () => Promise.resolve(),
    });
    const res = await roto.request('/api/tripo/objetos', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texto: 'una lámpara' }),
    });
    expect(res.status).toBe(202);
    for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
    const estado = (await (await roto.request('/api/tripo/estado')).json()) as {
      restantesHoy: number;
    };
    expect(estado.restantesHoy).toBe(0);
  });
});

describe('validación de entrada', () => {
  it('sin clave responde 503 sin-clave y no llama a nadie', async () => {
    const h = montar({ sinClave: true });
    const res = await h.crear('una lámpara');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'sin-clave' });
    expect(h.falso.llamadas).toHaveLength(0);
    expect(await (await h.pedir('/api/tripo/estado')).json()).toMatchObject({
      disponible: false,
      simulado: false,
    });
  });

  it.each([
    ['vacío', ''],
    ['corto tras recortar', '  ab  '],
    ['largo', 'x'.repeat(201)],
    ['con control', 'hola\u0007mundo'],
    ['con salto de línea', 'hola\nmundo'],
    ['no es texto', 42],
  ])('texto inválido (%s) → 400 sin llamar a Tripo', async (_n, texto) => {
    const h = montar();
    expect((await h.crear(texto)).status).toBe(400);
    expect(h.falso.llamadas).toHaveLength(0);
  });

  it('cuerpo que no es JSON o sin texto → 400', async () => {
    const h = montar();
    for (const body of ['no-json', '{"otra":1}', '[]']) {
      const res = await h.pedir('/api/tripo/objetos', { method: 'POST', body });
      expect(res.status).toBe(400);
    }
    expect(h.falso.llamadas).toHaveLength(0);
  });

  it('cuerpo de más de 1024 bytes → 413', async () => {
    const h = montar();
    const res = await h.crear(JSON.stringify({ texto: 'lámpara', relleno: 'x'.repeat(1100) }));
    expect(res.status).toBe(413);
    expect(h.falso.llamadas).toHaveLength(0);
  });
});

describe('fallas de Tripo: estado error, mensaje en español y nada en disco', () => {
  const casos: [string, Partial<OpcionesMontar>, keyof typeof MENSAJES][] = [
    [
      'tarea fallida',
      {
        guion: {
          sondeos: { ...SONDEOS_FELICES(), [TAREA_MODELO]: [{ status: 'failed', progress: 20 }] },
        },
      },
      'tarea-fallida',
    ],
    [
      'corte por tiempo',
      {
        guion: {
          sondeos: { ...SONDEOS_FELICES(), [TAREA_IMAGEN]: [{ status: 'running', progress: 9 }] },
        },
      },
      'tiempo',
    ],
    [
      'sin créditos (2010)',
      { guion: { crearImagen: { http: 403, json: { code: 2010, message: 'x' } } } },
      'sin-creditos',
    ],
    [
      'contenido (2008)',
      { guion: { crearImagen: { http: 400, json: { code: 2008, message: 'x' } } } },
      'contenido',
    ],
    [
      'demasiadas solicitudes (2000)',
      { guion: { crearModelo: { http: 429, json: { code: 2000, message: 'x' } } } },
      'saturado',
    ],
    [
      'respuesta mal formada',
      { guion: { crearModelo: { http: 200, json: { code: 0, data: {} } } } },
      'mal-formada',
    ],
    [
      'modelo sin model_url',
      {
        guion: {
          sondeos: { ...SONDEOS_FELICES(), [TAREA_MODELO]: [{ status: 'success', output: {} }] },
        },
      },
      'mal-formada',
    ],
    ['descarga sobre el tope', { config: { maxModeloBytes: 4 } }, 'descarga'],
    [
      'model_url que no es https',
      { guion: { modeloUrl: 'http://cdn.tripo-falso.test/m.glb' } },
      'descarga',
    ],
    [
      'URL vencida',
      { guion: { descarga: () => new Response('expired', { status: 403 }) } },
      'descarga',
    ],
  ];

  it.each(casos)('%s', async (_n, opciones, codigo) => {
    const h = montar(opciones);
    const id = await crearId(h);
    const fin = await h.esperarFin(id);
    expect(fin).toEqual({
      id,
      estado: 'error',
      progreso: expect.any(Number),
      error: MENSAJES[codigo],
    });
    expect(glbsEn(h.banco.modelos)).toEqual([]);
    expect((await h.pedir(`/api/tripo/objetos/${id}/modelo.glb`)).status).toBe(404);
  });

  it('los mensajes de Tripo traducidos dicen qué pasó', () => {
    expect(MENSAJES['sin-creditos']).toMatch(/créditos/);
    expect(MENSAJES.contenido).toMatch(/contenido/);
    expect(MENSAJES.saturado).toMatch(/más tarde/);
  });

  it('un trabajo en curso cuando el servidor reinicia queda como error recuperable, no como listo', async () => {
    const b = banco();
    const uno = montar({
      banco: b,
      pasoAPaso: true,
      guion: {
        sondeos: { ...SONDEOS_FELICES(), [TAREA_IMAGEN]: [{ status: 'running', progress: 10 }] },
      },
    });
    const id = await crearId(uno);
    for (let i = 0; i < 200 && uno.pasos.length === 0; i++) {
      await new Promise((r) => setImmediate(r));
    }
    expect((await uno.estadoDe(id)).estado).toBe('imagen');

    const dos = montar({ banco: b });
    expect(await dos.estadoDe(id)).toEqual({
      id,
      estado: 'error',
      progreso: expect.any(Number),
      error: MENSAJES.interrumpido,
    });
    expect((await dos.pedir(`/api/tripo/objetos/${id}/modelo.glb`)).status).toBe(404);
  });
});

describe('rutas e ids', () => {
  it('ids maliciosos → 400/404 sin servir archivos fuera de la carpeta', async () => {
    const h = montar();
    mkdirSync(h.banco.modelos, { recursive: true });
    writeFileSync(join(h.banco.raiz, 'secreto.glb'), 'CENTINELA');
    writeFileSync(join(h.banco.raiz, 'secreto.json'), 'CENTINELA');
    const rutas = [
      '/api/tripo/objetos/..%2Fsecreto',
      '/api/tripo/objetos/..%2Fsecreto/modelo.glb',
      '/api/tripo/objetos/..%2F..%2Fsecreto/modelo.glb',
      '/api/tripo/objetos/a.b/modelo.glb',
      '/api/tripo/objetos/%2E%2E/modelo.glb',
      '/api/tripo/objetos/../secreto/modelo.glb',
      `/api/tripo/objetos/${'A'.repeat(24)}/modelo.glb`,
    ];
    for (const ruta of rutas) {
      const res = await h.pedir(ruta);
      expect([400, 404]).toContain(res.status);
      expect(await res.text()).not.toContain('CENTINELA');
    }
    expect((await h.pedir('/api/tripo/objetos/..%2Fsecreto')).status).toBe(400);
    expect((await h.pedir(`/api/tripo/objetos/${'d'.repeat(24)}`)).status).toBe(404);
  });

  it('un origen fuera de la lista no recibe CORS; uno de la lista sí', async () => {
    const h = montar();
    const malo = await h.pedir('/api/tripo/estado', {
      headers: { origin: 'https://malo.example' },
    });
    expect(malo.headers.get('access-control-allow-origin')).toBeNull();
    const bueno = await h.pedir('/api/tripo/estado', {
      headers: { origin: 'http://localhost:5352' },
    });
    expect(bueno.headers.get('access-control-allow-origin')).toBe('http://localhost:5352');
  });
});

describe('modo simulado', () => {
  it('no llama a Tripo ni gasta tope y entrega el GLB de muestra', async () => {
    const h = montar({ simulado: true, config: { topeDiario: 0 } });
    expect(await (await h.pedir('/api/tripo/estado')).json()).toEqual({
      disponible: true,
      restantesHoy: 0,
      simulado: true,
      personajes: { restantesHoy: 3, bocetosRestantesHoy: 15, costoEstimado: 140 },
    });
    const id = await crearId(h);
    const fin = await h.esperarFin(id);
    expect(fin.estado).toBe('listo');
    const glb = await h.pedir(fin.url as string);
    expect(new Uint8Array(await glb.arrayBuffer())).toEqual(glbMuestra());
    expect(h.falso.llamadas).toHaveLength(0);
    expect(existsSync(h.banco.uso) ? readFileSync(h.banco.uso, 'utf8') : '').not.toContain(
      'reserva',
    );
  });
});
