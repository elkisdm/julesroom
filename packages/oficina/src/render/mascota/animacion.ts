import type { RolClip } from '../modelos/clips';
import type { ZancadaMedida } from '../modelos/zancada';
import type { SalidaMascota } from './seguir';

/** Valores iniciales parametrizables de la animación de la mascota. */
export const PARAMETROS_ANIMACION = {
  /**
   * Cuánto se acelera o frena el clip respecto de su ritmo normal (escala de tiempo). Una mascota chica puede
   * mover las patas varias veces más rápido que el clip y seguir viéndose natural; más allá patinaría, así
   * que se limita también su rapidez (`velocidadesMaximas`).
   */
  escalaMin: 0.5,
  escalaMax: 4.5,
  /** Segundos de fundido al cambiar de clip. */
  fundido: 0.2,
  /** Respiración por código de la pose apoyada: fracción de alto y ciclos por segundo. */
  respiracion: { amplitud: 0.015, frecuencia: 0.45 },
};

/** Lo medido de los clips de caminar y de correr del modelo (`medirZancada`). */
export type MedidasMascota = Partial<Record<'caminar' | 'correr', ZancadaMedida>>;

export interface AnimacionMascota {
  rol: RolClip;
  /** Quieta en `tiempoPose` (no hay clip de reposo): la respiración la pone el código. */
  congelada: boolean;
  /** Velocidad de reproducción del clip. */
  escalaTiempo: number;
  /** Segundo del clip con las patas apoyadas, para quedarse quieta sin media zancada en el aire. */
  tiempoPose: number;
}

const naturalDe = (medida?: ZancadaMedida): number | null =>
  medida?.velocidadNatural && medida.velocidadNatural > 0 ? medida.velocidadNatural : null;

/** Rapidez real / rapidez natural del clip, acotada; sin medida el clip va a su ritmo (1). */
function escalaPaso(rapidez: number, medida?: ZancadaMedida): number {
  const natural = naturalDe(medida);
  if (!natural) return 1;
  return Math.min(
    PARAMETROS_ANIMACION.escalaMax,
    Math.max(PARAMETROS_ANIMACION.escalaMin, rapidez / natural),
  );
}

/**
 * Qué clip pone la mascota según su estado y qué roles trae el modelo. La velocidad del clip es la rapidez
 * real dividida por la que el clip cubre a ritmo normal (medida del propio clip): así el pie apoyado no
 * patina. `null`: el modelo no trae nada que sirva.
 */
export function elegirAnimacion(
  estado: SalidaMascota['estado'],
  rapidez: number,
  disponibles: ReadonlySet<RolClip>,
  medidas: MedidasMascota,
): AnimacionMascota | null {
  const reposo = { rol: 'reposo', congelada: false, escalaTiempo: 1, tiempoPose: 0 } as const;
  if (estado === 'quieto') {
    if (disponibles.has('reposo')) return reposo;
    if (disponibles.has('caminar'))
      return {
        rol: 'caminar',
        congelada: true,
        escalaTiempo: 0,
        tiempoPose: medidas.caminar?.tiempoPose ?? 0,
      };
    return null;
  }
  if (estado === 'corre' && disponibles.has('correr'))
    return {
      rol: 'correr',
      congelada: false,
      escalaTiempo: escalaPaso(rapidez, medidas.correr),
      tiempoPose: 0,
    };
  if (disponibles.has('caminar'))
    return {
      rol: 'caminar',
      congelada: false,
      escalaTiempo: escalaPaso(rapidez, medidas.caminar),
      tiempoPose: 0,
    };
  return disponibles.has('reposo') ? reposo : null;
}

/**
 * Las rapideces máximas (m/s) de caminar y de correr que el paso del clip permite sin patinar
 * (`rapidez natural × escalaMax`), sin pasar de las del avatar (`base`). Sin medida, la base.
 */
export function velocidadesMaximas(
  disponibles: ReadonlySet<RolClip>,
  medidas: MedidasMascota,
  base: { velMax: number; velCorrer: number },
): { velMax: number; velCorrer: number } {
  const tope = (medida?: ZancadaMedida) =>
    (naturalDe(medida) ?? Infinity) * PARAMETROS_ANIMACION.escalaMax;
  const caminar = disponibles.has('caminar') ? tope(medidas.caminar) : Infinity;
  const correr = disponibles.has('correr') ? tope(medidas.correr) : caminar;
  const velMax = Math.min(base.velMax, caminar);
  return {
    velMax,
    velCorrer: Math.max(velMax, Math.min(base.velCorrer, correr, Math.max(correr, caminar))),
  };
}

/**
 * Factores de escala de la respiración en el segundo `t`: sube y baja un poco, sin cambiar el volumen. Con
 * `salida` los escribe ahí (sin asignar memoria en el bucle de dibujo).
 */
export function respiracion(
  t: number,
  salida: { y: number; xz: number } = { y: 1, xz: 1 },
): { y: number; xz: number } {
  const { amplitud, frecuencia } = PARAMETROS_ANIMACION.respiracion;
  salida.y = 1 + amplitud * Math.sin(2 * Math.PI * frecuencia * t);
  salida.xz = 1 / Math.sqrt(salida.y);
  return salida;
}
