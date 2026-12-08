/**
 * Cliente del servidor local de objetos generados (`apps/lab/servidor/tripo`). Todo error sale como
 * `ErrorGeneracion` con un mensaje en español listo para la interfaz; nunca se muestra un detalle técnico.
 */

/** Valores iniciales parametrizables del cliente. */
export const PARAMETROS_CLIENTE = {
  base: '/api/tripo',
  /** Espera entre consultas del estado de un objeto. */
  intervaloMs: 1500,
};

export type CodigoError =
  | 'texto-invalido'
  | 'cuerpo-grande'
  | 'tope-diario'
  | 'sin-clave'
  | 'sin-servicio'
  | 'sin-servidor'
  | 'servidor'
  | 'fallo'
  | 'perdido'
  | 'cancelado';

export class ErrorGeneracion extends Error {
  constructor(
    readonly codigo: CodigoError,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorGeneracion';
  }
}

export interface EstadoServicio {
  disponible: boolean;
  restantesHoy: number;
  simulado: boolean;
}

export interface Avance {
  estado: 'imagen' | 'modelo' | 'descargando';
  progreso: number;
}

interface OpcionesBase {
  fetch?: typeof fetch;
  senal?: AbortSignal;
}

const ID_OBJETO = /^[0-9a-f]{24}$/;
const SIN_SERVIDOR =
  'No se encontró el servidor de objetos. Abre la sala con «pnpm dev:sala» e inténtalo otra vez.';
const REINTENTAR = 'No se pudo generar el objeto. Inténtalo de nuevo.';

const cancelado = () => new ErrorGeneracion('cancelado', 'Generación cancelada.');

async function llamar(
  ruta: string,
  { fetch: f = fetch, senal }: OpcionesBase,
  init: RequestInit = {},
): Promise<{ status: number; cuerpo: Record<string, unknown> }> {
  if (senal?.aborted) throw cancelado();
  let r: Response;
  try {
    r = await f(`${PARAMETROS_CLIENTE.base}${ruta}`, { ...init, signal: senal });
  } catch (e) {
    if (senal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw cancelado();
    throw new ErrorGeneracion('sin-servidor', SIN_SERVIDOR);
  }
  let cuerpo: unknown = {};
  try {
    cuerpo = await r.json();
  } catch {
    // Un cuerpo vacío o que no es JSON solo se traduce por su código HTTP.
  }
  return {
    status: r.status,
    cuerpo:
      typeof cuerpo === 'object' && cuerpo !== null ? (cuerpo as Record<string, unknown>) : {},
  };
}

const mensajeDe = (c: Record<string, unknown>): string | undefined =>
  typeof c['mensaje'] === 'string' ? c['mensaje'] : undefined;

/** Traduce un código HTTP de error del servidor al mensaje que ve la persona. */
function errorHttp(status: number, cuerpo: Record<string, unknown>): ErrorGeneracion {
  if (status === 400)
    return new ErrorGeneracion(
      'texto-invalido',
      mensajeDe(cuerpo) ?? 'Describe el objeto con unas pocas palabras.',
    );
  if (status === 413)
    return new ErrorGeneracion('cuerpo-grande', 'La descripción es demasiado larga. Acórtala.');
  if (status === 429)
    return new ErrorGeneracion(
      'tope-diario',
      mensajeDe(cuerpo) ?? 'Llegaste al tope de objetos por hoy. Vuelve mañana.',
    );
  if (status === 503 && cuerpo['error'] === 'sin-clave')
    return new ErrorGeneracion('sin-clave', 'Falta configurar la clave de generación.');
  if (status === 503)
    return new ErrorGeneracion(
      'sin-servicio',
      'La generación no está disponible ahora. Inténtalo más tarde.',
    );
  return new ErrorGeneracion('servidor', REINTENTAR);
}

export async function consultarEstado(opciones: OpcionesBase = {}): Promise<EstadoServicio> {
  const { status, cuerpo } = await llamar('/estado', opciones);
  if (
    status !== 200 ||
    typeof cuerpo['disponible'] !== 'boolean' ||
    typeof cuerpo['restantesHoy'] !== 'number' ||
    typeof cuerpo['simulado'] !== 'boolean'
  )
    throw new ErrorGeneracion('sin-servidor', SIN_SERVIDOR);
  return {
    disponible: cuerpo['disponible'],
    restantesHoy: cuerpo['restantesHoy'],
    simulado: cuerpo['simulado'],
  };
}

/** Pide un objeto nuevo; devuelve su id. */
export async function pedirObjeto(texto: string, opciones: OpcionesBase = {}): Promise<string> {
  const { status, cuerpo } = await llamar('/objetos', opciones, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texto }),
  });
  if (status !== 202) throw errorHttp(status, cuerpo);
  const id = cuerpo['id'];
  if (typeof id !== 'string' || !ID_OBJETO.test(id))
    throw new ErrorGeneracion('servidor', REINTENTAR);
  return id;
}

interface OpcionesEspera extends OpcionesBase {
  alAvance?: (avance: Avance) => void;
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

/** Consulta el estado cada `intervaloMs` hasta `listo` (devuelve la url del GLB) o `error`. */
export async function esperarObjeto(
  id: string,
  opciones: OpcionesEspera = {},
): Promise<{ url: string }> {
  const { senal, alAvance, intervaloMs = PARAMETROS_CLIENTE.intervaloMs } = opciones;
  const dormir = opciones.dormir ?? ((ms: number) => dormirPorDefecto(ms, senal));
  for (;;) {
    const { status, cuerpo } = await llamar(`/objetos/${id}`, opciones);
    if (status === 404)
      throw new ErrorGeneracion(
        'perdido',
        'El servidor perdió la generación (se reinició). Vuelve a pedirla.',
      );
    if (status !== 200) throw errorHttp(status, cuerpo);
    const estado = cuerpo['estado'];
    if (estado === 'error') {
      throw new ErrorGeneracion(
        'fallo',
        typeof cuerpo['error'] === 'string' ? cuerpo['error'] : REINTENTAR,
      );
    }
    if (estado === 'listo') {
      // El GLB solo se pide a la ruta propia de ESTE objeto (misma regla que el registro de tipos).
      const esperada = `${PARAMETROS_CLIENTE.base}/objetos/${id}/modelo.glb`;
      if (cuerpo['url'] !== esperada) throw new ErrorGeneracion('servidor', REINTENTAR);
      return { url: esperada };
    }
    if (estado === 'imagen' || estado === 'modelo' || estado === 'descargando') {
      alAvance?.({
        estado,
        progreso: typeof cuerpo['progreso'] === 'number' ? cuerpo['progreso'] : 0,
      });
    }
    await dormir(intervaloMs);
    if (senal?.aborted) throw cancelado();
  }
}
