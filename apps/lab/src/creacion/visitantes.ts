import { RUTA_MODELOS } from './mascotas';

export interface DatosVisitante {
  id: string;
  nombre: string;
  archivo: string;
  /** Altura inicial (m): la del avatar propio. */
  alto: number;
}

/**
 * Visitantes fijos con un GLB propio en `public/modelos-generados/`, elegibles con `?visitante=<id>`. Va vacío:
 * para sumar uno, agrega aquí su ficha y deja su GLB (con clips de reposo y de saludo) en esa carpeta.
 */
export const VISITANTES: readonly DatosVisitante[] = [];

/** El visitante de `?visitante=<id>`; sin parámetro o con un id desconocido, ninguno. */
export function visitanteDeBusqueda(
  busqueda: string,
  catalogo: readonly DatosVisitante[] = VISITANTES,
): { id: string; nombre: string; url: string; alto: number } | undefined {
  const id = new URLSearchParams(busqueda).get('visitante');
  const datos = catalogo.find((v) => v.id === id);
  return (
    datos && {
      id: datos.id,
      nombre: datos.nombre,
      url: RUTA_MODELOS + datos.archivo,
      alto: datos.alto,
    }
  );
}

/**
 * Distancias (m) a la entrada que se prueban, de cerca a lejos. Jules espera junto a la entrada y se queda con
 * la tecla E si el avatar está a menos de 2,8 m de él: el visitante empieza a 5 m para que se pueda llegar
 * a su alcance de E (2,2 m) por el lado contrario sin estar al alcance de Jules.
 */
const DISTANCIAS = [5, 6, 7];
/** Cantidad de direcciones que se prueban a cada distancia. */
const DIRECCIONES = 8;

/**
 * Dónde para al visitante: el primer punto libre cercano a la entrada (`esLibre`), mirando hacia ella para que
 * te reciba al llegar. `undefined` si no hay ninguno: la sala sigue sin visitante.
 */
export function puestoDelVisitante(
  entrada: { x: number; z: number },
  esLibre: (x: number, z: number) => boolean,
): { x: number; z: number; rumbo: number } | undefined {
  for (const d of DISTANCIAS) {
    for (let i = 0; i < DIRECCIONES; i++) {
      const a = (i / DIRECCIONES) * Math.PI * 2;
      const x = entrada.x + Math.sin(a) * d;
      const z = entrada.z + Math.cos(a) * d;
      if (esLibre(x, z)) return { x, z, rumbo: Math.atan2(entrada.x - x, entrada.z - z) };
    }
  }
  return undefined;
}
