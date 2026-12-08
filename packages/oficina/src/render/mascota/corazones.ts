/**
 * Corazones que flotan sobre la mascota al acariciarla (puro, sin three). Son una ráfaga: cada corazón nace
 * un instante después del anterior, sube meciéndose y se encoge hasta desaparecer. Todo sale de la hora de
 * la ráfaga y del número del corazón, sin estado por corazón.
 */

/** Valores iniciales parametrizables. */
export const PARAMETROS_CORAZONES = {
  /** Corazones de una ráfaga a calidad normal. */
  maximo: 6,
  /** Segundos que vive cada uno y que tarda en nacer el siguiente. */
  vida: 1.7,
  escalonado: 0.14,
  /** Metros que sube sobre la cabeza y cuánto se mece de lado (m). */
  alzada: 0.8,
  deriva: 0.28,
  /** Tamaño (m) máximo. */
  tamano: 0.22,
};

export interface Corazones {
  /** Segundo en que salió la última ráfaga. */
  desde: number;
}

export const crearCorazones = (): Corazones => ({ desde: Number.NEGATIVE_INFINITY });

/** Una caricia: sale una ráfaga nueva (reinicia la que hubiera). */
export function soltarCorazones(e: Corazones, t: number): void {
  e.desde = t;
}

/** Dónde está un corazón respecto de la cabeza: a un lado (`x`), arriba (`y`) y su tamaño. */
export interface PuntoCorazon {
  x: number;
  y: number;
  escala: number;
}

const suave = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** El corazón `i` en el segundo `t`; `false` (sin tocar `salida`) si todavía no nació o ya se fue. */
export function corazon(e: Corazones, i: number, t: number, salida: PuntoCorazon): boolean {
  const { vida, escalonado, alzada, deriva, tamano } = PARAMETROS_CORAZONES;
  const edad = t - e.desde - i * escalonado;
  if (edad < 0 || edad > vida) return false;
  const u = edad / vida;
  salida.y = alzada * (1 - (1 - u) * (1 - u));
  salida.x = deriva * Math.sin(i * 2.1 + edad * 4) * Math.min(1, u * 3);
  // Nace creciendo, se queda y se encoge al final.
  salida.escala = tamano * suave(u / 0.2) * suave((1 - u) / 0.3);
  return true;
}

/** ¿Queda algún corazón de la ráfaga, con `cantidad` corazones? */
export function hayCorazones(e: Corazones, t: number, cantidad: number): boolean {
  const { vida, escalonado } = PARAMETROS_CORAZONES;
  return t - e.desde <= vida + (cantidad - 1) * escalonado;
}
