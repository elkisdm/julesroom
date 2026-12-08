import { AnimationClip, Bone, Euler, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { fijarEnElLugar } from './enElLugar';

/**
 * Esqueleto como el de los GLB de Tripo: la raíz está girada (ejes Z arriba), así que la altura de la
 * cadera es su eje local Z y el suelo son X e Y.
 */
function esqueleto(): { raiz: Bone; cadera: Bone } {
  const raiz = new Bone();
  raiz.name = 'Root';
  raiz.quaternion.setFromEuler(new Euler(-Math.PI / 2, 0, 0)); // local +Z → mundo +Y
  const cadera = new Bone();
  cadera.name = 'Hip';
  cadera.position.set(0, 0, 0.3);
  raiz.add(cadera);
  raiz.updateMatrixWorld(true);
  return { raiz, cadera };
}

/** Las pistas son Float32: se compara a 6 decimales. */
const r = (valores: ArrayLike<number | undefined>) =>
  Array.from(valores, (n) => Math.round((n as number) * 1e6) / 1e6);

const clipCadera = (valores: number[], tiempos = [0, 1]) =>
  new AnimationClip('c', 1, [new VectorKeyframeTrack('Hip.position', tiempos, valores)]);

describe('fijarEnElLugar', () => {
  it('quita el desplazamiento horizontal fijo de la cadera y deja la altura como estaba', () => {
    const { raiz } = esqueleto();
    // La cadera va 0,29 por delante del origen (eje Y local) y a 0,07 de lado, siempre.
    const clip = clipCadera([0.07, -0.29, 0.31, 0.07, -0.29, 0.27]);
    fijarEnElLugar(clip, raiz);
    const v = clip.tracks[0]!.values;
    expect(r([v[0], v[1], v[3], v[4]])).toEqual([0, 0, 0, 0]);
    expect(r([v[2], v[5]])).toEqual([0.31, 0.27]);
  });

  it('conserva el balanceo: solo resta el promedio, no aplana el movimiento', () => {
    const { raiz } = esqueleto();
    const clip = clipCadera([0.1, 0, 0.3, 0.3, 0, 0.3], [0, 1]);
    fijarEnElLugar(clip, raiz);
    const v = clip.tracks[0]!.values;
    expect(v[0]).toBeCloseTo(-0.1);
    expect(v[3]).toBeCloseTo(0.1);
    expect((v[0]! + v[3]!) / 2).toBeCloseTo(0);
  });

  it('un clip ya centrado no cambia', () => {
    const { raiz } = esqueleto();
    const original = [0, 0, 0.3, 0, 0, 0.3];
    const clip = clipCadera(original);
    fijarEnElLugar(clip, raiz);
    expect(r(clip.tracks[0]!.values)).toEqual(original);
  });

  it('con la raíz sin girar, la altura es Y y se centran X y Z', () => {
    const raiz = new Bone();
    const cadera = new Bone();
    cadera.name = 'Hip';
    cadera.position.set(0, 0.3, 0);
    raiz.add(cadera);
    raiz.updateMatrixWorld(true);
    const clip = clipCadera([0.2, 0.3, 0.1, 0.2, 0.35, 0.1]);
    fijarEnElLugar(clip, raiz);
    const v = clip.tracks[0]!.values;
    expect(r([v[0], v[2], v[3], v[5]])).toEqual([0, 0, 0, 0]);
    expect(r([v[1], v[4]])).toEqual([0.3, 0.35]);
  });

  it('no toca pistas de rotación ni de otros huesos', () => {
    const { raiz } = esqueleto();
    const clip = new AnimationClip('c', 1, [
      new QuaternionKeyframeTrack('Hip.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.3, 0, 0.95]),
      new VectorKeyframeTrack('L_Foot.position', [0, 1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]),
    ]);
    const antes = clip.tracks.map((t) => Array.from(t.values));
    fijarEnElLugar(clip, raiz);
    expect(clip.tracks.map((t) => Array.from(t.values))).toEqual(antes);
  });

  it('sin hueso de cadera en el esqueleto no hace nada', () => {
    const raiz = new Bone();
    const clip = clipCadera([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    fijarEnElLugar(clip, raiz);
    expect(r(clip.tracks[0]!.values)).toEqual([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  });
});
