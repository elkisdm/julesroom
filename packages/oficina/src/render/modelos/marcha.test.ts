import { describe, expect, it } from 'vitest';
import { Bone, Group, Vector3 } from 'three';
import {
  crearMarcha,
  avanzarMarcha,
  necesitaMarchaProcedural,
  PARAMETROS_MARCHA as P,
  posarMarcha,
} from './marcha';

/** Cuerpo con dos patas de tres huesos (muslo, pierna, pie) de 0,25 m cada tramo, colgando de una cadera a 0,5 m. */
function perro(): { raiz: Group; pies: Bone[] } {
  const raiz = new Group();
  const cadera = new Bone();
  cadera.position.set(0, 0.5, 0);
  raiz.add(cadera);
  const pies: Bone[] = [];
  for (const x of [-0.1, 0.1]) {
    const muslo = new Bone();
    muslo.position.set(x, 0, 0);
    const pierna = new Bone();
    pierna.position.set(0, -0.25, 0);
    const pie = new Bone();
    pie.position.set(0, -0.25, 0);
    muslo.add(pierna);
    pierna.add(pie);
    cadera.add(muslo);
    pies.push(pie);
  }
  return { raiz, pies };
}

const mundo = (hueso: Bone) => hueso.getWorldPosition(new Vector3());

/** Recorre un ciclo y devuelve (z, y) del pie en cada fase. */
function trayectoria(raiz: Group, pie: Bone, marcha: NonNullable<ReturnType<typeof crearMarcha>>) {
  const n = 100;
  const puntos: { z: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    posarMarcha(marcha, i / n, 1);
    raiz.updateMatrixWorld(true);
    const p = mundo(pie);
    puntos.push({ z: p.z, y: p.y });
  }
  return puntos;
}

