import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { Proyector, SalaGuardada } from '@oficina/motor';
import { Ancla } from '../Ancla';
import { atuendoInicial, ID_YO } from '../plantillas';
import { cambiar, categorias, deshacer, navegar, seleccionar, sorprender } from './estadoPersonaje';
import type { Historial } from './estadoPersonaje';
import type { ControlVestidor } from './Vestidor3D';
import { areaVestidor, etiquetaVestidor, PARAMETROS_VESTIDOR as P } from './encuadreVestidor';
import './personaje.css';
import { ColeccionesRopa } from './ColeccionesRopa';
import { claveMiniatura } from './cacheMiniaturas';
import { DesbloquearFundador } from './DesbloquearFundador';
import { useNavegacionOpciones } from './useNavegacionOpciones';
import { BibliotecaPersonajes, claveDe } from '../personaje/BibliotecaPersonajes';
import { CrearDesdeImagen } from '../personaje/CrearDesdeImagen';
import { EstadoCreacion } from '../personaje/EstadoCreacion';
import { EscenarioBoceto } from '../personaje/EscenarioBoceto';
import { comoPersonajeElegido, personajeDeVista } from '../personaje/elegido';
import type { PersonajeGuardado } from '../personaje/elegido';
import type { GestoVestidor } from '../personaje/PersonajeVestidor';
import type { Personajes } from '../personaje/usePersonajes';
import type { PersonajeElegido } from '../personajes';

type Vista = 'avatar' | 'imagen' | 'biblioteca';
/** `corto` es el rótulo para pantallas muy angostas (320 px); el nombre accesible es siempre el largo. */
const VISTAS: readonly { id: Vista; nombre: string; corto: string }[] = [
  { id: 'avatar', nombre: 'Armar avatar', corto: 'Avatar' },
  { id: 'imagen', nombre: 'Desde imagen', corto: 'Imagen' },
  { id: 'biblioteca', nombre: 'Mis personajes', corto: 'Personajes' },
];

