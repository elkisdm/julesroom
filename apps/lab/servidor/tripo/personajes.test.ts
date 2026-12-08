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
import { MENSAJES_PERSONAJE, sanearDescripcion, sanearNombre } from './personajes';
import { crearClienteSimulado } from './simulado';
import {
  crearTripoFalso,
  glbFalso,
  jpegFalso,
  pngFalso,
  URL_BASE,
  URL_BOCETO,
  type GuionFalso,
} from './tripoFalso';

/** Clave falsa: no calza con los patrones de la guardia del monorepo. */
const CLAVE = 'tsk_prueba-NO-REAL-6b1f0c2e9a';
const T0 = Date.parse('2026-11-17T15:00:00Z');
const DIA = 24 * 60 * 60 * 1000;
const BASE = '/api/tripo';
const TRIPO = configurarTripo().baseApi;

interface Banco {
  raiz: string;
  modelos: string;
  uso: string;
}
const bancos: string[] = [];
function banco(): Banco {
  const raiz = mkdtempSync(join(tmpdir(), 'personajes-tripo-'));
  bancos.push(raiz);
  return { raiz, modelos: join(raiz, 'modelos'), uso: join(raiz, 'uso', 'tripo.jsonl') };
}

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

function archivosDe(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const r = join(dir, n);
    return statSync(r).isDirectory() ? archivosDe(r) : [r];
  });
}

interface OpcionesMontar {
  guion?: Partial<GuionFalso>;
  config?: Partial<ConfigTripo>;
  sinClave?: boolean;
  sinAncla?: boolean;
  /** Ancla genérica versionada (la que usa `main.ts`); `montar` la deja fuera salvo que se pida. */
  rutaAnclaBase?: string;
  simulado?: boolean;
  archivosSimulados?: Parameters<typeof crearClienteSimulado>[0];
  reloj?: { t: number };
  banco?: Banco;
  /** Reutiliza un Tripo falso (para simular un reinicio del servidor contra el mismo Tripo). */
  falso?: ReturnType<typeof crearTripoFalso>;
  fetch?: typeof fetch;
  /** Cada espera del sondeo queda detenida hasta que la prueba la suelte. */
  pasoAPaso?: boolean;
}

