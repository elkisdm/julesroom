/**
 * Tipos de objeto creados en ejecución a partir de un modelo GLB generado (ADR-0015). Viven en el documento
 * de la sala (`SalaGuardada.generados`, formato v3); `activarGenerados` arma el registro que `tipoObjeto`
 * consulta después del catálogo estático.
 */
import type { TipoObjeto } from './catalogo';
import { PARAMETROS_GENERADOS } from './limites';

/** Lo que se guarda de un modelo generado; las medidas son las de su caja, en metros. */
export interface Generado {
  nombre: string;
  url: string;
  ancho: number;
  fondo: number;
  alto: number;
}

const PREFIJO = 'gen:';
const ID_MODELO = /^[0-9a-f]{24}$/;

export const tipoDeGenerado = (id: string): string => `${PREFIJO}${id}`;

/** Id del modelo si `tipo` es un tipo generado; si no, `null`. */
export const idDeTipoGenerado = (tipo: string): string | null =>
  tipo.startsWith(PREFIJO) ? tipo.slice(PREFIJO.length) : null;

/** Único origen válido de un GLB: la ruta relativa del propio servidor, para ESE mismo modelo. */
const urlDe = (id: string): string => `/api/tripo/objetos/${id}/modelo.glb`;

type Derivada = { ok: true; ficha: TipoObjeto } | { ok: false; motivo: string };

/**
 * Deriva la ficha del catálogo desde un modelo generado, o dice por qué no vale. Pura y sin lanzar.
 * Sin `pisable` ni `colisiones`: la regla general del suelo decide si se sube (muebles bajos) y la caja es única.
 */
export function fichaDeGenerado(id: string, g: unknown): Derivada {
  if (!ID_MODELO.test(id)) return { ok: false, motivo: 'El id del modelo no es válido' };
  if (typeof g !== 'object' || g === null || Array.isArray(g)) {
    return { ok: false, motivo: 'El modelo generado debe ser un objeto' };
  }
  const { nombre, url, ancho, fondo, alto } = g as Record<string, unknown>;
  if (typeof nombre !== 'string' || nombre.trim() === '') {
    return { ok: false, motivo: 'El modelo generado necesita un nombre' };
  }
  // La url del GLB se compara EXACTA: cualquier otra forma (otro host, esquema, `..`, query) se rechaza.
  if (url !== urlDe(id)) {
    return { ok: false, motivo: 'La url del modelo no es la del servidor propio' };
  }
  const { medidaMin, medidaMax, nombreMaximo } = PARAMETROS_GENERADOS;
  for (const m of [ancho, fondo, alto]) {
    if (typeof m !== 'number' || !Number.isFinite(m) || m < medidaMin || m > medidaMax) {
      return { ok: false, motivo: `Las medidas deben estar entre ${medidaMin} y ${medidaMax} m` };
    }
  }
  return {
    ok: true,
    ficha: {
      tipo: tipoDeGenerado(id),
      nombre: Array.from(nombre.trim()).slice(0, nombreMaximo).join(''),
      categoria: 'generados',
      ancho: ancho as number,
      fondo: fondo as number,
      alto: alto as number,
      modelo: { url },
    },
  };
}

const registro = new Map<string, TipoObjeto>();

/** El tipo generado registrado (el de la sala activa), si lo hay. */
export const generadoRegistrado = (tipo: string): TipoObjeto | undefined => registro.get(tipo);

/** Registra una ficha ya validada (la usa `agregarGenerado`, que no reemplaza el resto). */
export const registrarFicha = (ficha: TipoObjeto): void => void registro.set(ficha.tipo, ficha);

/** Deja el registro con los generados de esta sala y olvida los de la anterior. Las fichas inválidas se omiten. */
export function activarGenerados(generados: Record<string, Generado> | undefined): void {
  registro.clear();
  for (const [id, g] of Object.entries(generados ?? {})) {
    const r = fichaDeGenerado(id, g);
    if (r.ok) registro.set(r.ficha.tipo, r.ficha);
  }
}

export const limpiarGenerados = (): void => registro.clear();

/** Los generados del diccionario que algún objeto usa: lo único que se guarda. */
export function generadosEnUso(
  objetos: readonly { tipo: string }[],
  generados: Record<string, Generado> | undefined,
): Record<string, Generado> {
  const usados: Record<string, Generado> = {};
  for (const o of objetos) {
    const id = idDeTipoGenerado(o.tipo);
    if (id !== null && generados && Object.hasOwn(generados, id)) usados[id] = generados[id]!;
  }
  return usados;
}
