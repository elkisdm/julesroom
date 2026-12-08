import { envolverAngulo, resorteCritico, resorteSub, suavizarExp } from '../../animacion/resorte';
import type { Resorte } from '../../animacion/resorte';
import { crearResorte } from '../../animacion/resorte';
import type { PerfilMascota } from './perfil';
import type { SalidaMascota } from './seguir';

/** Acción en curso: las de reposo (`AccionReposo`) y las reacciones. */
export type IdAccion =
  | 'mirarAlrededor'
  | 'olfatear'
  | 'saltito'
  | 'sacudirse'
  | 'girar'
  | 'curiosear'
  | 'mirarPersonaje'
  | 'esconderse'
  | 'saltar'
  | 'alegria'
  | 'respingo'
  | 'rodar';

/**
 * Cómo se ve el cuerpo de la mascota en un cuadro, además de su posición y su rumbo. Las escalas están
 * en el pie del modelo (aplastar no lo hunde) y siempre conservan el volumen.
 */
export interface PoseMascota {
  /** Metros sobre el piso (salto, rebote); nunca negativo. */
  y: number;
  sx: number;
  sy: number;
  sz: number;
  /** Cabeceo (rad): positivo baja el morro. */
  cabeceo: number;
  /** Alabeo (rad) alrededor del eje de avance. */
  alabeo: number;
  /** Giro extra del cuerpo (rad) sobre su rumbo. */
  guinada: number;
  /** Giro de la cabeza respecto del cuerpo (rad) a un lado, y hacia abajo (positivo). */
  cabezaYaw: number;
  cabezaCabeceo: number;
  /** Desviación (rad) de la cola (o de la parte trasera) en este instante. */
  cola: number;
  /** Apertura (rad) de los brazos al aletear: `perfil.aleteo` por la intensidad del momento. */
  aleteo: number;
}

export const crearPose = (): PoseMascota => poseNeutra({} as PoseMascota);

/** Deja `p` en la pose neutra, en el sitio. */
function poseNeutra(p: PoseMascota): PoseMascota {
  p.y = 0;
  p.sx = 1;
  p.sy = 1;
  p.sz = 1;
  p.cabeceo = 0;
  p.alabeo = 0;
  p.guinada = 0;
  p.cabezaYaw = 0;
  p.cabezaCabeceo = 0;
  p.cola = 0;
  p.aleteo = 0;
  return p;
}

/** Valores iniciales parametrizables de la pose. */
export const PARAMETROS_POSE = {
  /** Gravedad (m/s²) de sus saltos: algo mayor que la real, porque un salto chico se lee mejor rápido. */
  gravedad: 16,
  /** Segundos que se agacha antes de despegar y que tarda en recuperarse al caer. */
  anticipacion: 0.14,
  aterrizaje: 0.2,
  /** Cuánto se aplasta (anticipación y caída) y se estira (en el aire), como fracción del alto. */
  aplaston: 0.24,
  estiron: 0.16,
  /** Alturas relativas al salto del perfil. */
  fraccionSaltito: 0.4,
  fraccionRespingo: 0.5,
  /** Cuánto gira la cabeza (rad) respecto del cuerpo como máximo antes de girar el cuerpo. */
  limiteCabeza: 0.9,
  /** Qué fracción del giro hacia el personaje hace la cabeza (el resto, el cuerpo). */
  parteCabeza: 0.65,
  /** Amplitud (rad) de mirar alrededor y de las sacudidas. */
  barrido: 0.8,
  sacudida: 0.45,
  /** Cabeza baja (rad) al olfatear y cuánto inclina el cuerpo. */
  olfateo: 0.7,
  olfateoCuerpo: 0.16,
  /** Cuánto baja al esconderse (fracción de su altura) y cuánto sube al ir panza arriba (fracción del alto). */
  agachada: 0.3,
  alzadaPanza: 0.22,
  /** Frecuencia (Hz) del meneo de cola y del aleteo. */
  frecuenciaCola: 6.5,
  frecuenciaAleteo: 5,
  /** Rebote y balanceo al caminar: rapidez (m/s) con la que alcanzan toda su amplitud. */
  rapidezPleno: 1,
  /** Resortes de las inclinaciones y del estirón: frecuencia angular (rad/s) y razón de amortiguación. */
  resorte: { frecuencia: 20, amortiguacion: 0.5 },
  /** Ganancia de estirón (por m/s²), de cabeceo y de alabeo en giro, y sus topes. */
  gananciaEstiron: 0.025,
  topeEstiron: 0.12,
  gananciaCabeceo: 0.012,
  topeCabeceo: 0.1,
  gananciaGiro: 0.08,
  topeAlabeo: 0.2,
  /** Media vida (s) de la echada. */
  mediaVidaEchada: 0.22,
};

