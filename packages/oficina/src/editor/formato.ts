import { validarDefinicion, type DefinicionOficina } from '../definicion/definicion';
import type { ContenidoPantalla } from '../escenarios/tipos';
import { tipoObjeto } from './catalogo';
import { fichaDeGenerado, idDeTipoGenerado, generadosEnUso, type Generado } from './generados';
import { LIMITES_SALA, PARAMETROS_GENERADOS, type LimitesSala } from './limites';
import type { Giro } from './rejilla';

export interface ObjetoColocado {
  id: string;
  tipo: string;
  x: number;
  z: number;
  giro: Giro;
}

export type AjusteMueble = { x: number; z: number; giro: number } | 'quitado';

export interface MundoSala {
  /** Id de `Escenario.variantes`. */
  variante?: string;
  objetos: ObjetoColocado[];
  ajustesMuebles: Record<string, AjusteMueble>;
  /** Id de `Escenario.pantallas` → qué muestra. */
  pantallas: Record<string, ContenidoPantalla>;
  /** Id de ocupante → id de `Lugar`. */
  puestos: Record<string, string>;
}

/**
 * Formato guardado (ADR-0012): la definición del motor más el mundo construido. La versión 3 (ADR-0015)
 * añade `generados`: solo se escribe si algún objeto usa un modelo generado (ver `serializarSala`).
 */
export interface SalaGuardada extends Omit<DefinicionOficina, 'version'> {
  version: 2 | 3;
  equipo?: string;
  mundo: MundoSala;
  /** Id del modelo (24 hexadecimales) → ficha; los objetos lo usan con el tipo `gen:<id>`. */
  generados?: Record<string, Generado>;
}

const VERSION = 2;
const VERSION_MAXIMA = 3;
const CONTENIDOS: readonly string[] = ['mercado', 'tablero', 'presentacion', 'video', 'agente'];

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const finito = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const mundoVacio = (): MundoSala => ({
  objetos: [],
  ajustesMuebles: {},
  pantallas: {},
  puestos: {},
});

export function migrarDefinicion(d: DefinicionOficina): SalaGuardada {
  return { ...d, version: VERSION, mundo: mundoVacio() };
}

/** La proyección que consume el motor (v1, sin equipo ni mundo). */
export function aDefinicion(s: SalaGuardada): DefinicionOficina {
  const resto: Record<string, unknown> = { ...s, version: 1 };
  delete resto['equipo'];
  delete resto['mundo'];
  delete resto['generados'];
  return resto as unknown as DefinicionOficina;
}

/** Errores de los modelos generados de la sala y los ids que sí valen (un tipo `gen:` solo resuelve con ellos). */
function erroresGenerados(generados: unknown): { errores: string[]; validos: Set<string> } {
  const errores: string[] = [];
  const validos = new Set<string>();
  if (generados === undefined) return { errores, validos };
  if (!esObjeto(generados)) return { errores: ['generados: debe ser un objeto'], validos };
  for (const [id, g] of Object.entries(generados)) {
    const r = fichaDeGenerado(id, g);
    if (r.ok) validos.add(id);
    else errores.push(`generados.${id}: ${r.motivo}`);
  }
  if (validos.size > PARAMETROS_GENERADOS.maxPorSala) {
    errores.push(
      `generados: hay ${validos.size}, el máximo es ${PARAMETROS_GENERADOS.maxPorSala} por sala`,
    );
  }
  return { errores, validos };
}