function montar(opciones: OpcionesMontar = {}) {
  const falso = opciones.falso ?? crearTripoFalso({ clave: CLAVE, ...opciones.guion });
  const reloj = opciones.reloj ?? { t: T0 };
  const b = opciones.banco ?? banco();
  const pasos: (() => void)[] = [];
  /** `pasoAPaso` se puede encender a mitad de una prueba para congelar el proceso en una etapa. */
  const modo = { pasoAPaso: opciones.pasoAPaso ?? false };
  const config = configurarTripo(opciones.config);
  mkdirSync(b.modelos, { recursive: true });
  if (!opciones.sinAncla && !existsSync(join(b.modelos, config.nombreAncla))) {
    writeFileSync(join(b.modelos, config.nombreAncla), pngFalso(1024, 1024, 40));
  }
  const cliente = opciones.simulado
    ? crearClienteSimulado(opciones.archivosSimulados)
    : opciones.sinClave
      ? undefined
      : crearClienteTripo({ clave: CLAVE, fetch: opciones.fetch ?? falso.fetch, config });
  const app = crearApp({
    cliente,
    simulado: opciones.simulado,
    secretos: opciones.sinClave ? [] : [CLAVE],
    carpetaModelos: b.modelos,
    ...(opciones.rutaAnclaBase === undefined ? {} : { rutaAnclaBase: opciones.rutaAnclaBase }),
    rutaUso: b.uso,
    config: opciones.config,
    ahora: () => reloj.t,
    dormir: (ms) => {
      reloj.t += ms;
      return modo.pasoAPaso ? new Promise<void>((r) => pasos.push(r)) : Promise.resolve();
    },
  });
  async function pedir(ruta: string, init?: RequestInit): Promise<Response> {
    const res = await app.request(ruta, init);
    salidas.push(volcar(res.clone()));
    return res;
  }
  const subir = (
    campos: {
      modo?: string;
      imagen?: Uint8Array<ArrayBuffer> | string | null;
      descripcion?: string;
      archivo?: string;
    } = {},
  ) => {
    const f = new FormData();
    if (campos.modo !== 'omitir') f.append('modo', campos.modo ?? 'foto');
    const imagen = campos.imagen === undefined ? pngFalso(512, 768) : campos.imagen;
    if (imagen !== null) f.append('imagen', new File([imagen], campos.archivo ?? 'yo.png'));
    if (campos.descripcion !== undefined) f.append('descripcion', campos.descripcion);
    return pedir(`${BASE}/personajes`, { method: 'POST', body: f });
  };
  const json = (metodo: string, ruta: string, cuerpo?: unknown) =>
    pedir(ruta, {
      method: metodo,
      headers: { 'content-type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  const confirmar = (id: string, ...nombre: [unknown?]) =>
    json(
      'POST',
      `${BASE}/personajes/${id}/confirmar`,
      nombre.length === 0
        ? { nombre: 'Elkis' }
        : nombre[0] === undefined
          ? {}
          : { nombre: nombre[0] },
    );
  const repetir = (id: string, descripcion?: string) =>
    json(
      'POST',
      `${BASE}/personajes/${id}/boceto`,
      descripcion === undefined ? undefined : { descripcion },
    );
  const estadoDe = async (id: string) =>
    (await (await pedir(`${BASE}/personajes/${id}`)).json()) as Record<string, unknown>;
  async function hasta(id: string, ...estados: string[]): Promise<Record<string, unknown>> {
    for (let i = 0; i < 3000; i++) {
      const e = await estadoDe(id);
      if (estados.includes(e.estado as string)) return e;
      await new Promise((r) => setImmediate(r));
    }
    throw new Error(`el personaje no llegó a ${estados.join('/')}`);
  }
  const cupos = async () =>
    ((await (await pedir(`${BASE}/estado`)).json()) as { personajes: Record<string, number> })
      .personajes;
  /** POST de creación (sin descargas ni consultas) en el orden en que llegaron a Tripo. */
  const creaciones = () =>
    falso.llamadas.filter((l) => l.metodo === 'POST').map((l) => l.url.slice(TRIPO.length));
  return {
    app,
    falso,
    reloj,
    banco: b,
    pasos,
    modo,
    pedir,
    subir,
    json,
    confirmar,
    repetir,
    estadoDe,
    hasta,
    cupos,
    creaciones,
  };
}
type Banca = ReturnType<typeof montar>;

/** Sube una foto y espera el boceto. */
async function conBoceto(h: Banca, campos: Parameters<Banca['subir']>[0] = {}) {
  const res = await h.subir(campos);
  expect(res.status).toBe(202);
  const { id } = (await res.json()) as { id: string };
  const e = await h.hasta(id, 'boceto-listo', 'fallido');
  expect(e.estado).toBe('boceto-listo');
  return id;
}
/** Sube, aprueba y espera el personaje terminado. */
async function listo(h: Banca, campos: Parameters<Banca['subir']>[0] = {}) {
  const id = await conBoceto(h, campos);
  expect((await h.confirmar(id)).status).toBe(202);
  const e = await h.hasta(id, 'listo', 'fallido');
  expect(e.estado).toBe('listo');
  return id;
}

describe('flujo feliz: foto → boceto → aprobar → personaje', () => {
  it('pasa por todas las etapas en orden, con avance creciente, y entrega los GLB', async () => {
    const h = montar({ pasoAPaso: true });
    const res = await h.subir({ descripcion: '  con un gorro   rojo ' });
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: string };
    expect(Object.keys(await h.estadoDe(id))).toContain('estado');

    const vistos: Record<string, unknown>[] = [];
    async function correr(...fin: string[]) {
      for (let i = 0; i < 200; i++) {
        const e = await h.estadoDe(id);
        vistos.push(e);
        if (fin.includes(e.estado as string)) return;
        for (let j = 0; j < 200 && h.pasos.length === 0; j++) {
          await new Promise((r) => setImmediate(r));
        }
        h.pasos.shift()?.();
      }
      throw new Error('no terminó');
    }
    await correr('boceto-listo', 'fallido');
    const alAprobar = vistos.at(-1)!;
    expect(alAprobar).toMatchObject({ id, estado: 'boceto-listo', etapa: 'boceto', avance: 100 });
    expect(alAprobar.bocetoUrl).toBe(`${BASE}/personajes/${id}/boceto.png`);
    expect(
      h.creaciones().filter((r) => r !== '/files' && r !== '/generation/image-to-image'),
    ).toEqual([]);

    expect((await h.confirmar(id, '  Elkis  ')).status).toBe(202);
    await correr('listo', 'fallido');

    const estados = vistos.map((v) => v.estado).filter((e, i, a) => e !== a[i - 1]);
    expect(estados).toEqual([
      'estilizando',
      'boceto-listo',
      'modelando',
      'esqueleto',
      'animando',
      'listo',
    ]);
    const avances = vistos.map((v) => v.avance as number);
    const trasAprobar = avances.slice(vistos.findIndex((v) => v.estado === 'modelando'));
    expect(trasAprobar).toEqual([...trasAprobar].sort((a, b) => a - b));
    expect(vistos.filter((v) => v.estado !== 'listo').every((v) => !('personaje' in v))).toBe(true);

    const fin = vistos.at(-1)!;
    expect(fin).toEqual({
      id,
      nombre: 'Elkis',
      estado: 'listo',
      etapa: 'animaciones',
      avance: 100,
      bocetoUrl: `${BASE}/personajes/${id}/boceto.png`,
      personaje: {
        url: `${BASE}/personajes/${id}/modelo.glb`,
        clipsExtra: `${BASE}/personajes/${id}/extras.glb`,
        alto: 1.7,
      },
    });
  });

  it('llama a Tripo con los cuerpos que funcionaron en las pruebas y encadena cada etapa con la anterior', async () => {
    const h = montar();
    const id = await listo(h, { descripcion: 'con un gorro "rojo"\nde lana' });

    expect(h.creaciones()).toEqual([
      '/files',
      '/files',
      '/generation/image-to-image',
      '/files',
      '/generation/image-to-model',
      '/animations/rig',
      '/animations/retarget',
      '/animations/retarget',
    ]);
    const cuerpos = Object.fromEntries(
      h.falso.llamadas
        .filter((l) => l.cuerpo !== undefined)
        .map((l) => [
          `${l.url.slice(TRIPO.length)}#${l.url.endsWith('retarget') ? (l.cuerpo as { animations: string[] }).animations.length : ''}`,
          l.cuerpo as Record<string, unknown>,
        ]),
    );
    const boceto = cuerpos['/generation/image-to-image#']!;
    expect(boceto.inputs).toEqual(['file_1', 'file_2']);
    expect(boceto.model).toBe('seedream_v5');
    expect(boceto.size).toBe('2048x2048');
    const prompt = boceto.prompt as string;
    expect(prompt).toContain('image[1]');
    expect(prompt).toContain('image[2]');
    expect(prompt).toContain('hair, skin tone, glasses, facial hair and outfit');
    expect(prompt).toMatch(/Extra details from the user.*"con un gorro 'rojo' de lana"/);
    expect(prompt).not.toMatch(/[\u0000-\u001f]/);

    expect(cuerpos['/generation/image-to-model#']).toMatchObject({
      input: 'file_3',
      face_limit: 30000,
      texture: true,
      pbr: true,
    });
    expect(cuerpos['/animations/rig#']).toEqual({
      input: 'pm-1',
      model: 'v1.0-20240301',
      out_format: 'glb',
    });
    expect(cuerpos['/animations/retarget#5']).toEqual({
      input: 'pr-1',
      animations: [
        'preset:biped:idle',
        'preset:biped:walk',
        'preset:biped:run',
        'preset:biped:greet_01',
        'preset:biped:victory_celebration',
      ],
      out_format: 'glb',
      animate_in_place: true,
    });
    expect(cuerpos['/animations/retarget#3']).toEqual({
      input: 'pr-1',
      animations: ['preset:biped:jump', 'preset:biped:fall', 'preset:biped:sit'],
      out_format: 'glb',
      animate_in_place: true,
      export_with_geometry: false,
    });

    // El modelo se hace a partir del boceto que se vio, no de la foto original.
    const subidas = h.falso.llamadas.filter((l) => l.archivo);
    expect([...subidas[2]!.archivo!.bytes]).toEqual([...pngFalso(1024, 1024)]);

    const dir = join(h.banco.modelos, 'personajes', id);
    expect(readdirSync(dir).sort()).toEqual([
      'boceto.png',
      'extras.glb',
      'manifiesto.json',
      'modelo.glb',
    ]);
    const glb = await h.pedir(`${BASE}/personajes/${id}/modelo.glb`);
    expect(glb.headers.get('content-type')).toBe('model/gltf-binary');
    expect([...new Uint8Array(await glb.arrayBuffer())]).toEqual([...glbFalso(1)]);
    const extras = await h.pedir(`${BASE}/personajes/${id}/extras.glb`);
    expect([...new Uint8Array(await extras.arrayBuffer())]).toEqual([...glbFalso(2)]);
    const png = await h.pedir(`${BASE}/personajes/${id}/boceto.png`);
    expect(png.headers.get('content-type')).toBe('image/png');
    expect(png.headers.get('x-content-type-options')).toBe('nosniff');

    const bocetos = readFileSync(`${h.banco.uso.replace('.jsonl', '')}-bocetos.jsonl`, 'utf8');
    const personajes = readFileSync(
      `${h.banco.uso.replace('.jsonl', '')}-personajes.jsonl`,
      'utf8',
    );
    expect(bocetos).toContain('"creditos":5');
    for (const c of [30, 25, 50, 30]) expect(personajes).toContain(`"creditos":${c}`);
  });

  it('sin ancla el boceto usa solo la foto y el prompt sin segunda referencia', async () => {
    const h = montar({ sinAncla: true });
    await conBoceto(h);
    expect(h.creaciones()).toEqual(['/files', '/generation/image-to-image']);
    const cuerpo = h.falso.llamadas.find((l) => l.url.endsWith('image-to-image'))!.cuerpo as Record<
      string,
      unknown
    >;
    expect(cuerpo.input).toBe('file_1');
    expect(cuerpo).not.toHaveProperty('inputs');
    expect(cuerpo.prompt).not.toContain('image[2]');
  });

  describe('ancla de estilo por defecto', () => {
    const segundoArchivo = (h: ReturnType<typeof montar>) =>
      h.falso.llamadas.filter((l) => l.url.endsWith('/files')).map((l) => [...l.archivo!.bytes])[1];

    it('sin ancla propia, el boceto recibe el ancla genérica como segunda referencia', async () => {
      const b = banco();
      mkdirSync(b.modelos, { recursive: true });
      const base = join(b.modelos, 'base.png');
      const bytesBase = pngFalso(1024, 1024, 99);
      writeFileSync(base, bytesBase);
      const h = montar({ banco: b, sinAncla: true, rutaAnclaBase: base });
      await conBoceto(h);
      const cuerpo = h.falso.llamadas.find((l) => l.url.endsWith('image-to-image'))!
        .cuerpo as Record<string, unknown>;
      expect(cuerpo.inputs).toEqual(['file_1', 'file_2']);
      expect(cuerpo.prompt).toContain('image[2]');
      expect(segundoArchivo(h)).toEqual([...bytesBase]);
    });

    it('el ancla de la persona gana sobre la genérica', async () => {
      const b = banco();
      mkdirSync(b.modelos, { recursive: true });
      const base = join(b.modelos, 'base.png');
      writeFileSync(base, pngFalso(1024, 1024, 99));
      const propia = pngFalso(1024, 1024, 7);
      writeFileSync(join(b.modelos, 'ancla-estilo.png'), propia);
      const h = montar({ banco: b, sinAncla: true, rutaAnclaBase: base });
      await conBoceto(h);
      expect(segundoArchivo(h)).toEqual([...propia]);
    });

    it('sin ninguna de las dos, el boceto usa solo la foto y el prompt', async () => {
      const h = montar({ sinAncla: true, rutaAnclaBase: '/no/existe/base.png' });
      await conBoceto(h);
      const cuerpo = h.falso.llamadas.find((l) => l.url.endsWith('image-to-image'))!
        .cuerpo as Record<string, unknown>;
      expect(cuerpo).not.toHaveProperty('inputs');
    });
  });

  it('la foto original se borra al terminar el boceto (y antes de terminarlo sí está)', async () => {
    const h = montar({ pasoAPaso: true });
    const { id } = (await (await h.subir()).json()) as { id: string };
    const foto = join(h.banco.modelos, 'personajes', id, 'foto.bin');
    expect(existsSync(foto)).toBe(true);
    for (let i = 0; i < 30 && (await h.estadoDe(id)).estado !== 'boceto-listo'; i++) {
      for (let j = 0; j < 200 && h.pasos.length === 0; j++)
        await new Promise((r) => setImmediate(r));
      h.pasos.shift()?.();
    }
    expect((await h.estadoDe(id)).estado).toBe('boceto-listo');
    expect(existsSync(foto)).toBe(false);
    expect(
      archivosDe(join(h.banco.modelos, 'personajes', id)).some((a) => a.endsWith('foto.bin')),
    ).toBe(false);
  });

  it('/estado informa cupos y costo estimado; GET /personajes lista solo los terminados', async () => {
    const h = montar({ config: { topePersonajesDiario: 3, topeBocetosDiario: 15 } });
    expect(await h.cupos()).toEqual({
      restantesHoy: 3,
      bocetosRestantesHoy: 15,
      costoEstimado: 140,
    });
    const enBoceto = await conBoceto(h);
    const terminado = await listo(h);
    expect(await h.cupos()).toEqual({
      restantesHoy: 1,
      bocetosRestantesHoy: 13,
      costoEstimado: 140,
    });
    const lista = (await (await h.pedir(`${BASE}/personajes`)).json()) as { id: string }[];
    expect(lista.map((p) => p.id)).toEqual([terminado]);
    expect(lista.map((p) => p.id)).not.toContain(enBoceto);
  });
});

describe('modo dibujo', () => {
  it('el dibujo es su propio boceto: no llama a Tripo ni gasta cupo de boceto, y se sirve tal cual', async () => {
    const h = montar();
    const dibujo = jpegFalso(600, 800, 50);
    const res = await h.subir({ modo: 'dibujo', imagen: dibujo, archivo: 'personaje.jpg' });
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: string };
    expect(await h.estadoDe(id)).toMatchObject({
      estado: 'boceto-listo',
      etapa: 'boceto',
      avance: 100,
    });
    expect(h.falso.llamadas).toHaveLength(0);
    expect(await h.cupos()).toMatchObject({ restantesHoy: 2, bocetosRestantesHoy: 15 });
    const boceto = await h.pedir(`${BASE}/personajes/${id}/boceto.png`);
    expect(boceto.headers.get('content-type')).toBe('image/jpeg');
    expect([...new Uint8Array(await boceto.arrayBuffer())]).toEqual([...dibujo]);

    expect((await h.confirmar(id)).status).toBe(202);
    expect((await h.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    const subidas = h.falso.llamadas.filter((l) => l.archivo);
    expect(subidas).toHaveLength(1);
    expect(subidas[0]!.archivo).toMatchObject({ tipo: 'image/jpeg', nombre: 'imagen.jpg' });
    expect([...subidas[0]!.archivo!.bytes]).toEqual([...dibujo]);
  });

  it('un dibujo no se puede repetir', async () => {
    const h = montar();
    const { id } = (await (await h.subir({ modo: 'dibujo' })).json()) as { id: string };
    const res = await h.repetir(id);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'no-aplica' });
    expect(h.falso.llamadas).toHaveLength(0);
  });
});

describe('repetir el boceto', () => {
  it('reutiliza la foto ya subida, gasta un cupo de boceto por intento y descarta el boceto anterior', async () => {
    const h = montar();
    const id = await conBoceto(h);
    const res = await h.repetir(id, 'con lentes');
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ id, estado: 'estilizando' });
    expect((await h.hasta(id, 'boceto-listo', 'fallido')).estado).toBe('boceto-listo');
    expect(h.creaciones().filter((r) => r === '/generation/image-to-image')).toHaveLength(2);
    // La foto se subió una sola vez: el segundo boceto usa su file_token (la foto ya no está en disco).
    const subidasFoto = h.falso.llamadas.filter(
      (l) => l.archivo && l.archivo.bytes.length === pngFalso(512, 768).length,
    );
    expect(subidasFoto).toHaveLength(1);
    const segundo = h.falso.llamadas.filter((l) => l.url.endsWith('image-to-image'))[1]!.cuerpo as {
      inputs: string[];
      prompt: string;
    };
    expect(segundo.inputs[0]).toBe('file_1');
    expect(segundo.prompt).toContain('con lentes');
    expect(await h.cupos()).toMatchObject({ bocetosRestantesHoy: 13 });
  });

  it('solo se repite estando el boceto listo (o tras fallar el boceto), nunca durante ni después del modelo', async () => {
    const h = montar({ pasoAPaso: true });
    const { id } = (await (await h.subir()).json()) as { id: string };
    expect((await h.repetir(id)).status).toBe(409);
    for (let i = 0; i < 30 && (await h.estadoDe(id)).estado !== 'boceto-listo'; i++) {
      for (let j = 0; j < 200 && h.pasos.length === 0; j++)
        await new Promise((r) => setImmediate(r));
      h.pasos.shift()?.();
    }
    expect((await h.confirmar(id)).status).toBe(202);
    const durante = await h.repetir(id);
    expect(durante.status).toBe(409);
    expect(h.creaciones().filter((r) => r === '/generation/image-to-image')).toHaveLength(1);
  });
});

