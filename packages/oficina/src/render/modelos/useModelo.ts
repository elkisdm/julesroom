import { useEffect, useState } from 'react';
import { type AnimationClip, type Group, Mesh, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { crearCacheModelos } from './cache';
import { acordarMateriales } from './materiales';
import { tomarConClips } from './conClips';
import { medirEnCache } from './medir';
import { type MedidaModelo, normalizar, type OpcionesNormalizar } from './normalizar';

export type EstadoModelo =
  | { estado: 'cargando' }
  | { estado: 'error' }
  | { estado: 'listo'; raiz: Group; medida: MedidaModelo; clips: AnimationClip[] };

const cargador = new GLTFLoader();
const cache = crearCacheModelos((url) => cargador.loadAsync(url));

/** Medidas (m) de un modelo con su lado mayor igual a `ladoMaximo`, por el caché compartido. */
export const medirModelo = (url: string, ladoMaximo: number): Promise<MedidaModelo> =>
  medirEnCache(cache, url, ladoMaximo);

/**
 * Carga un GLB del propio servidor y entrega una instancia propia (clonada con su esqueleto), normalizada y
 * con materiales acordes. La carga se comparte por URL; al desmontar se suelta la referencia. `clipsExtra` es
 * un segundo GLB con el mismo esqueleto y solo animaciones (sin malla): sus clips se suman a los del modelo.
 */
export function useModelo(
  url: string | null,
  opciones: OpcionesNormalizar & { clipsExtra?: string } = {},
): EstadoModelo {
  const [resultado, setResultado] = useState<EstadoModelo>({ estado: 'cargando' });
  const { alto, ladoMaximo, giroBase, clipsExtra } = opciones;

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    let instancia: Group | null = null;
    let soltar: (() => void) | null = null;
    setResultado({ estado: 'cargando' });
    tomarConClips(cache, url, clipsExtra).then(
      ({ modelo, clips, soltar: liberar }) => {
        // Se desmontó mientras cargaba: nadie usará la referencia que se tomó.
        if (!vivo) {
          liberar();
          return;
        }
        soltar = liberar;
        try {
          const { raiz, medida } = normalizar(clone(modelo.scene), { alto, ladoMaximo, giroBase });
          acordarMateriales(raiz);
          instancia = raiz;
          setResultado({ estado: 'listo', raiz, medida, clips });
        } catch (error) {
          console.error(`Modelo inválido: ${url}`, error);
          setResultado({ estado: 'error' });
        }
      },
      (error) => {
        if (!vivo) return;
        console.error(`No se pudo cargar el modelo: ${url}`, error);
        setResultado({ estado: 'error' });
      },
    );
    return () => {
      vivo = false;
      // Los materiales acordados son propios de la instancia; geometrías y texturas son del caché.
      instancia?.traverse((nodo) => {
        if (!(nodo instanceof Mesh)) return;
        const ms: Material[] = Array.isArray(nodo.material) ? nodo.material : [nodo.material];
        for (const m of ms) m.dispose();
      });
      soltar?.();
    };
  }, [url, alto, ladoMaximo, giroBase, clipsExtra]);

  return resultado;
}
