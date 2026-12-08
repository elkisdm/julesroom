import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Bone, Object3D } from 'three';
import { PARAMETROS_MARCHA } from '../modelos/marcha';

/**
 * Huesos con los que la mascota expresa cosas: la cabeza (mirar), la cola (menear) y los brazos (aletear). Se
 * buscan por nombre con tolerancia (prefijos como `tripo::`, mayúsculas, español) y, para la cola, por
 * geometría; un modelo que no tiene alguno simplemente no lo anima. Las rotaciones se aplican sobre el eje
 * del MODELO (+y arriba, +z adelante), no sobre los ejes locales de cada hueso, que en estos esqueletos
 * generados no significan nada.
 */

export interface HuesoExpresivo {
  hueso: Bone;
  /** Su rotación de reposo: se restituye antes de animar para que los giros no se acumulen. */
  reposo: Quaternion;
  /** `1` si está del lado +x del modelo, `-1` del otro (los brazos abren hacia su lado). */
  lado: number;
  /** Cuánto del giro pedido recibe (la cola ondea: la punta menos que la base). */
  peso: number;
}

export interface HuesosMascota {
  cabeza: HuesoExpresivo[];
  cola: HuesoExpresivo[];
  brazos: HuesoExpresivo[];
}

/** Lo que se pide a los huesos en un cuadro (`PoseMascota` cumple esta forma). */
export interface PoseHuesos {
  /** Giro (rad) de la cabeza a un lado y hacia abajo. */
  cabezaYaw: number;
  cabezaCabeceo: number;
  /** Desviación (rad) de la cola de lado. */
  cola: number;
  /** Apertura (rad) de los brazos hacia afuera. */
  aleteo: number;
}

const CABEZA = /head|cabeza/i;
const COLA = /tail|cola/i;
const BRAZO = /upper_?arm|wing|(^|[^a-z])(arm|brazo|ala)([^a-z]|$)/i;
const NO_ES_BRAZO = /twist|forearm|hand|clavicle|shoulder|armature/i;
const NO_ES_CABEZA = /twist/i;
/** Cuántos huesos de la cola ondean, y con qué fracción del giro cada uno desde la base. */
const PESOS_COLA = [1, 0.6, 0.4];

/** La hoja del esqueleto «cola» debe estar al menos a esta fracción de la longitud del esqueleto detrás del centro. */
const FRACCION_ATRAS = 0.25;
/** …y al menos a esta fracción del alto sobre el suelo. */
const FRACCION_ALTURA = 0.2;

const aLocal = new Matrix4();
const punto = new Vector3();
const EJE_Y = new Vector3(0, 1, 0);
const EJE_X = new Vector3(1, 0, 0);
const EJE_Z = new Vector3(0, 0, 1);
const acumulado = new Quaternion();
const inverso = new Quaternion();
const giro = new Quaternion();

const esHueso = (n: Object3D): n is Bone => (n as Bone).isBone === true;
const hijosHueso = (b: Bone) => b.children.filter(esHueso);

const expresivo = (hueso: Bone, lado = 1, peso = 1): HuesoExpresivo => ({
  hueso,
  reposo: hueso.quaternion.clone(),
  lado,
  peso,
});

/** Los huesos que cumplen `sirve` y no cuelgan de otro ya elegido (el de más arriba de cada rama). */
function ramasSuperiores(huesos: Bone[], sirve: (b: Bone) => boolean): Bone[] {
  const elegidos: Bone[] = [];
  for (const b of huesos) {
    if (!sirve(b)) continue;
    let ancestro = b.parent;
    let cuelga = false;
    while (ancestro) {
      if (elegidos.includes(ancestro as Bone)) {
        cuelga = true;
        break;
      }
      ancestro = ancestro.parent;
    }
    if (!cuelga) elegidos.push(b);
  }
  return elegidos;
}

/** La cadena de la cola desde su base: el hueso y los que le siguen mientras cada uno tenga un solo hijo. */
function cadenaDesde(base: Bone): HuesoExpresivo[] {
  const cadena = [expresivo(base, 1, PESOS_COLA[0])];
  let actual = base;
  while (cadena.length < PESOS_COLA.length) {
    const hijos = hijosHueso(actual);
    if (hijos.length !== 1) break;
    actual = hijos[0]!;
    cadena.push(expresivo(actual, 1, PESOS_COLA[cadena.length]));
  }
  return cadena;
}

/** Hojas del esqueleto centradas (fuera de las patas) con su posición en el modelo, de atrás hacia adelante. */
function hojasCentradas(huesos: Bone[], alto: number): { hueso: Bone; p: Vector3 }[] {
  const hojas: { hueso: Bone; p: Vector3 }[] = [];
  for (const h of huesos) {
    if (hijosHueso(h).length) continue;
    const p = h.getWorldPosition(new Vector3()).applyMatrix4(aLocal);
    if (Math.abs(p.x) < PARAMETROS_MARCHA.lateralPie * alto) hojas.push({ hueso: h, p });
  }
  return hojas.sort((a, b) => a.p.z - b.p.z);
}

