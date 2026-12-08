/**
 * Tripo falso para las pruebas: un `fetch` que distingue rutas, método, autorización y cuerpo, y anota
 * cada llamada. Nunca toca la red. Solo lo importan los archivos `*.test.ts`.
 */
import { CONFIG_TRIPO } from './config';

export interface LlamadaFalsa {
  url: string;
  metodo: string;
  autorizacion: string | null;
  cuerpo: unknown;
  /** Archivo de un cuerpo multipart (`POST /files`). */
  archivo?: { nombre: string; tipo: string; bytes: Uint8Array };
}

export interface EstadoFalso {
  status: string;
  progress?: number;
  output?: Record<string, unknown>;
  credits_consumed?: number;
}

/** Respuesta forzada de un paso: JSON con estado HTTP, o una `Response` armada a mano. */
export type Forzada = { http: number; json: unknown } | Response;

export interface GuionFalso {
  clave: string;
  /** Respuesta de `POST /generation/text-to-image` (por defecto crea `img-1`). */
  crearImagen?: Forzada;
  crearModelo?: Forzada;
  /** Secuencia de estados por tarea; el último se repite. */
  sondeos?: Record<string, EstadoFalso[]>;
  /** URL que entrega la tarea de modelo y respuesta de su descarga. */
  modeloUrl?: string;
  descarga?: () => Response | Promise<Response>;
  /** Se llama justo antes de responder la descarga (para mirar el estado intermedio). */
  alDescargar?: () => Promise<void>;
  /**
   * Respuesta forzada de una ruta de personajes (`/files`, `/generation/image-to-image`, `/animations/rig`…),
   * en función del número de llamada (desde 1). `undefined` deja pasar la respuesta normal.
   */
  forzar?: Record<string, (n: number) => Forzada | undefined>;
}

export const TAREA_IMAGEN = 'img-1';
export const TAREA_MODELO = 'mod-1';
export const URL_MODELO = 'https://cdn.tripo-falso.test/firmado/mod-1.glb?caduca=300';

export const URL_BOCETO = 'https://cdn.tripo-falso.test/p/boceto.png?caduca=300';
export const URL_MODELO_PERSONAJE = 'https://cdn.tripo-falso.test/p/modelo.glb?caduca=300';
export const URL_BASE = 'https://cdn.tripo-falso.test/p/base.glb?caduca=300';
export const URL_EXTRAS = 'https://cdn.tripo-falso.test/p/extras.glb?caduca=300';

/** PNG mínimo con la cabecera real (firma e IHDR); el resto son bytes de relleno. */
export function pngFalso(ancho = 512, alto = 768, relleno = 16): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(33 + relleno);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, ancho);
  v.setUint32(20, alto);
  return b;
}

/** JPEG mínimo: SOI, un APP0 y un SOF0 con las dimensiones; el resto son bytes de relleno. */
export function jpegFalso(ancho = 512, alto = 768, relleno = 16): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(2 + 4 + 14 + 19 + relleno);
  b.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  b.set([0xff, 0xc0, 0, 17, 8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3], 20);
  return b;
}

/** GLB mínimo distinguible: la firma `glTF` y una marca. */
export const glbFalso = (marca: number): Uint8Array<ArrayBuffer> =>
  new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, marca]);

/** Ruta de creación → prefijo de la tarea que devuelve el Tripo falso. */
const TIPOS_PERSONAJE: Record<string, string> = {
  '/files': 'file',
  '/generation/image-to-image': 'pb',
  '/animations/rig': 'pr',
  '/animations/retarget': 'pa',
};
const DESCARGAS_PERSONAJE: Record<string, { tipo: string; bytes: () => Uint8Array<ArrayBuffer> }> =
  {
    [URL_BOCETO]: { tipo: 'image/png', bytes: () => pngFalso(1024, 1024) },
    [URL_BASE]: { tipo: 'model/gltf-binary', bytes: () => glbFalso(1) },
    [URL_EXTRAS]: { tipo: 'model/gltf-binary', bytes: () => glbFalso(2) },
  };
