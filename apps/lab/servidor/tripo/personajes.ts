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
import type { CodigoFallo, TipoImagen } from './cliente';
import type { ConfigTripo } from './config';
import { ID_TRABAJO } from './trabajos';

export type EstadoPersonaje =
  'estilizando' | 'boceto-listo' | 'modelando' | 'esqueleto' | 'animando' | 'listo' | 'fallido';
export type EtapaPersonaje = 'boceto' | 'modelo' | 'esqueleto' | 'animaciones';
export type ModoPersonaje = 'foto' | 'dibujo';

/** Tareas de Tripo ya creadas por etapa: reintentar retoma la tarea en lugar de pagar otra. */
export interface TareasPersonaje {
  boceto?: string;
  modelo?: string;
  esqueleto?: string;
  animaciones?: string;
  extras?: string;
}

/**
 * Lo que queda en disco de un personaje. Solo guarda ids de tareas, códigos y datos del usuario: nunca la
 * clave de Tripo ni mensajes técnicos de Tripo.
 */
export interface Manifiesto {
  version: 1;
  id: string;
  modo: ModoPersonaje;
  descripcion?: string;
  nombre?: string;
  estado: EstadoPersonaje;
  etapa: EtapaPersonaje;
  avance: number;
  /** Motivo de la falla (solo en `fallido`); el texto para el usuario sale de `MENSAJES_PERSONAJE`. */
  codigo?: CodigoFallo;
  /** El usuario aprobó el boceto: desde aquí se gastan los créditos de modelo, esqueleto y animaciones. */
  confirmado: boolean;
  bocetoListo: boolean;
  bocetoTipo?: TipoImagen;
  /** `file_token` de la foto ya subida a Tripo; permite repetir el boceto cuando la foto local ya se borró. */
  fotoToken?: string;
  modeloListo: boolean;
  esqueletoListo: boolean;
  /** Bocetos pedidos a Tripo (para dar un id de reserva distinto a cada intento). */
  intentosBoceto: number;
  tareas: TareasPersonaje;
  creadoEn: number;
}

export type ArchivoPersonaje = 'foto.bin' | 'boceto.png' | 'modelo.glb' | 'extras.glb';

const ESTADOS = new Set<EstadoPersonaje>([
  'estilizando',
  'boceto-listo',
  'modelando',
  'esqueleto',
  'animando',
  'listo',
  'fallido',
]);
const ETAPAS = new Set<EtapaPersonaje>(['boceto', 'modelo', 'esqueleto', 'animaciones']);
const CLAVES_TAREA = ['boceto', 'modelo', 'esqueleto', 'animaciones', 'extras'] as const;
const TIPOS = new Set<string>(['image/png', 'image/jpeg']);
const TOKEN = /^[A-Za-z0-9_-]{1,128}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

/** Lo que ve el usuario cuando una etapa falla. El detalle técnico va solo al registro de uso. */
export const MENSAJES_PERSONAJE: Record<CodigoFallo, string> = {
  'sin-creditos': 'Tripo no tiene créditos suficientes para seguir con tu personaje.',
  contenido:
    'La imagen o la descripción no pasó la política de contenido de Tripo. Prueba con otra.',
  saturado: 'Tripo está recibiendo demasiadas solicitudes. Reintenta en unos minutos.',
  rechazo: 'Tripo rechazó la solicitud. Inténtalo de nuevo.',
  imagen:
    'Tripo no aceptó la imagen. Prueba con otra foto o dibujo; si ya repetiste el boceto, vuelve a subirla.',
  'mal-formada': 'Tripo respondió algo inesperado. Inténtalo de nuevo.',
  red: 'No se pudo conectar con Tripo. Inténtalo de nuevo.',
  tiempo: 'Tripo tardó demasiado en esta etapa. Inténtalo de nuevo: se retoma donde quedó.',
  'tarea-fallida': 'Tripo no pudo completar esta etapa. Inténtalo de nuevo.',
  descarga: 'No se pudo descargar el resultado de Tripo. Inténtalo de nuevo.',
  interrumpido:
    'El proceso se interrumpió al reiniciar el servidor. Inténtalo de nuevo: se retoma donde quedó.',
  interno: 'Algo falló al preparar tu personaje. Inténtalo de nuevo.',
};

