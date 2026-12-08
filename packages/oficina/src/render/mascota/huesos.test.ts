import { Bone, Group, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buscarHuesos, posarHuesos, reponerHuesos } from './huesos';

const ALTO = 0.5;

function hueso(nombre: string, x: number, y: number, z: number, padre?: Bone | Group): Bone {
  const b = new Bone();
  b.name = nombre;
  b.position.set(x, y, z);
  padre?.add(b);
  return b;
}

/** Un animal de juguete: columna, cabeza con nariz, cola, dos patas y dos brazos. `nombres` los renombra. */
function animal(nombres: Partial<Record<'cabeza' | 'cola' | 'brazoI' | 'brazoD', string>> = {}) {
  const raiz = new Group();
  const base = hueso('Root', 0, 0.25, 0, raiz);
  const torso = hueso('Spine', 0, 0.05, 0, base);
  const cabeza = hueso(nombres.cabeza ?? 'Head', 0, 0.12, 0.2, torso);
  const nariz = hueso('nose', 0, 0, 0.1, cabeza);
  const cola = hueso(nombres.cola ?? 'Tail_0', 0, 0.02, -0.25, torso);
  hueso('Tail_1', 0, 0, -0.1, cola);
  const brazoI = hueso(nombres.brazoI ?? 'L_Upperarm', 0.15, 0.05, 0.05, torso);
  const manoI = hueso('L_Hand', 0.12, -0.1, 0, brazoI);
  const brazoD = hueso(nombres.brazoD ?? 'R_Upperarm', -0.15, 0.05, 0.05, torso);
  hueso('R_Hand', -0.12, -0.1, 0, brazoD);
  hueso('L_Foot', 0.1, -0.24, 0, base);
  hueso('R_Foot', -0.1, -0.24, 0, base);
  return { raiz, torso, cabeza, nariz, cola, brazoI, brazoD, manoI };
}

const mundo = (b: Bone) => b.getWorldPosition(new Vector3());

describe('buscarHuesos', () => {
  it('encuentra cabeza, cola y brazos por nombre', () => {
    const a = animal();
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    expect(h.cabeza.map((x) => x.hueso)).toEqual([a.cabeza]);
    expect(h.cola.map((x) => x.hueso.name)).toEqual(['Tail_0', 'Tail_1']);
    expect(h.brazos.map((x) => x.hueso)).toEqual([a.brazoI, a.brazoD]);
    expect(h.brazos.map((x) => x.lado)).toEqual([1, -1]);
  });

  it('tolera otros nombres (prefijos, mayúsculas, español) y no toma los huesos de torsión', () => {
    const a = animal({
      cabeza: 'tripoHead_0',
      cola: 'cola',
      brazoI: 'Brazo_izq_Arm',
      brazoD: 'RightWing',
    });
    hueso('NeckTwist01', 0, 0, 0, a.torso);
    hueso('L_UpperarmTwist01', 0, 0, 0, a.brazoI);
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    expect(h.cabeza.map((x) => x.hueso.name)).toEqual(['tripoHead_0']);
    expect(h.cola[0]!.hueso.name).toBe('cola');
    expect(h.brazos.map((x) => x.hueso.name)).toEqual(['Brazo_izq_Arm', 'RightWing']);
  });

  it('sin hueso de cola con nombre, usa una hoja centrada, alta y atrás del cuerpo', () => {
    const a = animal({ cola: 'bone_9' });
    a.cola.children[0]!.name = 'bone_10';
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    expect(h.cola.map((x) => x.hueso.name)).toEqual(['bone_9', 'bone_10']);
  });

  it('un hueso llamado «cabeza» del que cuelgan las patas no es la cabeza (husky de Tripo): usa la hoja delantera', () => {
    const raiz = new Group();
    const base = hueso('tripoRoot', 0, 0.11, 0, raiz);
    const falsa = hueso('tripoHead_0', 0, 0.16, -0.16, base);
    const columna = hueso('tripoSpine_0', 0, 0, 0.1, falsa);
    const hombros = hueso('bone_3', 0, 0, 0.12, columna);
    const morro = hueso('bone_4', 0, 0, 0.05, hombros);
    const brazo = hueso('bone_5', 0.07, -0.05, 0.05, hombros);
    hueso('tripo1_Right_Limb_0', 0.02, -0.08, 0, brazo);
    const rabo = hueso('bone_11', 0, 0.1, -0.1, base);
    hueso('bone_12', 0, 0, -0.1, rabo);
    raiz.updateMatrixWorld(true);
    const h = buscarHuesos(raiz, 0.55);
    expect(h.cabeza.map((x) => x.hueso)).toEqual([morro]);
    expect(h.cola.map((x) => x.hueso.name)).toEqual(['bone_11', 'bone_12']);
  });

  it('un modelo sin cabeza, cola ni brazos no da nada y posar no rompe', () => {
    const raiz = new Group();
    const r = hueso('bone_0', 0, 0.2, 0, raiz);
    hueso('bone_1', 0.2, -0.2, 0, r);
    hueso('bone_2', -0.2, -0.2, 0, r);
    raiz.updateMatrixWorld(true);
    const h = buscarHuesos(raiz, ALTO);
    expect(h.cabeza).toEqual([]);
    expect(h.cola).toEqual([]);
    expect(h.brazos).toEqual([]);
    expect(() =>
      posarHuesos(raiz, h, { cabezaYaw: 1, cabezaCabeceo: 1, cola: 1, aleteo: 1 }),
    ).not.toThrow();
  });
});

