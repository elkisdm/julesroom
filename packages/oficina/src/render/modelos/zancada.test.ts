import { describe, expect, it } from 'vitest';
import { AnimationClip, Bone, Group, VectorKeyframeTrack } from 'three';
import { medirZancada, medirZancadaEnCache } from './zancada';

/**
 * Un esqueleto mínimo en el lugar: una cadera y dos pies cuya posición (en el marco del modelo: +z adelante,
 * +y arriba) sigue una trayectoria conocida.
 */
function esqueleto(): { raiz: Group; pies: [Bone, Bone] } {
  const raiz = new Group();
  const cadera = new Bone();
  cadera.name = 'cadera';
  cadera.position.set(0, 0.5, 0);
  const a = new Bone();
  a.name = 'pie-a';
  const b = new Bone();
  b.name = 'pie-b';
  a.position.set(-0.1, 0, 0);
  b.position.set(0.1, 0, 0);
  raiz.add(cadera);
  cadera.add(a, b);
  return { raiz, pies: [a, b] };
}

/** Pie que en la primera mitad del ciclo está apoyado (y = 0) y retrocede `recorrido`, y en la segunda se levanta y vuelve. */
function pistaPie(nombre: string, x: number, recorrido: number, duracion: number, desfase: number) {
  const n = 40;
  const tiempos: number[] = [];
  const valores: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * duracion;
    const fase = (((t / duracion + desfase) % 1) + 1) % 1;
    const apoyo = fase < 0.5;
    const z = apoyo
      ? recorrido / 2 - recorrido * (fase / 0.5)
      : -recorrido / 2 + recorrido * ((fase - 0.5) / 0.5);
    const y = apoyo ? 0 : 0.1 * Math.sin(Math.PI * ((fase - 0.5) / 0.5));
    // Posición local al hueso de la cadera (que está a 0,5 m): el pie queda en y = 0 cuando apoya.
    tiempos.push(t);
    valores.push(x, y - 0.5, z);
  }
  return new VectorKeyframeTrack(`${nombre}.position`, tiempos, valores);
}

const ciclo = (recorrido: number, duracion: number) =>
  new AnimationClip('walk', duracion, [
    pistaPie('pie-a', -0.1, recorrido, duracion, 0),
    pistaPie('pie-b', 0.1, recorrido, duracion, 0.5),
  ]);