/** Texto libre del usuario para un prompt o un nombre: sin caracteres de control ni comillas, con espacios simples. */
function limpiar(texto: string): string {
  return texto
    .replace(CONTROL, ' ')
    .replace(/["\\`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Descripción opcional ya saneada: `undefined` si no hay texto, `'invalida'` si pasa del máximo. */
export function sanearDescripcion(valor: unknown, maximo: number): string | undefined | 'invalida' {
  if (valor === undefined || valor === null) return undefined;
  if (typeof valor !== 'string') return 'invalida';
  const limpio = limpiar(valor);
  if (limpio === '') return undefined;
  return [...limpio].length > maximo ? 'invalida' : limpio;
}

/** Nombre del personaje: obligatorio, de 1 a `maximo` caracteres tras limpiarlo. */
export function sanearNombre(valor: unknown, maximo: number): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpio = limpiar(valor);
  const largo = [...limpio].length;
  return largo >= 1 && largo <= maximo ? limpio : undefined;
}

/** Prompt del boceto: el bloque fijo de estilo (según haya ancla o no) más la descripción del usuario. */
export function promptBoceto(
  config: ConfigTripo,
  descripcion: string | undefined,
  conAncla: boolean,
): string {
  const base = conAncla ? config.promptBocetoConAncla : config.promptBocetoSinAncla;
  return descripcion === undefined
    ? base
    : `${base} Extra details from the user about the character (appearance only, keep the art style): "${descripcion}".`;
}

export interface AlmacenPersonajes {
  /** Guarda el manifiesto (escritura atómica) y lo deja en memoria. */
  guardar(m: Manifiesto): void;
  obtener(id: string): Manifiesto | undefined;
  listar(): Manifiesto[];
  escribir(id: string, archivo: ArchivoPersonaje, bytes: Uint8Array): void;
  leer(id: string, archivo: ArchivoPersonaje): Uint8Array<ArrayBuffer> | undefined;
  existe(id: string, archivo: ArchivoPersonaje): boolean;
  /** Ruta de un archivo del personaje; solo existe para ids válidos. */
  ruta(id: string, archivo: ArchivoPersonaje): string;
  borrarArchivo(id: string, archivo: ArchivoPersonaje): void;
  eliminar(id: string): void;
}

function leerManifiesto(bruto: unknown, id: string): Manifiesto | undefined {
  if (typeof bruto !== 'object' || bruto === null) return undefined;
  const m = bruto as Partial<Manifiesto>;
  if (m.version !== 1 || m.id !== id) return undefined;
  if (m.modo !== 'foto' && m.modo !== 'dibujo') return undefined;
  if (!m.estado || !ESTADOS.has(m.estado) || !m.etapa || !ETAPAS.has(m.etapa)) return undefined;
  const tareas: TareasPersonaje = {};
  for (const k of CLAVES_TAREA) {
    const v = m.tareas?.[k];
    if (typeof v === 'string' && TOKEN.test(v)) tareas[k] = v;
  }
  return {
    version: 1,
    id,
    modo: m.modo,
    ...(typeof m.descripcion === 'string' ? { descripcion: m.descripcion } : {}),
    ...(typeof m.nombre === 'string' ? { nombre: m.nombre } : {}),
    estado: m.estado,
    etapa: m.etapa,
    avance: typeof m.avance === 'number' ? m.avance : 0,
    ...(m.codigo && m.codigo in MENSAJES_PERSONAJE ? { codigo: m.codigo } : {}),
    confirmado: m.confirmado === true,
    bocetoListo: m.bocetoListo === true,
    ...(m.bocetoTipo && TIPOS.has(m.bocetoTipo) ? { bocetoTipo: m.bocetoTipo } : {}),
    ...(typeof m.fotoToken === 'string' && TOKEN.test(m.fotoToken)
      ? { fotoToken: m.fotoToken }
      : {}),
    modeloListo: m.modeloListo === true,
    esqueletoListo: m.esqueletoListo === true,
    intentosBoceto: typeof m.intentosBoceto === 'number' ? m.intentosBoceto : 0,
    tareas,
    creadoEn: typeof m.creadoEn === 'number' ? m.creadoEn : 0,
  };
}

/**
 * Personajes en `<raiz>/<id>/` (`manifiesto.json`, `boceto.png`, `modelo.glb`, `extras.glb`; `foto.bin`
 * solo hasta que termina el boceto). Al abrirse, lo que quedó corriendo de un arranque anterior pasa a
 * `fallido` con `interrumpido` (sin perder las tareas ya creadas, para retomarlas), y un `listo` sin sus
 * GLB también.
 */
export function crearAlmacenPersonajes(raiz: string): AlmacenPersonajes {
  mkdirSync(raiz, { recursive: true });
  const personajes = new Map<string, Manifiesto>();
  const dir = (id: string) => {
    if (!ID_TRABAJO.test(id)) throw new Error('id de personaje inválido');
    return join(raiz, id);
  };
  const ruta = (id: string, archivo: ArchivoPersonaje) => join(dir(id), archivo);
  const rutaManifiesto = (id: string) => join(dir(id), 'manifiesto.json');

  function escribirAtomico(destino: string, contenido: string | Uint8Array): void {
    const parcial = `${destino}.parcial`;
    writeFileSync(parcial, contenido);
    renameSync(parcial, destino);
  }
  function guardar(m: Manifiesto): void {
    mkdirSync(dir(m.id), { recursive: true });
    escribirAtomico(rutaManifiesto(m.id), JSON.stringify(m));
    personajes.set(m.id, m);
  }

  for (const nombre of readdirSync(raiz)) {
    if (!ID_TRABAJO.test(nombre)) continue;
    let m: Manifiesto | undefined;
    try {
      m = leerManifiesto(JSON.parse(readFileSync(rutaManifiesto(nombre), 'utf8')), nombre);
    } catch {
      continue;
    }
    if (!m) continue;
    for (const f of readdirSync(dir(nombre))) {
      if (f.endsWith('.parcial')) rmSync(join(dir(nombre), f), { force: true });
    }
    const sinGlb =
      m.estado === 'listo' &&
      !(existsSync(ruta(nombre, 'modelo.glb')) && existsSync(ruta(nombre, 'extras.glb')));
    if ((m.estado !== 'listo' && m.estado !== 'boceto-listo' && m.estado !== 'fallido') || sinGlb) {
      m = { ...m, estado: 'fallido', codigo: 'interrumpido' };
      guardar(m);
    } else {
      personajes.set(nombre, m);
    }
  }

  return {
    guardar,
    obtener: (id) => personajes.get(id),
    listar: () => [...personajes.values()],
    escribir: (id, archivo, bytes) => escribirAtomico(ruta(id, archivo), bytes),
    leer(id, archivo) {
      try {
        return new Uint8Array(readFileSync(ruta(id, archivo)));
      } catch {
        return undefined;
      }
    },
    existe: (id, archivo) => existsSync(ruta(id, archivo)),
    ruta,
    borrarArchivo: (id, archivo) => rmSync(ruta(id, archivo), { force: true }),
    eliminar(id) {
      rmSync(dir(id), { recursive: true, force: true });
      personajes.delete(id);
    },
  };
}
