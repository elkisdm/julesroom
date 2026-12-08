import { RUTA_MODELOS } from './mascotas';

export interface DatosPersonaje {
  id: string;
  /** Nombre visible. */
  nombre: string;
  /** GLB con la malla y el esqueleto (clips de reposo, caminar y correr). */
  archivo: string;
  /** GLB con el mismo esqueleto y sin malla: los clips de salto, caída y sentarse. */
  clipsExtra: string;
  /**
   * Altura (m): la del personaje de bloques del avatar propio (`Persona.tsx`: la cabeza a 0,62 + 0,83 m con
   * 0,42 de alto y el casquete de pelo hasta 0,18 + 0,065 sobre su centro ≈ 1,70 m), para que calce con los
   * asientos, las puertas y la cámara igual que él.
   */
  alto: number;
}

/**
 * Personajes fijos con un GLB propio en `public/modelos-generados/` (ver su README), elegibles con
 * `?personaje=<id>`. Va vacío: los personajes de cada persona nacen de su imagen («Desde imagen»); para fijar
 * uno, agrega aquí su ficha y deja el par de GLB (malla y clips extra) en esa carpeta.
 */
export const PERSONAJES: readonly DatosPersonaje[] = [];

export interface PersonajeElegido {
  id: string;
  nombre: string;
  url: string;
  /** Un personaje generado puede no traer el archivo de clips extra. */
  clipsExtra?: string;
  alto: number;
}

/** Un personaje del catálogo fijo con sus rutas ya resueltas, o `undefined` si el id no es de ninguno. */
export function personajeDeCatalogo(
  id: string | null,
  catalogo: readonly DatosPersonaje[] = PERSONAJES,
): PersonajeElegido | undefined {
  const datos = catalogo.find((p) => p.id === id);
  return (
    datos && {
      id: datos.id,
      nombre: datos.nombre,
      url: RUTA_MODELOS + datos.archivo,
      clipsExtra: RUTA_MODELOS + datos.clipsExtra,
      alto: datos.alto,
    }
  );
}

/** El personaje de `?personaje=<id>` (un modelo GLB como cuerpo del avatar propio); sin parámetro o con un id desconocido, ninguno. */
export function personajeDeBusqueda(
  busqueda: string,
  catalogo: readonly DatosPersonaje[] = PERSONAJES,
): PersonajeElegido | undefined {
  return personajeDeCatalogo(new URLSearchParams(busqueda).get('personaje'), catalogo);
}

/** Si el visitante es el mismo modelo que el personaje propio, se omite: no se duplica a la misma persona. */
export function sinVisitanteDuplicado<V extends { url: string }>(
  visitante: V | undefined,
  personaje: PersonajeElegido | undefined,
): V | undefined {
  return visitante && visitante.url !== personaje?.url ? visitante : undefined;
}
