import type { ConfigTripo } from './config';

/** Motivo de un trabajo fallido; cada uno tiene su mensaje en español en `trabajos.ts`. */
export type CodigoFallo =
  | 'sin-creditos'
  | 'contenido'
  | 'saturado'
  | 'rechazo'
  | 'imagen'
  | 'mal-formada'
  | 'red'
  | 'tiempo'
  | 'tarea-fallida'
  | 'descarga'
  | 'interrumpido'
  | 'interno';

/**
 * Falla al hablar con Tripo. `message` es solo el código: el texto que devuelve Tripo va en `detalle`, que
 * únicamente se escribe en el registro de uso (que oculta la clave). `rechazo` indica que Tripo respondió
 * con un error explícito, así que la tarea no se creó y el cupo puede devolverse.
 */
export class ErrorTripo extends Error {
  constructor(
    readonly codigo: CodigoFallo,
    readonly detalle: string,
    readonly rechazo = false,
  ) {
    super(codigo);
    this.name = 'ErrorTripo';
  }
}

export interface TareaTripo {
  estado: 'sigue' | 'exito' | 'fallo';
  progreso: number;
  modeloUrl?: string;
  /** Imagen de salida de una tarea de imagen (`generated_image_url`). */
  imagenUrl?: string;
  creditos?: number;
}

/** Tipos de imagen que acepta `POST /v3/files`. */
export type TipoImagen = 'image/png' | 'image/jpeg';

export interface ClienteTripo {
  /** Crea la tarea texto → imagen con el texto del usuario más el bloque de estilo; devuelve su `task_id`. */
  crearImagen(texto: string): Promise<string>;
  /** Crea la tarea imagen → modelo a partir de la tarea de imagen; devuelve su `task_id`. */
  crearModelo(tareaImagen: string): Promise<string>;
  consultar(tarea: string): Promise<TareaTripo>;
  /** Sube una imagen (`POST /files`) y devuelve su `file_token`. Una imagen que Tripo rechaza lanza `imagen`. */
  subirImagen(bytes: Uint8Array, tipo: TipoImagen): Promise<string>;
  /** Boceto de personaje (image-to-image): la foto y, si hay, el ancla de estilo como segunda referencia. */
  crearBoceto(entrada: { foto: string; ancla?: string; prompt: string }): Promise<string>;
  /** Imagen → modelo 3D a partir de un `file_token`. */
  crearModeloDeImagen(archivo: string): Promise<string>;
  /** Esqueleto bípedo del modelo de una tarea previa. */
  crearEsqueleto(tareaModelo: string): Promise<string>;
  /** Retarget de clips al esqueleto; sin geometría exporta solo los clips. */
  crearAnimaciones(
    tareaEsqueleto: string,
    clips: readonly string[],
    conGeometria: boolean,
  ): Promise<string>;
  /** Descarga el GLB (solo `https://`, con tope de tamaño, sin la clave). */
  descargar(url: string): Promise<Uint8Array>;
}

export interface OpcionesCliente {
  clave: string;
  fetch: typeof fetch;
  config: ConfigTripo;
}