describe('posarHuesos', () => {
  const pose = (cambios: Partial<Parameters<typeof posarHuesos>[2]> = {}) => ({
    cabezaYaw: 0,
    cabezaCabeceo: 0,
    cola: 0,
    aleteo: 0,
    ...cambios,
  });

  it('gira la cabeza sobre el eje vertical del modelo, aunque el torso esté inclinado y el grupo girado', () => {
    const a = animal();
    const fuera = new Group();
    fuera.add(a.raiz);
    fuera.rotation.y = 1;
    a.torso.rotation.x = 0.6;
    fuera.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    const antes = mundo(a.nariz).sub(mundo(a.cabeza));
    posarHuesos(a.raiz, h, pose({ cabezaYaw: 0.5 }));
    fuera.updateMatrixWorld(true);
    const despues = mundo(a.nariz).sub(mundo(a.cabeza));
    const esperado = antes.clone().applyAxisAngle(new Vector3(0, 1, 0), 0.5);
    expect(despues.distanceTo(esperado)).toBeLessThan(1e-6);
  });

  it('baja la cabeza (cabeceo positivo) y mueve la cola de lado', () => {
    const a = animal();
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    const yNariz = mundo(a.nariz).y;
    posarHuesos(a.raiz, h, pose({ cabezaCabeceo: 0.7 }));
    a.raiz.updateMatrixWorld(true);
    expect(mundo(a.nariz).y).toBeLessThan(yNariz - 0.03);
    reponerHuesos(h);
    const colaFin = a.cola.children[0] as Bone;
    a.raiz.updateMatrixWorld(true);
    const x0 = mundo(colaFin).x;
    posarHuesos(a.raiz, h, pose({ cola: 0.5 }));
    a.raiz.updateMatrixWorld(true);
    expect(Math.abs(mundo(colaFin).x - x0)).toBeGreaterThan(0.02);
  });

  it('el aleteo levanta los dos brazos, cada uno hacia su lado', () => {
    const a = animal();
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    const y0 = mundo(a.manoI).y;
    const x0 = mundo(a.manoI).x;
    posarHuesos(a.raiz, h, pose({ aleteo: 0.8 }));
    a.raiz.updateMatrixWorld(true);
    const manoD = a.brazoD.children[0] as Bone;
    expect(mundo(a.manoI).x).toBeGreaterThan(x0);
    expect(mundo(a.manoI).y).toBeGreaterThan(y0 - 0.001);
    expect(mundo(manoD).x).toBeLessThan(-0.15 - 0.12 + 0.05);
  });

  it('reponer deja los huesos exactamente como estaban: no se acumula de cuadro en cuadro', () => {
    const a = animal();
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    const reposo = a.cabeza.quaternion.clone();
    for (let i = 0; i < 5; i++) {
      reponerHuesos(h);
      posarHuesos(a.raiz, h, pose({ cabezaYaw: 0.4, cola: 0.3, aleteo: 0.5 }));
    }
    expect(a.cabeza.quaternion.angleTo(reposo)).toBeCloseTo(0.4, 5);
    reponerHuesos(h);
    expect(a.cabeza.quaternion.equals(reposo)).toBe(true);
    expect(a.brazoI.quaternion.equals(new Quaternion())).toBe(true);
  });

  it('sin movimiento no toca nada', () => {
    const a = animal();
    a.raiz.updateMatrixWorld(true);
    const h = buscarHuesos(a.raiz, ALTO);
    const antes = a.cabeza.quaternion.clone();
    posarHuesos(a.raiz, h, pose());
    expect(a.cabeza.quaternion.angleTo(antes)).toBeLessThan(1e-9);
  });
});
