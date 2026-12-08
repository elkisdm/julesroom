import { lineaLibre, puntoLibre } from '../../animacion/colision';
import type { MapaColision } from '../../animacion/colision';
import { envolverAngulo, suavizarAnguloExp } from '../../animacion/resorte';
import type { Azar } from '../../azar';
import { ACCIONES_REPOSO } from './perfil';
import type { AccionReposo, PerfilMascota } from './perfil';
import { duracionSalto, PARAMETROS_POSE } from './pose';
import type { IdAccion } from './pose';
import { PARAMETROS_MASCOTA } from './seguir';
import type { OrdenMascota, SalidaMascota } from './seguir';

/**
 * Qué hace la mascota y cuándo (puro, sin three ni React). Es una máquina de estados que lee, en cada cuadro,
 * al personaje y el seguimiento (`seguir.ts`) y decide: hacia dónde mira, qué acción corta hace y en qué
 * fase va, si está echada, qué ánimo tiene y qué orden le da al seguimiento (ir a un punto, volver a su
 * puesto). No navega ni choca por su cuenta: eso lo sigue haciendo `seguir.ts`. La pose del cuerpo sale de
 * `pose.ts` a partir de este estado.
 */

/** Valores iniciales parametrizables de la conducta. */
export const PARAMETROS_CONDUCTA = {
  dtMax: 0.1,
  /** Segundos quieta antes de girar hasta mirar donde mira el personaje, y media vida (s) de ese giro. */
  esperaAlinear: 0.5,
  mediaVidaRumbo: 0.2,
  /** Media vida (s) del giro mientras camina, y segundos entre un giro marcado y el siguiente (`pasoGiro`). */
  mediaVidaRumboMarcha: 0.06,
  mediaVidaPaso: 0.07,
  pausaPaso: 0.18,
  /** Rapidez (m/s) bajo la cual el personaje cuenta como quieto. */
  velocidadQuieto: 0.15,
  /** Segundos con el personaje quieto, y con ella quieta, antes de hacer cosas por su cuenta. */
  esperaReposo: 1.8,
  quietaMin: 0.6,
  /** Rapidez (m/s) del personaje que cuenta como correr y segundos corriendo para alegrarse al parar. */
  velocidadCorrer: 2.4,
  tiempoCorriendo: 0.8,
  /** Cuánto espera (s) para saltar de alegría hasta que ella también se detiene. */
  esperaAlegria: 1.5,
  /** Más lejos que esto (m) está «lejos»; al volver a menos de `distanciaReencuentro` se alegra. */
  distanciaLejos: 5,
  distanciaReencuentro: 2.4,
  /** Un salto de posición mayor que esto (m) en un cuadro es que reapareció junto al personaje. */
  saltoReaparicion: 2.5,
  /** Susto: rapidez (m/s) del personaje, distancia base (m), rapidez de cierre (m/s) y espera entre sustos (s). */
  velocidadSusto: 3.5,
  radioSusto: 1.1,
  cierreSusto: 1.5,
  enfriamientoSusto: 4,
  /** Segundos sin acariciar tras los que la secuencia de respuestas vuelve a empezar. */
  reinicioCaricia: 5,
  /** Segundos que tarda el ánimo en apagarse. */
  duracionAnimo: 2.5,
  /** Excursiones: distancia (m) al punto a curiosear, tope (m) al personaje, intentos y tiempos (s). */
  excursion: {
    min: 1,
    max: 2,
    topeAvatar: 3,
    intentos: 6,
    tiempoIr: 4,
    tiempoVolver: 4,
    estar: 1.6,
    esconderse: 2.2,
    /** Distancia (m) detrás del personaje a la que se esconde. */
    detras: 0.55,
  },
  /** Si el personaje se mueve más rápido que esto (m/s) abandona la excursión. */
  velocidadAbandono: 0.4,
  /** Al sentarse el personaje: segundos máximos para llegar a su lado y distancia (m) que cuenta como llegar. */
  tiempoAcercar: 7,
  llegadaLado: 0.5,
  /** Segundos base de cada acción (los saltos salen de su altura); se dividen por la energía. */
  duraciones: {
    mirarAlrededor: 2.6,
    olfatear: 1.9,
    sacudirse: 0.8,
    girar: 1,
    girarPasos: 1.6,
    mirarPersonaje: 1.8,
    rodar: 1.8,
    extraAlegria: 0.15,
  },
};