describe('INVARIANTE: sin confirmar no hay modelo, esqueleto ni animaciones', () => {
  const POSTERIORES = ['/generation/image-to-model', '/animations/rig', '/animations/retarget'];
  const llamoAlgoPosterior = (h: Banca) => h.creaciones().some((r) => POSTERIORES.includes(r));

  it('con boceto listo (foto o dibujo), tras repetir y tras confirmaciones inválidas, no hay ninguna llamada posterior', async () => {
    const h = montar();
    const foto = await conBoceto(h);
    const dibujo = ((await (await h.subir({ modo: 'dibujo' })).json()) as { id: string }).id;
    await h.repetir(foto);
    await h.hasta(foto, 'boceto-listo');
    for (const nombre of [undefined, '', '   ', 42, 'x'.repeat(41), '\u0007\u0007']) {
      const res = await h.confirmar(foto, nombre);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'nombre-invalido' });
    }
    expect((await h.json('POST', `${BASE}/personajes/${dibujo}/confirmar`, [])).status).toBe(400);
    expect((await h.confirmar(`${'0'.repeat(24)}`)).status).toBe(404);
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    expect(llamoAlgoPosterior(h)).toBe(false);
    expect((await h.estadoDe(foto)).estado).toBe('boceto-listo');
    expect((await h.estadoDe(dibujo)).estado).toBe('boceto-listo');
  });

  it('un personaje que aún estiliza no se puede confirmar, y tampoco hay llamadas posteriores', async () => {
    const h = montar({ pasoAPaso: true });
    const { id } = (await (await h.subir()).json()) as { id: string };
    const res = await h.confirmar(id);
    expect([409]).toContain(res.status);
    expect(llamoAlgoPosterior(h)).toBe(false);
  });

  it('al confirmar (la contraparte) sí llama a modelo, esqueleto y animaciones, una vez cada uno', async () => {
    const h = montar();
    const id = await conBoceto(h);
    expect(llamoAlgoPosterior(h)).toBe(false);
    await h.confirmar(id);
    await h.hasta(id, 'listo');
    expect(h.creaciones().filter((r) => POSTERIORES.includes(r))).toEqual([
      '/generation/image-to-model',
      '/animations/rig',
      '/animations/retarget',
      '/animations/retarget',
    ]);
  });

  it('confirmar dos veces no repite nada', async () => {
    const h = montar();
    const id = await listo(h);
    const antes = h.creaciones().length;
    expect((await h.confirmar(id)).status).toBe(409);
    expect(h.creaciones()).toHaveLength(antes);
  });
});

