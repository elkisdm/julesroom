/**
 * Cliente de los personajes personalizados del servidor local (`apps/lab/servidor/tripo`, rutas
 * `/api/tripo/personajes`; contrato en docs/specs/personaje-personalizado.md). Todo error sale como
 * `ErrorPersonaje` con un mensaje en español listo para la interfaz: nunca se muestra un detalle técnico.
 */

/** Valores iniciales parametrizables del cliente (los topes de la imagen reflejan los del servidor). */
export const PARAMETROS_PERSONAJE = {
  base: '/api/tripo',
  /** Espera entre consultas del estado de un personaje. */
  intervaloMs: 1500,
  imagenMaxBytes: 20 * 1024 * 1024,
  imagenLadoMinimo: 64,
  imagenProporcionMax: 3,
  descripcionMax: 200,
  nombreMax: 40,
  tiposImagen: ['image/png', 'image/jpeg'] as readonly string[],
};

export type CodigoErrorPersonaje =
  | 'rechazado'
  | 'tope-diario'
  | 'sin-clave'
  | 'sin-servicio'
  | 'sin-servidor'
  | 'conflicto'
  | 'servidor'
  | 'perdido'
  | 'cancelado';

export class ErrorPersonaje extends Error {
  constructor(
    readonly codigo: CodigoErrorPersonaje,
    mensaje: string,
    /** Solo en `tope-diario`: qué cupo se agotó. */
    readonly cupo?: 'personajes' | 'bocetos',
  ) {
    super(mensaje);
    this.name = 'ErrorPersonaje';
  }
}

export type EstadoPersonaje =
  'estilizando' | 'boceto-listo' | 'modelando' | 'esqueleto' | 'animando' | 'listo' | 'fallido';
export type EtapaPersonaje = 'boceto' | 'modelo' | 'esqueleto' | 'animaciones';

export interface DatosPersonaje {
  url: string;
  clipsExtra?: string;
  alto: number;
}

export interface VistaPersonaje {
  id: string;
  nombre?: string;
  estado: EstadoPersonaje;
  etapa: EtapaPersonaje;
  /** 0–100 de la etapa del boceto; del modelo en adelante, el avance global hasta `listo`. */
  avance: number;
  bocetoUrl?: string;
  personaje?: DatosPersonaje;
  /** Solo en `fallido`: ya viene en español. */
  error?: string;
}

export interface EstadoPersonajes {
  disponible: boolean;
  simulado: boolean;
  personajesRestantes: number;
  bocetosRestantes: number;
  costoEstimado: number;
}

interface OpcionesBase {
  fetch?: typeof fetch;
  senal?: AbortSignal;
}

const ID = /^[0-9a-f]{24}$/;
const ESTADOS: readonly string[] = [
  'estilizando',
  'boceto-listo',
  'modelando',
  'esqueleto',
  'animando',
  'listo',
  'fallido',
];
const ETAPAS: readonly string[] = ['boceto', 'modelo', 'esqueleto', 'animaciones'];
const SIN_SERVIDOR =
  'No se encontró el servidor de personajes. Abre la sala con «pnpm dev:sala» e inténtalo otra vez.';
const REINTENTAR = 'No se pudo completar. Inténtalo de nuevo.';

const cancelado = () => new ErrorPersonaje('cancelado', 'Cancelado.');

