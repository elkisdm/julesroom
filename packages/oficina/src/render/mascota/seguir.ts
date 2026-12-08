import {
  avanzarAvatar,
  crearAvatar,
  fijarDestino,
  PARAMETROS_AVATAR,
} from '../../animacion/avatar';
import { lineaLibre, puntoLibre } from '../../animacion/colision';
import type { Navegacion } from '../../animacion/navegacion';
import { alturaEn, SIN_SUELO } from '../../escenarios/suelo';
import type { Punto3 } from '../../escenarios/tipos';
import { crearSeguimiento, PARAMETROS_ASISTENTE } from '../asistente/seguimiento';

/** Valores iniciales parametrizables del seguimiento de la mascota; la navegación es la del asistente. */
export const PARAMETROS_MASCOTA = {
  radio: PARAMETROS_ASISTENTE.radio,
  radioRuta: PARAMETROS_ASISTENTE.radioRuta,
  celda: PARAMETROS_ASISTENTE.celda,
  /** Distancia (m) de su puesto al avatar. */
  distancia: 1.2,
  /** Ángulo (rad) entre «justo detrás» y su puesto: más de 0 lo deja a un costado. */
  anguloLado: 0.9,
  /** Más lejos que esto (m) del avatar empieza a caminar hacia su puesto. */
  umbralInicio: 1.9,
  /** Al llegar a esta distancia (m) de su puesto se detiene. */
  llegada: 0.25,
  /** Corre desde esta distancia (m) al avatar, y vuelve a caminar al bajar de `correrHasta`. */
  correrDesde: 4,
  correrHasta: 2.8,
  /** Corre también si el avatar se mueve más rápido que esto (m/s): caminando no lo alcanzaría. */
  velocidadAvatarCorre: 2.4,
  /** Corre (estado) con intención de correr y una rapidez mayor que `velMax` por esta fracción; bajo `velocidadMin` (m/s) está quieta. */
  fraccionCorre: 1.1,
  velocidadMin: 0.08,
  /** Más lejos que esto (m) del avatar, o atascada este tiempo (s), reaparece junto a él. */
  distanciaReaparicion: 12,
  tiempoAtasco: 3,
  /** Cada cuántos segundos reevalúa su puesto, y cuánto (m) debe moverse para pedir una ruta nueva. */
  periodoRuta: 0.3,
  cambioDestino: 0.5,
  /** Diferencia de altura (m) a la que sigue en el mismo piso que el avatar. */
  toleranciaPiso: PARAMETROS_ASISTENTE.toleranciaPiso,
  dtMax: PARAMETROS_ASISTENTE.dtMax,
  /** Locomoción del avatar con una parada más larga: se detiene sin clavarse. */
  locomocion: {
    ...PARAMETROS_AVATAR,
    frenado: 16,
    frenadoCorrer: 12,
    radioLlegada: 0.12,
  },
};

/** Lo que la mascota lee del avatar propio. `velocidad` en m/s; sin ella cuenta como parado. */
export interface UsuarioMascota {
  x: number;
  y: number;
  z: number;
  rumbo: number;
  velocidad?: number;
}

/**
 * Lo que la conducta le pide al seguimiento (`avanzarMascota`): `ninguna` la deja seguir al avatar como
 * siempre; `ir` la manda a un punto (que cruce solo por donde se puede caminar) y se queda ahí; `puesto` la
 * hace volver a su lugar junto al avatar aunque esté dentro del radio en que se queda quieta.
 */
export interface OrdenMascota {
  tipo: 'ninguna' | 'ir' | 'puesto';
  x: number;
  z: number;
}

export interface SalidaMascota {
  x: number;
  /** Altura visible de los pies. */
  y: number;
  z: number;
  /** Hacia dónde mira (convención `atan2(x, z)` del mundo). */
  rumbo: number;
  estado: 'quieto' | 'camina' | 'corre';
  /** m/s reales: la animación escala el paso con ella. */
  rapidez: number;
}