describe('INVARIANTE: los topes diarios se rechazan sin llamar a Tripo', () => {
  it('personajes: dentro del tope se acepta, uno más se rechaza (429) sin tocar Tripo, y al día siguiente vuelve', async () => {
    const reloj = { t: T0 };
    const h = montar({ reloj, config: { topePersonajesDiario: 2 } });
    expect((await h.subir({ modo: 'dibujo' })).status).toBe(202);
    expect((await h.subir({ modo: 'dibujo' })).status).toBe(202);
    const llamadas = h.falso.llamadas.length;
    const res = await h.subir({ modo: 'dibujo' });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: 'tope-diario', cupo: 'personajes' });
    const conFoto = await h.subir();
    expect(conFoto.status).toBe(429);
    expect(h.falso.llamadas).toHaveLength(llamadas);
    expect((await h.cupos()).restantesHoy).toBe(0);

    reloj.t += DIA;
    expect((await h.subir({ modo: 'dibujo' })).status).toBe(202);
  });

  it('personajes: el tope sobrevive a un reinicio del servidor (se cuenta en disco)', async () => {
    const b = banco();
    const antes = montar({ banco: b, config: { topePersonajesDiario: 1 } });
    expect((await antes.subir({ modo: 'dibujo' })).status).toBe(202);
    const despues = montar({ banco: b, config: { topePersonajesDiario: 1 } });
    expect((await despues.subir({ modo: 'dibujo' })).status).toBe(429);
    expect(despues.falso.llamadas).toHaveLength(0);
  });

  it('personajes: dos solicitudes simultáneas con tope 1 no se cuelan las dos', async () => {
    const h = montar({ config: { topePersonajesDiario: 1 } });
    const r = await Promise.all([h.subir({ modo: 'dibujo' }), h.subir({ modo: 'dibujo' })]);
    expect(r.map((x) => x.status).sort()).toEqual([202, 429]);
  });

  it('bocetos: el primero y cada repetición gastan cupo; al agotarse se rechaza sin llamar a Tripo, también un personaje nuevo', async () => {
    const h = montar({ config: { topeBocetosDiario: 2, topePersonajesDiario: 5 } });
    const id = await conBoceto(h);
    expect((await h.repetir(id)).status).toBe(202);
    await h.hasta(id, 'boceto-listo');
    expect((await h.cupos()).bocetosRestantesHoy).toBe(0);

    const llamadas = h.falso.llamadas.length;
    const tercero = await h.repetir(id);
    expect(tercero.status).toBe(429);
    expect(await tercero.json()).toMatchObject({ error: 'tope-diario', cupo: 'bocetos' });
    const nuevo = await h.subir();
    expect(nuevo.status).toBe(429);
    expect(await nuevo.json()).toMatchObject({ cupo: 'bocetos' });
    expect(h.falso.llamadas).toHaveLength(llamadas);
    expect((await h.cupos()).restantesHoy).toBe(4);
    expect((await h.estadoDe(id)).estado).toBe('boceto-listo');

    // Los cupos son independientes: un dibujo no usa cupo de boceto, y aprobar tampoco lo necesita.
    expect((await h.subir({ modo: 'dibujo' })).status).toBe(202);
    expect((await h.confirmar(id)).status).toBe(202);
    expect((await h.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
  });

  it('bocetos: el cupo vuelve al día siguiente', async () => {
    const reloj = { t: T0 };
    const h = montar({ reloj, config: { topeBocetosDiario: 1 } });
    const id = await conBoceto(h);
    expect((await h.repetir(id)).status).toBe(429);
    reloj.t += DIA;
    expect((await h.repetir(id)).status).toBe(202);
  });

  it('si Tripo rechaza explícitamente crear el boceto, el cupo del boceto se devuelve; el del personaje sigue siendo suyo', async () => {
    const h = montar({
      config: { topeBocetosDiario: 2, topePersonajesDiario: 2 },
      guion: {
        forzar: {
          '/generation/image-to-image': () => ({
            http: 429,
            json: { code: 1007, message: 'slow down' },
          }),
        },
      },
    });
    const { id } = (await (await h.subir()).json()) as { id: string };
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'boceto', error: MENSAJES_PERSONAJE.saturado });
    expect(await h.cupos()).toMatchObject({ restantesHoy: 1, bocetosRestantesHoy: 2 });
  });

  it('en modo simulado no se reserva cupo', async () => {
    const h = montar({ simulado: true, config: { topePersonajesDiario: 1, intervaloSondeoMs: 1 } });
    for (let i = 0; i < 3; i++) expect((await h.subir({ modo: 'dibujo' })).status).toBe(202);
    expect(await h.cupos()).toMatchObject({ restantesHoy: 1 });
    expect(existsSync(`${h.banco.uso.replace('.jsonl', '')}-personajes.jsonl`)).toBe(false);
  });

  it('borrar un personaje que nunca se aprobó devuelve su cupo; uno aprobado no', async () => {
    const h = montar({ config: { topePersonajesDiario: 2 } });
    const sinAprobar = await conBoceto(h);
    expect((await h.cupos()).restantesHoy).toBe(1);
    expect((await h.pedir(`${BASE}/personajes/${sinAprobar}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    expect((await h.cupos()).restantesHoy).toBe(2);

    const aprobado = await listo(h);
    expect((await h.cupos()).restantesHoy).toBe(1);
    expect((await h.pedir(`${BASE}/personajes/${aprobado}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    expect((await h.cupos()).restantesHoy).toBe(1);
  });
});

describe('INVARIANTE: la clave de Tripo nunca sale del servidor ni queda escrita', () => {
  const contiene = (texto: string) => texto.includes(CLAVE);

  async function auditar(h: Banca) {
    const vistas = await Promise.all(salidas);
    expect(vistas.filter(contiene)).toEqual([]);
    const enDisco = [...archivosDe(h.banco.raiz)].filter((r) =>
      contiene(readFileSync(r).toString('latin1')),
    );
    expect(enDisco).toEqual([]);
    expect(consola.filter(contiene)).toEqual([]);
  }

  const conClave = (http: number, code: number) => () => ({
    http,
    json: { code, message: `fallo con ${CLAVE}` },
  });
  const escenarios: [string, Partial<OpcionesMontar>][] = [
    ['flujo completo', {}],
    ['clave en el error de la foto', { guion: { forzar: { '/files': conClave(400, 1004) } } }],
    [
      'clave en el error del boceto',
      { guion: { forzar: { '/generation/image-to-image': conClave(403, 2010) } } },
    ],
    [
      'clave en el error del modelo',
      { guion: { forzar: { '/generation/image-to-model': conClave(403, 2008) } } },
    ],
    [
      'clave en el error del esqueleto',
      { guion: { forzar: { '/animations/rig': conClave(403, 2010) } } },
    ],
    [
      'clave en el error de las animaciones',
      { guion: { forzar: { '/animations/retarget': conClave(429, 1007) } } },
    ],
    ['tarea fallida', { guion: { sondeos: { 'pm-1': [{ status: 'failed', progress: 3 }] } } }],
    [
      'sin respuesta JSON',
      {
        guion: {
          forzar: {
            '/animations/rig': () => new Response(`<html>${CLAVE}</html>`, { status: 502 }),
          },
        },
      },
    ],
  ];

  it.each(escenarios)(
    'ninguna respuesta, archivo, registro ni línea de consola la contiene (%s)',
    async (_n, opciones) => {
      const h = montar(opciones);
      const res = await h.subir({ descripcion: 'con gorro' });
      const { id } = (await res.json()) as { id: string };
      const e = await h.hasta(id, 'boceto-listo', 'fallido');
      if (e.estado === 'boceto-listo') {
        await h.confirmar(id);
        await h.hasta(id, 'listo', 'fallido');
      }
      await h.pedir(`${BASE}/personajes`);
      await h.pedir(`${BASE}/estado`);
      await auditar(h);
      // Contraparte: la clave sí viaja a Tripo (si no, el Tripo falso respondería 401 a todo).
      const llamadasTripo = h.falso.llamadas.filter((l) => l.url.startsWith(TRIPO));
      expect(llamadasTripo.length).toBeGreaterThan(0);
      expect(llamadasTripo.every((l) => l.autorizacion === `Bearer ${CLAVE}`)).toBe(true);
      // Y las descargas de GLB e imágenes no la llevan.
      expect(
        h.falso.llamadas
          .filter((l) => !l.url.startsWith(TRIPO))
          .every((l) => l.autorizacion === null),
      ).toBe(true);
    },
  );

  it('el auditor sí detecta la clave cuando está (control positivo)', async () => {
    const h = montar();
    writeFileSync(join(h.banco.raiz, 'filtrado.txt'), `x ${CLAVE} y`);
    await expect(auditar(h)).rejects.toThrow();
  });

  it('el manifiesto solo guarda ids, códigos y datos del usuario', async () => {
    const h = montar();
    const id = await listo(h, { descripcion: 'con gorro' });
    const m = JSON.parse(
      readFileSync(join(h.banco.modelos, 'personajes', id, 'manifiesto.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(Object.keys(m).sort()).toEqual(
      [
        'avance',
        'bocetoListo',
        'bocetoTipo',
        'confirmado',
        'creadoEn',
        'descripcion',
        'esqueletoListo',
        'estado',
        'etapa',
        'fotoToken',
        'id',
        'intentosBoceto',
        'modeloListo',
        'modo',
        'nombre',
        'tareas',
        'version',
      ].sort(),
    );
  });
});

describe('validación de la subida', () => {
  const sinLlamadas = (h: Banca) => expect(h.falso.llamadas).toHaveLength(0);
  const cupoIntacto = async (h: Banca) =>
    expect(await h.cupos()).toMatchObject({ restantesHoy: 3, bocetosRestantesHoy: 15 });

  it.each([
    [
      'un script con extensión de imagen',
      new TextEncoder().encode('<script>alert(1)</script>') as Uint8Array<ArrayBuffer>,
      'x.png',
    ],
    [
      'un GIF',
      new TextEncoder().encode('GIF89a\u0001\u0000\u0001\u0000') as Uint8Array<ArrayBuffer>,
      'x.png',
    ],
    ['un PNG truncado', pngFalso().slice(0, 18), 'x.png'],
  ])(
    'rechaza %s (el tipo sale de la firma, no de la extensión) sin llamar a Tripo ni gastar cupo',
    async (_n, imagen, archivo) => {
      const h = montar();
      const res = await h.subir({ imagen, archivo });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'imagen-invalida' });
      sinLlamadas(h);
      await cupoIntacto(h);
    },
  );

  it('acepta un JPEG aunque se llame .png y un PNG aunque se llame .jpg', async () => {
    const h = montar({ simulado: true });
    expect((await h.subir({ modo: 'dibujo', imagen: jpegFalso(), archivo: 'a.png' })).status).toBe(
      202,
    );
    expect((await h.subir({ modo: 'dibujo', imagen: pngFalso(), archivo: 'a.jpg' })).status).toBe(
      202,
    );
  });

  it('rechaza imágenes más pesadas que el tope con 413', async () => {
    const h = montar({ config: { imagenMaxBytes: 200 } });
    const res = await h.subir({ imagen: pngFalso(512, 512, 400) });
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: 'imagen-demasiado-grande' });
    sinLlamadas(h);
    await cupoIntacto(h);
  });

  it('corta la lectura de un cuerpo enorme sin content-length en lugar de acumularlo', async () => {
    const h = montar({ config: { imagenMaxBytes: 200 } });
    const f = new FormData();
    f.append('modo', 'foto');
    f.append('imagen', new File([pngFalso(512, 512, 5000)], 'x.png'));
    const crudo = new Response(f);
    const cuerpo = new Uint8Array(await crudo.arrayBuffer());
    const res = await h.pedir(`${BASE}/personajes`, {
      method: 'POST',
      headers: { 'content-type': crudo.headers.get('content-type')! },
      body: new ReadableStream({
        start(c) {
          c.enqueue(cuerpo);
          c.close();
        },
      }),
      // @ts-expect-error `duplex` lo exige Node para cuerpos en stream.
      duplex: 'half',
    });
    expect(res.status).toBe(413);
    sinLlamadas(h);
  });

  it.each([
    ['más ancha que 3:1', pngFalso(1600, 500)],
    ['más alta que 1:3', jpegFalso(500, 1600)],
    ['diminuta', pngFalso(10, 10)],
  ])('rechaza una imagen %s', async (_n, imagen) => {
    const h = montar();
    const res = await h.subir({ imagen });
    expect(res.status).toBe(400);
    sinLlamadas(h);
    await cupoIntacto(h);
  });

  it.each([
    ['sin modo', { modo: 'omitir' }],
    ['con un modo desconocido', { modo: 'retrato' }],
    ['sin imagen', { imagen: null }],
    ['con la imagen como texto', { imagen: 'hola' }],
    ['con una descripción demasiado larga', { descripcion: 'x'.repeat(201) }],
  ])('rechaza una solicitud %s', async (_n, campos) => {
    const h = montar();
    const res = await h.subir(campos);
    expect(res.status).toBe(400);
    sinLlamadas(h);
    await cupoIntacto(h);
  });

  it('rechaza un cuerpo que no es multipart', async () => {
    const h = montar();
    const res = await h.json('POST', `${BASE}/personajes`, { modo: 'foto' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'formulario-invalido' });
    sinLlamadas(h);
  });

  it('sin clave responde 503 sin-clave y no llama a nadie ni gasta cupo', async () => {
    const h = montar({ sinClave: true });
    const res = await h.subir();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'sin-clave' });
    sinLlamadas(h);
    await cupoIntacto(h);
  });

  it('el nombre del archivo subido no se usa: ni en disco ni hacia Tripo', async () => {
    const h = montar({ sinAncla: true });
    const id = await conBoceto(h, { archivo: '../../../etc/passwd.png' });
    expect(archivosDe(h.banco.raiz).every((a) => a.startsWith(h.banco.raiz))).toBe(true);
    expect(
      archivosDe(join(h.banco.modelos, 'personajes', id))
        .map((a) => a.split('/').pop())
        .sort(),
    ).toEqual(['boceto.png', 'manifiesto.json']);
    expect(h.falso.llamadas.find((l) => l.archivo)!.archivo!.nombre).toBe('imagen.png');
  });

  it('la descripción se sanea (controles, comillas, espacios) antes de llegar al prompt', () => {
    expect(sanearDescripcion('  hola\n"mundo"\t\u0007 x  ', 200)).toBe("hola 'mundo' x");
    expect(sanearDescripcion('   ', 200)).toBeUndefined();
    expect(sanearDescripcion(undefined, 200)).toBeUndefined();
    expect(sanearDescripcion('x'.repeat(201), 200)).toBe('invalida');
    expect(sanearDescripcion(5, 200)).toBe('invalida');
    expect(sanearNombre('  Ana   María ', 40)).toBe('Ana María');
    expect(sanearNombre('', 40)).toBeUndefined();
    expect(sanearNombre('x'.repeat(41), 40)).toBeUndefined();
  });
});