function erroresMundo(
  mundo: unknown,
  ocupantes: unknown,
  limites: LimitesSala,
  generados: ReadonlySet<string>,
): string[] {
  const e: string[] = [];
  if (!esObjeto(mundo)) return ['mundo: debe ser un objeto'];

  const objetos = mundo['objetos'];
  if (!Array.isArray(objetos)) e.push('mundo.objetos: debe ser una lista');
  else {
    if (objetos.length > limites.maxObjetos) {
      e.push(`mundo.objetos: hay ${objetos.length}, el máximo es ${limites.maxObjetos} objetos`);
    }
    const ids = new Set<string>();
    objetos.forEach((o: unknown, i) => {
      const donde = `mundo.objetos[${i}]`;
      if (!esObjeto(o)) return void e.push(`${donde}: debe ser un objeto`);
      if (typeof o['id'] !== 'string' || o['id'] === '')
        e.push(`${donde}.id: no puede estar vacío`);
      else if (ids.has(o['id'])) e.push(`${donde}.id: repetido «${o['id']}»`);
      else ids.add(o['id']);
      const idGenerado = typeof o['tipo'] === 'string' ? idDeTipoGenerado(o['tipo']) : null;
      const resuelve =
        typeof o['tipo'] === 'string' &&
        (idGenerado !== null ? generados.has(idGenerado) : tipoObjeto(o['tipo']) !== undefined);
      if (!resuelve) {
        e.push(`${donde}.tipo: «${String(o['tipo'])}» no está en el catálogo`);
      }
      if (!finito(o['x'])) e.push(`${donde}.x: debe ser un número`);
      if (!finito(o['z'])) e.push(`${donde}.z: debe ser un número`);
      if (![0, 1, 2, 3].includes(o['giro'] as number))
        e.push(`${donde}.giro: debe ser 0, 1, 2 o 3`);
    });
  }

  const ajustes = mundo['ajustesMuebles'];
  if (!esObjeto(ajustes)) e.push('mundo.ajustesMuebles: debe ser un objeto');
  else {
    for (const [id, a] of Object.entries(ajustes)) {
      const ok =
        a === 'quitado' || (esObjeto(a) && finito(a['x']) && finito(a['z']) && finito(a['giro']));
      if (!ok) e.push(`mundo.ajustesMuebles.${id}: debe ser «quitado» o {x, z, giro}`);
    }
  }

  const pantallas = mundo['pantallas'];
  if (!esObjeto(pantallas)) e.push('mundo.pantallas: debe ser un objeto');
  else {
    for (const [id, c] of Object.entries(pantallas)) {
      if (typeof c !== 'string' || !CONTENIDOS.includes(c)) {
        e.push(`mundo.pantallas.${id}: contenido inválido (${CONTENIDOS.join(', ')})`);
      }
    }
  }

  const puestos = mundo['puestos'];
  if (!esObjeto(puestos)) e.push('mundo.puestos: debe ser un objeto');
  else {
    const idsOcupantes = new Set(
      Array.isArray(ocupantes) ? ocupantes.map((o) => (esObjeto(o) ? o['id'] : undefined)) : [],
    );
    for (const [id, lugar] of Object.entries(puestos)) {
      if (!idsOcupantes.has(id)) e.push(`mundo.puestos: «${id}» no es un ocupante de la sala`);
      if (typeof lugar !== 'string' || lugar === '') e.push(`mundo.puestos.${id}: falta el lugar`);
    }
  }

  if (mundo['variante'] !== undefined && typeof mundo['variante'] !== 'string') {
    e.push('mundo.variante: debe ser texto');
  }
  return e;
}

/** Valida una sala desconocida. Nunca lanza. */
export function validarSala(
  entrada: unknown,
  limites: LimitesSala = LIMITES_SALA,
): { ok: boolean; errores: string[] } {
  if (!esObjeto(entrada)) return { ok: false, errores: ['La sala debe ser un objeto'] };
  const errores: string[] = [];
  if (entrada['version'] !== VERSION && entrada['version'] !== VERSION_MAXIMA) {
    errores.push(`version: solo se admite la ${VERSION} o la ${VERSION_MAXIMA}`);
  }
  if (entrada['equipo'] !== undefined && typeof entrada['equipo'] !== 'string') {
    errores.push('equipo: debe ser texto');
  }
  const proyeccion: Record<string, unknown> = { ...entrada, version: 1 };
  delete proyeccion['equipo'];
  delete proyeccion['mundo'];
  delete proyeccion['generados'];
  errores.push(...validarDefinicion(proyeccion).errores);
  const g = erroresGenerados(entrada['generados']);
  errores.push(...g.errores);
  errores.push(...erroresMundo(entrada['mundo'], entrada['ocupantes'], limites, g.validos));
  return { ok: errores.length === 0, errores };
}

/**
 * Escribe la sala. Sin modelos generados en uso sale la versión 2 de siempre; con alguno, la 3 solo con los
 * que algún objeto usa (los demás son basura y no se guardan).
 */