/** Estado de una mascota; el navegador pertenece a esta instancia. */
export function crearMascota(nav: Navegacion, inicio: Punto3) {
  const base = crearSeguimiento(nav, inicio);
  return {
    nav,
    avatar: base.avatar,
    mando: base.mando,
    /** Locomoción vigente: la del avatar, con los topes de rapidez del paso del clip (`fijarTopes`). */
    locomocion: { ...PARAMETROS_MASCOTA.locomocion },
    colocada: false,
    activa: false,
    corriendo: false,
    lado: 1,
    espera: 0,
    atasco: 0,
    puesto: { ...base.origen },
    salida: {
      x: base.avatar.x,
      y: base.avatar.yCuerpo,
      z: base.avatar.z,
      rumbo: 0,
      estado: 'quieto',
      rapidez: 0,
    } as SalidaMascota,
  };
}
export type Mascota = ReturnType<typeof crearMascota>;

/**
 * Limita la rapidez de caminar y de correr (m/s) a lo que el paso de su animación permite sin patinar
 * (`velocidadesMaximas`); un tope mayor que el del avatar no lo sube. Se llama al conocer los clips del
 * modelo: la mascota llega más tarde al avatar que corre y lo alcanza cuando frena.
 */
export function fijarTopes(e: Mascota, topes: { velMax: number; velCorrer: number }): void {
  const base = PARAMETROS_MASCOTA.locomocion;
  e.locomocion.velMax = Math.min(base.velMax, topes.velMax);
  e.locomocion.velCorrer = Math.min(base.velCorrer, topes.velCorrer);
}

/**
 * Un punto libre detrás y a un costado del avatar (el del último costado primero), en su mismo piso y con
 * el camino desde el avatar libre. `false` si no hay ninguno.
 */
function elegirPuesto(e: Mascota, usuario: UsuarioMascota): boolean {
  const p = PARAMETROS_MASCOTA;
  const atras = usuario.rumbo + Math.PI;
  const giros = [
    e.lado * p.anguloLado,
    -e.lado * p.anguloLado,
    0,
    e.lado * 2 * p.anguloLado,
    -e.lado * 2 * p.anguloLado,
  ];
  for (const giro of giros) {
    const x = usuario.x + Math.sin(atras + giro) * p.distancia;
    const z = usuario.z + Math.cos(atras + giro) * p.distancia;
    const suelo = e.nav.suelo;
    const y = suelo ? alturaEn(suelo, x, z, usuario.y) : usuario.y;
    if (y === SIN_SUELO || Math.abs(y - usuario.y) > p.toleranciaPiso) continue;
    if (!puntoLibre(e.nav.mapa, x, z, p.radio, y)) continue;
    if (!lineaLibre(e.nav.mapa, usuario.x, usuario.z, x, z, p.radio, y)) continue;
    Object.assign(e.puesto, { x, y, z });
    if (giro !== 0) e.lado = Math.sign(giro);
    return true;
  }
  return false;
}

/** El punto de una orden `ir` pasa a ser su puesto si es suelo libre y a su altura; `false` si no se puede ir. */
function puestoDeOrden(e: Mascota, orden: OrdenMascota, yActual: number): boolean {
  const p = PARAMETROS_MASCOTA;
  const suelo = e.nav.suelo;
  const y = suelo ? alturaEn(suelo, orden.x, orden.z, yActual) : yActual;
  if (y === SIN_SUELO || Math.abs(y - yActual) > p.toleranciaPiso) return false;
  if (!puntoLibre(e.nav.mapa, orden.x, orden.z, p.radio, y)) return false;
  Object.assign(e.puesto, { x: orden.x, y, z: orden.z });
  return true;
}

/** La coloca de golpe en su puesto, quieta; el cuerpo no cruza la sala: reaparece. */
function reaparecer(e: Mascota, usuario: UsuarioMascota): void {
  e.avatar = crearAvatar(e.puesto.x, e.puesto.z, usuario.rumbo, e.puesto.y);
  e.mando.destino = null;
  e.mando.idDestino++;
  e.activa = false;
  e.corriendo = false;
  e.atasco = 0;
  e.espera = 0;
}