const suave = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
/** Entra y sale suave: 0 en los extremos, 1 en la meseta. */
const envolvente = (u: number, borde: number) => suave(u / borde) * suave((1 - u) / borde);

/** Segundos de un salto de altura `h` (m): agacharse, volar y caer. */
export function duracionSalto(h: number): number {
  const { anticipacion, aterrizaje, gravedad } = PARAMETROS_POSE;
  return anticipacion + 2 * Math.sqrt((2 * h) / gravedad) + aterrizaje;
}

/** Cambio de escala que conserva el volumen: estira (+) o aplasta (−) a lo alto y ajusta los lados. */
function escalarAlto(p: PoseMascota, e: number): void {
  p.sy *= 1 + e;
  const lados = 1 / Math.sqrt(1 + e);
  p.sx *= lados;
  p.sz *= lados;
}

/**
 * Un salto de altura `h` en la fase `u` (0..1): se agacha, despega estirándose, cae y se aplasta al tocar.
 * `agacha` y `estira` ajustan cuánto; `giro` retuerce el cuerpo en el aire.
 */
function salto(
  p: PoseMascota,
  u: number,
  h: number,
  anticipacion: number,
  estiron: number,
  giro: number,
  elasticidad: number,
): void {
  const { aterrizaje, aplaston } = PARAMETROS_POSE;
  const aire = duracionSalto(h) - PARAMETROS_POSE.anticipacion - aterrizaje;
  const total = anticipacion + aire + aterrizaje;
  const t = u * total;
  let e: number;
  if (t < anticipacion) {
    e = -aplaston * suave(t / anticipacion);
  } else if (t < anticipacion + aire) {
    const w = (t - anticipacion) / aire;
    p.y = 4 * h * w * (1 - w);
    e = -aplaston + (estiron + aplaston) * suave(w / 0.25);
    if (w > 0.25) e = estiron * (1 - suave((w - 0.25) / 0.6));
    p.cabeceo = -0.28 * Math.sin(2 * Math.PI * w);
    p.guinada = giro * Math.sin(Math.PI * w);
    p.aleteo = Math.sin(Math.PI * w);
  } else {
    const v = Math.min(1, (t - anticipacion - aire) / aterrizaje);
    e = -aplaston * (1 - v) * Math.cos(1.5 * Math.PI * v);
  }
  escalarAlto(p, e * elasticidad);
}

/** Pasos suaves: sube de 0 a 1 en `n` escalones marcados. */
function enPasos(u: number, n: number): number {
  const x = u * n;
  const i = Math.min(n - 1, Math.floor(x));
  return (i + suave((x - i) / 0.35)) / n;
}

/**
 * La pose de la acción `id` en su fase `u` (0..1). `mirada` es el ángulo (rad) del personaje respecto de
 * hacia dónde mira la mascota. Escribe toda la salida: en 0 y en 1 es la pose neutra.
 */
