import { Box3, Group, type Object3D, Vector3 } from 'three';

export interface OpcionesNormalizar {
  /** Altura final en metros. */
  alto?: number;
  /** Lado mayor final en metros. Si también hay `alto`, manda el más restrictivo. */
  ladoMaximo?: number;
  /** Giro en Y (radianes) que lleva el frente del modelo al +Z del mundo. */
  giroBase?: number;
}

export interface MedidaModelo {
  ancho: number;
  alto: number;
  fondo: number;
}

/**
 * Los modelos de Tripo llegan mirando a +X. En el mundo el frente es +Z (rumbo = atan2(dx, dz), ver
 * `asistente/locomocion.ts`), así que el giro por defecto es −π/2: rotar −π/2 en Y lleva +X a +Z.
 */
export const GIRO_BASE_TRIPO = -Math.PI / 2;

/**
 * Deja un modelo recién cargado en medidas del mundo: giro, escala uniforme, base en y=0 y centro en x=0, z=0.
 * La normalización vive en un grupo interior; el grupo devuelto queda en escala 1 y posición 0 para que
 * quien lo use pueda animarlos sin perderla.
 */
export function normalizar(
  objeto: Object3D,
  { alto, ladoMaximo, giroBase = GIRO_BASE_TRIPO }: OpcionesNormalizar = {},
): { raiz: Group; medida: MedidaModelo } {
  const girado = new Group();
  girado.rotation.y = giroBase;
  girado.add(objeto);
  girado.updateMatrixWorld(true);

  const caja = new Box3().setFromObject(girado);
  const tam = caja.getSize(new Vector3());
  const centro = caja.getCenter(new Vector3());
  if (tam.y <= 0 || !Number.isFinite(tam.y))
    throw new Error('Modelo sin volumen: no se puede normalizar');

  let escala = 1;
  if (alto !== undefined) escala = alto / tam.y;
  if (ladoMaximo !== undefined) {
    escala = Math.min(
      escala === 1 && alto === undefined ? Infinity : escala,
      ladoMaximo / Math.max(tam.x, tam.y, tam.z),
    );
  }

  const interior = new Group();
  interior.scale.setScalar(escala);
  interior.position.set(-centro.x * escala, -caja.min.y * escala, -centro.z * escala);
  interior.add(girado);

  const raiz = new Group();
  raiz.add(interior);
  return {
    raiz,
    medida: { ancho: tam.x * escala, alto: tam.y * escala, fondo: tam.z * escala },
  };
}
