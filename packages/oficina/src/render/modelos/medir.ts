import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CacheModelos } from './cache';
import { type MedidaModelo, normalizar } from './normalizar';

/**
 * Medidas en metros que tendría un modelo con su lado mayor igual a `ladoMaximo`, sin dibujarlo.
 * Usa el caché de modelos y suelta su referencia al terminar.
 */
export async function medirEnCache(
  cache: CacheModelos,
  url: string,
  ladoMaximo: number,
): Promise<MedidaModelo> {
  const modelo = await cache.tomar(url);
  try {
    return normalizar(clone(modelo.scene), { ladoMaximo }).medida;
  } finally {
    cache.soltar(url);
  }
}
