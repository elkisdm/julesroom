import { AnimationMixer, Matrix4, Vector3 } from 'three';
import type { AnimationClip, Bone, Object3D } from 'three';

/** Valores iniciales parametrizables de la medición de una zancada. */
export const PARAMETROS_ZANCADA = {
  /** Muestras por segundo de clip, y sus topes (un clip largo no necesita más de `muestrasMax`). */
  muestrasPorSegundo: 30,
  muestrasMin: 12,
  muestrasMax: 240,
  /** Un hueso es «pie» si baja, en algún momento del ciclo, a esta fracción del alto sobre el hueso más bajo (pie, tobillo y dedos: la pantorrilla ya miente sobre el paso). */
  alturaPie: 0.06,
  /** Un pie que no recorre al menos esta fracción del alto (en el eje de avance) no cuenta: no da zancada. */
  recorridoMin: 0.05,
  /** Fracción de la subida de un pie que aún se considera apoyado. */
  fraccionApoyo: 0.3,
  /** Un hueso se mueve si recorre al menos esta fracción del alto durante el ciclo. */
  movimientoMin: 0.02,
};

export interface ZancadaMedida {
  /**
   * Rapidez (m/s, con el modelo ya a su alto final) a la que el clip, a ritmo normal, no desliza el pie
   * apoyado: lo que el pie apoyado retrocede dividido por lo que dura el apoyo (≈ 2R/T). `null` si el clip
   * no mueve ningún pie (no hay con qué medir).
   */
  velocidadNatural: number | null;
  /** Segundo del clip con los pies más bajos y más juntos: la pose para quedarse quieto. `0` sin medida. */
  tiempoPose: number;
  /** Cuántos pies midieron. */
  pies: number;
  /**
   * Deslizamiento que quedaría a esa rapidez natural: la rapidez con que se arrastra el pie apoyado (en el
   * mundo, en los dos ejes del suelo) dividida por la rapidez natural. 0 = el pie queda quieto en el suelo;
   * ≥ 1 = el pie va tan rápido como el cuerpo (patina). `1` si no hay medida.
   */
  deslizamiento: number;
  /** Fracción de los huesos del modelo que el clip mueve (0..1): un clip «preset» incompleto mueve unos pocos. */
  fraccionAnimada: number;
}

const SIN_MEDIDA: ZancadaMedida = {
  velocidadNatural: null,
  tiempoPose: 0,
  pies: 0,
  deslizamiento: 1,
  fraccionAnimada: 0,
};
const punto = new Vector3();
const aLocal = new Matrix4();

const mediana = (valores: number[]) => {
  const orden = [...valores].sort((a, b) => a - b);
  const mitad = orden.length >> 1;
  return orden.length % 2 ? orden[mitad]! : (orden[mitad - 1]! + orden[mitad]!) / 2;
};

/**
 * Mide un clip de caminar o correr del propio modelo: reproduce el ciclo sobre sus huesos y sigue los pies
 * (los huesos que bajan hasta el suelo y recorren algo en el eje de avance). `raiz` es el modelo ya
 * normalizado (+z hacia delante, +y arriba, en metros, en su propio marco: puede estar colgado y movido en
 * la escena) y `alto` su altura. Los huesos quedan como estaban. No toca el reloj de la escena.
 */