/** Lo que la conducta lee del personaje; `EstadoAvatar` de `Acciones.tsx` cumple esta forma. */
export interface AvatarConducta {
  x: number;
  y: number;
  z: number;
  rumbo: number;
  /** Rapidez (m/s). */
  velocidad: number;
  estado: 'de-pie' | 'sentado';
  /** Sube con cada salto del personaje. */
  saltos: number;
}

/** Preguntas al mundo: ¿cabe ahí? ¿se llega en línea recta? */
export interface MundoConducta {
  libre(x: number, z: number, y: number): boolean;
  camino(x0: number, z0: number, x1: number, z1: number, y: number): boolean;
}

/** El mundo de una mascota: su mapa de colisión con el margen de su ruta. */
export function mundoDeMapa(mapa: MapaColision): MundoConducta {
  const r = PARAMETROS_MASCOTA.radioRuta;
  return {
    libre: (x, z, y) => puntoLibre(mapa, x, z, r, y),
    camino: (x0, z0, x1, z1, y) => lineaLibre(mapa, x0, z0, x1, z1, r, y),
  };
}

export interface EntradaConducta {
  avatar: AvatarConducta;
  /** El seguimiento, ya avanzado este cuadro. */
  seg: SalidaMascota;
  /** Sube con cada pulsación de E sobre la mascota. */
  caricias: number;
  mundo: MundoConducta;
  /** `prefers-reduced-motion`: solo gestos calmados, sin saltos ni giros. */
  reducido: boolean;
}

export type Tramo = 'ir' | 'estar' | 'volver';

export interface Conducta {
  perfil: PerfilMascota;
  azar: Azar;
  /** Reloj propio (s). */
  t: number;
  accion: IdAccion | null;
  /** Fase (0..1) de la acción; en una excursión, solo mientras está en el punto. */
  fase: number;
  tramo: Tramo | null;
  /** 1 autónoma, 2 reacción, 3 caricia: una acción solo se interrumpe por otra de igual o mayor prioridad. */
  prioridad: number;
  tAccion: number;
  duracion: number;
  /** Rumbo visual (rad) con el que se dibuja. */
  rumbo: number;
  rumboMeta: number;
  /** Ángulo (rad) del personaje respecto de hacia dónde mira ahora. */
  haciaPersonaje: number;
  echada: boolean;
  acercando: boolean;
  /** 0 … 1: contenta; mueve la cola. */
  animo: number;
  /** Sube con cada caricia: quien dibuja suelta corazones al verlo cambiar. */
  corazones: number;
  /** Orden para el seguimiento este cuadro. */
  orden: OrdenMascota;
  /** Punto de la excursión o del lugar a su lado. */
  destino: { x: number; z: number };
  tTramo: number;
  quieta: number;
  avatarQuieto: number;
  corriendo: number;
  hastaSiguiente: number;
  ultima: IdAccion | null;
  imitarEn: number;
  alegriaHasta: number;
  saltosVistos: number;
  cariciasVistas: number;
  indiceCaricia: number;
  ultimaCaricia: number;
  tAcercando: number;
  /** Si hay un punto libre a su lado (`destino`) para echarse; si no, vuelve a su puesto. */
  hayLado: boolean;
  lejos: boolean;
  distancia: number;
  x: number;
  z: number;
  enfriamiento: number;
  esperaPaso: number;
  iniciado: boolean;
}

export function crearConducta(perfil: PerfilMascota, azar: Azar): Conducta {
  return {
    perfil,
    azar,
    t: 0,
    accion: null,
    fase: 0,
    tramo: null,
    prioridad: 0,
    tAccion: 0,
    duracion: 1,
    rumbo: 0,
    rumboMeta: 0,
    haciaPersonaje: 0,
    echada: false,
    acercando: false,
    animo: 0,
    corazones: 0,
    orden: { tipo: 'ninguna', x: 0, z: 0 },
    destino: { x: 0, z: 0 },
    tTramo: 0,
    quieta: 0,
    avatarQuieto: 0,
    corriendo: 0,
    hastaSiguiente: 0,
    ultima: null,
    imitarEn: Infinity,
    alegriaHasta: Infinity,
    saltosVistos: 0,
    cariciasVistas: 0,
    indiceCaricia: 0,
    ultimaCaricia: Number.NEGATIVE_INFINITY,
    tAcercando: 0,
    hayLado: false,
    lejos: false,
    distancia: 0,
    x: 0,
    z: 0,
    enfriamiento: 0,
    esperaPaso: 0,
    iniciado: false,
  };
}

