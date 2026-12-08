import type { Avatar } from '../../animacion/avatar';
import { ocupado, PELVIS_SENTADA } from '../../animacion/sentarse';

/**
 * Lo que un cuerpo dibujado aparte (un modelo GLB) necesita del avatar propio en cada cuadro. Se llena SOLO
 * leyendo el `Avatar` que ya mueve `avanzarAvatar`: el modelo no es parte de la física, de la cámara ni de la
 * red; lo único que cambia es qué se dibuja.
 */
export interface EstadoPersonaje {
  x: number;
  z: number;
  rumbo: number;
  /** Altura (m) de los pies visibles; sentado, la del piso bajo el asiento. */
  y: number;
  /** Rapidez horizontal (m/s). */
  rapidez: number;
  enSuelo: boolean;
  /** Velocidad vertical (m/s, > 0 sube). */
  vy: number;
  /** Sentándose o sentado (la postura que viaja en la presencia). */
  sentado: boolean;
  /** 0 de pie … 1 sentado: cuánto bajó al asiento (la curva de `sentarse.ts`, sin el rebote). */
  bajada: number;
  /** Altura (m) de la pelvis sentada del asiento vigente (`AsientoAccion.y`); 0 sin asiento. */
  pelvisAsiento: number;
}

export const crearEstadoPersonaje = (): EstadoPersonaje => ({
  x: 0,
  z: 0,
  rumbo: 0,
  y: 0,
  rapidez: 0,
  enSuelo: true,
  vy: 0,
  sentado: false,
  bajada: 0,
  pelvisAsiento: 0,
});

/** Copia el estado del avatar a `salida`. No modifica el avatar ni asigna memoria. */
export function leerEstadoPersonaje(a: Avatar, salida: EstadoPersonaje): void {
  const s = a.sentarse;
  // Misma regla que `yRaiz` en `avanzarAvatar`: baja mientras la máquina de sentarse mueve el cuerpo.
  const bajada = s.asiento && ocupado(s) ? Math.min(1, Math.max(0, s.salida.altura)) : 0;
  const pisoAsiento = s.asiento ? s.asiento.y - PELVIS_SENTADA : a.yCuerpo;
  salida.x = a.x;
  salida.z = a.z;
  salida.rumbo = a.rumbo;
  salida.y = a.yCuerpo + (pisoAsiento - a.yCuerpo) * bajada;
  salida.rapidez = a.velocidad;
  salida.enSuelo = a.enSuelo;
  salida.vy = a.vy;
  salida.sentado = a.estado === 'sentado';
  salida.bajada = bajada;
  salida.pelvisAsiento = s.asiento ? s.asiento.y : 0;
}