async function llamar(
  ruta: string,
  { fetch: f = fetch, senal }: OpcionesBase,
  init: RequestInit = {},
): Promise<{ status: number; cuerpo: unknown }> {
  if (senal?.aborted) throw cancelado();
  let r: Response;
  try {
    r = await f(`${PARAMETROS_PERSONAJE.base}${ruta}`, { ...init, signal: senal });
  } catch (e) {
    if (senal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw cancelado();
    throw new ErrorPersonaje('sin-servidor', SIN_SERVIDOR);
  }
  let cuerpo: unknown = {};
  try {
    cuerpo = await r.json();
  } catch {
    // Un cuerpo vacío o que no es JSON solo se traduce por su código HTTP.
  }
  return { status: r.status, cuerpo };
}

const comoObjeto = (c: unknown): Record<string, unknown> =>
  typeof c === 'object' && c !== null && !Array.isArray(c) ? (c as Record<string, unknown>) : {};
const mensajeDe = (c: unknown): string | undefined => {
  const m = comoObjeto(c)['mensaje'];
  return typeof m === 'string' && m !== '' ? m : undefined;
};

/** Traduce un código HTTP de error del servidor al mensaje que ve la persona. */
function errorHttp(status: number, cuerpo: unknown): ErrorPersonaje {
  const datos = comoObjeto(cuerpo);
  if (status === 429) {
    const cupo = datos['cupo'] === 'bocetos' ? 'bocetos' : 'personajes';
    return new ErrorPersonaje(
      'tope-diario',
      mensajeDe(cuerpo) ?? 'Llegaste al tope de personajes por hoy. Vuelve mañana.',
      cupo,
    );
  }
  if (status === 503 && datos['error'] === 'sin-clave')
    return new ErrorPersonaje('sin-clave', 'Falta configurar la clave de Tripo en este equipo.');
  if (status === 503)
    return new ErrorPersonaje(
      'sin-servicio',
      'La creación de personajes no está disponible ahora. Inténtalo más tarde.',
    );
  if (status === 409)
    return new ErrorPersonaje('conflicto', mensajeDe(cuerpo) ?? 'Eso no se puede hacer ahora.');
  if (status === 400 || status === 413)
    return new ErrorPersonaje('rechazado', mensajeDe(cuerpo) ?? 'No se pudo usar esa imagen.');
  return new ErrorPersonaje('servidor', REINTENTAR);
}

/**
 * La vista que entrega el servidor, o `null` si no tiene la forma esperada. Los archivos solo valen si son
 * las rutas propias de ESTE personaje (misma regla que el registro de GLB generados).
 */
function leerVista(crudo: unknown): VistaPersonaje | null {
  const v = comoObjeto(crudo);
  const id = v['id'];
  if (typeof id !== 'string' || !ID.test(id)) return null;
  const estado = v['estado'];
  const etapa = v['etapa'];
  if (typeof estado !== 'string' || !ESTADOS.includes(estado)) return null;
  if (typeof etapa !== 'string' || !ETAPAS.includes(etapa)) return null;
  const base = `${PARAMETROS_PERSONAJE.base}/personajes/${id}`;
  const vista: VistaPersonaje = {
    id,
    estado: estado as EstadoPersonaje,
    etapa: etapa as EtapaPersonaje,
    avance:
      typeof v['avance'] === 'number' ? Math.min(100, Math.max(0, Math.round(v['avance']))) : 0,
  };
  if (typeof v['nombre'] === 'string' && v['nombre'] !== '') vista.nombre = v['nombre'];
  if (v['bocetoUrl'] === `${base}/boceto.png`) vista.bocetoUrl = v['bocetoUrl'];
  if (typeof v['error'] === 'string') vista.error = v['error'];
  if (v['personaje'] !== undefined) {
    const p = comoObjeto(v['personaje']);
    const alto = p['alto'];
    if (
      p['url'] !== `${base}/modelo.glb` ||
      typeof alto !== 'number' ||
      !(alto > 0.3 && alto < 5) ||
      (p['clipsExtra'] !== undefined && p['clipsExtra'] !== `${base}/extras.glb`)
    )
      return null;
    vista.personaje = {
      url: p['url'],
      ...(typeof p['clipsExtra'] === 'string' ? { clipsExtra: p['clipsExtra'] } : {}),
      alto,
    };
  }
  return vista;
}

function vistaOError(cuerpo: unknown): VistaPersonaje {
  const v = leerVista(cuerpo);
  if (!v) throw new ErrorPersonaje('servidor', REINTENTAR);
  return v;
}

export async function consultarEstadoPersonajes(
  opciones: OpcionesBase = {},
): Promise<EstadoPersonajes> {
  const { status, cuerpo } = await llamar('/estado', opciones);
  const d = comoObjeto(cuerpo);
  const p = comoObjeto(d['personajes']);
  if (
    status !== 200 ||
    typeof d['disponible'] !== 'boolean' ||
    typeof d['simulado'] !== 'boolean' ||
    typeof p['restantesHoy'] !== 'number' ||
    typeof p['bocetosRestantesHoy'] !== 'number'
  )
    throw new ErrorPersonaje('sin-servidor', SIN_SERVIDOR);
  return {
    disponible: d['disponible'],
    simulado: d['simulado'],
    personajesRestantes: p['restantesHoy'],
    bocetosRestantes: p['bocetosRestantesHoy'],
    costoEstimado: typeof p['costoEstimado'] === 'number' ? p['costoEstimado'] : 0,
  };
}

export interface EntradaPersonaje {
  imagen: Blob;
  modo: 'foto' | 'dibujo';
  descripcion?: string;
}

/** Sube la imagen y empieza el personaje; devuelve su id. */
export async function crearPersonaje(
  { imagen, modo, descripcion }: EntradaPersonaje,
  opciones: OpcionesBase = {},
): Promise<string> {
  const formulario = new FormData();
  formulario.set('modo', modo);
  formulario.set('imagen', imagen);
  const texto = descripcion?.trim();
  if (texto) formulario.set('descripcion', texto);
  const { status, cuerpo } = await llamar('/personajes', opciones, {
    method: 'POST',
    body: formulario,
  });
  if (status !== 202) throw errorHttp(status, cuerpo);
  const id = comoObjeto(cuerpo)['id'];
  if (typeof id !== 'string' || !ID.test(id)) throw new ErrorPersonaje('servidor', REINTENTAR);
  return id;
}

/** El estado de un personaje; `null` si el servidor ya no lo conoce (se reinició o se borró). */
export async function obtenerPersonaje(
  id: string,
  opciones: OpcionesBase = {},
): Promise<VistaPersonaje | null> {
  const { status, cuerpo } = await llamar(`/personajes/${id}`, opciones);
  if (status === 404) return null;
  if (status !== 200) throw errorHttp(status, cuerpo);
  return vistaOError(cuerpo);
}

/** Los personajes listos del servidor (la biblioteca): un arreglo directo, del más nuevo al más antiguo. */
export async function listarPersonajes(opciones: OpcionesBase = {}): Promise<VistaPersonaje[]> {
  const { status, cuerpo } = await llamar('/personajes', opciones);
  if (status !== 200 || !Array.isArray(cuerpo)) throw errorHttp(status, cuerpo);
  return cuerpo
    .map(leerVista)
    .filter((v): v is VistaPersonaje => v !== null && v.estado === 'listo');
}

const json = (cuerpo: Record<string, unknown>): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(cuerpo),
});

