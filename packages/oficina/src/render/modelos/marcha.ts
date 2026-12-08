import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Bone, Object3D } from 'three';
import type { ZancadaMedida } from './zancada';

/** Valores iniciales parametrizables de la marcha por código (trote). */
export const PARAMETROS_MARCHA = {
  /**
   * Un hueso es pie si es una hoja del esqueleto a esta fracción del alto (o menos) sobre el suelo y a un
   * costado del eje del cuerpo (`lateralPie`, fracción del alto): así la cola y la cabeza no cuentan.
   */
  alturaPie: 0.5,
  lateralPie: 0.1,
  /** Ángulo (rad) del vaivén de la cadera de la pata mediana a cada lado de la vertical, y el máximo de cualquiera. */
  angulo: 0.5,
  anguloMax: 0.7,
  /** Ángulo (rad) máximo de flexión de la rodilla en el aire, que levanta el pie. */
  flexion: 0.6,
  /** Segundos de un ciclo completo a escala de tiempo 1. */
  periodo: 0.7,
  /** Un clip que mueve menos de esta fracción de los huesos del modelo es incompleto: no basta para caminar. */
  fraccionAnimadaMin: 0.25,
  /** Un clip cuyo pie apoyado se arrastra al menos a esta fracción de la rapidez del cuerpo patina: no sirve. */
  deslizamientoMax: 0.7,
  /** Segundos que tarda el movimiento en llegar a su amplitud al arrancar y en apagarse al parar. */
  rampa: 0.2,
};

/** Una pata: sus huesos de arriba (cadera) abajo (pie), su pose de reposo y su desfase en el ciclo (0 o 0,5). */
export interface Pata {
  huesos: Bone[];
  reposo: Quaternion[];
  fase: number;
  /** Distancia (m) de la cadera al pie en reposo: el radio del arco que el pie recorre. */
  largo: number;
  /** Ángulo (rad) del vaivén de esta pata: el que hace que su pie retroceda a la rapidez natural del cuerpo. */
  angulo: number;
}

export interface Marcha {
  raiz: Object3D;
  patas: Pata[];
  /** Rapidez (m/s) que cubre a escala de tiempo 1 sin deslizar el pie apoyado: 4·L·sen(ángulo) / periodo. */
  velocidadNatural: number;
}

const punto = new Vector3();
const aLocal = new Matrix4();
const giroPadre = new Quaternion();
const giroRaiz = new Quaternion();
const giroEje = new Quaternion();
const ejeMundo = new Vector3();
const EJE_LATERAL = new Vector3(1, 0, 0);

const mediana = (valores: number[]) => {
  const orden = [...valores].sort((a, b) => a - b);
  const mitad = orden.length >> 1;
  return orden.length % 2 ? orden[mitad]! : (orden[mitad - 1]! + orden[mitad]!) / 2;
};

const hijosHueso = (hueso: Bone) => hueso.children.filter((h) => (h as Bone).isBone);

/**
 * Busca las patas de un modelo: cada hoja del esqueleto cerca del suelo sube por su cadena de huesos hasta
 * el hueso donde se juntan varias ramas (el torso). `raiz` es el modelo normalizado (+z adelante, +y arriba,
 * en metros) y `alto` su altura. Devuelve `null` si no hay ninguna pata. Las patas de lados opuestos (y, con
 * cuatro, las diagonales) quedan en contrafase.
 */
export function crearMarcha(raiz: Object3D, alto: number): Marcha | null {
  const huesos: Bone[] = [];
  raiz.traverse((n) => {
    if ((n as Bone).isBone) huesos.push(n as Bone);
  });
  raiz.updateMatrixWorld(true);
  aLocal.copy(raiz.matrixWorld).invert();
  const enRaiz = (h: Bone) => h.getWorldPosition(new Vector3()).applyMatrix4(aLocal);

  const cadenas: Bone[][] = [];
  for (const hoja of huesos) {
    const p = enRaiz(hoja);
    if (
      hijosHueso(hoja).length ||
      p.y > PARAMETROS_MARCHA.alturaPie * alto ||
      Math.abs(p.x) < PARAMETROS_MARCHA.lateralPie * alto
    )
      continue;
    const cadena = [hoja];
    let padre = hoja.parent as Bone | null;
    while (padre?.isBone && hijosHueso(padre).length === 1) {
      cadena.unshift(padre);
      padre = padre.parent as Bone | null;
    }
    cadenas.push(cadena);
  }
  if (!cadenas.length) return null;

  // El desfase sale de dónde pisa cada pata: las cabezas de las cadenas pueden compartir el mismo hueso del torso.
  const pisadas = cadenas.map((c) => enRaiz(c[c.length - 1]!));
  const mediaX = pisadas.reduce((s, p) => s + p.x, 0) / pisadas.length;
  const mediaZ = pisadas.reduce((s, p) => s + p.z, 0) / pisadas.length;
  const patas = cadenas.map((huesosPata, i): Pata => {
    const lado = pisadas[i]!.x - mediaX;
    const largo = pisadas[i]!.z - mediaZ;
    // Trote: la diagonal (delante-izquierda con atrás-derecha) comparte fase. Con dos patas, solo el lado.
    const diagonal = Math.abs(largo) < 1e-6 ? Math.sign(lado) : Math.sign(lado) * Math.sign(largo);
    return {
      huesos: huesosPata,
      reposo: huesosPata.map((h) => h.quaternion.clone()),
      fase: diagonal > 0 ? 0.5 : 0,
      largo: enRaiz(huesosPata[0]!).distanceTo(enRaiz(huesosPata[huesosPata.length - 1]!)),
      angulo: PARAMETROS_MARCHA.angulo,
    };
  });
  // Una pata más larga barre más con el mismo ángulo: cada una abre el suyo para que todos los pies retrocedan
  // a la misma rapidez (la natural, la de la pata mediana) y ninguno se arrastre.
  const radio = mediana(patas.map((p) => p.largo));
  const seno = Math.sin(PARAMETROS_MARCHA.angulo);
  for (const pata of patas)
    pata.angulo = Math.min(
      PARAMETROS_MARCHA.anguloMax,
      Math.asin(Math.min(1, (seno * radio) / pata.largo)),
    );
  return { raiz, patas, velocidadNatural: (4 * radio * seno) / PARAMETROS_MARCHA.periodo };
}

