import type { RolClip } from '../modelos/clips';

/**
 * Valores iniciales parametrizables de cómo se anima un modelo GLB que hace de avatar propio. Las rapideces
 * son del avatar real (`PARAMETROS_AVATAR`: camina a 2,3 m/s y corre a 4,8 m/s).
 */
export const PARAMETROS_PERSONAJE = {
  /** Bajo esta rapidez (m/s) está quieto: reposo. */
  umbralQuieto: 0.15,
  /** Desde esta rapidez (m/s) corre; una vez corriendo, sigue haciéndolo hasta `umbralCorrer − histeresisCorrer`. */
  umbralCorrer: 3.4,
  histeresisCorrer: 0.6,
  /**
   * Ciclos de caminar y de correr. `velocidadPaso` es la rapidez (m/s) a la que el pie apoyado no se
   * desliza con el clip a ritmo normal (medida en los clips de Tripo con el modelo a 1,7 m); la escala de
   * tiempo es rapidez / velocidadPaso, acotada a [escalaMin, escalaMax] para que el cuerpo no se desboque:
   * los clips son de zancada corta y, sin tope, a 2,3 m/s moverían las piernas ~5 veces más rápido.
   */
  caminar: { velocidadPaso: 0.45, escalaMin: 0.6, escalaMax: 3.3 },
  correr: { velocidadPaso: 1.5, escalaMin: 0.8, escalaMax: 2 },
  /**
   * Clips de una sola vez. `inicio` y `tope` son segundos DEL CLIP: entra en `inicio` y se queda en `tope`.
   * El de salto dura 2,2 s y el avatar está en el aire 0,55 s: se toma su tramo de despegue y vuelo.
   * El de caída termina con el personaje en el piso: solo sirve su primer tramo. El de sentarse ya empieza
   * sentado: se queda en una postura estable en lugar de en el último de sus 7 s. `hundimiento` (m) es
   * cuánto se deja entrar al cuerpo sentado en el cojín: el asiento cede, así que lo más bajo del cuerpo
   * (glúteos y muslos, medido del propio modelo) queda esa distancia bajo la cara del asiento.
   */
  saltar: { escala: 3, inicio: 0, tope: 0.9 },
  caer: { escala: 1, inicio: 0, tope: 0.7 },
  sentar: { inicio: 0, tope: 1.2, hundimiento: 0.03 },
  /** Segundos de fundido al entrar a cada tipo de clip. */
  fundido: { movimiento: 0.2, aire: 0.15 },
};

/**
 * La pelvis sentada de un asiento (`AsientoAccion.y`) está 1 cm sobre la cara del asiento (el cojín se hunde bajo
 * ella, ver `render/casa/ambientes/asientos.ts`).
 */
const PELVIS_SOBRE_LA_CARA = 0.01;

/** Lo que decide qué suena: la entrada de cada cuadro. */
export interface EntradaAnimacion {
  /** Rapidez horizontal del avatar (m/s). */
  rapidez: number;
  /** Apoyado en una superficie (no saltando ni cayendo). */
  enSuelo: boolean;
  /** Velocidad vertical (m/s, > 0 sube). */
  vy: number;
  /** Sentándose o sentado. */
  sentado: boolean;
}

export interface PlanAnimacion {
  /** El rol del clip que suena (tras degradar por los que falten). */
  rol: RolClip;
  /** Velocidad de reproducción. */
  escalaTiempo: number;
  /** `false`: una vez y se queda en el último cuadro permitido. */
  enBucle: boolean;
  /** Segundos de fundido al entrar. */
  fundido: number;
  /** Segundo del clip en que entra, y hasta dónde puede llegar (`null`: hasta su final). */
  inicio: number;
  tope: number | null;
  /** Detenido en su primer cuadro (no hay clip de reposo): se usa un ciclo de caminar sin avanzar. */
  congelada: boolean;
}

/**
 * Rapidez natural (m/s) de los clips de caminar y de correr medida del propio modelo (`medirZancada`): la
 * que cubre a ritmo normal sin deslizar el pie apoyado. Con ella se sustituye `velocidadPaso`; `null` o 0
 * (no se pudo medir) dejan la constante.
 */
export type PasosMedidos = Partial<Record<'caminar' | 'correr', number | null>>;

const ciclo = (
  rol: RolClip,
  rapidez: number,
  {
    velocidadPaso,
    escalaMin,
    escalaMax,
  }: { velocidadPaso: number; escalaMin: number; escalaMax: number },
  medido?: number | null,
): PlanAnimacion => ({
  rol,
  escalaTiempo: Math.min(escalaMax, Math.max(escalaMin, rapidez / (medido || velocidadPaso))),
  enBucle: true,
  fundido: PARAMETROS_PERSONAJE.fundido.movimiento,
  inicio: 0,
  tope: null,
  congelada: false,
});

function reposo(disponibles: ReadonlySet<RolClip>): PlanAnimacion | null {
  const fundido = PARAMETROS_PERSONAJE.fundido.movimiento;
  if (disponibles.has('reposo'))
    return {
      rol: 'reposo',
      escalaTiempo: 1,
      enBucle: true,
      fundido,
      inicio: 0,
      tope: null,
      congelada: false,
    };
  if (disponibles.has('caminar'))
    return {
      rol: 'caminar',
      escalaTiempo: 0,
      enBucle: true,
      fundido,
      inicio: 0,
      tope: null,
      congelada: true,
    };
  return null;
}