/** Repite el boceto (también reintenta uno fallido). */
export async function repetirBoceto(
  id: string,
  descripcion?: string,
  opciones: OpcionesBase = {},
): Promise<VistaPersonaje> {
  const texto = descripcion?.trim();
  const { status, cuerpo } = await llamar(
    `/personajes/${id}/boceto`,
    opciones,
    json(texto ? { descripcion: texto } : {}),
  );
  if (status === 404)
    throw new ErrorPersonaje('perdido', 'El servidor ya no tiene este personaje.');
  if (status !== 202) throw errorHttp(status, cuerpo);
  return vistaOError(cuerpo);
}

/** Aprueba el boceto (con nombre) o retoma la etapa que falló (sin nombre: no se vuelve a cobrar lo hecho). */
export async function confirmarPersonaje(
  id: string,
  nombre?: string,
  opciones: OpcionesBase = {},
): Promise<VistaPersonaje> {
  const { status, cuerpo } = await llamar(
    `/personajes/${id}/confirmar`,
    opciones,
    json(nombre === undefined ? {} : { nombre: nombre.trim() }),
  );
  if (status === 404)
    throw new ErrorPersonaje('perdido', 'El servidor ya no tiene este personaje.');
  if (status !== 202) throw errorHttp(status, cuerpo);
  return vistaOError(cuerpo);
}