const exito = (creditos: number, url: string): EstadoFalso[] => [
  { status: 'running', progress: 50 },
  {
    status: 'success',
    progress: 100,
    credits_consumed: creditos,
    output: url.endsWith('png?caduca=300') ? { generated_image_url: url } : { model_url: url },
  },
];
/** Estados por defecto de las tareas de personajes (`pb-1`, `pm-1`, `pr-1`, `pa-1`, `px-1`). */
const SONDEOS_PERSONAJE = (tarea: string): EstadoFalso[] | undefined => {
  const tipo = /^(pb|pm|pr|pa|px)-\d+$/.exec(tarea)?.[1];
  if (tipo === 'pb') return exito(5, URL_BOCETO);
  if (tipo === 'pm') return exito(30, URL_MODELO_PERSONAJE);
  if (tipo === 'pr') return exito(25, URL_MODELO_PERSONAJE);
  if (tipo === 'pa') return exito(50, URL_BASE);
  if (tipo === 'px') return exito(30, URL_EXTRAS);
  return undefined;
};

const json = (http: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: http,
    headers: { 'content-type': 'application/json' },
  });
const responder = (f: Forzada) => (f instanceof Response ? f : json(f.http, f.json));

export const SONDEOS_FELICES = (modeloUrl = URL_MODELO): Record<string, EstadoFalso[]> => ({
  [TAREA_IMAGEN]: [
    { status: 'queued', progress: 0 },
    { status: 'running', progress: 50 },
    { status: 'success', progress: 100, credits_consumed: 5, output: { image_url: 'x' } },
  ],
  [TAREA_MODELO]: [
    { status: 'running', progress: 40 },
    { status: 'success', progress: 100, credits_consumed: 30, output: { model_url: modeloUrl } },
  ],
});