describe('ids: no adivinables y sin recorrido de rutas', () => {
  it('los ids son 24 hexadecimales distintos', async () => {
    const h = montar({ simulado: true });
    const ids = new Set<string>();
    for (let i = 0; i < 5; i++) {
      ids.add(((await (await h.subir({ modo: 'dibujo' })).json()) as { id: string }).id);
    }
    expect(ids.size).toBe(5);
    for (const id of ids) expect(id).toMatch(/^[a-f0-9]{24}$/);
  });

  it.each(['..', '..%2F..%2Fetc', 'ABC', 'a'.repeat(23), 'g'.repeat(24), '%2e%2e'])(
    'un id inválido (%s) da 400 en todas las rutas y no toca el disco',
    async (id) => {
      const h = montar();
      for (const [metodo, sufijo] of [
        ['GET', ''],
        ['DELETE', ''],
        ['POST', '/boceto'],
        ['POST', '/confirmar'],
        ['GET', '/boceto.png'],
        ['GET', '/modelo.glb'],
        ['GET', '/extras.glb'],
      ] as const) {
        const res = await h.pedir(`${BASE}/personajes/${id}${sufijo}`, { method: metodo });
        expect([400, 404]).toContain(res.status);
      }
      expect(h.falso.llamadas).toHaveLength(0);
    },
  );

  it('un id válido que no existe da 404', async () => {
    const h = montar();
    for (const [metodo, sufijo] of [
      ['GET', ''],
      ['DELETE', ''],
      ['POST', '/boceto'],
      ['GET', '/boceto.png'],
      ['GET', '/modelo.glb'],
    ] as const) {
      expect(
        (await h.pedir(`${BASE}/personajes/${'a'.repeat(24)}${sufijo}`, { method: metodo })).status,
      ).toBe(404);
    }
  });

  it('el GLB y las animaciones solo se sirven cuando el personaje está listo', async () => {
    const h = montar();
    const id = await conBoceto(h);
    for (const f of ['modelo.glb', 'extras.glb']) {
      expect((await h.pedir(`${BASE}/personajes/${id}/${f}`)).status).toBe(404);
    }
    expect((await h.pedir(`${BASE}/personajes/${id}/boceto.png`)).status).toBe(200);
  });
});

