import { crearAzar } from './azar';
import type { Azar } from './azar';

/** Azar determinista (mulberry32) para tests reproducibles. */
export const azarSemilla = crearAzar;

/** Azar que devuelve los valores dados en orden y se repite al agotarlos. */
export function azarSecuencia(...valores: number[]): Azar {
  let i = 0;
  return () => valores[i++ % valores.length] ?? 0;
}