describe('medirZancada', () => {
  it('mide la rapidez natural: recorrido de apoyo / duración del apoyo (≈ 2R/T)', () => {
    const { raiz } = esqueleto();
    const m = medirZancada(raiz, ciclo(0.3, 1), 0.5);
    expect(m.velocidadNatural).not.toBeNull();
    expect(m.velocidadNatural!).toBeCloseTo(0.6, 1);
    expect(m.pies).toBe(2);
    // Se mueven los dos pies; la cadera y el pie quieto de la prueba no: 2 de 3 huesos.
    expect(m.fraccionAnimada).toBeCloseTo(2 / 3);
  });

  it('un clip con el apoyo bien planteado no desliza; uno de pies que se arrastran de lado, sí', () => {
    expect(medirZancada(esqueleto().raiz, ciclo(0.3, 1), 0.5).deslizamiento).toBeLessThan(0.15);
    // Pies que, al apoyar, recorren más de lado que hacia atrás: el suelo los arrastra.
    const n = 40;
    const tiempos = Array.from({ length: n + 1 }, (_, i) => i / n);
    const remo = (nombre: string, x: number, desfase: number) =>
      new VectorKeyframeTrack(
        `${nombre}.position`,
        tiempos,
        tiempos.flatMap((t) => {
          const fase = (t + desfase) % 1;
          const apoyo = fase < 0.5;
          return [
            x + (apoyo ? 0.2 - 0.4 * (fase / 0.5) : -0.2 + 0.4 * ((fase - 0.5) / 0.5)),
            (apoyo ? 0 : 0.1 * Math.sin(Math.PI * ((fase - 0.5) / 0.5))) - 0.5,
            apoyo ? 0.02 - 0.04 * (fase / 0.5) : -0.02 + 0.04 * ((fase - 0.5) / 0.5),
          ];
        }),
      );
    const lateral = new AnimationClip('walk', 1, [remo('pie-a', -0.1, 0), remo('pie-b', 0.1, 0.5)]);
    expect(medirZancada(esqueleto().raiz, lateral, 0.5).deslizamiento).toBeGreaterThan(0.6);
  });

  it('un ciclo el doble de lento camina la mitad de rápido; el doble de recorrido, el doble', () => {
    const base = medirZancada(esqueleto().raiz, ciclo(0.3, 1), 0.5).velocidadNatural!;
    expect(medirZancada(esqueleto().raiz, ciclo(0.3, 2), 0.5).velocidadNatural!).toBeCloseTo(
      base / 2,
      1,
    );
    expect(medirZancada(esqueleto().raiz, ciclo(0.6, 1), 0.5).velocidadNatural!).toBeCloseTo(
      base * 2,
      1,
    );
  });

  it('deja los huesos como estaban al medir', () => {
    const { raiz, pies } = esqueleto();
    medirZancada(raiz, ciclo(0.3, 1), 0.5);
    expect(pies[0].position.toArray()).toEqual([-0.1, 0, 0]);
  });

  it('no depende de dónde ni hacia dónde mire el modelo en la escena', () => {
    const { raiz } = esqueleto();
    const escena = new Group();
    escena.position.set(5, 2, -3);
    escena.rotation.y = 1.1;
    escena.add(raiz);
    expect(medirZancada(raiz, ciclo(0.3, 1), 0.5).velocidadNatural!).toBeCloseTo(0.6, 1);
  });

  it('guarda la medida por clave y no repite el recorrido', () => {
    const { raiz } = esqueleto();
    const primera = medirZancadaEnCache('prueba|walk', raiz, ciclo(0.3, 1), 0.5);
    const segunda = medirZancadaEnCache('prueba|walk', raiz, ciclo(0.9, 1), 0.5);
    expect(segunda).toBe(primera);
  });

  it('un clip sin movimiento da un valor seguro: sin rapidez natural y pose en 0', () => {
    const { raiz } = esqueleto();
    const quieto = new AnimationClip('walk', 1, [
      new VectorKeyframeTrack('pie-a.position', [0, 1], [-0.1, -0.5, 0, -0.1, -0.5, 0]),
    ]);
    expect(medirZancada(raiz, quieto, 0.5)).toEqual({
      velocidadNatural: null,
      tiempoPose: 0,
      pies: 0,
      deslizamiento: 1,
      fraccionAnimada: 0,
    });
    expect(medirZancada(raiz, new AnimationClip('walk', 0, []), 0.5)).toEqual({
      velocidadNatural: null,
      tiempoPose: 0,
      pies: 0,
      deslizamiento: 1,
      fraccionAnimada: 0,
    });
  });

  it('la pose apoyada es el instante con los pies bajos y juntos', () => {
    const { raiz } = esqueleto();
    // En t = 0,6 ambos pies están en el suelo y al lado del otro; en el resto del ciclo no.
    const tiempos = [0, 0.3, 0.6, 1];
    const pie = (nombre: string, x: number, z: number[], y: number[]) =>
      new VectorKeyframeTrack(
        `${nombre}.position`,
        tiempos,
        tiempos.flatMap((_, i) => [x, y[i]! - 0.5, z[i]!]),
      );
    const clip = new AnimationClip('walk', 1, [
      pie('pie-a', -0.1, [0.15, -0.15, 0, 0.15], [0.1, 0, 0, 0.1]),
      pie('pie-b', 0.1, [-0.15, 0.15, 0, -0.15], [0, 0.1, 0, 0]),
    ]);
    expect(medirZancada(raiz, clip, 0.5).tiempoPose).toBeCloseTo(0.6, 1);
  });
});