/** Gestos con salto o giro: con movimiento reducido se cambian por mirar al personaje. */
const BRUSCAS: ReadonlySet<IdAccion> = new Set<IdAccion>([
  'saltito',
  'girar',
  'sacudirse',
  'rodar',
  'saltar',
  'alegria',
  'respingo',
]);
/** Lo único que hace echada. */
const ECHADA: ReadonlySet<AccionReposo> = new Set<AccionReposo>([
  'mirarAlrededor',
  'mirarPersonaje',
]);

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

function duracionDe(c: Conducta, id: IdAccion): number {
  const { perfil } = c;
  const D = PARAMETROS_CONDUCTA.duraciones;
  const P = PARAMETROS_POSE;
  let base: number;
  switch (id) {
    case 'saltar':
      base = duracionSalto(perfil.alturaSalto);
      break;
    case 'alegria':
      base = duracionSalto(perfil.alturaSalto) + D.extraAlegria;
      break;
    case 'saltito':
      base = duracionSalto(perfil.alturaSalto * P.fraccionSaltito);
      break;
    case 'respingo':
      base = duracionSalto(perfil.alturaSalto * P.fraccionRespingo);
      break;
    case 'girar':
      base = perfil.pasoGiro > 0 ? D.girarPasos : D.girar;
      break;
    case 'curiosear':
    case 'esconderse':
      base = PARAMETROS_CONDUCTA.excursion.estar;
      break;
    default:
      base = D[id];
  }
  return base / (0.7 + 0.6 * perfil.energia);
}

function terminar(c: Conducta): void {
  c.ultima = c.accion;
  c.accion = null;
  c.fase = 0;
  c.tramo = null;
  c.prioridad = 0;
  c.orden.tipo = 'ninguna';
  c.hastaSiguiente = c.t + lerp(c.perfil.pausa.min, c.perfil.pausa.max, c.azar());
}

function empezar(c: Conducta, id: IdAccion, prioridad: number): void {
  c.accion = id;
  c.fase = 0;
  c.tramo = null;
  c.prioridad = prioridad;
  c.tAccion = 0;
  c.duracion = duracionDe(c, id);
  c.orden.tipo = 'ninguna';
}

/** Un punto libre a 1–2 m de donde está (y a un paso del personaje) y al que se llega en línea recta. */
function buscarCuriosear(c: Conducta, ent: EntradaConducta): boolean {
  const X = PARAMETROS_CONDUCTA.excursion;
  const { seg, avatar, mundo } = ent;
  const alcance = lerp(0.75, 1, c.perfil.curiosidad);
  for (let i = 0; i < X.intentos; i++) {
    const ang = c.azar() * 2 * Math.PI;
    const d = lerp(X.min, X.max, c.azar()) * alcance;
    const x = seg.x + Math.sin(ang) * d;
    const z = seg.z + Math.cos(ang) * d;
    if (Math.hypot(x - avatar.x, z - avatar.z) > X.topeAvatar) continue;
    if (!mundo.libre(x, z, seg.y) || !mundo.camino(seg.x, seg.z, x, z, seg.y)) continue;
    c.destino.x = x;
    c.destino.z = z;
    return true;
  }
  return false;
}

/** Detrás del personaje, donde se esconde. */
function buscarEscondite(c: Conducta, ent: EntradaConducta): boolean {
  const { seg, avatar, mundo } = ent;
  const d = PARAMETROS_CONDUCTA.excursion.detras;
  const x = avatar.x - Math.sin(avatar.rumbo) * d;
  const z = avatar.z - Math.cos(avatar.rumbo) * d;
  if (!mundo.libre(x, z, seg.y)) return false;
  c.destino.x = x;
  c.destino.z = z;
  return true;
}

/** Empieza una excursión (`curiosear`, `esconderse`); `false` si no hay adónde ir. */
function empezarExcursion(
  c: Conducta,
  id: 'curiosear' | 'esconderse',
  ent: EntradaConducta,
): boolean {
  if (!(id === 'curiosear' ? buscarCuriosear(c, ent) : buscarEscondite(c, ent))) return false;
  empezar(c, id, 1);
  c.tramo = 'ir';
  c.tTramo = 0;
  return true;
}

