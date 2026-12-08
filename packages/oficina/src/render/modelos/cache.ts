import { type AnimationClip, type Material, Mesh, type Object3D, type Texture } from 'three';
import { urlPermitida } from './origen';

export interface ModeloCargado {
  scene: Object3D;
  animations: AnimationClip[];
}

export interface CacheModelos {
  /** Comparte una sola carga por URL y suma una referencia. Rechaza si la URL no es del propio servidor. */
  tomar(url: string): Promise<ModeloCargado>;
  /** Resta una referencia; al llegar a cero libera geometrías, materiales y texturas. */
  soltar(url: string): void;
}

interface Entrada {
  promesa: Promise<ModeloCargado>;
  referencias: number;
}

function liberar(escena: Object3D): void {
  escena.traverse((nodo) => {
    if (!(nodo instanceof Mesh)) return;
    nodo.geometry.dispose();
    const materiales: Material[] = Array.isArray(nodo.material) ? nodo.material : [nodo.material];
    for (const m of materiales) {
      for (const valor of Object.values(m))
        if ((valor as Texture | null)?.isTexture) (valor as Texture).dispose();
      m.dispose();
    }
  });
}

export function crearCacheModelos(
  cargar: (url: string) => Promise<ModeloCargado>,
  origen: string = globalThis.location?.origin ?? '',
): CacheModelos {
  const entradas = new Map<string, Entrada>();
  return {
    tomar(url) {
      if (!urlPermitida(url, origen)) {
        return Promise.reject(new Error(`Modelo desde un origen no permitido: ${url}`));
      }
      let entrada = entradas.get(url);
      if (!entrada) {
        const nueva: Entrada = { promesa: cargar(url), referencias: 0 };
        // Una carga fallida no queda en caché: el siguiente `tomar` reintenta.
        nueva.promesa.catch(() => {
          if (entradas.get(url) === nueva) entradas.delete(url);
        });
        entradas.set(url, nueva);
        entrada = nueva;
      }
      entrada.referencias += 1;
      return entrada.promesa;
    },
    soltar(url) {
      const entrada = entradas.get(url);
      if (!entrada) return;
      entrada.referencias -= 1;
      if (entrada.referencias > 0) return;
      entradas.delete(url);
      // Si la carga había fallado no hay nada que liberar: el rechazo ya lo recibió quien la pidió.
      entrada.promesa.then(
        (m) => liberar(m.scene),
        () => undefined,
      );
    },
  };
}