export function serializarSala(s: SalaGuardada): string {
  const { generados, ...resto } = s;
  const usados = generadosEnUso(s.mundo.objetos, generados);
  return JSON.stringify(
    Object.keys(usados).length === 0
      ? { ...resto, version: VERSION }
      : { ...resto, version: VERSION_MAXIMA, generados: usados },
    null,
    2,
  );
}

/**
 * Antes de validar, descarta lo que no se puede resolver para que no rompa el resto: los generados con ficha
 * inválida o sin uso (con sus objetos) y los objetos de un tipo desconocido. Informa cada descarte.
 */
function sanear(crudo: Record<string, unknown>): {
  sala: Record<string, unknown>;
  descartados: string[];
} {
  const descartados: string[] = [];
  const mundo = crudo['mundo'];
  const objetos = esObjeto(mundo) && Array.isArray(mundo['objetos']) ? mundo['objetos'] : null;
  const usados = new Set(
    (objetos ?? []).map((o) =>
      esObjeto(o) && typeof o['tipo'] === 'string' ? idDeTipoGenerado(o['tipo']) : null,
    ),
  );
  const validos: Record<string, Generado> = {};
  const bruto = crudo['generados'];
  if (esObjeto(bruto)) {
    for (const [id, g] of Object.entries(bruto)) {
      if (!usados.has(id)) continue;
      const r = fichaDeGenerado(id, g);
      if (!r.ok) descartados.push(`Modelo generado «${id}» descartado: ${r.motivo}`);
      else if (Object.keys(validos).length >= PARAMETROS_GENERADOS.maxPorSala) {
        descartados.push(
          `Modelo generado «${id}» descartado: el máximo es ${PARAMETROS_GENERADOS.maxPorSala} por sala`,
        );
      } else validos[id] = g as Generado;
    }
  } else if (bruto !== undefined) descartados.push('generados: debe ser un objeto; se ignoró');

  const sala: Record<string, unknown> = { ...crudo };
  if (bruto !== undefined) sala['generados'] = validos;
  if (objetos && esObjeto(mundo)) {
    const quedan = objetos.filter((o) => {
      if (!esObjeto(o) || typeof o['tipo'] !== 'string') return true;
      const id = idDeTipoGenerado(o['tipo']);
      if (id !== null ? Object.hasOwn(validos, id) : tipoObjeto(o['tipo'])) return true;
      descartados.push(`Objeto «${String(o['id'])}» descartado: tipo «${o['tipo']}» desconocido`);
      return false;
    });
    sala['mundo'] = { ...mundo, objetos: quedan };
  }
  return { sala, descartados };
}

/**
 * Lee una sala de texto: acepta v1 (la migra), v2 y v3. Los errores vienen en español. Lo que no se puede
 * resolver (tipos desconocidos, modelos generados inválidos) se descarta y se informa en `descartados`.
 * No toca el registro de tipos generados: quien abre la sala llama a `activarGenerados(sala.generados)`.
 */
export function parsearSala(
  texto: string,
  limites: LimitesSala = LIMITES_SALA,
): { ok: true; sala: SalaGuardada; descartados: string[] } | { ok: false; errores: string[] } {
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return { ok: false, errores: ['El texto no es un JSON válido'] };
  }
  if (!esObjeto(crudo)) return { ok: false, errores: ['La sala debe ser un objeto'] };
  const v = crudo['version'];
  if (typeof v === 'number' && v > VERSION_MAXIMA) {
    return {
      ok: false,
      errores: [
        `Esta sala se guardó con una versión más nueva (${v}) que la que entiende esta aplicación (${VERSION_MAXIMA}). Actualiza para abrirla.`,
      ],
    };
  }
  if (v === 1) {
    const r = validarDefinicion(crudo);
    return r.ok
      ? {
          ok: true,
          sala: migrarDefinicion(crudo as unknown as DefinicionOficina),
          descartados: [],
        }
      : { ok: false, errores: r.errores };
  }
  const { sala, descartados } = sanear(crudo);
  const r = validarSala(sala, limites);
  return r.ok
    ? { ok: true, sala: sala as unknown as SalaGuardada, descartados }
    : { ok: false, errores: r.errores };
}