/** Giros (rad) respecto del costado y distancias extra (m) que prueba para echarse al lado del personaje. */
const GIROS_LADO = [0, 0.6, -0.6, 1.2, 2.4];
const EXTRAS_LADO = [0, 0.35];

/** Su lugar al lado del personaje sentado, del costado donde ella está; `false` si no hay uno libre. */
function buscarLado(c: Conducta, ent: EntradaConducta): boolean {
  const { seg, avatar, mundo } = ent;
  const lado =
    Math.sign(
      (seg.x - avatar.x) * Math.cos(avatar.rumbo) - (seg.z - avatar.z) * Math.sin(avatar.rumbo),
    ) || 1;
  const d = c.perfil.acercamiento;
  for (const giro of GIROS_LADO) {
    const ang = avatar.rumbo + lado * (Math.PI / 2 + giro);
    for (const extra of EXTRAS_LADO) {
      const x = avatar.x + Math.sin(ang) * (d + extra);
      const z = avatar.z + Math.cos(ang) * (d + extra);
      if (!mundo.libre(x, z, seg.y)) continue;
      c.destino.x = x;
      c.destino.z = z;
      return true;
    }
  }
  return false;
}

function pesoDe(c: Conducta, a: AccionReposo, reducido: boolean): number {
  const { perfil } = c;
  let w = perfil.pesos[a];
  if (c.echada && !ECHADA.has(a)) return 0;
  if (reducido && BRUSCAS.has(a)) return 0;
  if (a === 'curiosear') w *= 0.4 + 1.2 * perfil.curiosidad;
  else if (a === 'olfatear' || a === 'mirarAlrededor') w *= 0.5 + perfil.curiosidad;
  else if (a === 'saltito' || a === 'girar' || a === 'sacudirse') w *= 0.5 + perfil.energia;
  return a === c.ultima ? w * 0.15 : w;
}

/** Elige una acción de reposo al azar según los pesos del perfil; `false` si no pudo empezar ninguna. */
function elegirReposo(c: Conducta, ent: EntradaConducta): boolean {
  let descartadas = 0;
  for (let intento = 0; intento < ACCIONES_REPOSO.length; intento++) {
    let total = 0;
    for (let i = 0; i < ACCIONES_REPOSO.length; i++)
      if (!(descartadas & (1 << i))) total += pesoDe(c, ACCIONES_REPOSO[i]!, ent.reducido);
    if (total <= 0) return false;
    let tirada = c.azar() * total;
    let elegida = -1;
    for (let i = 0; i < ACCIONES_REPOSO.length; i++) {
      if (descartadas & (1 << i)) continue;
      tirada -= pesoDe(c, ACCIONES_REPOSO[i]!, ent.reducido);
      elegida = i;
      if (tirada < 0) break;
    }
    const id = ACCIONES_REPOSO[elegida]!;
    if (id === 'curiosear' || id === 'esconderse') {
      if (empezarExcursion(c, id, ent)) return true;
      descartadas |= 1 << elegida;
      continue;
    }
    empezar(c, id, 1);
    return true;
  }
  return false;
}

/** Empieza una reacción si no hay otra más importante en curso. */
function reaccionar(c: Conducta, id: IdAccion, prioridad: number, reducido: boolean): void {
  if (prioridad < c.prioridad) return;
  empezar(c, reducido && BRUSCAS.has(id) ? 'mirarPersonaje' : id, prioridad);
}

/** La excursión en curso: ir, quedarse un momento y volver a su puesto. */
function avanzarExcursion(c: Conducta, ent: EntradaConducta, dt: number): void {
  const X = PARAMETROS_CONDUCTA.excursion;
  const { seg } = ent;
  c.tTramo += dt;
  if (c.tramo === 'ir') {
    c.orden.tipo = 'ir';
    c.orden.x = c.destino.x;
    c.orden.z = c.destino.z;
    const llegó =
      Math.hypot(seg.x - c.destino.x, seg.z - c.destino.z) < PARAMETROS_MASCOTA.llegada + 0.15;
    if (llegó || c.tTramo > X.tiempoIr) {
      c.tramo = llegó ? 'estar' : 'volver';
      c.tTramo = 0;
    }
  } else if (c.tramo === 'estar') {
    c.duracion =
      (c.accion === 'esconderse' ? X.esconderse : X.estar) / (0.7 + 0.6 * c.perfil.energia);
    c.fase = Math.min(1, c.tTramo / c.duracion);
    if (c.fase >= 1) {
      c.tramo = 'volver';
      c.tTramo = 0;
      c.fase = 0;
    }
  } else if (c.tramo === 'volver') {
    c.orden.tipo = 'puesto';
    if ((seg.estado === 'quieto' && c.tTramo > 0.3) || c.tTramo > X.tiempoVolver) terminar(c);
  }
}

