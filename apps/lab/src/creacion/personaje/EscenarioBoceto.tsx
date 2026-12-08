import './personaje-imagen.css';

/**
 * El boceto grande sobre el escenario del vestidor mientras se dibuja, se decide o se arma el personaje: es
 * lo que la persona mira mientras tanto, en lugar del avatar de bloques que no va a usar. Ocupa el mismo
 * rectángulo libre que el avatar (el que deja el panel).
 */
export function EscenarioBoceto({
  area,
  bocetoUrl,
  armando,
}: {
  area: { x: number; y: number; ancho: number; alto: number };
  /** Sin boceto todavía: se muestra el marco que espera. */
  bocetoUrl?: string;
  /** El personaje ya se aprobó y se está armando. */
  armando: boolean;
}) {
  return (
    <div
      className="pj-escenario"
      style={{ left: area.x, top: area.y, width: area.ancho, height: area.alto }}
    >
      <div className={`pj-escenario-marco${armando ? ' pj-escenario-marco--armando' : ''}`}>
        {bocetoUrl ? (
          <img src={bocetoUrl} alt="Boceto de tu personaje" />
        ) : (
          <div className="pj-marco" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