export function crearTripoFalso(guion: GuionFalso) {
  const base = CONFIG_TRIPO.baseApi;
  const llamadas: LlamadaFalsa[] = [];
  const vistos = new Map<string, number>();
  const modeloUrl = guion.modeloUrl ?? URL_MODELO;
  const sondeos = guion.sondeos ?? SONDEOS_FELICES(modeloUrl);

  const porRuta = new Map<string, number>();
  const porTipo = new Map<string, number>();
  const contador = (clave: string, mapa: Map<string, number>) => {
    const n = (mapa.get(clave) ?? 0) + 1;
    mapa.set(clave, n);
    return n;
  };

  const fetchFalso = async (entrada: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    const metodo = (init.method ?? 'GET').toUpperCase();
    const autorizacion = new Headers(init.headers).get('authorization');
    const cuerpo = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const llamada: LlamadaFalsa = { url, metodo, autorizacion, cuerpo };
    if (init.body instanceof FormData) {
      const archivo = init.body.get('file');
      if (archivo instanceof Blob) {
        llamada.archivo = {
          nombre: archivo instanceof File ? archivo.name : '',
          tipo: archivo.type,
          bytes: new Uint8Array(await archivo.arrayBuffer()),
        };
      }
    }
    llamadas.push(llamada);

    if (url.startsWith(`${base}/`)) {
      if (autorizacion !== `Bearer ${guion.clave}`) {
        return json(401, { code: 1002, message: 'Authentication failed' });
      }
      const ruta = url.slice(base.length);
      const datos = (cuerpo ?? {}) as Record<string, unknown>;
      const esPersonaje =
        metodo === 'POST' &&
        (ruta in TIPOS_PERSONAJE ||
          (ruta === '/generation/image-to-model' &&
            typeof datos.input === 'string' &&
            datos.input.startsWith('file_')));
      if (esPersonaje) {
        const forzada = guion.forzar?.[ruta]?.(contador(ruta, porRuta));
        if (forzada) return responder(forzada);
        if (ruta === '/files') {
          return llamada.archivo
            ? json(200, { code: 0, data: { file_token: `file_${contador('file', porTipo)}` } })
            : json(400, { code: 1004, message: 'sin archivo' });
        }
        const tipo =
          ruta === '/generation/image-to-model'
            ? 'pm'
            : ruta === '/animations/retarget' && datos.export_with_geometry === false
              ? 'px'
              : TIPOS_PERSONAJE[ruta]!;
        return json(200, { code: 0, data: { task_id: `${tipo}-${contador(tipo, porTipo)}` } });
      }
      if (metodo === 'POST' && ruta === '/generation/text-to-image') {
        if (guion.crearImagen) return responder(guion.crearImagen);
        const correcto =
          typeof datos.prompt === 'string' &&
          datos.prompt.endsWith(`. ${CONFIG_TRIPO.estilo}`) &&
          datos.model === CONFIG_TRIPO.modeloImagen &&
          datos.size === CONFIG_TRIPO.tamanoImagen &&
          datos.output_format === 'png' &&
          datos.watermark === false;
        return correcto
          ? json(200, { code: 0, data: { task_id: TAREA_IMAGEN } })
          : json(400, { code: 2002, message: 'parámetros inválidos' });
      }
      if (metodo === 'POST' && ruta === '/generation/image-to-model') {
        if (guion.crearModelo) return responder(guion.crearModelo);
        const correcto =
          datos.input === TAREA_IMAGEN &&
          datos.model === CONFIG_TRIPO.modelo3d &&
          datos.face_limit === CONFIG_TRIPO.limiteCaras &&
          datos.texture === true &&
          datos.pbr === true &&
          datos.texture_version === CONFIG_TRIPO.versionTextura;
        return correcto
          ? json(200, { code: 0, data: { task_id: TAREA_MODELO } })
          : json(400, { code: 2002, message: 'parámetros inválidos' });
      }
      const tarea = /^\/tasks\/([^/]+)$/.exec(ruta)?.[1];
      const lista = tarea ? (sondeos[tarea] ?? SONDEOS_PERSONAJE(tarea)) : undefined;
      if (metodo === 'GET' && tarea && lista) {
        const n = vistos.get(tarea) ?? 0;
        vistos.set(tarea, n + 1);
        const estado = lista[Math.min(n, lista.length - 1)]!;
        return json(200, { code: 0, data: { task_id: tarea, ...estado } });
      }
      return json(404, { code: 1004, message: 'no existe' });
    }
    if (url === modeloUrl && metodo === 'GET') {
      if (autorizacion !== null) throw new Error('la descarga no debe llevar autorización');
      await guion.alDescargar?.();
      if (guion.descarga) return guion.descarga();
      return new Response(new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]), {
        status: 200,
        headers: { 'content-type': 'model/gltf-binary' },
      });
    }
    const archivoPersonaje = DESCARGAS_PERSONAJE[url];
    if (archivoPersonaje && metodo === 'GET') {
      if (autorizacion !== null) throw new Error('la descarga no debe llevar autorización');
      const forzada = guion.forzar?.[url]?.(contador(url, porRuta));
      if (forzada) return responder(forzada);
      return new Response(archivoPersonaje.bytes(), {
        status: 200,
        headers: { 'content-type': archivoPersonaje.tipo },
      });
    }
    throw new TypeError(`host no previsto en la prueba: ${url}`);
  };

  const contar = (sufijo: string) =>
    llamadas.filter((l) => l.url === `${base}${sufijo}` && l.metodo === 'POST').length;
  return {
    fetch: fetchFalso as typeof fetch,
    llamadas,
    creacionesImagen: () => contar('/generation/text-to-image'),
    creacionesModelo: () => contar('/generation/image-to-model'),
    /** Cuántos `POST` recibió una ruta (p. ej. `/animations/rig`). */
    creaciones: contar,
  };
}
