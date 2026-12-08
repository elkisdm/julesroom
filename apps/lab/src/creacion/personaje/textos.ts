/** Textos y avisos del flujo «personaje desde una imagen», en español llano. */
import type { EstadoPersonaje } from './cliente';
import type { ServicioPersonajes } from './usePersonajes';

export const plural = (n: number, singular: string, plurales: string) =>
  `${n} ${n === 1 ? singular : plurales}`;

/** Por qué no se puede crear ahora (con el aviso listo para mostrar), o `null` si se puede. */
export function razonNoDisponible(
  servicio: ServicioPersonajes,
  modo: 'foto' | 'dibujo',
): string | null {
  if (servicio.tipo === 'cargando') return 'Revisando si el servicio está disponible…';
  if (servicio.tipo === 'caido') return servicio.razon;
  if (!servicio.disponible)
    return 'Falta configurar la clave de Tripo en este equipo. Puedes seguir con tu avatar de bloques.';
  // En modo de prueba no se llama a Tripo ni se reserva cupo.
  if (servicio.simulado) return null;
  if (servicio.personajesRestantes <= 0)
    return 'Llegaste al tope de personajes por hoy. Vuelve mañana o sigue con tu avatar de bloques.';
  if (modo === 'foto' && servicio.bocetosRestantes <= 0)
    return 'Llegaste al tope de bocetos por hoy. Prueba con un personaje dibujado o vuelve mañana.';
  return null;
}

/**
 * Lo que se le dice a la persona antes de subir su imagen: adónde va y cuánto cupo queda hoy (lo que se
 * gasta depende del modo). En modo de prueba nada sale del equipo.
 */
export function avisoDeEnvio(servicio: ServicioPersonajes, modo: 'foto' | 'dibujo'): string {
  const envio = 'Tu imagen se envía a Tripo, un servicio externo, para crear el personaje.';
  if (servicio.tipo !== 'ok' || !servicio.disponible) return envio;
  if (servicio.simulado)
    return 'Modo de prueba: tu imagen no sale de este equipo ni se gasta nada.';
  const personajes = servicio.personajesRestantes;
  const queda = (n: number) => (n === 1 ? 'te queda' : 'te quedan');
  if (modo === 'dibujo')
    return `${envio} Hoy ${queda(personajes)} ${plural(personajes, 'personaje', 'personajes')}.`;
  const bocetos = servicio.bocetosRestantes;
  return `${envio} Hoy ${queda(personajes)} ${plural(personajes, 'personaje', 'personajes')} y ${plural(bocetos, 'boceto', 'bocetos')}.`;
}

const PROGRESO: Partial<Record<EstadoPersonaje, string>> = {
  modelando: 'Modelando tu personaje',
  esqueleto: 'Armando su esqueleto',
  animando: 'Enseñándole a moverse',
};

export const textoDeProgreso = (estado: EstadoPersonaje): string =>
  PROGRESO[estado] ?? 'Preparando tu personaje';