/** Giro de `hueso` (hijo de un padre ya posado) de `angulo` rad alrededor del eje lateral del modelo, sobre su reposo. */
function girar(marcha: Marcha, hueso: Bone, reposo: Quaternion, angulo: number): void {
  hueso.parent!.updateWorldMatrix(true, false);
  hueso.parent!.matrixWorld.decompose(punto, giroPadre, ejeMundo);
  marcha.raiz.matrixWorld.decompose(punto, giroRaiz, ejeMundo);
  ejeMundo.copy(EJE_LATERAL).applyQuaternion(giroRaiz);
  giroEje.setFromAxisAngle(ejeMundo, angulo);
  // El giro es en el espacio del modelo; el hueso lo guarda en el de su padre: P⁻¹ · R · P · reposo.
  hueso.quaternion.copy(giroPadre).invert().multiply(giroEje).multiply(giroPadre).multiply(reposo);
}

/**
 * Pone las patas en la fase `fase` del ciclo (vueltas, se usa su parte fraccionaria). Apoyo (primera mitad):
 * la cadera barre de adelante hacia atrás a velocidad constante, y el pie retrocede pegado al suelo. Aire
 * (segunda mitad): vuelve con la rodilla flexionada, que levanta el pie. `amplitud` (0..1) escala el
 * movimiento: 0 deja la pose de reposo (patas apoyadas, quieta).
 */
export function posarMarcha(marcha: Marcha, fase: number, amplitud: number): void {
  const { flexion } = PARAMETROS_MARCHA;
  marcha.raiz.updateMatrixWorld(true);
  for (const pata of marcha.patas) {
    const angulo = pata.angulo;
    const f = (((fase + pata.fase) % 1) + 1) % 1;
    let cadera: number;
    let rodilla = 0;
    if (f < 0.5) {
      cadera = -angulo + 2 * angulo * (f / 0.5);
    } else {
      const u = (f - 0.5) / 0.5;
      cadera = angulo - 2 * angulo * ((1 - Math.cos(Math.PI * u)) / 2);
      rodilla = flexion * Math.sin(Math.PI * u);
    }
    pata.huesos.forEach((hueso, i) => {
      // Cadera en el primer hueso, rodilla en el segundo; el resto sigue a su padre.
      const giro = i === 0 ? cadera : i === 1 ? rodilla : 0;
      girar(marcha, hueso, pata.reposo[i]!, giro * amplitud);
    });
  }
}

/**
 * Si el clip de caminar no sirve para caminar sin patinar —mueve solo unos pocos huesos del modelo (los
 * clips «preset» de cuadrúpedos de Tripo animan una o dos patas), ningún pie, o sus pies se arrastran por el
 * suelo (insectos)— ese modelo camina con la marcha por código.
 */
export function necesitaMarchaProcedural(clip: ZancadaMedida): boolean {
  return (
    clip.velocidadNatural === null ||
    clip.fraccionAnimada < PARAMETROS_MARCHA.fraccionAnimadaMin ||
    clip.deslizamiento > PARAMETROS_MARCHA.deslizamientoMax
  );
}

/** Avance de la marcha: en qué fase del ciclo va y cuánto de su amplitud tiene (0 = quieta). */
export interface EstadoMarcha {
  fase: number;
  amplitud: number;
}

/**
 * Un cuadro de `dt` s: en movimiento la fase avanza `escalaTiempo / periodo` ciclos por segundo y la
 * amplitud sube a 1; al parar la amplitud baja a 0 (las patas vuelven apoyadas) sin seguir el ciclo.
 */
export function avanzarMarcha(
  e: EstadoMarcha,
  moviendo: boolean,
  escalaTiempo: number,
  dt: number,
): void {
  if (moviendo) e.fase = (e.fase + (dt * escalaTiempo) / PARAMETROS_MARCHA.periodo) % 1;
  const paso = dt / PARAMETROS_MARCHA.rampa;
  e.amplitud = moviendo ? Math.min(1, e.amplitud + paso) : Math.max(0, e.amplitud - paso);
}
