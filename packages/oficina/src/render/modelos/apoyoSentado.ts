import { AnimationMixer, Vector3 } from 'three';
import type { AnimationClip, Bone, Object3D, SkinnedMesh } from 'three';

/** El hueso de la cadera por su nombre (`Hip`, `Hips`, `mixamorigHips`, `Armature|Hips`). */
const CADERA = /(^|[^a-z])hips?$/i;

/** El hueso de la cadera de un modelo, o `null` si no tiene uno con ese nombre. */
export function huesoCadera(raiz: Object3D): Bone | null {
  let cadera: Bone | null = null;
  raiz.traverse((nodo) => {
    if (!cadera && (nodo as Bone).isBone && CADERA.test(nodo.name)) cadera = nodo as Bone;
  });
  return cadera;
}
/** Los huesos que descansan en el asiento: cadera, pelvis y muslos (y sus giros auxiliares). */
const APOYO = /hips?|pelvis|thigh/i;

const punto = new Vector3();

/**
 * Cuánto queda la cadera sobre lo más bajo de su cuerpo de apoyo (glúteos y muslos) en la pose del clip en
 * `tiempo`: la distancia (m, en el mundo) entre el hueso de la cadera y el vértice más bajo de la malla cuyo
 * hueso dominante es la cadera, la pelvis o un muslo. Con ella se apoya al modelo sentado exactamente sobre el
 * asiento, sea cual sea su complexión, en vez de con una constante a ojo. `raiz` es el modelo ya normalizado
 * (en metros, con su malla con esqueleto); puede estar movido y girado en la escena. Los huesos quedan como
 * estaban. `null`: no se pudo medir (sin cadera, sin malla con esqueleto, sin clip o sin vértices de apoyo).
 */
export function medirApoyoSentado(
  raiz: Object3D,
  clip: AnimationClip,
  tiempo: number,
): number | null {
  const mallas: SkinnedMesh[] = [];
  const huesos: Bone[] = [];
  raiz.traverse((nodo) => {
    if ((nodo as SkinnedMesh).isSkinnedMesh) mallas.push(nodo as SkinnedMesh);
    if ((nodo as Bone).isBone) huesos.push(nodo as Bone);
  });
  const cadera = huesoCadera(raiz);
  if (!cadera || !mallas.length || !(clip.duration > 0)) return null;

  const reposo = huesos.map((h) => ({
    posicion: h.position.clone(),
    giro: h.quaternion.clone(),
    escala: h.scale.clone(),
  }));
  const mezclador = new AnimationMixer(raiz);
  mezclador.clipAction(clip).play();
  mezclador.setTime(tiempo);
  raiz.updateMatrixWorld(true);

  let masBajo = Infinity;
  for (const malla of mallas) {
    malla.skeleton.update();
    const posicion = malla.geometry.getAttribute('position');
    const indices = malla.geometry.getAttribute('skinIndex');
    const pesos = malla.geometry.getAttribute('skinWeight');
    if (!indices || !pesos) continue;
    const nombres = malla.skeleton.bones.map((h) => APOYO.test(h.name));
    for (let i = 0; i < posicion.count; i++) {
      // Hueso dominante del vértice (el de mayor peso de sus cuatro).
      let mejor = 0;
      for (let k = 1; k < 4; k++)
        if (pesos.getComponent(i, k) > pesos.getComponent(i, mejor)) mejor = k;
      if (!nombres[indices.getComponent(i, mejor)]) continue;
      punto.fromBufferAttribute(posicion, i);
      malla.applyBoneTransform(i, punto);
      punto.applyMatrix4(malla.matrixWorld);
      masBajo = Math.min(masBajo, punto.y);
    }
  }
  const alturaCadera = cadera.getWorldPosition(punto).y;

  mezclador.stopAllAction();
  mezclador.uncacheRoot(raiz);
  huesos.forEach((h, k) => {
    h.position.copy(reposo[k]!.posicion);
    h.quaternion.copy(reposo[k]!.giro);
    h.scale.copy(reposo[k]!.escala);
  });
  raiz.updateMatrixWorld(true);
  return Number.isFinite(masBajo) ? alturaCadera - masBajo : null;
}

const medidas = new Map<string, number | null>();

/** Como `medirApoyoSentado`, una sola vez por `clave` (el modelo, su alto y su clip). */
export function medirApoyoSentadoEnCache(
  clave: string,
  raiz: Object3D,
  clip: AnimationClip,
  tiempo: number,
): number | null {
  if (!medidas.has(clave)) medidas.set(clave, medirApoyoSentado(raiz, clip, tiempo));
  return medidas.get(clave) ?? null;
}
