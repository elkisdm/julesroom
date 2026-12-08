import type { AnimationClip } from 'three';
import type { CacheModelos, ModeloCargado } from './cache';
import { combinarClips } from './clips';

export interface ModeloConClips {
  modelo: ModeloCargado;
  /** Los clips del modelo y, si se pidió y cargó, los del archivo extra. */
  clips: AnimationClip[];
  /** Suelta las referencias tomadas al caché (modelo y archivo extra). */
  soltar: () => void;
}

/**
 * Toma un modelo del caché y le suma los clips de un segundo GLB con el mismo esqueleto (`clipsExtra`: un
 * archivo sin malla, solo animaciones). Ambos pasan por el mismo caché y la misma validación de origen. Si
 * el modelo falla, rechaza; si falla el archivo extra (origen ajeno, 404), el modelo sigue con sus clips.
 */
export async function tomarConClips(
  cache: CacheModelos,
  url: string,
  clipsExtra?: string,
): Promise<ModeloConClips> {
  const modelo = await cache.tomar(url);
  let extra: ModeloCargado | null = null;
  if (clipsExtra) {
    try {
      extra = await cache.tomar(clipsExtra);
    } catch (error) {
      // El modelo es lo esencial: sin los clips extra se degrada (el salto y el asiento usan lo que haya).
      console.warn(`No se pudieron cargar los clips extra: ${clipsExtra}`, error);
    }
  }
  return {
    modelo,
    clips: combinarClips(modelo.animations, extra?.animations ?? []),
    soltar: () => {
      cache.soltar(url);
      if (extra && clipsExtra) cache.soltar(clipsExtra);
    },
  };
}
