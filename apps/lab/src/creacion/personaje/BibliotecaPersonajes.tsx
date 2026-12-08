import { useState } from 'react';
import { entradasBiblioteca } from './biblioteca';
import type { EntradaBiblioteca } from './biblioteca';
import type { Personajes } from './usePersonajes';
import { useNavegacionOpciones } from '../pasos/useNavegacionOpciones';
import './personaje-imagen.css';

interface Props {
  pj: Personajes;
  /** La entrada marcada ahora (en el vestidor es la que se está probando, aún sin confirmar). */
  claveMarcada: string;
  alElegir: (entrada: EntradaBiblioteca) => void;
  alCrear: () => void;
  /** Ya se borró un personaje generado (para que quien lo estaba mostrando vuelva a los bloques). */
  alBorrado?: (id: string) => void;
}

/** La clave de la entrada que corresponde a un personaje (o a tu avatar de bloques). */
export const claveDe = (p: { origen: string; id: string } | null): string =>
  p === null ? 'bloques' : `${p.origen}:${p.id}`;

/** Mis personajes: tu avatar de bloques, los que creaste y los del catálogo; elegir uno no gasta nada. */
export function BibliotecaPersonajes({ pj, claveMarcada, alElegir, alCrear, alBorrado }: Props) {
  const [borrando, setBorrando] = useState<string | null>(null);
  const rejilla = useNavegacionOpciones<HTMLDivElement>();
  const entradas = entradasBiblioteca({
    generados: pj.generados,
    catalogo: pj.catalogo,
    elegidoId: pj.elegido?.id ?? null,
  });
  const marcada = entradas.find((e) => e.clave === claveMarcada);
  const aBorrar = entradas.find((e) => e.clave === borrando);

  return (
    <div className="pj-cuerpo">
      <div className="pj-titulo pj-titulo--forma">
        <h3>Mis personajes</h3>
        <p>Elige uno para verte con él. No gasta nada.</p>
      </div>
      <div ref={rejilla} className="pj-rejilla" role="group" aria-label="Mis personajes">
        {entradas.map((e) => (
          <button
            key={e.clave}
            type="button"
            className="pj-tarjeta"
            aria-pressed={e.clave === claveMarcada}
            onClick={() => {
              setBorrando(null);
              alElegir(e);
            }}
          >
            <span className="pj-tarjeta-imagen" aria-hidden="true">
              {e.miniatura ? (
                <img src={e.miniatura} alt="" loading="lazy" />
              ) : (
                <b>{e.nombre.charAt(0)}</b>
              )}
            </span>
            <span className="pj-tarjeta-nombre">{e.nombre}</span>
            {e.activa && <span className="pj-tarjeta-uso">En uso</span>}
          </button>
        ))}
      </div>
      <button type="button" className="cr-boton cr-boton--chico pj-nuevo" onClick={alCrear}>
        <span aria-hidden="true">+</span> Crear otro desde una imagen
      </button>
      {marcada?.borrable && !aBorrar && (
        <button type="button" className="pj-enlace" onClick={() => setBorrando(marcada.clave)}>
          Borrar a {marcada.nombre}
        </button>
      )}
      {aBorrar && (
        <div className="pj-nota" role="alertdialog" aria-label={`Borrar a ${aBorrar.nombre}`}>
          <p>¿Borrar a {aBorrar.nombre}? No se puede deshacer.</p>
          <div className="pj-acciones">
            <button
              type="button"
              className="cr-boton cr-boton--chico"
              onClick={() => setBorrando(null)}
            >
              Conservarlo
            </button>
            <button
              type="button"
              className="cr-boton cr-boton--chico pj-peligro"
              onClick={() => {
                const id = aBorrar.personaje?.id;
                setBorrando(null);
                if (id) void pj.borrar(id).then(() => alBorrado?.(id));
              }}
            >
              Borrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
