import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { ErrorTripo, type ClienteTripo, type CodigoFallo } from './cliente';
import type { ConfigTripo } from './config';
import type { UsoTripo } from './uso';

export type EstadoTrabajo = 'imagen' | 'modelo' | 'descargando' | 'listo' | 'error';

export interface Trabajo {
  id: string;
  estado: EstadoTrabajo;
  progreso: number;
  codigo?: CodigoFallo;
}

/** Id de trabajo: 24 hexadecimales. Es lo único que se acepta en las rutas (sin recorrido de carpetas). */
export const ID_TRABAJO = /^[a-f0-9]{24}$/;

export const nuevoId = () => randomBytes(12).toString('hex');

/** Lo que ve el usuario cuando un trabajo falla. El detalle técnico va solo al registro. */
export const MENSAJES: Record<CodigoFallo, string> = {
  'sin-creditos': 'Tripo no tiene créditos suficientes para generar el objeto.',
  contenido: 'El texto no pasó la política de contenido de Tripo. Prueba con otra descripción.',
  saturado: 'Tripo está recibiendo demasiadas solicitudes. Reintenta más tarde.',
  rechazo: 'No se pudo generar el objeto. Inténtalo de nuevo.',
  imagen: 'Tripo no aceptó la imagen. Prueba con otra.',
  'mal-formada': 'No se pudo generar el objeto. Inténtalo de nuevo.',
  red: 'No se pudo conectar con Tripo. Inténtalo de nuevo.',
  tiempo: 'Tripo tardó demasiado en generar el objeto. Inténtalo de nuevo.',
  'tarea-fallida': 'Tripo no pudo generar el objeto. Prueba con otra descripción.',
  descarga: 'No se pudo descargar el modelo generado. Vuelve a pedirlo.',
  interrumpido: 'La generación se interrumpió al reiniciar el servidor. Vuelve a pedirla.',
  interno: 'No se pudo generar el objeto. Inténtalo de nuevo.',
};

const ESTADOS = new Set<EstadoTrabajo>(['imagen', 'modelo', 'descargando', 'listo', 'error']);

export interface Almacen {
  crear(id: string): Trabajo;
  obtener(id: string): Trabajo | undefined;
  avanzar(id: string, estado: 'imagen' | 'modelo' | 'descargando', progreso: number): void;
  /** Deja el trabajo en error y borra cualquier modelo suyo en disco. */
  fallar(id: string, codigo: CodigoFallo): void;
  /** Escribe el GLB de forma atómica (archivo parcial + renombrar) y marca el trabajo listo. */
  guardarModelo(id: string, bytes: Uint8Array): void;
  /** Ruta del GLB solo si el trabajo está listo. */
  rutaModelo(id: string): string | undefined;
}

/**
 * Trabajos en memoria con su estado en `<carpeta>/<id>.json` y el modelo en `<carpeta>/<id>.glb`.
 * Al crearse, lo que quedó a medias de un arranque anterior pasa a error `interrumpido` (nunca a listo).
 */
export function crearAlmacen(carpeta: string): Almacen {
  mkdirSync(carpeta, { recursive: true });
  const trabajos = new Map<string, Trabajo>();
  const rutaJson = (id: string) => join(carpeta, `${id}.json`);
  const rutaGlb = (id: string) => join(carpeta, `${id}.glb`);

  function guardar(t: Trabajo): void {
    trabajos.set(t.id, t);
    const parcial = `${rutaJson(t.id)}.parcial`;
    writeFileSync(parcial, JSON.stringify(t));
    renameSync(parcial, rutaJson(t.id));
  }
  function borrarModelo(id: string): void {
    rmSync(rutaGlb(id), { force: true });
    rmSync(`${rutaGlb(id)}.parcial`, { force: true });
  }

  for (const nombre of readdirSync(carpeta)) {
    if (nombre.endsWith('.parcial')) {
      rmSync(join(carpeta, nombre), { force: true });
      continue;
    }
    const id = /^([a-f0-9]{24})\.json$/.exec(nombre)?.[1];
    if (!id) continue;
    let leido: Partial<Trabajo>;
    try {
      leido = JSON.parse(readFileSync(rutaJson(id), 'utf8')) as Partial<Trabajo>;
    } catch {
      continue;
    }
    if (leido.id !== id || !leido.estado || !ESTADOS.has(leido.estado)) continue;
    const progreso = typeof leido.progreso === 'number' ? leido.progreso : 0;
    if (leido.estado === 'listo' && existsSync(rutaGlb(id))) {
      trabajos.set(id, { id, estado: 'listo', progreso: 100 });
    } else if (leido.estado === 'error' && leido.codigo && leido.codigo in MENSAJES) {
      trabajos.set(id, { id, estado: 'error', progreso, codigo: leido.codigo });
    } else {
      borrarModelo(id);
      guardar({ id, estado: 'error', progreso, codigo: 'interrumpido' });
    }
  }

  return {
    crear(id) {
      const t: Trabajo = { id, estado: 'imagen', progreso: 0 };
      guardar(t);
      return t;
    },
    obtener: (id) => trabajos.get(id),
    avanzar(id, estado, progreso) {
      guardar({ id, estado, progreso });
    },
    fallar(id, codigo) {
      borrarModelo(id);
      guardar({ id, estado: 'error', progreso: trabajos.get(id)?.progreso ?? 0, codigo });
    },
    guardarModelo(id, bytes) {
      const parcial = `${rutaGlb(id)}.parcial`;
      writeFileSync(parcial, bytes);
      renameSync(parcial, rutaGlb(id));
      guardar({ id, estado: 'listo', progreso: 100 });
    },
    rutaModelo(id) {
      return trabajos.get(id)?.estado === 'listo' ? rutaGlb(id) : undefined;
    },
  };
}