/** Borra el personaje; si el servidor ya no lo tiene, el resultado es el mismo. */
export async function borrarPersonaje(id: string, opciones: OpcionesBase = {}): Promise<void> {
  const { status, cuerpo } = await llamar(`/personajes/${id}`, opciones, { method: 'DELETE' });
  if (status === 204 || status === 404) return;
  throw errorHttp(status, cuerpo);
}

interface OpcionesSeguir extends OpcionesBase {
  alVista?: (vista: VistaPersonaje) => void;
  /** Espera entre consultas; las pruebas la reemplazan. */
  dormir?: (ms: number) => Promise<void>;
  intervaloMs?: number;
}

/** Espera abortable: una señal cancelada la despierta. */
const dormirPorDefecto = (ms: number, senal?: AbortSignal) =>
  new Promise<void>((resolver) => {
    const t = setTimeout(resolver, ms);
    senal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        resolver();
      },
      { once: true },
    );
  });

/**
 * Consulta el personaje cada `intervaloMs` hasta que se detiene por sí solo: boceto listo (espera a la persona),
 * personaje listo o fallido. Avisa cada vista; un 404 es un personaje perdido.
 */
export async function seguirPersonaje(
  id: string,
  opciones: OpcionesSeguir = {},
): Promise<VistaPersonaje> {
  const { senal, alVista, intervaloMs = PARAMETROS_PERSONAJE.intervaloMs } = opciones;
  const dormir = opciones.dormir ?? ((ms: number) => dormirPorDefecto(ms, senal));
  for (;;) {
    const vista = await obtenerPersonaje(id, opciones);
    if (!vista)
      throw new ErrorPersonaje(
        'perdido',
        'El servidor perdió tu personaje (se reinició). Súbelo de nuevo.',
      );
    alVista?.(vista);
    if (vista.estado === 'boceto-listo' || vista.estado === 'listo' || vista.estado === 'fallido')
      return vista;
    await dormir(intervaloMs);
    if (senal?.aborted) throw cancelado();
  }
}

/** Primera revisión, antes de subir: formato y peso. `null` si está bien. */
export function validarImagenLocal({
  tipo,
  bytes,
}: {
  tipo: string;
  bytes: number;
}): string | null {
  if (!PARAMETROS_PERSONAJE.tiposImagen.includes(tipo)) return 'Usa una imagen PNG o JPG.';
  if (bytes <= 0) return 'La imagen está vacía.';
  if (bytes > PARAMETROS_PERSONAJE.imagenMaxBytes)
    return `La imagen pesa demasiado: el máximo es ${PARAMETROS_PERSONAJE.imagenMaxBytes / 1024 / 1024} MB.`;
  return null;
}

/** Segunda revisión, ya decodificada la imagen: tamaño y proporción. `null` si está bien. */
export function validarDimensiones({
  ancho,
  alto,
}: {
  ancho: number;
  alto: number;
}): string | null {
  const { imagenLadoMinimo: minimo, imagenProporcionMax: maxima } = PARAMETROS_PERSONAJE;
  if (ancho < minimo || alto < minimo)
    return `La imagen es muy pequeña: necesita al menos ${minimo} px de cada lado.`;
  const proporcion = ancho / alto;
  if (proporcion > maxima || proporcion < 1 / maxima)
    return 'La proporción de la imagen es muy alargada. Prueba con una más cuadrada.';
  return null;
}
