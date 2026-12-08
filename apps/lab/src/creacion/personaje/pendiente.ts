/**
 * El personaje en proceso se guarda en `localStorage`, el mismo almacén que la sala: el trabajo vive en el
 * disco del servidor local y sobrevive a recargar o cerrar la pestaña, así que su id también debe hacerlo.
 * Al volver se retoma con `GET /api/tripo/personajes/:id` (mismo patrón que `construir/generar/pendiente`).
 */
import type { Almacen } from '@oficina/motor';

export const CLAVE_PENDIENTE = 'jules-room/personaje-pendiente';
const ID = /^[0-9a-f]{24}$/;

export function guardarPendiente(almacen: Almacen, id: string): void {
  try {
    almacen.setItem(CLAVE_PENDIENTE, JSON.stringify({ id }));
  } catch (e) {
    // Sin cuota el proceso sigue; solo se pierde la posibilidad de retomarlo tras recargar.
    console.error('No se pudo guardar el personaje pendiente', e);
  }
}

export function borrarPendiente(almacen: Almacen): void {
  almacen.removeItem(CLAVE_PENDIENTE);
}

/** El id guardado, o `null` si no hay nada o está corrupto (en ese caso se limpia). */
export function leerPendiente(almacen: Almacen): string | null {
  const crudo = almacen.getItem(CLAVE_PENDIENTE);
  if (crudo === null) return null;
  try {
    const v = JSON.parse(crudo) as { id?: unknown } | null;
    if (v && typeof v.id === 'string' && ID.test(v.id)) return v.id;
  } catch {
    // Cae al borrado de abajo.
  }
  borrarPendiente(almacen);
  return null;
}