/**
 * Un cuadro: la mascota sigue al avatar con el mismo controlador, rutas y colisión del asistente. Se queda
 * quieta dentro de `umbralInicio`, camina a su puesto (corre si va lejos o el avatar corre) y se detiene al
 * llegar; si queda a `distanciaReaparicion` o se atasca, reaparece junto al avatar. Una `orden` de la conducta
 * cambia a dónde va (`OrdenMascota`) sin duplicar la navegación ni la colisión. Devuelve `e.salida`.
 */
export function avanzarMascota(
  e: Mascota,
  usuario: UsuarioMascota,
  delta: number,
  orden?: OrdenMascota,
): SalidaMascota {
  const p = PARAMETROS_MASCOTA;
  const dt = Math.min(p.dtMax, Math.max(0, delta));
  if (!dt) return e.salida;
  const a = e.avatar;
  const planta = Math.hypot(a.x - usuario.x, a.z - usuario.z);
  const distancia = Math.hypot(planta, a.y - usuario.y);
  e.espera -= dt;

  if (!e.colocada || distancia > p.distanciaReaparicion || e.atasco > p.tiempoAtasco) {
    // Sin puesto libre no se mueve ni reaparece: lo reintenta el cuadro siguiente.
    if (elegirPuesto(e, usuario)) {
      reaparecer(e, usuario);
      e.colocada = true;
    }
  } else {
    const ir = orden?.tipo === 'ir' && puestoDeOrden(e, orden, a.y);
    const quiereMoverse = ir
      ? Math.hypot(a.x - e.puesto.x, a.z - e.puesto.z) > p.llegada
      : planta > p.umbralInicio ||
        Math.abs(a.y - usuario.y) > p.toleranciaPiso ||
        (orden?.tipo === 'puesto' &&
          elegirPuesto(e, usuario) &&
          Math.hypot(a.x - e.puesto.x, a.z - e.puesto.z) > p.llegada);
    if (!e.activa && quiereMoverse) {
      e.activa = true;
      e.espera = 0;
    }
    if (e.activa && e.espera <= 0) {
      e.espera = p.periodoRuta;
      if (ir || elegirPuesto(e, usuario)) {
        const d = e.mando.destino;
        if (!d || Math.hypot(d.x - e.puesto.x, d.z - e.puesto.z) > p.cambioDestino)
          fijarDestino(e.mando, e.puesto.x, e.puesto.z, false, e.puesto.y);
      }
    }
    e.corriendo =
      e.activa &&
      (distancia > p.correrDesde ||
        (e.corriendo && distancia > p.correrHasta) ||
        (usuario.velocidad ?? 0) > p.velocidadAvatarCorre);
    e.mando.correr = e.corriendo;
    a.rutaCorriendo = e.corriendo;
    const { x, z, y } = a;
    avanzarAvatar(a, e.mando, 0, e.nav.mapa, e.nav, e.locomocion, dt);
    a.rutaCorriendo = e.corriendo;
    // La resolución por deslizamiento puede cortar una esquina entre dos puntos libres: se revisa el trayecto.
    if (!lineaLibre(e.nav.mapa, x, z, a.x, a.z, p.radio, y)) {
      a.x = a.loc.x = x;
      a.z = a.loc.z = z;
      a.y = a.yCuerpo = a.ySuelo = y;
      a.velocidad = a.loc.velocidad = 0;
      e.mando.idDestino++;
    }
    const alPuesto = Math.hypot(a.x - e.puesto.x, a.z - e.puesto.z);
    if (e.activa && a.velocidad < p.velocidadMin) {
      if (alPuesto < p.llegada) {
        e.activa = false;
        e.mando.destino = null;
        e.mando.idDestino++;
      } else e.atasco += dt;
    } else e.atasco = 0;
  }

  const s = e.salida;
  // Tras reaparecer, el avatar de la mascota es otro objeto.
  const c = e.avatar;
  s.x = c.x;
  s.y = c.yCuerpo;
  s.z = c.z;
  s.rumbo = c.rumbo;
  s.rapidez = c.velocidad;
  s.estado =
    c.velocidad < p.velocidadMin
      ? 'quieto'
      : e.corriendo && c.velocidad > e.locomocion.velMax * p.fraccionCorre
        ? 'corre'
        : 'camina';
  return s;
}
