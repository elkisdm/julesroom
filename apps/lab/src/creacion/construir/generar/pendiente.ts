/**
 * La generación en curso se guarda en `localStorage`, el mismo almacén que la sala: el trabajo vive en
 * el disco del servidor local y sobrevive a recargar o cerrar la pestaña, así que su id también debe hacerlo
 * (`sessionStorage` lo perdería al cerrar la pestaña). Al volver se retoma con `GET /api/tripo/objetos/:id`.
 */
import type { Almacen } from '@oficina/motor';
import { TAMANOS, type TamanoId } from './medidas';

export const CLAVE_PENDIENTE = 'jules-room/generacion-pendiente';

export interface Pendiente {
  id: string;
  texto: string;
  tamano: TamanoId;
}

const ID_OBJETO = /^[0-9a-f]{24}$/;

export function guardarPendiente(almacen: Almacen, p: Pendiente): void {
  try {
    almacen.setItem(CLAVE_PENDIENTE, JSON.stringify(p));
  } catch (e) {
    // Sin cuota la generación sigue; solo se pierde la posibilidad de retomarla tras recargar.
    console.error('No se pudo guardar la generación pendiente', e);
  }
}

export function borrarPendiente(almacen: Almacen): void {
  almacen.removeItem(CLAVE_PENDIENTE);
}

/** Lo guardado, o `null` si no hay nada o está corrupto (en ese caso se limpia). */
export function leerPendiente(almacen: Almacen): Pendiente | null {
  const crudo = almacen.getItem(CLAVE_PENDIENTE);
  if (crudo === null) return null;
  try {
    const v = JSON.parse(crudo) as Partial<Pendiente> | null;
    if (
      v &&
      typeof v.id === 'string' &&
      ID_OBJETO.test(v.id) &&
      typeof v.texto === 'string' &&
      v.texto.trim() !== '' &&
      TAMANOS.some((t) => t.id === v.tamano)
    )
      return { id: v.id, texto: v.texto, tamano: v.tamano as TamanoId };
  } catch {
    // Cae al borrado de abajo.
  }
  borrarPendiente(almacen);
  return null;
}
