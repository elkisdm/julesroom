/**
 * El personaje que la persona eligió para su avatar propio, guardado en el navegador junto a lo demás que
 * recuerda el onboarding. Vive aparte del documento de la sala (formato versionado, ADR-0012) porque «quién
 * eres» no depende de la sala; las salas guardadas antes siguen abriendo con el avatar de bloques.
 */
import type { Almacen } from '@oficina/motor';
import type { VistaPersonaje } from './cliente';
import {
  PERSONAJES,
  personajeDeBusqueda,
  personajeDeCatalogo,
  type DatosPersonaje,
  type PersonajeElegido,
} from '../personajes';

export const CLAVE_ELEGIDO = 'jules-room/personaje-elegido';

export type OrigenPersonaje = 'catalogo' | 'generado';

export interface PersonajeGuardado extends PersonajeElegido {
  origen: OrigenPersonaje;
}

const ID = /^[0-9a-f]{24}$/;
const NOMBRE_POR_DEFECTO = 'Mi personaje';

export function personajeDeCatalogoGuardable(
  id: string,
  catalogo: readonly DatosPersonaje[] = PERSONAJES,
): PersonajeGuardado | undefined {
  const p = personajeDeCatalogo(id, catalogo);
  return p && { origen: 'catalogo', ...p };
}

/** El personaje elegible que sale de uno `listo` del servidor; `null` mientras no lo esté. */
export function personajeDeVista(v: VistaPersonaje): PersonajeGuardado | null {
  if (v.estado !== 'listo' || !v.personaje) return null;
  return {
    origen: 'generado',
    id: v.id,
    nombre: v.nombre ?? NOMBRE_POR_DEFECTO,
    url: v.personaje.url,
    ...(v.personaje.clipsExtra === undefined ? {} : { clipsExtra: v.personaje.clipsExtra }),
    alto: v.personaje.alto,
  };
}

export function guardarElegido(almacen: Almacen, p: PersonajeGuardado | null): void {
  try {
    if (p === null) almacen.removeItem(CLAVE_ELEGIDO);
    else almacen.setItem(CLAVE_ELEGIDO, JSON.stringify(p));
  } catch (e) {
    // Sin cuota el personaje sigue elegido en esta sesión; solo no se recuerda al volver.
    console.error('No se pudo guardar el personaje elegido', e);
  }
}

/** Lo guardado ya validado, o `null` si no hay nada o no vale (en ese caso se limpia). */
export function leerElegido(
  almacen: Almacen,
  catalogo: readonly DatosPersonaje[] = PERSONAJES,
): PersonajeGuardado | null {
  const crudo = almacen.getItem(CLAVE_ELEGIDO);
  if (crudo === null) return null;
  try {
    const v = JSON.parse(crudo) as Record<string, unknown> | null;
    if (v && v['origen'] === 'catalogo' && typeof v['id'] === 'string') {
      const c = personajeDeCatalogoGuardable(v['id'], catalogo);
      if (c) return c;
    } else if (v && v['origen'] === 'generado' && typeof v['id'] === 'string' && ID.test(v['id'])) {
      const base = `/api/tripo/personajes/${v['id']}`;
      const { nombre, url, clipsExtra, alto } = v;
      if (
        typeof nombre === 'string' &&
        url === `${base}/modelo.glb` &&
        (clipsExtra === undefined || clipsExtra === `${base}/extras.glb`) &&
        typeof alto === 'number' &&
        alto > 0.3 &&
        alto < 5
      )
        return {
          origen: 'generado',
          id: v['id'],
          nombre,
          url,
          ...(typeof clipsExtra === 'string' ? { clipsExtra } : {}),
          alto,
        };
    }
  } catch {
    // Cae al borrado de abajo.
  }
  almacen.removeItem(CLAVE_ELEGIDO);
  return null;
}

export type Reconciliacion =
  { tipo: 'conservar' } | { tipo: 'quitar' } | { tipo: 'actualizar'; personaje: PersonajeGuardado };

/**
 * Compara lo guardado con lo que dice el servidor. `vista` es `null` si el servidor ya no conoce al
 * personaje (404: borrado o carpeta limpiada): se vuelve al avatar de bloques.
 */
export function reconciliarElegido(
  guardado: PersonajeGuardado,
  vista: VistaPersonaje | null,
): Reconciliacion {
  if (guardado.origen === 'catalogo') return { tipo: 'conservar' };
  const vigente = vista && personajeDeVista(vista);
  return vigente ? { tipo: 'actualizar', personaje: vigente } : { tipo: 'quitar' };
}

/** El personaje que se dibuja: `?personaje=<id>` gana sobre lo guardado; sin ninguno, el avatar de bloques. */
export function personajeEfectivo(
  busqueda: string,
  guardado: PersonajeGuardado | null,
  catalogo: readonly DatosPersonaje[] = PERSONAJES,
): PersonajeElegido | undefined {
  const deUrl = personajeDeBusqueda(busqueda, catalogo);
  if (deUrl) return deUrl;
  return guardado ? comoPersonajeElegido(guardado) : undefined;
}

/** El personaje tal como lo dibuja la sala (sin el dato de dónde salió). */
export function comoPersonajeElegido(p: PersonajeGuardado): PersonajeElegido {
  return {
    id: p.id,
    nombre: p.nombre,
    url: p.url,
    ...(p.clipsExtra === undefined ? {} : { clipsExtra: p.clipsExtra }),
    alto: p.alto,
  };
}