/** La hoja centrada, alta y atrás del cuerpo (la cola de un modelo cuyos huesos no tienen nombre), y su cadena. */
function colaPorGeometria(huesos: Bone[], alto: number): HuesoExpresivo[] {
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const h of huesos) {
    const z = h.getWorldPosition(punto.set(0, 0, 0)).applyMatrix4(aLocal).z;
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
  }
  const limite = (zMin + zMax) / 2 - FRACCION_ATRAS * (zMax - zMin);
  const mejor = hojasCentradas(huesos, alto).find(
    ({ p }) => p.y >= FRACCION_ALTURA * alto && p.z <= limite,
  )?.hueso;
  if (!mejor) return [];
  // Sube por la cadena de un solo hijo hasta la base (como mucho tantos huesos como ondean).
  const cadena: Bone[] = [mejor];
  let padre = mejor.parent;
  while (
    cadena.length < PESOS_COLA.length &&
    padre &&
    esHueso(padre) &&
    hijosHueso(padre).length === 1
  ) {
    cadena.unshift(padre);
    padre = padre.parent;
  }
  return cadena.map((h, i) => expresivo(h, 1, PESOS_COLA[i]));
}

/** ¿De este hueso cuelga alguna pata? Entonces no es una cabeza aunque se llame así (en los cuadrúpedos de Tripo, «Head» es la base de la columna). */
function conPatas(hueso: Bone, huesos: Bone[], alto: number): boolean {
  return huesos.some((h) => {
    if (h === hueso || hijosHueso(h).length) return false;
    let a = h.parent;
    while (a && a !== hueso) a = a.parent;
    if (!a) return false;
    const p = h.getWorldPosition(punto.set(0, 0, 0)).applyMatrix4(aLocal);
    return (
      p.y <= PARAMETROS_MARCHA.alturaPie * alto &&
      Math.abs(p.x) >= PARAMETROS_MARCHA.lateralPie * alto
    );
  });
}

/** La cabeza: el hueso así llamado sin patas colgando; si no hay, la hoja centrada más adelantada. */
function cabezaDe(huesos: Bone[], alto: number): HuesoExpresivo[] {
  const nombradas = ramasSuperiores(
    huesos,
    (b) => CABEZA.test(b.name) && !NO_ES_CABEZA.test(b.name),
  );
  const buenas = nombradas.filter((b) => !conPatas(b, huesos, alto));
  if (buenas.length) return buenas.map((b) => expresivo(b));
  const hojas = hojasCentradas(huesos, alto);
  const morro = hojas[hojas.length - 1];
  return morro ? [expresivo(morro.hueso)] : [];
}

/**
 * Busca la cabeza, la cola y los brazos de un modelo en su pose de reposo (antes de animarlo). `alto` es su
 * altura en metros. Lo que no encuentra queda como lista vacía.
 */
export function buscarHuesos(raiz: Object3D, alto: number): HuesosMascota {
  const huesos: Bone[] = [];
  raiz.traverse((n) => {
    if (esHueso(n)) huesos.push(n);
  });
  raiz.updateMatrixWorld(true);
  aLocal.copy(raiz.matrixWorld).invert();

  const cabeza = cabezaDe(huesos, alto);
  const nombrada = ramasSuperiores(huesos, (b) => COLA.test(b.name));
  const cola = nombrada.length ? cadenaDesde(nombrada[0]!) : colaPorGeometria(huesos, alto);
  const brazos = ramasSuperiores(
    huesos,
    (b) => BRAZO.test(b.name) && !NO_ES_BRAZO.test(b.name),
  ).map((b) => {
    const p = b.getWorldPosition(punto.set(0, 0, 0)).applyMatrix4(aLocal);
    return expresivo(b, Math.sign(p.x) || 1);
  });
  return { cabeza, cola, brazos };
}

/** Devuelve cada hueso a su reposo; se llama antes de animar para que los giros del cuadro anterior no se sumen. */
export function reponerHuesos(h: HuesosMascota): void {
  for (const lista of [h.cabeza, h.cola, h.brazos])
    for (const e of lista) e.hueso.quaternion.copy(e.reposo);
}

/** Gira `hueso` `angulo` rad sobre `eje`, que está en el espacio del modelo `raiz`, sobre lo que ya tenga. */
function girarEnModelo(raiz: Object3D, hueso: Bone, eje: Vector3, angulo: number): void {
  if (Math.abs(angulo) < 1e-6) return;
  // Rotación acumulada del modelo hasta el padre del hueso: P. El hueso guarda su giro en el espacio de su
  // padre, así que el giro del modelo R entra como P⁻¹ · R · P.
  acumulado.identity();
  for (let n = hueso.parent; n && n !== raiz; n = n.parent) acumulado.premultiply(n.quaternion);
  inverso.copy(acumulado).invert();
  giro.setFromAxisAngle(eje, angulo);
  hueso.quaternion.premultiply(acumulado).premultiply(giro).premultiply(inverso);
}

/** Aplica la cabeza, la cola y el aleteo de este cuadro sobre lo que haya dejado el mezclador de clips. */
export function posarHuesos(raiz: Object3D, h: HuesosMascota, pose: PoseHuesos): void {
  for (const e of h.cabeza) {
    girarEnModelo(raiz, e.hueso, EJE_Y, pose.cabezaYaw);
    girarEnModelo(raiz, e.hueso, EJE_X, pose.cabezaCabeceo);
  }
  for (const e of h.cola) girarEnModelo(raiz, e.hueso, EJE_Y, pose.cola * e.peso);
  for (const e of h.brazos) girarEnModelo(raiz, e.hueso, EJE_Z, e.lado * pose.aleteo);
}