describe('estado en disco: reiniciar el servidor no pierde nada', () => {
  it('un boceto aprobable y un personaje listo siguen ahí tras reiniciar', async () => {
    const b = banco();
    const antes = montar({ banco: b });
    const enBoceto = await conBoceto(antes);
    const terminado = await listo(antes);

    const despues = montar({ banco: b, falso: antes.falso });
    expect(await despues.estadoDe(enBoceto)).toMatchObject({ estado: 'boceto-listo' });
    expect((await despues.pedir(`${BASE}/personajes/${enBoceto}/boceto.png`)).status).toBe(200);
    const e = await despues.estadoDe(terminado);
    expect(e).toMatchObject({ estado: 'listo', nombre: 'Elkis' });
    expect((await despues.pedir(`${BASE}/personajes/${terminado}/modelo.glb`)).status).toBe(200);
    const lista = (await (await despues.pedir(`${BASE}/personajes`)).json()) as { id: string }[];
    expect(lista.map((p) => p.id)).toEqual([terminado]);

    // El boceto de antes se aprueba con el servidor nuevo y termina.
    const antesDeAprobar = despues.creaciones().length;
    expect((await despues.confirmar(enBoceto, 'Otro')).status).toBe(202);
    expect((await despues.hasta(enBoceto, 'listo', 'fallido')).estado).toBe('listo');
    expect(despues.creaciones().length).toBeGreaterThan(antesDeAprobar);
  });

  it('un proceso cortado a la mitad queda como interrumpido y se retoma sin repetir lo ya creado', async () => {
    const b = banco();
    const antes = montar({ banco: b });
    const id = await conBoceto(antes);
    antes.modo.pasoAPaso = true;
    await antes.confirmar(id);
    for (let j = 0; j < 400 && antes.pasos.length === 0; j++)
      await new Promise((r) => setImmediate(r));
    expect((await antes.estadoDe(id)).estado).toBe('modelando');
    expect(antes.creaciones()).toContain('/generation/image-to-model');

    const despues = montar({ banco: b, falso: antes.falso });
    const e = await despues.estadoDe(id);
    expect(e).toMatchObject({
      estado: 'fallido',
      etapa: 'modelo',
      error: MENSAJES_PERSONAJE.interrumpido,
    });
    expect((await despues.cupos()).restantesHoy).toBe(2);

    expect((await despues.confirmar(id)).status).toBe(202);
    expect((await despues.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    const modelos = despues.creaciones().filter((r) => r === '/generation/image-to-model');
    expect(modelos).toHaveLength(1);
  });

  it('un listo al que le faltan los GLB en disco no se ofrece como listo', async () => {
    const b = banco();
    const antes = montar({ banco: b });
    const id = await listo(antes);
    rmSync(join(b.modelos, 'personajes', id, 'extras.glb'));
    const despues = montar({ banco: b, falso: antes.falso });
    expect(await despues.estadoDe(id)).toMatchObject({ estado: 'fallido' });
    expect(((await (await despues.pedir(`${BASE}/personajes`)).json()) as unknown[]).length).toBe(
      0,
    );
    // Retomarlo reconstruye solo lo que falta: unas animaciones extra, no el modelo.
    expect((await despues.confirmar(id)).status).toBe(202);
    expect((await despues.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    expect(despues.creaciones().filter((r) => r === '/generation/image-to-model')).toHaveLength(1);
    // La tarea de extras ya existía: se retoma y se vuelve a descargar, sin pagar otra (2 retargets en total).
    expect(despues.creaciones().filter((r) => r === '/animations/retarget')).toHaveLength(2);
  });

  it('manifiestos corruptos o ajenos se ignoran sin tumbar el arranque', async () => {
    const b = banco();
    const dir = join(b.modelos, 'personajes');
    mkdirSync(join(dir, 'a'.repeat(24)), { recursive: true });
    writeFileSync(join(dir, 'a'.repeat(24), 'manifiesto.json'), '{no es json');
    mkdirSync(join(dir, 'b'.repeat(24)), { recursive: true });
    writeFileSync(
      join(dir, 'b'.repeat(24), 'manifiesto.json'),
      JSON.stringify({ version: 1, id: 'c'.repeat(24), estado: 'listo' }),
    );
    mkdirSync(join(dir, 'no-es-un-id'), { recursive: true });
    const h = montar({ banco: b });
    expect(((await (await h.pedir(`${BASE}/personajes`)).json()) as unknown[]).length).toBe(0);
    expect((await h.pedir(`${BASE}/personajes/${'a'.repeat(24)}`)).status).toBe(404);
  });
});

describe('fallas cerradas: mensaje en español y reintento de la etapa sin repetir las anteriores', () => {
  const cuenta = (h: Banca, ruta: string) => h.creaciones().filter((r) => r === ruta).length;

  it('tarea de modelo fallida: se reintenta el modelo con otra tarea, sin otro boceto ni otra foto', async () => {
    const h = montar({ guion: { sondeos: { 'pm-1': [{ status: 'failed', progress: 20 }] } } });
    const id = await conBoceto(h);
    await h.confirmar(id);
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'modelo', error: MENSAJES_PERSONAJE['tarea-fallida'] });
    expect(e).not.toHaveProperty('personaje');
    expect(cuenta(h, '/animations/rig')).toBe(0);

    await h.confirmar(id);
    expect((await h.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    expect(cuenta(h, '/generation/image-to-image')).toBe(1);
    expect(cuenta(h, '/generation/image-to-model')).toBe(2);
    expect(cuenta(h, '/animations/rig')).toBe(1);
  });

  it('sin créditos (2010) al crear el esqueleto: no repite el modelo y retoma en el esqueleto', async () => {
    const h = montar({
      guion: {
        forzar: {
          '/animations/rig': (n) =>
            n === 1 ? { http: 403, json: { code: 2010, message: 'no credits' } } : undefined,
        },
      },
    });
    const id = await conBoceto(h);
    await h.confirmar(id);
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'esqueleto', error: MENSAJES_PERSONAJE['sin-creditos'] });
    expect(String(e.error)).toMatch(/créditos/);
    const subidas = h.falso.llamadas.filter((l) => l.archivo).length;

    await h.confirmar(id);
    expect((await h.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    expect(cuenta(h, '/generation/image-to-model')).toBe(1);
    expect(cuenta(h, '/animations/rig')).toBe(2);
    expect(h.falso.llamadas.filter((l) => l.archivo).length).toBe(subidas);
  });

  it('GLB que no se pudo descargar: se retoma la misma tarea de animaciones (no se paga otra) y se vuelve a pedir su URL', async () => {
    const h = montar({
      guion: { forzar: { [URL_BASE]: (n) => (n === 1 ? { http: 403, json: {} } : undefined) } },
    });
    const id = await conBoceto(h);
    await h.confirmar(id);
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'animaciones', error: MENSAJES_PERSONAJE.descarga });
    expect(cuenta(h, '/animations/retarget')).toBe(1);
    expect(existsSync(join(h.banco.modelos, 'personajes', id, 'modelo.glb'))).toBe(false);

    await h.confirmar(id);
    expect((await h.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    expect(cuenta(h, '/animations/retarget')).toBe(2);
    expect(cuenta(h, '/animations/rig')).toBe(1);
  });

  it('un GLB descargado que no es GLB falla cerrado y no queda en disco', async () => {
    const h = montar({
      guion: {
        forzar: { [URL_BASE]: () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }) },
      },
    });
    const id = await conBoceto(h);
    await h.confirmar(id);
    expect(await h.hasta(id, 'fallido')).toMatchObject({ etapa: 'animaciones' });
    expect(existsSync(join(h.banco.modelos, 'personajes', id, 'modelo.glb'))).toBe(false);
  });

  it('las animaciones extra fallan solas: no se repite el GLB base ya descargado', async () => {
    const h = montar({ guion: { sondeos: { 'px-1': [{ status: 'failed', progress: 0 }] } } });
    const id = await conBoceto(h);
    await h.confirmar(id);
    expect(await h.hasta(id, 'fallido')).toMatchObject({ etapa: 'animaciones' });
    const dir = join(h.banco.modelos, 'personajes', id);
    expect(existsSync(join(dir, 'modelo.glb'))).toBe(true);
    expect(existsSync(join(dir, 'extras.glb'))).toBe(false);

    await h.confirmar(id);
    expect((await h.hasta(id, 'listo', 'fallido')).estado).toBe('listo');
    expect(cuenta(h, '/animations/retarget')).toBe(3);
  });

  it('tiempo agotado: queda fallido con su mensaje y el reintento sigue la misma tarea de Tripo', async () => {
    const sondeos = { 'pb-1': [{ status: 'running', progress: 10 }] };
    const h = montar({
      config: { corteEtapaMs: 20_000, intervaloSondeoMs: 5000 },
      guion: { sondeos },
    });
    const { id } = (await (await h.subir()).json()) as { id: string };
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'boceto', error: MENSAJES_PERSONAJE.tiempo });
    expect((await h.cupos()).bocetosRestantesHoy).toBe(14);

    sondeos['pb-1'] = [{ status: 'success', progress: 100 }] as never;
    (sondeos as Record<string, unknown>)['pb-1'] = [
      {
        status: 'success',
        progress: 100,
        credits_consumed: 5,
        output: { generated_image_url: URL_BOCETO },
      },
    ];
    expect((await h.repetir(id)).status).toBe(202);
    expect((await h.hasta(id, 'boceto-listo', 'fallido')).estado).toBe('boceto-listo');
    expect(cuenta(h, '/generation/image-to-image')).toBe(1);
    expect((await h.cupos()).bocetosRestantesHoy).toBe(14);
  });

  it('Tripo caído: cae como red, deja el cupo de personaje y permite reintentar el boceto', async () => {
    let caido = true;
    const falso = crearTripoFalso({ clave: CLAVE });
    const h = montar({
      falso,
      fetch: ((...a: Parameters<typeof fetch>) =>
        caido ? Promise.reject(new TypeError('fetch failed')) : falso.fetch(...a)) as typeof fetch,
    });
    const { id } = (await (await h.subir()).json()) as { id: string };
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'boceto', error: MENSAJES_PERSONAJE.red });
    expect(String(e.error)).not.toMatch(/fetch/);

    caido = false;
    expect((await h.repetir(id)).status).toBe(202);
    expect((await h.hasta(id, 'boceto-listo', 'fallido')).estado).toBe('boceto-listo');
  });

  it('imagen rechazada por Tripo: mensaje claro, cupo de boceto devuelto y se puede reintentar', async () => {
    const h = montar({
      guion: {
        forzar: {
          '/files': (n) =>
            n === 1 ? { http: 400, json: { code: 1004, message: 'bad image' } } : undefined,
        },
      },
    });
    const { id } = (await (await h.subir()).json()) as { id: string };
    const e = await h.hasta(id, 'fallido');
    expect(e).toMatchObject({ etapa: 'boceto', error: MENSAJES_PERSONAJE.imagen });
    expect((await h.cupos()).bocetosRestantesHoy).toBe(15);
    expect((await h.repetir(id)).status).toBe(202);
    expect((await h.hasta(id, 'boceto-listo', 'fallido')).estado).toBe('boceto-listo');
  });

  it('un boceto cuya imagen no es PNG falla cerrado y no se guarda', async () => {
    const h = montar({
      guion: { forzar: { [URL_BOCETO]: () => new Response('<html>', { status: 200 }) } },
    });
    const { id } = (await (await h.subir()).json()) as { id: string };
    expect(await h.hasta(id, 'fallido')).toMatchObject({ etapa: 'boceto' });
    expect((await h.pedir(`${BASE}/personajes/${id}/boceto.png`)).status).toBe(404);
  });

  it('no se puede confirmar, repetir ni borrar mientras corre una etapa', async () => {
    const h = montar({ pasoAPaso: true });
    const { id } = (await (await h.subir()).json()) as { id: string };
    for (const r of [
      h.repetir(id),
      h.confirmar(id),
      h.pedir(`${BASE}/personajes/${id}`, { method: 'DELETE' }),
    ]) {
      expect((await r).status).toBe(409);
    }
    expect(existsSync(join(h.banco.modelos, 'personajes', id))).toBe(true);
  });

  it('confirmar un personaje fallido en el boceto no corresponde (primero hay que lograr el boceto)', async () => {
    const h = montar({
      guion: { forzar: { '/files': () => ({ http: 400, json: { code: 1004, message: 'x' } }) } },
    });
    const { id } = (await (await h.subir()).json()) as { id: string };
    await h.hasta(id, 'fallido');
    expect((await h.confirmar(id)).status).toBe(409);
    expect(h.creaciones().filter((r) => r !== '/files')).toEqual([]);
  });
});