export function poseDeAccion(
  id: IdAccion,
  u: number,
  perfil: PerfilMascota,
  alto: number,
  mirada: number,
  salida: PoseMascota,
): void {
  poseNeutra(salida);
  if (u <= 0 || u >= 1) return;
  const P = PARAMETROS_POSE;
  const alturaSalto = perfil.alturaSalto;
  switch (id) {
    case 'saltar':
      salto(salida, u, alturaSalto, P.anticipacion, P.estiron, 0, perfil.elasticidad);
      break;
    case 'saltito':
      salto(
        salida,
        u,
        alturaSalto * P.fraccionSaltito,
        P.anticipacion * 0.7,
        P.estiron * 0.7,
        0,
        perfil.elasticidad,
      );
      break;
    case 'alegria':
      salto(salida, u, alturaSalto, P.anticipacion, P.estiron * 1.2, 0.5, perfil.elasticidad);
      salida.cabezaCabeceo = -0.3 * Math.sin(Math.PI * u);
      break;
    case 'respingo':
      salto(
        salida,
        u,
        alturaSalto * P.fraccionRespingo,
        0.05,
        P.estiron * 1.8,
        0.6,
        perfil.elasticidad,
      );
      break;
    case 'olfatear':
    case 'curiosear': {
      const w = envolvente(u, 0.2);
      salida.cabezaCabeceo = (P.olfateo + 0.12 * Math.sin(2 * Math.PI * 4 * u)) * w;
      salida.cabeceo = P.olfateoCuerpo * w;
      break;
    }
    case 'esconderse':
      escalarAlto(salida, -P.agachada * envolvente(u, 0.2));
      break;
    case 'mirarAlrededor': {
      const barrido = Math.sin(2 * Math.PI * 1.5 * u) * envolvente(u, 0.15);
      salida.cabezaYaw = P.barrido * barrido;
      salida.guinada = 0.25 * barrido;
      break;
    }
    case 'mirarPersonaje': {
      const total = mirada * envolvente(u, 0.25);
      // La cabeza lleva la mayor parte y el cuerpo la acompaña: así se lee aunque la cabeza sea poco visible.
      const cabeza = Math.max(-P.limiteCabeza, Math.min(P.limiteCabeza, total * P.parteCabeza));
      salida.cabezaYaw = cabeza;
      salida.guinada = total - cabeza;
      salida.cabezaCabeceo = -0.08 * envolvente(u, 0.25);
      break;
    }
    case 'girar': {
      const vuelta =
        perfil.pasoGiro > 0 ? enPasos(u, Math.round((2 * Math.PI) / perfil.pasoGiro)) : suave(u);
      salida.guinada = 2 * Math.PI * vuelta;
      break;
    }
    case 'sacudirse': {
      const resto = 1 - u;
      salida.guinada = P.sacudida * Math.sin(2 * Math.PI * 7 * u + 1) * resto;
      salida.alabeo = 0.1 * Math.sin(2 * Math.PI * 7 * u) * resto;
      break;
    }
    case 'rodar': {
      const w = u < 0.3 ? suave(u / 0.3) : u < 0.7 ? 1 : suave((1 - u) / 0.3);
      salida.alabeo = Math.PI * w;
      salida.y = P.alzadaPanza * alto * Math.sin(salida.alabeo / 2) ** 2;
      if (u > 0.3 && u < 0.7) salida.guinada = 0.12 * Math.sin(2 * Math.PI * 4 * u) * w;
      break;
    }
  }
  salida.aleteo *= perfil.aleteo;
}

/** Lo que la pose lee de la conducta (un subconjunto: la conducta cumple esta forma). */
export interface EntradaPose {
  accion: IdAccion | null;
  /** Fase (0..1) de la acción. */
  fase: number;
  echada: boolean;
  /** 0 … 1: qué tan contenta está (mueve la cola). */
  animo: number;
  /** Ángulo (rad) del personaje respecto de hacia dónde mira la mascota. */
  haciaPersonaje: number;
  /** Rumbo visual de la mascota. */
  rumbo: number;
  /** Reloj (s). */
  t: number;
}

/** Resortes y acumuladores de la pose: lo único que persiste entre cuadros. */
export interface EstadoPose {
  estiron: Resorte;
  cabeceo: Resorte;
  alabeo: Resorte;
  echada: Resorte;
  rapidezPrevia: number;
  aceleracion: number;
  rumboPrevio: number;
  giro: number;
  /** 0 … 1: cuánto del rebote y del balanceo del paso tiene ahora. */
  movimiento: number;
  /** Vueltas del paso (0..1). */
  fasePaso: number;
  iniciado: boolean;
  accion: PoseMascota;
}

export const crearEstadoPose = (): EstadoPose => ({
  estiron: crearResorte(),
  cabeceo: crearResorte(),
  alabeo: crearResorte(),
  echada: crearResorte(),
  rapidezPrevia: 0,
  aceleracion: 0,
  rumboPrevio: 0,
  giro: 0,
  movimiento: 0,
  fasePaso: 0,
  iniciado: false,
  accion: crearPose(),
});

const RAPIDEZ_MIN = 0.08;
const EPS = 1e-5;
const limpiar = (r: Resorte) => {
  if (Math.abs(r.x) < EPS && Math.abs(r.v) < EPS * 10) {
    r.x = 0;
    r.v = 0;
  }
};
const acotar = (v: number, tope: number) => Math.max(-tope, Math.min(tope, v));

/**
 * Un cuadro de la pose: el peso y el jugo del movimiento (estirón al arrancar, aplastón al frenar, inclinación
 * en el giro, rebote y balanceo del paso, todo con resortes), la echada, el meneo de cola y la acción en
 * curso. Quieta y sin acción todo vuelve a la pose neutra sin oscilar. No asigna memoria.
 */