/** Hacia dónde mira de cuerpo entero: sigue su camino al andar y, quieta, acaba mirando como el personaje. */
function avanzarRumbo(c: Conducta, ent: EntradaConducta, dt: number): void {
  const C = PARAMETROS_CONDUCTA;
  const { seg, avatar } = ent;
  if (seg.estado !== 'quieto') {
    c.rumboMeta = seg.rumbo;
    c.rumbo = suavizarAnguloExp(c.rumbo, seg.rumbo, C.mediaVidaRumboMarcha, dt);
    return;
  }
  if (c.quieta < C.esperaAlinear) {
    c.rumboMeta = c.rumbo;
    return;
  }
  const paso = c.perfil.pasoGiro;
  if (paso <= 0) {
    c.rumboMeta = avatar.rumbo;
    c.rumbo = suavizarAnguloExp(
      c.rumbo,
      avatar.rumbo,
      C.mediaVidaRumbo / (0.5 + c.perfil.energia),
      dt,
    );
    return;
  }
  // Giros marcados: un ángulo cada vez, con una pausa corta entre uno y otro.
  c.esperaPaso = Math.max(0, c.esperaPaso - dt);
  if (Math.abs(envolverAngulo(c.rumboMeta - c.rumbo)) < 0.06 && c.esperaPaso === 0) {
    const error = envolverAngulo(avatar.rumbo - c.rumbo);
    if (Math.abs(error) > 0.05) {
      c.rumboMeta = c.rumbo + Math.sign(error) * Math.min(paso, Math.abs(error));
      c.esperaPaso = C.pausaPaso;
    }
  }
  c.rumbo = suavizarAnguloExp(c.rumbo, c.rumboMeta, C.mediaVidaPaso, dt);
}

/**
 * Un cuadro de conducta: `ent.seg` es el seguimiento ya avanzado y el resultado queda en `c` (la acción y su
 * fase, el rumbo, el ánimo, la orden para el próximo cuadro). No asigna memoria.
 */