describe('borrar y biblioteca', () => {
  it('DELETE elimina todo lo del personaje y lo saca de la biblioteca', async () => {
    const h = montar();
    const id = await listo(h);
    const res = await h.pedir(`${BASE}/personajes/${id}`, { method: 'DELETE' });
    expect(res.status).toBe(204);
    expect(existsSync(join(h.banco.modelos, 'personajes', id))).toBe(false);
    expect((await h.pedir(`${BASE}/personajes/${id}`)).status).toBe(404);
    expect(((await (await h.pedir(`${BASE}/personajes`)).json()) as unknown[]).length).toBe(0);
    expect((await h.pedir(`${BASE}/personajes/${id}`, { method: 'DELETE' })).status).toBe(404);
  });

  it('CORS permite DELETE desde el origen de la sala', async () => {
    const h = montar();
    const res = await h.pedir(`${BASE}/personajes/${'a'.repeat(24)}`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5352', 'access-control-request-method': 'DELETE' },
    });
    expect(res.headers.get('access-control-allow-methods')).toContain('DELETE');
  });
});

describe('modo simulado', () => {
  function archivosDePrueba(b: Banco) {
    const dir = join(b.raiz, 'simulados');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'personaje.glb'), glbFalso(7));
    writeFileSync(join(dir, 'extras.glb'), glbFalso(8));
    return { personaje: join(dir, 'personaje.glb'), personajeExtras: join(dir, 'extras.glb') };
  }

  it('recorre todas las etapas sin llamar a Tripo ni gastar cupo, y entrega los GLB indicados y el ancla como boceto', async () => {
    const b = banco();
    const ancla = pngFalso(1024, 1024, 77);
    mkdirSync(b.modelos, { recursive: true });
    writeFileSync(join(b.modelos, 'ancla-estilo.png'), ancla);
    const h = montar({
      banco: b,
      simulado: true,
      config: { intervaloSondeoMs: 1 },
      archivosSimulados: { boceto: join(b.modelos, 'ancla-estilo.png'), ...archivosDePrueba(b) },
    });
    const id = await listo(h);
    expect(h.falso.llamadas).toHaveLength(0);
    for (const sufijo of ['personajes', 'bocetos']) {
      const archivo = `${b.uso.replace('.jsonl', '')}-${sufijo}.jsonl`;
      const registro = existsSync(archivo) ? readFileSync(archivo, 'utf8') : '';
      expect(registro).not.toContain('"evento":"reserva"');
    }
    expect(await h.cupos()).toMatchObject({ restantesHoy: 3, bocetosRestantesHoy: 15 });
    const bytes = async (f: string) => [
      ...new Uint8Array(await (await h.pedir(`${BASE}/personajes/${id}/${f}`)).arrayBuffer()),
    ];
    expect(await bytes('boceto.png')).toEqual([...ancla]);
    expect(await bytes('modelo.glb')).toEqual([...glbFalso(7)]);
    expect(await bytes('extras.glb')).toEqual([...glbFalso(8)]);
  });

  it('sin los GLB ni el ancla entrega un GLB y un PNG de muestra válidos', async () => {
    const h = montar({
      simulado: true,
      config: { intervaloSondeoMs: 1 },
      archivosSimulados: { personaje: '/no/existe.glb', boceto: '/no/existe.png' },
    });
    const id = await listo(h);
    const glb = new Uint8Array(
      await (await h.pedir(`${BASE}/personajes/${id}/modelo.glb`)).arrayBuffer(),
    );
    expect([...glb]).toEqual([...glbMuestra()]);
    const png = new Uint8Array(
      await (await h.pedir(`${BASE}/personajes/${id}/boceto.png`)).arrayBuffer(),
    );
    expect([...png.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(h.falso.llamadas).toHaveLength(0);
  });

  it('el modo simulado también pasa por boceto-listo y espera la aprobación', async () => {
    const h = montar({ simulado: true, config: { intervaloSondeoMs: 1 } });
    const { id } = (await (await h.subir()).json()) as { id: string };
    expect((await h.hasta(id, 'boceto-listo')).estado).toBe('boceto-listo');
    await new Promise((r) => setTimeout(r, 20));
    expect((await h.estadoDe(id)).estado).toBe('boceto-listo');
  });
});
