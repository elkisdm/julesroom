import { describe, expect, it } from 'vitest';
import {
  AnimationClip,
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  Skeleton,
  SkinnedMesh,
  VectorKeyframeTrack,
} from 'three';
import { medirApoyoSentado, medirApoyoSentadoEnCache } from './apoyoSentado';

/**
 * Un modelo mínimo: cadera (`Hip`) a 0,6, un muslo y un pie colgados de ella, y una malla con vértices
 * atados a cada hueso. Un clip baja la cadera a 0,35 en 1 s (la pose sentada) y mete el pie 0,2 más abajo.
 */
function modelo() {
  const raiz = new Group();
  const cadera = new Bone();
  cadera.name = 'Hip';
  cadera.position.set(0, 0.6, 0);
  const muslo = new Bone();
  muslo.name = 'L_Thigh';
  muslo.position.set(0.1, 0, 0);
  const pie = new Bone();
  pie.name = 'L_Foot';
  pie.position.set(0, -0.5, 0);
  cadera.add(muslo);
  muslo.add(pie);
  raiz.add(cadera);

  // Vértices (en reposo): cadera a 0,6 y glúteo 0,08 más abajo; muslo a 0,45; pie a 0,02.
  const puntos: [number, number, number, number][] = [
    [0, 0.62, 0, 0], // hueso 0 (Hip)
    [0, 0.52, 0, 0], // Hip: el punto más bajo de la cadera
    [0.1, 0.47, 0, 1], // L_Thigh: el muslo queda 0,13 bajo la cadera
    [0.1, 0.02, 0, 2], // L_Foot: no cuenta como apoyo
  ];
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(puntos.flatMap(([x, y, z]) => [x, y, z])), 3),
  );
  g.setAttribute(
    'skinIndex',
    new BufferAttribute(new Uint16Array(puntos.flatMap(([, , , h]) => [h, 0, 0, 0])), 4),
  );
  g.setAttribute(
    'skinWeight',
    new BufferAttribute(new Float32Array(puntos.flatMap(() => [1, 0, 0, 0])), 4),
  );
  const malla = new SkinnedMesh(g);
  raiz.add(malla);
  raiz.updateMatrixWorld(true);
  malla.bind(new Skeleton([cadera, muslo, pie]));

  const clip = new AnimationClip('sit', 1, [
    new VectorKeyframeTrack('Hip.position', [0, 1], [0, 0.6, 0, 0, 0.35, 0]),
    new VectorKeyframeTrack('L_Foot.position', [0, 1], [0, -0.5, 0, 0, -0.7, 0]),
  ]);
  return { raiz, cadera, clip };
}

describe('medirApoyoSentado', () => {
  it('mide cuánto queda la cadera sobre lo más bajo de la pelvis y los muslos, no de los pies', () => {
    const { raiz, clip } = modelo();
    // El muslo es lo más bajo del apoyo (0,13 bajo la cadera); el pie, mucho más abajo, no cuenta.
    expect(medirApoyoSentado(raiz, clip, 1)).toBeCloseTo(0.13, 3);
  });

  it('no depende de dónde esté el modelo en la escena', () => {
    const { raiz, clip } = modelo();
    raiz.position.set(5, 3, -2);
    raiz.rotation.y = 1.2;
    expect(medirApoyoSentado(raiz, clip, 1)).toBeCloseTo(0.13, 3);
  });

  it('deja los huesos como estaban y no toca la pose del clip en otro instante', () => {
    const { raiz, cadera, clip } = modelo();
    medirApoyoSentado(raiz, clip, 1);
    expect(cadera.position.y).toBeCloseTo(0.6);
  });

  it('sin malla con esqueleto, sin cadera o sin clip no hay medida', () => {
    const vacio = new Group();
    const { clip } = modelo();
    expect(medirApoyoSentado(vacio, clip, 0)).toBeNull();
    const sinCadera = modelo();
    sinCadera.cadera.name = 'otro';
    expect(medirApoyoSentado(sinCadera.raiz, sinCadera.clip, 1)).toBeNull();
    const m = modelo();
    expect(medirApoyoSentado(m.raiz, new AnimationClip('vacio', 0, []), 0)).toBeNull();
  });
});

describe('medirApoyoSentadoEnCache', () => {
  it('mide una sola vez por clave', () => {
    const { raiz, clip } = modelo();
    const a = medirApoyoSentadoEnCache('clave-1', raiz, clip, 1);
    // Con otra pose, la misma clave devuelve lo guardado.
    const b = medirApoyoSentadoEnCache('clave-1', new Group(), clip, 0);
    expect(b).toBe(a);
  });
});