export function avanzarConducta(c: Conducta, ent: EntradaConducta, delta: number): void {
  const C = PARAMETROS_CONDUCTA;
  const dt = Math.min(C.dtMax, Math.max(0, delta));
  if (!dt) return;
  const { avatar: av, seg } = ent;
  const { perfil } = c;
  if (!c.iniciado) {
    c.iniciado = true;
    c.rumbo = c.rumboMeta = seg.rumbo;
    c.saltosVistos = av.saltos;
    c.cariciasVistas = ent.caricias;
    c.x = seg.x;
    c.z = seg.z;
  }
  c.t += dt;
  const distancia = Math.hypot(av.x - seg.x, av.z - seg.z);
  const cierre = (c.distancia - distancia) / dt;
  c.distancia = distancia;
  c.quieta = seg.estado === 'quieto' ? c.quieta + dt : 0;
  const avatarQuieto = av.velocidad < C.velocidadQuieto;
  c.avatarQuieto = avatarQuieto ? c.avatarQuieto + dt : 0;
  c.animo = Math.max(0, c.animo - dt / C.duracionAnimo);
  c.enfriamiento = Math.max(0, c.enfriamiento - dt);
  c.haciaPersonaje = envolverAngulo(Math.atan2(av.x - seg.x, av.z - seg.z) - c.rumbo);

  // El personaje se sienta: se acerca y se echa; se levanta cuando él se levanta.
  if (av.estado === 'sentado') {
    if (!c.echada && !c.acercando) {
      c.acercando = true;
      c.tAcercando = 0;
      c.hayLado = buscarLado(c, ent);
      if (c.accion) terminar(c);
      c.imitarEn = Infinity;
    }
    if (c.acercando) {
      c.tAcercando += dt;
      c.orden.tipo = c.hayLado ? 'ir' : 'puesto';
      c.orden.x = c.destino.x;
      c.orden.z = c.destino.z;
      const llegó = c.hayLado
        ? Math.hypot(seg.x - c.destino.x, seg.z - c.destino.z) < C.llegadaLado
        : distancia < PARAMETROS_MASCOTA.distancia + 0.8;
      if ((llegó && seg.estado === 'quieto') || c.tAcercando > C.tiempoAcercar) {
        c.echada = true;
        c.acercando = false;
        c.orden.tipo = 'ninguna';
      }
    }
  } else if (c.echada || c.acercando) {
    c.echada = false;
    c.acercando = false;
    c.orden.tipo = 'ninguna';
    c.animo = Math.max(c.animo, 0.5);
  }

  // Imitar el salto del personaje, con su retraso.
  if (av.saltos !== c.saltosVistos) {
    c.saltosVistos = av.saltos;
    if (!c.echada && !c.acercando && !ent.reducido && c.imitarEn === Infinity)
      c.imitarEn = c.t + perfil.retrasoImitar;
  }
  if (c.imitarEn <= c.t) {
    c.imitarEn = Infinity;
    reaccionar(c, 'saltar', 2, ent.reducido);
  }

  // Caricia: responde según la secuencia del perfil y suelta corazones.
  if (ent.caricias !== c.cariciasVistas) {
    c.cariciasVistas = ent.caricias;
    c.corazones++;
    c.animo = 1;
    if (c.t - c.ultimaCaricia > C.reinicioCaricia) c.indiceCaricia = 0;
    c.ultimaCaricia = c.t;
    const respuesta = perfil.caricias[c.indiceCaricia % perfil.caricias.length]!;
    c.indiceCaricia++;
    reaccionar(c, respuesta, 3, ent.reducido);
  }

  // Alegría: tras correr el personaje y detenerse, o al reencontrarse tras quedar lejos.
  if (av.velocidad > C.velocidadCorrer) c.corriendo += dt;
  else if (avatarQuieto) {
    if (c.corriendo >= C.tiempoCorriendo && c.alegriaHasta === Infinity)
      c.alegriaHasta = c.t + C.esperaAlegria;
    c.corriendo = 0;
  } else if (av.velocidad < C.velocidadCorrer * 0.6) c.corriendo = 0;
  if (distancia > C.distanciaLejos) c.lejos = true;
  else if (c.lejos && distancia < C.distanciaReencuentro) {
    c.lejos = false;
    if (c.alegriaHasta === Infinity) c.alegriaHasta = c.t + C.esperaAlegria;
  }
  if (Math.hypot(seg.x - c.x, seg.z - c.z) > C.saltoReaparicion) {
    c.lejos = false;
    c.alegriaHasta = c.t;
  }
  c.x = seg.x;
  c.z = seg.z;
  if (c.alegriaHasta !== Infinity && (seg.estado === 'quieto' || c.alegriaHasta <= c.t)) {
    c.alegriaHasta = Infinity;
    if (!c.echada) {
      c.animo = 1;
      reaccionar(c, 'alegria', 2, ent.reducido);
    }
  }

  // Susto: el personaje pasa corriendo muy cerca de ella, quieta.
  const radioSusto = C.radioSusto * (0.5 + perfil.nerviosismo);
  if (
    av.velocidad > C.velocidadSusto &&
    distancia < radioSusto &&
    cierre > C.cierreSusto &&
    seg.estado === 'quieto' &&
    !c.echada &&
    c.enfriamiento === 0
  ) {
    c.enfriamiento = C.enfriamientoSusto;
    c.animo = 0;
    reaccionar(c, 'respingo', 2, ent.reducido);
  }

  // La acción en curso.
  if (c.accion) {
    if (c.tramo) {
      if (av.velocidad > C.velocidadAbandono) terminar(c);
      else avanzarExcursion(c, ent, dt);
    } else {
      c.tAccion += dt;
      c.fase = Math.min(1, c.tAccion / c.duracion);
      if (c.tAccion >= c.duracion) terminar(c);
    }
  }

  // Vida propia: con el personaje quieto un rato, elige otra acción corta.
  if (
    !c.accion &&
    !c.acercando &&
    c.imitarEn === Infinity &&
    c.alegriaHasta === Infinity &&
    c.t >= c.hastaSiguiente &&
    c.avatarQuieto >= C.esperaReposo &&
    c.quieta >= C.quietaMin
  )
    elegirReposo(c, ent);

  avanzarRumbo(c, ent, dt);
}
