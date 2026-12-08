import type { Personajes } from './usePersonajes';
import { textoDeProgreso } from './textos';
import './personaje-imagen.css';

/**
 * Cómo va el personaje que se está creando, en una línea que se puede tocar para verlo. Se muestra mientras
 * la persona sigue con otra cosa (el resto del onboarding, la sala) o mira otra pestaña del paso «Tú».
 */
export function EstadoCreacion({
  pj,
  alVer,
  clase = '',
}: {
  pj: Personajes;
  alVer: () => void;
  clase?: string;
}) {
  const { proceso } = pj;
  const vista = proceso.vista;
  let texto: string | null = null;
  let accion = 'Ver';
  let avance: number | null = null;
  switch (proceso.fase) {
    case 'subiendo':
      texto = 'Subiendo tu imagen';
      break;
    case 'estilizando':
      texto = 'Dibujando tu boceto';
      avance = vista?.avance ?? 0;
      break;
    case 'boceto':
      texto = 'Tu boceto está listo';
      accion = 'Verlo';
      break;
    case 'generando':
      texto = vista ? textoDeProgreso(vista.estado) : 'Creando tu personaje';
      avance = vista?.avance ?? 0;
      break;
    case 'listo':
      texto = 'Tu personaje está listo';
      accion = 'Verlo';
      break;
    case 'fallido':
      texto = 'No se pudo crear tu personaje';
      accion = 'Ver por qué';
      break;
    case 'reposo':
      return null;
  }
  return (
    <button
      type="button"
      className={`pj-estado ${clase}`}
      onClick={alVer}
      aria-label={`${texto}. ${accion}.`}
    >
      <span className="pj-estado-texto" role="status" aria-live="polite">
        {texto}
        {avance !== null && <small> {avance}%</small>}
      </span>
      {avance !== null && (
        <span className="pj-estado-barra" aria-hidden="true">
          <span style={{ width: `${Math.max(avance, 4)}%` }} />
        </span>
      )}
      <span className="pj-estado-ver" aria-hidden="true">
        {accion}
      </span>
    </button>
  );
}