export interface Generacion {
  id: string;
  texto: string;
  cliente: ClienteTripo;
  almacen: Almacen;
  uso: UsoTripo;
  config: ConfigTripo;
  /** Si el trabajo tomó un cupo del tope (no en modo simulado). */
  reservado: boolean;
  ahora: () => number;
  dormir: (ms: number) => Promise<void>;
}

/** Sondea una tarea hasta que termina, con corte por tiempo. Anota los créditos que informó Tripo. */
async function sondear(
  g: Generacion,
  tarea: string,
  etapa: 'imagen' | 'modelo',
  escala: (p: number) => number,
) {
  const inicio = g.ahora();
  for (;;) {
    const t = await g.cliente.consultar(tarea);
    if (t.estado !== 'sigue') {
      g.uso.registrar({ evento: 'tarea', id: g.id, etapa, creditos: t.creditos });
      if (t.estado === 'fallo') {
        throw new ErrorTripo('tarea-fallida', `tarea de ${etapa} ${tarea} terminó en fallo`);
      }
      g.almacen.avanzar(g.id, etapa, escala(100));
      return t;
    }
    g.almacen.avanzar(g.id, etapa, escala(t.progreso));
    if (g.ahora() - inicio >= g.config.corteEtapaMs) {
      throw new ErrorTripo('tiempo', `tarea de ${etapa} ${tarea} superó el corte`);
    }
    await g.dormir(g.config.intervaloSondeoMs);
  }
}

/**
 * Texto → imagen → modelo → descarga inmediata (la URL de Tripo caduca en 5 minutos). Falla cerrado:
 * ante cualquier error el trabajo queda en `error` sin modelo en disco. Devuelve el cupo solo si Tripo
 * rechazó explícitamente la primera creación; si la red falló, la tarea pudo crearse y el cupo se queda.
 */
export async function generar(g: Generacion): Promise<void> {
  let creada = false;
  try {
    const tareaImagen = await g.cliente.crearImagen(g.texto);
    creada = true;
    await sondear(g, tareaImagen, 'imagen', (p) => Math.round(p * 0.3));
    g.almacen.avanzar(g.id, 'modelo', 30);
    const tareaModelo = await g.cliente.crearModelo(tareaImagen);
    const final = await sondear(g, tareaModelo, 'modelo', (p) => 30 + Math.round(p * 0.65));
    if (!final.modeloUrl) {
      throw new ErrorTripo('mal-formada', `tarea de modelo ${tareaModelo} sin model_url`);
    }
    g.almacen.avanzar(g.id, 'descargando', 95);
    g.almacen.guardarModelo(g.id, await g.cliente.descargar(final.modeloUrl));
    g.uso.registrar({ evento: 'listo', id: g.id });
  } catch (e) {
    const error =
      e instanceof ErrorTripo
        ? e
        : new ErrorTripo('interno', e instanceof Error ? e.message : 'error desconocido');
    if (g.reservado && !creada && error.rechazo) g.uso.devolver(g.id);
    g.uso.registrar({ evento: 'error', id: g.id, codigo: error.codigo, detalle: error.detalle });
    console.error(`tripo: el objeto ${g.id} falló (${error.codigo})`);
    g.almacen.fallar(g.id, error.codigo);
  }
}