export function medirZancada(raiz: Object3D, clip: AnimationClip, alto: number): ZancadaMedida {
  const P = PARAMETROS_ZANCADA;
  const huesos: Bone[] = [];
  raiz.traverse((nodo) => {
    if ((nodo as Bone).isBone) huesos.push(nodo as Bone);
  });
  if (!huesos.length || !(clip.duration > 0) || !(alto > 0)) return SIN_MEDIDA;

  const n = Math.min(
    P.muestrasMax,
    Math.max(P.muestrasMin, Math.ceil(clip.duration * P.muestrasPorSegundo)),
  );
  const dt = clip.duration / n;
  const adelante = huesos.map(() => new Float64Array(n));
  const lado = huesos.map(() => new Float64Array(n));
  const altura = huesos.map(() => new Float64Array(n));

  const reposo = huesos.map((h) => ({
    posicion: h.position.clone(),
    giro: h.quaternion.clone(),
    escala: h.scale.clone(),
  }));
  raiz.updateMatrixWorld(true);
  const mezclador = new AnimationMixer(raiz);
  mezclador.clipAction(clip).play();
  for (let i = 0; i < n; i++) {
    mezclador.setTime(i * dt);
    raiz.updateMatrixWorld(true);
    // Posiciones en el marco de `raiz`: no importa dónde esté ni hacia dónde mire en la escena.
    aLocal.copy(raiz.matrixWorld).invert();
    huesos.forEach((h, k) => {
      h.getWorldPosition(punto).applyMatrix4(aLocal);
      adelante[k]![i] = punto.z;
      lado[k]![i] = punto.x;
      altura[k]![i] = punto.y;
    });
  }
  mezclador.stopAllAction();
  mezclador.uncacheRoot(raiz);
  huesos.forEach((h, k) => {
    h.position.copy(reposo[k]!.posicion);
    h.quaternion.copy(reposo[k]!.giro);
    h.scale.copy(reposo[k]!.escala);
  });
  raiz.updateMatrixWorld(true);

  const minimo = (a: Float64Array) => a.reduce((m, v) => Math.min(m, v), Infinity);
  const maximo = (a: Float64Array) => a.reduce((m, v) => Math.max(m, v), -Infinity);
  const recorridoMin = P.movimientoMin * alto;
  const movidos = huesos.filter(
    (_, k) =>
      maximo(adelante[k]!) - minimo(adelante[k]!) >= recorridoMin ||
      maximo(altura[k]!) - minimo(altura[k]!) >= recorridoMin,
  ).length;
  const fraccionAnimada = movidos / huesos.length;
  const sueloMasBajo = Math.min(...altura.map(minimo));
  const pies: number[] = [];
  huesos.forEach((_, k) => {
    const recorre =
      Math.max(maximo(adelante[k]!) - minimo(adelante[k]!), maximo(lado[k]!) - minimo(lado[k]!)) >=
      P.recorridoMin * alto;
    if (recorre && minimo(altura[k]!) <= sueloMasBajo + P.alturaPie * alto) pies.push(k);
  });
  const sinPies = { ...SIN_MEDIDA, fraccionAnimada };
  if (!pies.length) return sinPies;

  // Rapidez con que cada pie retrocede mientras está apoyado (pares de muestras seguidas, con vuelta al inicio).
  const rapideces: number[] = [];
  const apoyos: { k: number; pares: number[] }[] = [];
  for (const k of pies) {
    const y = altura[k]!;
    const f = adelante[k]!;
    const bajo = minimo(y);
    const apoyado = bajo + P.fraccionApoyo * Math.max(maximo(y) - bajo, 0.02 * alto);
    let suma = 0;
    let pares = 0;
    const bajos: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (y[i]! > apoyado || y[j]! > apoyado) continue;
      // Apoyado y retrocediendo: el pie bajo que avanza está en el aire a ras de suelo, no es apoyo.
      if (f[j]! >= f[i]!) continue;
      bajos.push(i);
      suma += (f[i]! - f[j]!) / dt;
      pares++;
    }
    if (pares) {
      rapideces.push(suma / pares);
      apoyos.push({ k, pares: bajos });
    }
  }
  if (!rapideces.length) return sinPies;
  const natural = mediana(rapideces);
  // Con el cuerpo avanzando a `natural`, el pie apoyado se arrastra por el suelo a esta rapidez (en x y z).
  let arrastre = 0;
  let muestrasApoyo = 0;
  for (const { k, pares } of apoyos) {
    for (const i of pares) {
      const j = (i + 1) % n;
      const vz = natural + (adelante[k]![j]! - adelante[k]![i]!) / dt;
      const vx = (lado[k]![j]! - lado[k]![i]!) / dt;
      arrastre += Math.hypot(vz, vx);
      muestrasApoyo++;
    }
  }
  const deslizamiento = muestrasApoyo ? arrastre / muestrasApoyo / natural : 1;

  // La pose apoyada: pies lo más bajos y lo más juntos que el ciclo los deja.
  const bajos = pies.map((k) => minimo(altura[k]!));
  let tiempoPose = 0;
  let mejor = Infinity;
  for (let i = 0; i < n; i++) {
    let costo = 0;
    let desde = Infinity;
    let hasta = -Infinity;
    pies.forEach((k, p) => {
      costo += (altura[k]![i]! - bajos[p]!) / alto;
      desde = Math.min(desde, adelante[k]![i]!);
      hasta = Math.max(hasta, adelante[k]![i]!);
    });
    costo += (hasta - desde) / alto;
    if (costo < mejor - 1e-9) {
      mejor = costo;
      tiempoPose = i * dt;
    }
  }
  return {
    velocidadNatural: natural,
    tiempoPose,
    pies: pies.length,
    deslizamiento,
    fraccionAnimada,
  };
}

const medidas = new Map<string, ZancadaMedida>();

/** Como `medirZancada`, una sola vez por `clave` (el modelo y su clip): la medición recorre todo el ciclo. */
export function medirZancadaEnCache(
  clave: string,
  raiz: Object3D,
  clip: AnimationClip,
  alto: number,
): ZancadaMedida {
  let medida = medidas.get(clave);
  if (!medida) {
    medida = medirZancada(raiz, clip, alto);
    medidas.set(clave, medida);
  }
  return medida;
}