export function avanzarPose(
  e: EstadoPose,
  ent: EntradaPose,
  seg: SalidaMascota,
  perfil: PerfilMascota,
  alto: number,
  delta: number,
  salida: PoseMascota,
): void {
  const P = PARAMETROS_POSE;
  const dt = Math.min(0.1, Math.max(1e-4, delta));
  if (!e.iniciado) {
    e.iniciado = true;
    e.rapidezPrevia = seg.rapidez;
    e.rumboPrevio = ent.rumbo;
  }
  e.aceleracion = suavizarExp(e.aceleracion, (seg.rapidez - e.rapidezPrevia) / dt, 0.08, dt);
  e.rapidezPrevia = seg.rapidez;
  e.giro = suavizarExp(e.giro, envolverAngulo(ent.rumbo - e.rumboPrevio) / dt, 0.1, dt);
  e.rumboPrevio = ent.rumbo;

  const rapidez = seg.rapidez < RAPIDEZ_MIN ? 0 : seg.rapidez;
  const pleno = Math.min(1, rapidez / P.rapidezPleno);
  e.movimiento = suavizarExp(e.movimiento, pleno, 0.12, dt);
  if (e.movimiento < EPS) e.movimiento = 0;
  if (rapidez > 0) {
    const ciclos = Math.min(3.5, Math.max(1.2, rapidez / (1.4 * alto)));
    e.fasePaso = (e.fasePaso + ciclos * dt) % 1;
  }

  const { frecuencia, amortiguacion } = P.resorte;
  const vida = 0.6 + 0.8 * perfil.energia;
  resorteSub(
    e.estiron,
    acotar(e.aceleracion * P.gananciaEstiron * vida, P.topeEstiron) * perfil.elasticidad,
    frecuencia,
    amortiguacion,
    dt,
  );
  resorteSub(
    e.cabeceo,
    acotar(e.aceleracion * P.gananciaCabeceo, P.topeCabeceo),
    frecuencia,
    amortiguacion + 0.1,
    dt,
  );
  resorteSub(
    e.alabeo,
    acotar(-e.giro * pleno * P.gananciaGiro, P.topeAlabeo),
    frecuencia * 0.7,
    amortiguacion + 0.2,
    dt,
  );
  resorteCritico(e.echada, ent.echada ? 1 : 0, 0, P.mediaVidaEchada, dt);
  limpiar(e.estiron);
  limpiar(e.cabeceo);
  limpiar(e.alabeo);
  limpiar(e.echada);

  const accion = e.accion;
  if (ent.accion) poseDeAccion(ent.accion, ent.fase, perfil, alto, ent.haciaPersonaje, accion);
  else poseNeutra(accion);

  poseNeutra(salida);
  const ciclo = 2 * Math.PI * e.fasePaso;
  salida.y = accion.y + perfil.rebote * alto * e.movimiento * Math.sin(ciclo) ** 2;
  salida.alabeo = accion.alabeo + e.alabeo.x + perfil.meneo * e.movimiento * Math.sin(ciclo);
  salida.cabeceo = accion.cabeceo + e.cabeceo.x;
  salida.guinada = accion.guinada + 0.5 * perfil.meneo * e.movimiento * Math.cos(ciclo);
  salida.cabezaYaw = accion.cabezaYaw;
  salida.cabezaCabeceo = accion.cabezaCabeceo;
  const alegre = perfil.cola * ent.animo;
  salida.cola = alegre ? alegre * Math.sin(2 * Math.PI * P.frecuenciaCola * ent.t) : 0;
  const aletea = ent.animo
    ? ent.animo * (0.5 + 0.5 * Math.sin(2 * Math.PI * P.frecuenciaAleteo * ent.t))
    : 0;
  salida.aleteo = Math.max(accion.aleteo, perfil.aleteo * aletea);
  salida.sx = accion.sx;
  salida.sy = accion.sy;
  salida.sz = accion.sz;
  // Estirón del paso: a lo largo del avance (z); los lados se ajustan para no cambiar el volumen.
  const largo = 1 + e.estiron.x;
  salida.sz *= largo;
  salida.sx /= Math.sqrt(largo);
  salida.sy /= Math.sqrt(largo);
  // Echada: más baja y más ancha, con el mismo volumen.
  const baja = 1 - e.echada.x * (1 - perfil.alturaEchada);
  salida.sy *= baja;
  salida.sx /= Math.sqrt(baja);
  salida.sz /= Math.sqrt(baja);
}