export function Personaje({
  sala,
  alCambiar,
  alIr,
  control,
  proyector,
  posicion,
  pj,
  personajeActual,
  invitado = false,
}: {
  sala: SalaGuardada;
  alCambiar: (s: SalaGuardada) => void;
  alIr: (p: 'nombre' | 'agentes') => void;
  control: MutableRefObject<ControlVestidor>;
  proyector: MutableRefObject<Proyector | null>;
  posicion: { x: number; y: number; z: number };
  pj: Personajes;
  /** El personaje que dibuja la sala ahora (incluye el de `?personaje=`): es con el que se abre este paso. */
  personajeActual?: PersonajeElegido;
  /** Quien entra por una invitación ve a todos con bloques: no se le ofrece crear ni elegir un personaje. */
  invitado?: boolean;
}) {
  const yo = sala.ocupantes.find((o) => o.id === ID_YO)!;
  const { proceso } = pj;
  // Con qué personaje se abre el paso: el que ya usas (o el de la URL); `null` es tu avatar de bloques.
  const [candidato, setCandidato] = useState<PersonajeGuardado | null>(() =>
    !personajeActual
      ? null
      : pj.elegido?.id === personajeActual.id
        ? pj.elegido
        : { origen: 'catalogo', ...personajeActual },
  );
  const [vista, setVista] = useState<Vista>(() =>
    ['boceto', 'listo', 'fallido'].includes(proceso.fase)
      ? 'imagen'
      : candidato
        ? 'biblioteca'
        : 'avatar',
  );
  const modos = useNavegacionOpciones<HTMLDivElement>();
  const [historial, setHistorial] = useState<Historial>({
    actual: yo.atuendo ?? atuendoInicial(3),
    anterior: null,
  });
  const [categoria, setCategoria] = useState(control.current.categoria);
  const [imagenes, setImagenes] = useState<Record<string, string>>({});
  const [anuncio, setAnuncio] = useState('');
  const semilla = useRef(0);
  const cursorOpcion = useRef(0);
  const arrastre = useRef<number | null>(null);
  const panel = useRef<HTMLElement>(null);
  const a = yo.atuendo ?? historial.actual;
  const cat = categorias[categoria]!;
  const guardar = (h: Historial) => {
    setHistorial(h);
    alCambiar({
      ...sala,
      ocupantes: sala.ocupantes.map((o) => (o.id === ID_YO ? { ...o, atuendo: h.actual } : o)),
    });
  };
  const elegir = (i: number) => {
    const o = cat.opciones[i]!;
    cursorOpcion.current = i;
    guardar(cambiar(historial, seleccionar(a, cat, o.id)));
    setAnuncio(`${cat.nombre}: ${o.nombre}`);
  };
  const cambiarCategoria = (i: number) => {
    setCategoria(i);
    control.current.categoria = i;
    cursorOpcion.current = 0;
  };
  /** Cambia de pantalla; el vestidor muestra siempre lo que esa pantalla propone ser. */
  const irVista = (v: Vista) => {
    setVista(v);
    if (v === 'avatar') setCandidato(null);
    else if (v === 'imagen' && proceso.fase === 'listo' && proceso.vista) {
      setCandidato(personajeDeVista(proceso.vista));
    }
  };
  /** Quédate con lo que se ve (tu avatar de bloques o el personaje) y sigue. */
  const confirmar = () => {
    pj.elegir(candidato);
    alIr('agentes');
  };
  const gesto = (rol: GestoVestidor) => {
    control.current.gesto = { rol, n: (control.current.gesto?.n ?? 0) + 1 };
  };
  const activo = (id: string) =>
    cat.id === 'acc' ? (id ? a.acc.includes(id) : !a.acc.length) : a[cat.id] === id;
  const opciones = useRef({
    a,
    categoria,
    elegir,
    cambiarCategoria,
    alIr,
    vista,
    irVista,
    confirmar,
  });
  opciones.current = { a, categoria, elegir, cambiarCategoria, alIr, vista, irVista, confirmar };
  // El vestidor dibuja el personaje que se está mirando (null: el avatar de bloques).
  useEffect(() => {
    control.current.modelo = candidato ? comoPersonajeElegido(candidato) : undefined;
  }, [candidato, control]);
  // Terminó de generarse mientras se mira esta pantalla: se muestra de inmediato para probarlo.
  useEffect(() => {
    if (vista === 'imagen' && proceso.fase === 'listo' && proceso.vista)
      setCandidato(personajeDeVista(proceso.vista));
  }, [vista, proceso.fase, proceso.vista]);
  // Se borró el personaje que se estaba mirando: vuelve a los bloques.
  const alBorrado = (id: string) => {
    if (candidato?.id === id) setCandidato(null);
  };
  useEffect(() => {
    panel.current?.focus();
    const teclado = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.target instanceof Element && e.target.closest('[data-teclado-propio]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const v = opciones.current;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (v.vista === 'avatar') v.alIr('nombre');
        else v.irVista('avatar');
        return;
      }
      if (e.key === 'Enter') {
        if (e.isComposing || e.repeat) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (v.vista === 'imagen') {
          // Cada pantalla de «Desde una imagen» marca su acción principal.
          panel.current
            ?.querySelector<HTMLButtonElement>('[data-principal]:not(:disabled)')
            ?.click();
        } else v.confirmar();
        return;
      }
      // Las flechas de la fila de pantallas y de las tarjetas las maneja `useNavegacionOpciones`.
      if (v.vista !== 'avatar') return;
      if (e.target instanceof Element && e.target.closest('[data-flechas-propias]')) return;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const c = categorias[v.categoria]!;
      const actual =
        c.id === 'acc' ? cursorOpcion.current : c.opciones.findIndex((o) => o.id === v.a[c.id]);
      const cursor = navegar({ categoria: v.categoria, opcion: Math.max(0, actual) }, e.key);
      if (cursor.categoria !== v.categoria) {
        v.cambiarCategoria(cursor.categoria);
        requestAnimationFrame(() =>
          panel.current
            ?.querySelector('[role="tab"][aria-selected="true"]')
            ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
        );
      } else v.elegir(cursor.opcion);
    };
    window.addEventListener('keydown', teclado, true);
    let firma = '';
    const id = window.setInterval(() => {
      const nueva = Object.keys(control.current.miniaturas).join('|');
      if (nueva !== firma) {
        firma = nueva;
        setImagenes({ ...control.current.miniaturas });
      }
    }, P.actualizarMiniaturasMs);
    return () => {
      window.removeEventListener('keydown', teclado, true);
      clearInterval(id);
      control.current.arrastrando = false;
      control.current.giro = 0;
    };
  }, [control]);
  const [area, setArea] = useState(() => areaVestidor(innerWidth, innerHeight));
  useEffect(() => {
    const actualizar = () => setArea(areaVestidor(innerWidth, innerHeight));
    window.addEventListener('resize', actualizar);
    return () => window.removeEventListener('resize', actualizar);
  }, []);
  // Mientras se dibuja, decide o arma el boceto, la imagen ocupa el escenario en lugar del avatar de bloques.
  const sobreEscenario =
    vista === 'imagen' && ['estilizando', 'boceto', 'generando'].includes(proceso.fase);
  return (
    <div className="pv">
      <div
        className="pv-girar"
        aria-label="Arrastra para girar tu personaje"
        style={{ left: area.x, top: area.y, width: area.ancho, height: area.alto }}
        onPointerDown={(e) => {
          arrastre.current = e.clientX;
          control.current.arrastrando = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (arrastre.current === null) return;
          control.current.giro += (e.clientX - arrastre.current) * P.sensibilidadGiro;
          arrastre.current = e.clientX;
        }}
        onPointerUp={() => {
          arrastre.current = null;
          control.current.arrastrando = false;
        }}
        onPointerCancel={() => {
          arrastre.current = null;
          control.current.arrastrando = false;
        }}
      >
        {!sobreEscenario && <span className="pv-giro-pista">↔ Arrastra para girar</span>}
      </div>
      {sobreEscenario && (
        <EscenarioBoceto
          area={area}
          bocetoUrl={proceso.vista?.bocetoUrl}
          armando={proceso.fase === 'generando'}
        />
      )}
      {!sobreEscenario && (
        <Ancla
          proyector={proyector}
          objetivo={() =>
            etiquetaVestidor(control.current.cabeza, posicion, a.acc.includes('gorro'))
          }
        >
          <span className="pv-nombre">{yo.nombre}</span>
        </Ancla>
      )}
      <section
        ref={panel}
        tabIndex={-1}
        className={`pv-panel${vista === 'avatar' ? '' : ' pv-panel--superior'}`}
        aria-label="Tu personaje"
      >
        <header className="pv-cabecera">
          <div>
            <p>Tu personaje</p>
            <h2>Así eres tú.</h2>
          </div>
          {vista === 'avatar' && (
            <span className="pv-cuenta">
              {categoria + 1} / {categorias.length}
            </span>
          )}
        </header>
        {!invitado && (
          <div
            ref={modos}
            className="pj-vistas"
            role="tablist"
            aria-label="Cómo quieres verte"
            data-flechas-propias
          >
            {VISTAS.map((v) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={vista === v.id}
                aria-label={v.nombre}
                onClick={() => irVista(v.id)}
              >
                <span className="pj-t-largo">{v.nombre}</span>
                <span className="pj-t-corto" aria-hidden="true">
                  {v.corto}
                </span>
              </button>
            ))}
          </div>
        )}
        {vista === 'avatar' && (
          <>
            <div className="pv-categorias" role="tablist" aria-label="Personalizar personaje">
              {categorias.map((c, i) => (
                <button
                  key={c.id}
                  role="tab"
                  aria-selected={categoria === i}
                  aria-controls="pv-opciones"
                  id={`pv-tab-${c.id}`}
                  tabIndex={categoria === i ? 0 : -1}
                  onClick={() => cambiarCategoria(i)}
                >
                  {c.nombre}
                </button>
              ))}
            </div>
            <div className="pv-eleccion">
              <h3>{cat.nombre}</h3>
              <span>{cat.opciones.find((o) => activo(o.id))?.nombre}</span>
            </div>
            <div
              id="pv-opciones"
              role="tabpanel"
              aria-labelledby={`pv-tab-${cat.id}`}
              className="pv-opciones"
            >
              <ColeccionesRopa
                atuendo={a}
                imagenes={imagenes}
                control={control}
                alElegir={(a) => guardar(cambiar(historial, a))}
              />
              <div
                role="group"
                aria-label={cat.nombre}
                className={`pv-rejilla${cat.color ? ' pv-rejilla--colores' : ''}`}
              >
                {cat.opciones.map((o, i) => {
                  const imagen = imagenes[claveMiniatura(cat, o.id, a)];
                  return (
                    <button
                      key={o.id}
                      className="pv-opcion"
                      aria-label={o.nombre}
                      aria-pressed={activo(o.id)}
                      title={o.nombre}
                      onClick={() => elegir(i)}
                    >
                      {cat.color ? (
                        <span className="pv-color" style={{ backgroundColor: o.id }} />
                      ) : imagen ? (
                        <img src={imagen} alt="" />
                      ) : (
                        <span className="pv-preparando" aria-hidden="true">
                          …
                        </span>
                      )}
                      {activo(o.id) && (
                        <span className="pv-elegida" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <DesbloquearFundador
                alDesbloquear={() => {
                  control.current.fundadorDesbloqueado = true;
                }}
                imagen={imagenes[`fundador:${JSON.stringify(a)}`]}
                atuendo={a}
                alElegir={(a) => guardar(cambiar(historial, a))}
              />
            </div>
            <div className="pv-acciones">
              <button
                className="cr-boton"
                onClick={() => {
                  guardar(cambiar(historial, sorprender(a, ++semilla.current)));
                  setAnuncio('Un nuevo look para ti');
                }}
              >
                Sorpréndeme <span aria-hidden="true">⤨</span>
              </button>
              <button
                className="cr-boton"
                disabled={!historial.anterior}
                onClick={() => {
                  guardar(deshacer(historial));
                  setAnuncio('Cambio deshecho');
                }}
              >
                Deshacer
              </button>
            </div>
          </>
        )}
        {vista === 'imagen' && (
          <CrearDesdeImagen
            pj={pj}
            contexto="vestidor"
            nombreSugerido={yo.nombre}
            alVolver={() => irVista('avatar')}
            alSeguir={confirmar}
            alUsarListo={() => {
              pj.adoptar();
              alIr('agentes');
            }}
            alGesto={gesto}
          />
        )}
        {vista === 'biblioteca' && (
          <BibliotecaPersonajes
            pj={pj}
            claveMarcada={claveDe(candidato)}
            alElegir={(e) => setCandidato(e.personaje)}
            alCrear={() => irVista('imagen')}
            alBorrado={alBorrado}
          />
        )}
        {vista !== 'imagen' && proceso.fase !== 'reposo' && (
          <EstadoCreacion pj={pj} alVer={() => irVista('imagen')} />
        )}
        {vista !== 'imagen' && (
          <footer className="pv-pie">
            <button
              className="pv-volver"
              onClick={() => alIr('nombre')}
              aria-label="Volver al nombre"
            >
              ←
            </button>
            <button className="cr-boton cr-boton--prim" onClick={confirmar}>
              Este soy yo <span aria-hidden="true">↵</span>
            </button>
          </footer>
        )}
        <p className="pv-teclado">
          {vista === 'avatar'
            ? '← → opciones · ↑ ↓ categorías · Enter seguir'
            : vista === 'biblioteca'
              ? '← → personajes · Enter seguir · Esc volver'
              : 'Enter continuar · Esc volver'}
        </p>
        <span className="pv-sr" role="status">
          {anuncio}
        </span>
      </section>
    </div>
  );
}
