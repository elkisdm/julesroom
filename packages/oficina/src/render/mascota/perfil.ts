/** Acciones cortas que la mascota elige sola cuando el personaje lleva quieto un rato. */
export type AccionReposo =
  | 'mirarAlrededor'
  | 'olfatear'
  | 'saltito'
  | 'sacudirse'
  | 'girar'
  | 'curiosear'
  | 'mirarPersonaje'
  | 'esconderse';

/** Con qué responde a una caricia (la lista del perfil se recorre en orden). */
export type RespuestaCaricia = 'alegria' | 'girar' | 'sacudirse' | 'rodar';

export const ACCIONES_REPOSO: readonly AccionReposo[] = [
  'mirarAlrededor',
  'olfatear',
  'saltito',
  'sacudirse',
  'girar',
  'curiosear',
  'mirarPersonaje',
  'esconderse',
];

const RESPUESTAS_CARICIA: readonly RespuestaCaricia[] = ['alegria', 'girar', 'sacudirse', 'rodar'];

/**
 * Personalidad de una mascota: todo lo que la hace distinta de otra, como datos con nombre. Son valores
 * iniciales parametrizables; `validarPerfil` fija los rangos que la conducta y la pose esperan.
 */
export interface PerfilMascota {
  /** 0 (cansada) … 1 (enérgica): acorta cada acción y acelera sus resortes. */
  energia: number;
  /** 0 … 1: cuánto prefiere olfatear, mirar alrededor y alejarse a curiosear (y qué tan lejos va). */
  curiosidad: number;
  /** 0 … 1: qué tan fácil se sobresalta y cuánto reacciona al susto. */
  nerviosismo: number;
  /** Segundos que tarda en copiar el salto del personaje. */
  retrasoImitar: number;
  /** Altura (m) de su salto de alegría; el saltito y el respingo son una fracción. */
  alturaSalto: number;
  /** Segundos entre una acción de reposo y la siguiente (al azar dentro del rango). */
  pausa: { min: number; max: number };
  /** Peso relativo de cada acción de reposo; 0 la descarta. */
  pesos: Record<AccionReposo, number>;
  /** 0 (seca, rígida) … 1 (de goma): cuánto se aplasta y se estira al saltar, arrancar y frenar. */
  elasticidad: number;
  /** Rebote vertical al trotar, como fracción de su altura. */
  rebote: number;
  /** Balanceo (rad) de lado a lado al caminar. */
  meneo: number;
  /** Amplitud (rad) del meneo de cola (o de la parte trasera si el modelo no tiene hueso de cola). */
  cola: number;
  /** Amplitud (rad) del aleteo de brazos cuando está contenta; 0 no aletea. */
  aleteo: number;
  /** Distancia (m) a la que se echa junto al personaje cuando éste se sienta. */
  acercamiento: number;
  /** Ángulo (rad) de cada giro marcado; 0 gira de forma continua. */
  pasoGiro: number;
  /** Escala de su altura al echarse (1 = no baja). */
  alturaEchada: number;
  /** Respuestas a pulsaciones seguidas de E, en orden. */
  caricias: readonly RespuestaCaricia[];
}

/** Perfil neutro: lo que usa una mascota sin personalidad propia. */
export const PERFIL_BASE: PerfilMascota = {
  energia: 0.6,
  curiosidad: 0.5,
  nerviosismo: 0.3,
  retrasoImitar: 0.18,
  alturaSalto: 0.4,
  pausa: { min: 0.8, max: 2.6 },
  pesos: {
    mirarAlrededor: 1,
    olfatear: 1,
    saltito: 0.8,
    sacudirse: 0.6,
    girar: 0.6,
    curiosear: 1,
    mirarPersonaje: 1,
    esconderse: 0,
  },
  elasticidad: 1,
  rebote: 0.03,
  meneo: 0.04,
  cola: 0.5,
  aleteo: 0,
  acercamiento: 0.8,
  pasoGiro: 0,
  alturaEchada: 0.7,
  caricias: ['alegria', 'girar', 'sacudirse'],
};

/** Un perfil a partir del neutro; los pesos se mezclan uno a uno. */
export function crearPerfil(
  cambios: Partial<Omit<PerfilMascota, 'pesos'>> & { pesos?: Partial<PerfilMascota['pesos']> },
): PerfilMascota {
  return { ...PERFIL_BASE, ...cambios, pesos: { ...PERFIL_BASE.pesos, ...cambios.pesos } };
}

const UNIDAD: readonly (keyof PerfilMascota)[] = ['energia', 'curiosidad', 'nerviosismo'];
const RANGOS: readonly (readonly [keyof PerfilMascota, number, number])[] = [
  ['retrasoImitar', 0.12, 0.25],
  ['alturaSalto', 0.15, 0.9],
  ['elasticidad', 0, 1.3],
  ['rebote', 0, 0.1],
  ['meneo', 0, 0.2],
  ['cola', 0, 0.8],
  ['aleteo', 0, 1.2],
  ['acercamiento', 0.4, 1.2],
  ['pasoGiro', 0, Math.PI],
  ['alturaEchada', 0.4, 1],
];
/** Ninguna pausa pasa de esto: la mascota nunca queda estatua mucho más de ~4 s. */
export const PAUSA_MAXIMA = 3.2;

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Los campos que faltan o están fuera de rango (lista vacía si el perfil es válido). */
export function validarPerfil(p: PerfilMascota): string[] {
  const malos: string[] = [];
  for (const campo of UNIDAD) {
    const v = p[campo];
    if (!esNumero(v) || v < 0 || v > 1) malos.push(campo);
  }
  for (const [campo, min, max] of RANGOS) {
    const v = p[campo];
    if (!esNumero(v) || v < min || v > max) malos.push(campo);
  }
  const { pausa, pesos, caricias } = p;
  if (
    !pausa ||
    !esNumero(pausa.min) ||
    !esNumero(pausa.max) ||
    pausa.min < 0.2 ||
    pausa.min > pausa.max ||
    pausa.max > PAUSA_MAXIMA
  )
    malos.push('pausa');
  if (
    !pesos ||
    ACCIONES_REPOSO.some((a) => !esNumero(pesos[a]) || pesos[a] < 0) ||
    !ACCIONES_REPOSO.some((a) => pesos[a] > 0)
  )
    malos.push('pesos');
  if (
    !Array.isArray(caricias) ||
    !caricias.length ||
    caricias.some((c) => !RESPUESTAS_CARICIA.includes(c))
  )
    malos.push('caricias');
  return malos;
}
