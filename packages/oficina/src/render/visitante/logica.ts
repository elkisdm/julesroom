import type { AccionHablar } from '../../escenarios/tipos';
import type { RolClip } from '../modelos/clips';

/** Un personaje parado en la sala: su modelo, su medida y dónde mira al inicio. */
export interface VisitanteOficina {
  id: string;
  nombre: string;
  url: string;
  /** Altura en metros. */
  alto: number;
  x: number;
  z: number;
  rumbo: number;
}

export type GestoVisitante = 'saludar' | 'celebrar';

/** Valores iniciales parametrizables del visitante. */
export const PARAMETROS_VISITANTE = {
  /** Si el avatar está a menos de esto (m) el visitante gira para mirarlo. */
  radioMirada: 2.5,
  /** Alcance (m) de la tecla E para pedirle un gesto. */
  radioAccion: 2.2,
  /** Media vida (s) del giro suave hacia donde mira. */
  mediaVidaGiro: 0.2,
  /** Segundos de fundido entre el reposo y un gesto. */
  fundido: 0.3,
};

/** Más cerca que esto (m) no hay dirección fiable hacia el avatar. */
const DISTANCIA_MIN = 0.05;

/**
 * Hacia dónde mira el visitante: al avatar si está dentro de `radioMirada`; si no (o si está justo encima,
 * sin dirección), a su rumbo inicial. La convención de rumbo es `atan2(x, z)` del mundo.
 */
export function rumboObjetivo(
  v: Pick<VisitanteOficina, 'x' | 'z' | 'rumbo'>,
  avatar: { x: number; z: number } | null,
): number {
  if (!avatar) return v.rumbo;
  const dx = avatar.x - v.x;
  const dz = avatar.z - v.z;
  const d = Math.hypot(dx, dz);
  return d > DISTANCIA_MIN && d <= PARAMETROS_VISITANTE.radioMirada ? Math.atan2(dx, dz) : v.rumbo;
}

/** Qué clip suena ahora: el gesto pedido (una vez) o el reposo en bucle; `null` si el modelo no trae nada. */
export function elegirClipVisitante(
  gesto: GestoVisitante | null,
  disponibles: ReadonlySet<RolClip>,
): { rol: RolClip; unaVez: boolean } | null {
  if (gesto && disponibles.has(gesto)) return { rol: gesto, unaVez: true };
  return disponibles.has('reposo') ? { rol: 'reposo', unaVez: false } : null;
}

/** Cada pulsación de E cambia de gesto: primero saluda, luego celebra, y así. */
export const siguienteGesto = (previo: GestoVisitante | null): GestoVisitante =>
  previo === 'saludar' ? 'celebrar' : 'saludar';

/** Una acción «E» por visitante, para el sistema de acciones del avatar. `alGesto` recibe su id. */
export function accionesDeVisitantes(
  visitantes: readonly VisitanteOficina[],
  alGesto: (id: string) => void,
): AccionHablar[] {
  return visitantes.map((v) => ({
    id: `visitante:${v.id}`,
    tipo: 'hablar' as const,
    nombre: v.nombre,
    agenteId: v.id,
    x: v.x,
    z: v.z,
    radio: PARAMETROS_VISITANTE.radioAccion,
    alEjecutar: () => alGesto(v.id),
  }));
}
