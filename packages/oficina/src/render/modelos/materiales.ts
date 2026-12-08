import {
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SRGBColorSpace,
  type Texture,
} from 'three';

const RUGOSIDAD_MINIMA = 0.8;

function acordar(anterior: Material): MeshStandardMaterial {
  const origen = anterior as Material & {
    map?: Texture | null;
    color?: MeshStandardMaterial['color'];
    roughness?: number;
  };
  const nuevo = new MeshStandardMaterial({
    name: anterior.name,
    roughness: Math.max(origen.roughness ?? 1, RUGOSIDAD_MINIMA),
    metalness: 0,
    transparent: anterior.transparent,
    opacity: anterior.opacity,
    side: anterior.side,
  });
  if (origen.color) nuevo.color.copy(origen.color);
  if (origen.map) {
    origen.map.colorSpace = SRGBColorSpace;
    nuevo.map = origen.map;
  }
  return nuevo;
}

/**
 * Deja cada malla con un material coherente con el mundo de bloques: estándar, mate, sin metal ni emisión,
 * conservando mapa de color y color. Sirve para `SkinnedMesh` (solo cambia el material, no el esqueleto).
 * El material reemplazado se libera; su mapa no, porque pasa al nuevo.
 */
export function acordarMateriales(raiz: Object3D): void {
  raiz.traverse((nodo) => {
    if (!(nodo instanceof Mesh)) return;
    const anteriores = Array.isArray(nodo.material) ? nodo.material : [nodo.material];
    const nuevos = anteriores.map(acordar);
    nodo.material = Array.isArray(nodo.material) ? nuevos : nuevos[0];
    for (const m of anteriores) m.dispose();
    nodo.castShadow = true;
    nodo.receiveShadow = true;
  });
}
