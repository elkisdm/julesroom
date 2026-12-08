/** Las entradas de «Mis personajes»: tu avatar de bloques, los generados del servidor y el catálogo fijo. */
import type { VistaPersonaje } from './cliente';
import { personajeDeVista, type PersonajeGuardado } from './elegido';

export interface EntradaBiblioteca {
  clave: string;
  nombre: string;
  /** `null` es el avatar de bloques. */
  personaje: PersonajeGuardado | null;
  /** Imagen para la tarjeta: el boceto aprobado de un personaje generado. */
  miniatura?: string;
  activa: boolean;
  borrable: boolean;
}

export function entradasBiblioteca({
  generados,
  catalogo,
  elegidoId,
}: {
  generados: readonly VistaPersonaje[];
  catalogo: readonly PersonajeGuardado[];
  /** El personaje en uso; `null` es el avatar de bloques. */
  elegidoId: string | null;
}): EntradaBiblioteca[] {
  const entradas: EntradaBiblioteca[] = [
    {
      clave: 'bloques',
      nombre: 'Mi avatar de bloques',
      personaje: null,
      activa: elegidoId === null,
      borrable: false,
    },
  ];
  for (const v of generados) {
    const personaje = personajeDeVista(v);
    if (!personaje) continue;
    entradas.push({
      clave: `generado:${v.id}`,
      nombre: personaje.nombre,
      personaje,
      ...(v.bocetoUrl === undefined ? {} : { miniatura: v.bocetoUrl }),
      activa: elegidoId === v.id,
      borrable: true,
    });
  }
  for (const personaje of catalogo)
    entradas.push({
      clave: `catalogo:${personaje.id}`,
      nombre: personaje.nombre,
      personaje,
      activa: elegidoId === personaje.id,
      borrable: false,
    });
  return entradas;
}

/**
 * ¿La respuesta a `HEAD` es un modelo real? El servidor de desarrollo contesta con la página de arranque
 * (200, `text/html`) a lo que no existe: un 200 solo no basta.
 */
export function esRespuestaDeModelo({ ok, tipo }: { ok: boolean; tipo: string }): boolean {
  return ok && !tipo.toLowerCase().includes('text/html');
}