const TASK_ID = /^[A-Za-z0-9_-]{1,128}$/;
const FALLOS_TERMINALES = new Set(['failed', 'cancelled', 'banned', 'expired']);
const POR_CODIGO: Record<number, CodigoFallo> = {
  2010: 'sin-creditos',
  2008: 'contenido',
  1007: 'saturado',
  2000: 'saturado',
};

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Habla con Tripo API v3. La clave y `fetch` llegan inyectados; la clave solo viaja en la cabecera a `baseApi`. */
export function crearClienteTripo({ clave, fetch, config }: OpcionesCliente): ClienteTripo {
  /** `cuerpo` es JSON, o un `FormData` (la cabecera con su frontera la pone `fetch`). */
  async function llamar(ruta: string, cuerpo?: unknown): Promise<Record<string, unknown>> {
    const formulario = cuerpo instanceof FormData;
    let res: Response;
    try {
      res = await fetch(`${config.baseApi}${ruta}`, {
        method: cuerpo === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${clave}`,
          ...(cuerpo === undefined || formulario ? {} : { 'content-type': 'application/json' }),
        },
        body: cuerpo === undefined ? undefined : formulario ? cuerpo : JSON.stringify(cuerpo),
        redirect: 'error',
        signal: AbortSignal.timeout(config.corteLlamadaMs),
      });
    } catch (e) {
      throw new ErrorTripo('red', `${ruta}: ${e instanceof Error ? e.message : 'error de red'}`);
    }
    let datos: unknown;
    try {
      datos = await res.json();
    } catch {
      throw new ErrorTripo('mal-formada', `${ruta}: HTTP ${res.status} sin JSON`);
    }
    if (esObjeto(datos) && typeof datos.code === 'number' && datos.code !== 0) {
      const mensaje = typeof datos.message === 'string' ? datos.message : '';
      throw new ErrorTripo(
        POR_CODIGO[datos.code] ?? 'rechazo',
        `${ruta}: HTTP ${res.status} código ${datos.code}: ${mensaje}`,
        true,
      );
    }
    if (!res.ok || !esObjeto(datos) || datos.code !== 0 || !esObjeto(datos.data)) {
      throw new ErrorTripo('mal-formada', `${ruta}: HTTP ${res.status} respuesta inesperada`);
    }
    return datos.data;
  }

  async function crear(ruta: string, cuerpo: unknown): Promise<string> {
    const data = await llamar(ruta, cuerpo);
    if (typeof data.task_id !== 'string' || !TASK_ID.test(data.task_id)) {
      throw new ErrorTripo('mal-formada', `${ruta}: task_id ausente o inválido`);
    }
    return data.task_id;
  }

  return {
    crearImagen: (texto) =>
      crear('/generation/text-to-image', {
        prompt: `${texto}. ${config.estilo}`,
        model: config.modeloImagen,
        size: config.tamanoImagen,
        output_format: 'png',
        watermark: false,
      }),

    crearModelo: (tareaImagen) =>
      crear('/generation/image-to-model', {
        input: tareaImagen,
        model: config.modelo3d,
        face_limit: config.limiteCaras,
        texture: true,
        pbr: true,
        texture_version: config.versionTextura,
      }),

    async subirImagen(bytes, tipo) {
      const formulario = new FormData();
      formulario.append(
        'file',
        new Blob([bytes.slice()], { type: tipo }),
        tipo === 'image/png' ? 'imagen.png' : 'imagen.jpg',
      );
      let data: Record<string, unknown>;
      try {
        data = await llamar('/files', formulario);
      } catch (e) {
        if (e instanceof ErrorTripo && e.codigo === 'rechazo') {
          throw new ErrorTripo('imagen', e.detalle, true);
        }
        throw e;
      }
      const token = data.file_token ?? data.image_token;
      if (typeof token !== 'string' || !TASK_ID.test(token)) {
        throw new ErrorTripo('mal-formada', '/files: file_token ausente o inválido');
      }
      return token;
    },

    crearBoceto: ({ foto, ancla, prompt }) =>
      crear('/generation/image-to-image', {
        ...(ancla === undefined ? { input: foto } : { inputs: [foto, ancla] }),
        prompt,
        model: config.modeloImagen,
        size: config.tamanoImagen,
      }),

    crearModeloDeImagen: (archivo) =>
      crear('/generation/image-to-model', {
        input: archivo,
        model: config.modelo3d,
        face_limit: config.limiteCarasPersonaje,
        texture: true,
        pbr: true,
        texture_version: config.versionTextura,
      }),

    crearEsqueleto: (tareaModelo) =>
      crear('/animations/rig', {
        input: tareaModelo,
        model: config.modeloEsqueleto,
        out_format: 'glb',
      }),

    crearAnimaciones: (tareaEsqueleto, clips, conGeometria) =>
      crear('/animations/retarget', {
        input: tareaEsqueleto,
        animations: clips,
        out_format: 'glb',
        animate_in_place: true,
        ...(conGeometria ? {} : { export_with_geometry: false }),
      }),

    async consultar(tarea) {
      const data = await llamar(`/tasks/${encodeURIComponent(tarea)}`);
      if (typeof data.status !== 'string') {
        throw new ErrorTripo('mal-formada', `tarea ${tarea}: sin status`);
      }
      const bruto = typeof data.progress === 'number' ? data.progress : 0;
      const progreso = Math.max(0, Math.min(100, Math.round(bruto)));
      const creditos =
        typeof data.credits_consumed === 'number' ? { creditos: data.credits_consumed } : {};
      if (FALLOS_TERMINALES.has(data.status)) return { estado: 'fallo', progreso, ...creditos };
      if (data.status !== 'success') return { estado: 'sigue', progreso };
      const salida = esObjeto(data.output) ? data.output : {};
      const modeloUrl = typeof salida.model_url === 'string' ? { modeloUrl: salida.model_url } : {};
      const imagenUrl =
        typeof salida.generated_image_url === 'string'
          ? { imagenUrl: salida.generated_image_url }
          : {};
      return { estado: 'exito', progreso: 100, ...modeloUrl, ...imagenUrl, ...creditos };
    },

    async descargar(url) {
      let destino: URL;
      try {
        destino = new URL(url);
      } catch {
        throw new ErrorTripo('descarga', 'model_url no es una URL');
      }
      if (destino.protocol !== 'https:') {
        throw new ErrorTripo('descarga', `model_url con esquema ${destino.protocol}`);
      }
      let res: Response;
      try {
        res = await fetch(destino.href, { signal: AbortSignal.timeout(config.corteLlamadaMs) });
      } catch (e) {
        throw new ErrorTripo('descarga', e instanceof Error ? e.message : 'error de red');
      }
      if (res.url !== '' && !res.url.startsWith('https://')) {
        throw new ErrorTripo('descarga', 'la descarga terminó fuera de https');
      }
      if (!res.ok || !res.body) {
        throw new ErrorTripo('descarga', `HTTP ${res.status} (¿URL vencida?)`);
      }
      const declarado = Number(res.headers.get('content-length'));
      if (Number.isFinite(declarado) && declarado > config.maxModeloBytes) {
        await res.body.cancel();
        throw new ErrorTripo(
          'descarga',
          `declara ${declarado} bytes, tope ${config.maxModeloBytes}`,
        );
      }
      const trozos: Uint8Array[] = [];
      let total = 0;
      const lector = res.body.getReader();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        total += value.byteLength;
        if (total > config.maxModeloBytes) {
          await lector.cancel();
          throw new ErrorTripo('descarga', `supera el tope de ${config.maxModeloBytes} bytes`);
        }
        trozos.push(value);
      }
      const bytes = new Uint8Array(total);
      let desde = 0;
      for (const t of trozos) {
        bytes.set(t, desde);
        desde += t.byteLength;
      }
      return bytes;
    },
  };
}