describe('crearMarcha', () => {
  it('encuentra una cadena de huesos por pata, de arriba abajo, sin repetir', () => {
    const { raiz } = perro();
    const marcha = crearMarcha(raiz, 0.5)!;
    expect(marcha.patas).toHaveLength(2);
    for (const pata of marcha.patas) expect(pata.huesos).toHaveLength(3);
    const todos = marcha.patas.flatMap((p) => p.huesos);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('las patas de lados opuestos van en contrafase', () => {
    const { raiz } = perro();
    const [a, b] = crearMarcha(raiz, 0.5)!.patas;
    expect(Math.abs(a!.fase - b!.fase)).toBeCloseTo(0.5);
  });

  it('un modelo sin patas cerca del suelo no tiene marcha', () => {
    const raiz = new Group();
    const hueso = new Bone();
    hueso.position.set(0, 0.4, 0);
    raiz.add(hueso);
    expect(crearMarcha(raiz, 0.5)).toBeNull();
    expect(crearMarcha(new Group(), 0.5)).toBeNull();
  });
});

describe('posarMarcha', () => {
  it('con amplitud 0 deja las patas en su pose de reposo', () => {
    const { raiz, pies } = perro();
    raiz.updateMatrixWorld(true);
    const antes = pies.map((p) => mundo(p).toArray());
    const marcha = crearMarcha(raiz, 0.5)!;
    posarMarcha(marcha, 0.37, 0);
    raiz.updateMatrixWorld(true);
    pies.forEach((p, i) => {
      mundo(p)
        .toArray()
        .forEach((v, k) => expect(v).toBeCloseTo(antes[i]![k]!, 6));
    });
  });

  it('el pie apoyado retrocede a ras de suelo y el del aire se levanta', () => {
    const { raiz, pies } = perro();
    const marcha = crearMarcha(raiz, 0.5)!;
    // La pata con fase 0 apoya en la primera mitad del ciclo.
    const indice = marcha.patas.findIndex((p) => p.fase === 0);
    const t = trayectoria(raiz, pies[indice]!, marcha);
    const apoyo = t.slice(0, 50);
    const aire = t.slice(50);
    for (let i = 1; i < apoyo.length; i++) expect(apoyo[i]!.z).toBeLessThan(apoyo[i - 1]!.z);
    // El arco de la cadera levanta el pie L(1 − cos ángulo) ≈ 6 cm en los extremos del apoyo, no más.
    const arco = 0.5 * (1 - Math.cos(P.angulo));
    expect(Math.max(...apoyo.map((p) => p.y))).toBeLessThan(arco + 0.005);
    expect(Math.max(...aire.map((p) => p.y))).toBeGreaterThan(1.3 * arco);
  });

  it('la rapidez natural anunciada es la que el pie apoyado retrocede en el modelo', () => {
    const { raiz, pies } = perro();
    const marcha = crearMarcha(raiz, 0.5)!;
    const indice = marcha.patas.findIndex((p) => p.fase === 0);
    const t = trayectoria(raiz, pies[indice]!, marcha);
    // Apoyo = primera mitad: recorrido / duración (medio ciclo de P.periodo).
    const medida = (t[0]!.z - t[49]!.z) / ((49 / 100) * P.periodo);
    expect(marcha.velocidadNatural).toBeGreaterThan(0);
    expect(medida / marcha.velocidadNatural).toBeGreaterThan(0.9);
    expect(medida / marcha.velocidadNatural).toBeLessThan(1.1);
  });

  it('las dos patas no apoyan a la vez en el mismo momento del ciclo (trote)', () => {
    const { raiz, pies } = perro();
    const marcha = crearMarcha(raiz, 0.5)!;
    posarMarcha(marcha, 0.25, 1);
    raiz.updateMatrixWorld(true);
    const [a, b] = pies.map((p) => mundo(p).z);
    expect(Math.sign(a!) * Math.sign(b!)).toBeLessThanOrEqual(0);
  });
});

describe('necesitaMarchaProcedural', () => {
  const medida = (
    velocidadNatural: number | null,
    fraccionAnimada: number,
    deslizamiento = 0.3,
  ) => ({ velocidadNatural, tiempoPose: 0, pies: 1, deslizamiento, fraccionAnimada });
  it('sí cuando el clip mueve unos pocos huesos del modelo, o ningún pie', () => {
    expect(necesitaMarchaProcedural(medida(0.2, 1 / 18))).toBe(true);
    expect(necesitaMarchaProcedural(medida(null, 0.9))).toBe(true);
    // Un clip completo pero con los pies arrastrándose por el suelo (el insecto).
    expect(necesitaMarchaProcedural(medida(0.1, 0.67, 2))).toBe(true);
  });
  it('no cuando el clip mueve buena parte del esqueleto', () => {
    expect(necesitaMarchaProcedural(medida(0.2, 7 / 12))).toBe(false);
    expect(necesitaMarchaProcedural(medida(0.2, 1))).toBe(false);
    expect(necesitaMarchaProcedural(medida(0.2, 0.7, 0.5))).toBe(false);
    // Los clips de bípedos medidos (pato, robot, voxel) deslizan entre 0,14 y 0,37.
    expect(necesitaMarchaProcedural(medida(0.4, 0.9, 0.37))).toBe(false);
    expect(necesitaMarchaProcedural(medida(0.13, 0.67, 1.06))).toBe(true);
  });
});

describe('patas de distinto largo', () => {
  it('cada pata abre su ángulo para que todos los pies retrocedan a la misma rapidez', () => {
    const raiz = new Group();
    const cadera = new Bone();
    cadera.position.set(0, 0.5, 0);
    raiz.add(cadera);
    const pies: Bone[] = [];
    for (const [x, tramo] of [
      [-0.1, 0.25],
      [0.1, 0.18],
    ] as const) {
      const muslo = new Bone();
      muslo.position.set(x, 0, 0);
      const pie = new Bone();
      pie.position.set(0, -tramo, 0);
      muslo.add(pie);
      cadera.add(muslo);
      pies.push(pie);
    }
    const marcha = crearMarcha(raiz, 1)!;
    const velocidades = marcha.patas.map((pata, i) => {
      // Rapidez del pie en el apoyo de esa pata: recorrido de la primera mitad de su ciclo / duración.
      const fases = pata.fase === 0 ? [0, 0.49] : [0.5, 0.99];
      const z = fases.map((f) => {
        posarMarcha(marcha, f - pata.fase + pata.fase, 1);
        raiz.updateMatrixWorld(true);
        return mundo(pies[marcha.patas.indexOf(pata)]!).z;
      });
      void i;
      return (z[0]! - z[1]!) / (0.49 * P.periodo);
    });
    expect(velocidades[0]! / velocidades[1]!).toBeGreaterThan(0.9);
    expect(velocidades[0]! / velocidades[1]!).toBeLessThan(1.1);
    expect(marcha.patas[1]!.angulo).toBeGreaterThan(marcha.patas[0]!.angulo);
  });
});

describe('avanzarMarcha', () => {
  it('en movimiento la fase avanza con la escala de tiempo y la amplitud sube a 1', () => {
    const e = { fase: 0, amplitud: 0 };
    for (let i = 0; i < 30; i++) avanzarMarcha(e, true, 2, 1 / 60);
    expect(e.fase).toBeCloseTo(((0.5 * 2) / P.periodo) % 1);
    expect(e.amplitud).toBe(1);
    const lenta = { fase: 0, amplitud: 1 };
    for (let i = 0; i < 30; i++) avanzarMarcha(lenta, true, 1, 1 / 60);
    expect(lenta.fase).toBeCloseTo((0.5 / P.periodo) % 1);
  });

  it('al parar baja a amplitud 0 en `rampa` s y la fase queda donde estaba', () => {
    const e = { fase: 0.3, amplitud: 1 };
    for (let i = 0; i < Math.ceil(P.rampa * 60) + 1; i++) avanzarMarcha(e, false, 3, 1 / 60);
    expect(e.amplitud).toBe(0);
    expect(e.fase).toBe(0.3);
  });

  it('la fase da la vuelta en 1', () => {
    const e = { fase: 0.99, amplitud: 1 };
    avanzarMarcha(e, true, 1, 0.1);
    expect(e.fase).toBeGreaterThanOrEqual(0);
    expect(e.fase).toBeLessThan(1);
  });
});
