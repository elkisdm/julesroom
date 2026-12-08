/**
 * Las acciones del proceso «personaje desde una imagen»: cada una llama al servidor y traduce el resultado a
 * acciones del reductor (`estado.ts`). Todo se inyecta (la API, el reductor, el almacén): se prueba sin red.
 */
import {
  ErrorPersonaje,
  PARAMETROS_PERSONAJE,
  borrarPersonaje,
  confirmarPersonaje,
  crearPersonaje,
  obtenerPersonaje,
  repetirBoceto,
  seguirPersonaje,
  type EntradaPersonaje,
  type VistaPersonaje,
} from './cliente';
import { accionDeReintento, type AccionProceso, type EstadoProceso } from './estado';

export interface Api {
  crear: (entrada: EntradaPersonaje) => Promise<string>;
  obtener: (id: string) => Promise<VistaPersonaje | null>;
  repetir: (id: string, descripcion?: string) => Promise<VistaPersonaje>;
  confirmar: (id: string, nombre?: string) => Promise<VistaPersonaje>;
  borrar: (id: string) => Promise<void>;
  seguir: (
    id: string,
    opciones: { alVista?: (v: VistaPersonaje) => void; senal?: AbortSignal },
  ) => Promise<VistaPersonaje>;
}

export const apiReal: Api = {
  crear: (entrada) => crearPersonaje(entrada),
  obtener: (id) => obtenerPersonaje(id),
  repetir: (id, descripcion) => repetirBoceto(id, descripcion),
  confirmar: (id, nombre) => confirmarPersonaje(id, nombre),
  borrar: (id) => borrarPersonaje(id),
  seguir: (id, opciones) => seguirPersonaje(id, opciones),
};

export interface Contexto {
  api: Api;
  despachar: (accion: AccionProceso) => void;
  guardarPendiente: (id: string) => void;
  borrarPendiente: () => void;
  /** Vuelve a leer los cupos del día (cambian al subir, repetir o borrar). */
  refrescarServicio: () => void;
}

const GENERICO = 'No se pudo completar. Inténtalo de nuevo.';
const mensajeDe = (e: unknown) => (e instanceof ErrorPersonaje ? e.message : GENERICO);

/** Un error al actuar sobre un personaje que ya existe: se muestra, o se da por perdido. */
function alFallar(ctx: Contexto, e: unknown): void {
  if (e instanceof ErrorPersonaje && e.codigo === 'perdido') {
    ctx.borrarPendiente();
    ctx.despachar({ tipo: 'perdido', mensaje: e.message });
    return;
  }
  if (e instanceof ErrorPersonaje && e.codigo === 'tope-diario') ctx.refrescarServicio();
  ctx.despachar({ tipo: 'error-accion', mensaje: mensajeDe(e) });
}

export async function subirImagen(ctx: Contexto, entrada: EntradaPersonaje): Promise<void> {
  ctx.despachar({ tipo: 'subir', modo: entrada.modo });
  try {
    const id = await ctx.api.crear(entrada);
    ctx.guardarPendiente(id);
    ctx.despachar({ tipo: 'creado', id });
  } catch (e) {
    ctx.despachar({ tipo: 'error-subida', mensaje: mensajeDe(e) });
  } finally {
    ctx.refrescarServicio();
  }
}

export async function repetirBocetoAccion(
  ctx: Contexto,
  id: string,
  descripcion?: string,
): Promise<void> {
  try {
    const vista = await ctx.api.repetir(id, descripcion);
    ctx.despachar({ tipo: 'repetir' });
    ctx.despachar({ tipo: 'vista', vista });
    ctx.refrescarServicio();
  } catch (e) {
    alFallar(ctx, e);
  }
}

export async function aprobarBoceto(ctx: Contexto, id: string, nombre: string): Promise<void> {
  const limpio = Array.from(nombre.trim()).slice(0, PARAMETROS_PERSONAJE.nombreMax).join('');
  if (limpio === '') {
    ctx.despachar({ tipo: 'error-accion', mensaje: 'Ponle un nombre a tu personaje.' });
    return;
  }
  try {
    const vista = await ctx.api.confirmar(id, limpio);
    ctx.despachar({ tipo: 'aprobar', nombre: limpio });
    ctx.despachar({ tipo: 'vista', vista });
  } catch (e) {
    alFallar(ctx, e);
  }
}

/** Retoma la etapa que falló: el servidor no vuelve a cobrar las que ya hizo. */
export async function reintentarEtapa(ctx: Contexto, estado: EstadoProceso): Promise<void> {
  if (estado.fase !== 'fallido' || estado.id === null) return;
  try {
    const vista =
      accionDeReintento(estado) === 'boceto'
        ? await ctx.api.repetir(estado.id, undefined)
        : await ctx.api.confirmar(estado.id, undefined);
    ctx.despachar({ tipo: 'reintentar' });
    ctx.despachar({ tipo: 'vista', vista });
  } catch (e) {
    alFallar(ctx, e);
  }
}

/** Descarta el proceso: el servidor borra lo suyo (y devuelve el cupo si nunca se aprobó). */
export async function empezarDeNuevo(ctx: Contexto, estado: EstadoProceso): Promise<void> {
  if (estado.id !== null) {
    try {
      await ctx.api.borrar(estado.id);
    } catch {
      // Si no se pudo borrar (se está generando, sin servidor) se suelta igual: aquí ya no se sigue.
    }
  }
  ctx.borrarPendiente();
  ctx.despachar({ tipo: 'descartar' });
  ctx.refrescarServicio();
}

/** Al volver a la página: el proceso guardado sigue en el servidor, o ya no está. */
export async function retomarPendiente(ctx: Contexto, id: string): Promise<void> {
  try {
    const vista = await ctx.api.obtener(id);
    if (vista) {
      ctx.despachar({ tipo: 'retomar', vista });
      return;
    }
    ctx.borrarPendiente();
    ctx.despachar({
      tipo: 'perdido',
      mensaje:
        'El personaje que estabas creando ya no está en el servidor. Puedes empezar de nuevo.',
    });
  } catch {
    // Sin servidor no se sabe si existe: se conserva el pendiente para el próximo intento.
  }
}

/** Sigue al servidor mientras trabaja; traduce los cortes a acciones del reductor. */
export async function seguirProceso(ctx: Contexto, id: string, senal: AbortSignal): Promise<void> {
  try {
    await ctx.api.seguir(id, {
      senal,
      alVista: (vista) => ctx.despachar({ tipo: 'vista', vista }),
    });
  } catch (e) {
    if (!(e instanceof ErrorPersonaje) || e.codigo === 'cancelado') return;
    if (e.codigo === 'perdido') {
      ctx.borrarPendiente();
      ctx.despachar({ tipo: 'perdido', mensaje: e.message });
    } else {
      ctx.despachar({
        tipo: 'sin-conexion',
        mensaje: 'Se cortó la conexión con el servidor. Reintenta cuando vuelva.',
      });
    }
  }
}
