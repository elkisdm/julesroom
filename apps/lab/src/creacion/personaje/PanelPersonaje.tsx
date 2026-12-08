import { useEffect, useRef, useState } from 'react';
import { BibliotecaPersonajes, claveDe } from './BibliotecaPersonajes';
import { CrearDesdeImagen } from './CrearDesdeImagen';
import type { Personajes } from './usePersonajes';
import './personaje-imagen.css';

type Pestana = 'biblioteca' | 'imagen';

/**
 * «Mi personaje» dentro de la sala: elegir otro de tus personajes o crear uno desde una imagen sin rehacer el
 * onboarding. Elegir uno lo aplica al instante (el avatar propio cambia a la vista); crear uno corre en segundo plano.
 */
export function PanelPersonaje({
  pj,
  nombreSugerido,
  alCerrar,
  pestanaInicial = 'biblioteca',
}: {
  pj: Personajes;
  nombreSugerido: string;
  alCerrar: () => void;
  pestanaInicial?: Pestana;
}) {
  const [pestana, setPestana] = useState<Pestana>(pestanaInicial);
  const panel = useRef<HTMLElement>(null);
  const alCerrarRef = useRef(alCerrar);
  alCerrarRef.current = alCerrar;

  useEffect(() => {
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    const teclado = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      alCerrarRef.current();
    };
    window.addEventListener('keydown', teclado, true);
    return () => {
      window.removeEventListener('keydown', teclado, true);
      previo?.focus();
    };
  }, []);

  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="pj-panel"
      role="dialog"
      aria-label="Mi personaje"
      data-teclado-propio
    >
      <header className="pj-panel-cabecera">
        <h2>Mi personaje</h2>
        <button type="button" className="pj-cerrar" aria-label="Cerrar" onClick={alCerrar}>
          ✕
        </button>
      </header>
      <div className="pj-pestanas" role="tablist" aria-label="Mi personaje">
        {(
          [
            ['biblioteca', 'Mis personajes', 'Personajes'],
            ['imagen', 'Crear desde una imagen', 'Crear nuevo'],
          ] as const
        ).map(([id, texto, corto]) => (
          <button
            key={id}
            role="tab"
            aria-selected={pestana === id}
            aria-label={texto}
            onClick={() => setPestana(id)}
          >
            <span className="pj-t-largo">{texto}</span>
            <span className="pj-t-corto" aria-hidden="true">
              {corto}
            </span>
          </button>
        ))}
      </div>
      {pestana === 'biblioteca' ? (
        <BibliotecaPersonajes
          pj={pj}
          claveMarcada={claveDe(pj.elegido)}
          alElegir={(e) => pj.elegir(e.personaje)}
          alCrear={() => setPestana('imagen')}
        />
      ) : (
        <CrearDesdeImagen
          pj={pj}
          contexto="sala"
          nombreSugerido={nombreSugerido}
          alVolver={() => setPestana('biblioteca')}
          alSeguir={alCerrar}
          alUsarListo={alCerrar}
        />
      )}
    </section>
  );
}