function enElSuelo(
  rapidez: number,
  disponibles: ReadonlySet<RolClip>,
  anterior: RolClip | null,
  pasos: PasosMedidos,
): PlanAnimacion | null {
  const P = PARAMETROS_PERSONAJE;
  if (rapidez < P.umbralQuieto) return reposo(disponibles);
  const umbral = anterior === 'correr' ? P.umbralCorrer - P.histeresisCorrer : P.umbralCorrer;
  if (rapidez >= umbral && disponibles.has('correr'))
    return ciclo('correr', rapidez, P.correr, pasos.correr);
  if (disponibles.has('caminar')) return ciclo('caminar', rapidez, P.caminar, pasos.caminar);
  return reposo(disponibles);
}

/** Un clip de una sola vez: entra en `inicio` y se queda en `tope`. */
const unaVez = (
  rol: RolClip,
  escalaTiempo: number,
  tramo: { inicio: number; tope: number },
  fundido: number,
): PlanAnimacion => ({
  rol,
  escalaTiempo,
  enBucle: false,
  fundido,
  inicio: tramo.inicio,
  tope: tramo.tope,
  congelada: false,
});

/**
 * Qué clip suena en este cuadro, a qué velocidad, si va en bucle y con qué fundido, según el estado del
 * avatar y los clips que trae el modelo. `anterior` (el rol que sonaba) da histéresis al paso de caminar a
 * correr. Sentado es reposo (la postura de sentarse va aparte, `planSentado`); en el aire manda sobre la
 * rapidez (el salto en carrera es un salto); en el suelo la zancada se escala con la rapidez real. Lo que
 * falta se degrada: sin caída suena el salto (y al revés), sin correr el caminar, sin caminar el reposo.
 * `null`: el modelo no trae nada útil.
 */
export function elegirAnimacionPersonaje(
  entrada: EntradaAnimacion,
  disponibles: ReadonlySet<RolClip>,
  anterior: RolClip | null,
  pasos: PasosMedidos = {},
): PlanAnimacion | null {
  const P = PARAMETROS_PERSONAJE;
  // Sentado, el cuerpo de base es el de reposo: la postura de sentarse (`planSentado`) se mezcla encima.
  if (entrada.sentado) return reposo(disponibles);
  if (!entrada.enSuelo) {
    const sube = entrada.vy > 0;
    const orden = sube ? (['saltar', 'caer'] as const) : (['caer', 'saltar'] as const);
    const rol = orden.find((r) => disponibles.has(r));
    if (rol) return unaVez(rol, P[rol].escala, P[rol], P.fundido.aire);
  }
  return enElSuelo(entrada.rapidez, disponibles, anterior, pasos);
}

/**
 * La postura de sentarse: el clip una sola vez, en su tramo estable. No se elige con el resto: el cuerpo la
 * mezcla sobre la animación de base con el peso `bajada` (0 de pie … 1 sentado), de modo que las piernas se
 * pliegan al mismo ritmo en que el cuerpo baja y se desliza al asiento, y no antes. Sin fundido propio: lo da
 * el peso. `null` si el modelo no trae el clip.
 */
export function planSentado(disponibles: ReadonlySet<RolClip>): PlanAnimacion | null {
  if (!disponibles.has('sentar')) return null;
  return unaVez('sentar', 1, PARAMETROS_PERSONAJE.sentar, 0);
}

/**
 * Altura (m) del mundo a la que debe quedar la CADERA del modelo sentado para que lo más bajo de su cuerpo
 * (`apoyo`: lo que la cadera queda sobre sus glúteos y muslos en la pose sentada, medido del propio modelo)
 * descanse en la cara del asiento, menos el hundimiento del cojín. `pelvisAsiento` es la altura de la pelvis
 * sentada del asiento (`AsientoAccion.y`).
 */
export function caderaDelAsiento(pelvisAsiento: number, apoyo: number): number {
  return pelvisAsiento - PELVIS_SOBRE_LA_CARA + apoyo - PARAMETROS_PERSONAJE.sentar.hundimiento;
}

/**
 * Altura (m) a la que va el origen del modelo (sus pies). De pie son los pies del avatar (`yBase`). Al sentarse
 * (`bajada` 0..1) la CADERA del mundo va en línea recta de donde estaba de pie (`caderaDePie`, sobre los pies)
 * a `caderaAsiento`, sea cual sea la pose que se esté mezclando (`caderaLocal`: la altura de su cadera sobre el
 * origen): así no se hunde bajo el asiento a medio camino ni rebota al levantarse, y al estar sentado la
 * cadera queda exactamente donde `caderaDelAsiento` la pide, con las proporciones que tenga el modelo.
 */
export function alturaDelGrupo(p: {
  yBase: number;
  bajada: number;
  caderaLocal: number;
  caderaDePie: number;
  caderaAsiento: number;
}): number {
  if (p.bajada <= 0) return p.yBase;
  const cadera = (1 - p.bajada) * (p.yBase + p.caderaDePie) + p.bajada * p.caderaAsiento;
  return cadera - p.caderaLocal;
}
