import { Quaternion, Vector3 } from 'three';
import type { AnimationClip, Object3D } from 'three';

/** El hueso de la cadera por su nombre (`Hip`, `Hips`, `mixamorigHips`, `Armature|Hips`). */
const CADERA = /(^|[^a-z])hips?$/i;
const EJES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;
const giro = new Quaternion();
const eje = new Vector3();

/** Índice del eje local de `hueso` (en el espacio de su padre, el de sus pistas de posición) que apunta hacia arriba. */
function ejeVertical(hueso: Object3D): number {
  hueso.parent?.updateWorldMatrix(true, false);
  hueso.parent?.matrixWorld.decompose(eje, giro, new Vector3());
  let mejor = 0;
  let altura = -1;
  EJES.forEach((e, i) => {
    const arriba = Math.abs(eje.copy(e).applyQuaternion(giro).y);
    if (arriba > altura) {
      altura = arriba;
      mejor = i;
    }
  });
  return mejor;
}

/**
 * Deja un clip «en el lugar»: algunos clips traen la cadera desplazada del origen (el de correr de los
 * modelos de Tripo va ~0,3 por delante), y al moverse el avatar el cuerpo quedaría adelantado de su sombra y
 * de su punto de apoyo. A la pista de posición de la cadera se le resta, en los dos ejes horizontales, su
 * promedio menos el reposo: el balanceo se conserva y el promedio vuelve a ser el reposo. La altura no
 * cambia (el salto y la sentada la usan). Modifica el clip: pasa una copia si viene de un caché.
 */
export function fijarEnElLugar(clip: AnimationClip, raiz: Object3D): void {
  for (const pista of clip.tracks) {
    const corte = pista.name.lastIndexOf('.');
    if (pista.name.slice(corte + 1) !== 'position') continue;
    const nombre = pista.name.slice(0, corte);
    if (!CADERA.test(nombre)) continue;
    const hueso = raiz.getObjectByName(nombre);
    if (!hueso) continue;
    const vertical = ejeVertical(hueso);
    const valores = pista.values;
    const cuadros = valores.length / 3;
    for (let k = 0; k < 3; k++) {
      if (k === vertical) continue;
      let suma = 0;
      for (let i = 0; i < cuadros; i++) suma += valores[i * 3 + k] as number;
      const desvio = suma / cuadros - hueso.position.getComponent(k);
      for (let i = 0; i < cuadros; i++)
        valores[i * 3 + k] = (valores[i * 3 + k] as number) - desvio;
    }
  }
}
