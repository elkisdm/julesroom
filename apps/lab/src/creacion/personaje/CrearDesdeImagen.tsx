import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { PARAMETROS_PERSONAJE as P, validarDimensiones, validarImagenLocal } from './cliente';
import { pasosDeGeneracion, textoDeEspera } from './estado';
import { avisoDeEnvio, plural, razonNoDisponible, textoDeProgreso } from './textos';
import type { Personajes } from './usePersonajes';
import type { GestoVestidor } from './PersonajeVestidor';
import './personaje-imagen.css';

type Modo = 'foto' | 'dibujo';

interface Props {
  pj: Personajes;
  /** En el vestidor el personaje listo se prueba antes de elegirlo; en la sala se adopta solo. */
  contexto: 'vestidor' | 'sala';
  nombreSugerido: string;
  /** Salir de esta pantalla sin crear nada: vuelve al avatar de bloques (o cierra el panel). */
  alVolver: () => void;
  /** Seguir con lo demás mientras se crea (vestidor: ir a agentes; sala: cerrar el panel). */
  alSeguir: () => void;
  /** Vestidor: quedarse con el personaje listo y seguir. */
  alUsarListo: () => void;
  alGesto?: (gesto: GestoVestidor) => void;
}

/** Decodifica la imagen para revisar su tamaño; `null` si el navegador no la puede leer. */
async function medir(archivo: File): Promise<{ ancho: number; alto: number } | null> {
  try {
    const mapa = await createImageBitmap(archivo);
    const medidas = { ancho: mapa.width, alto: mapa.height };
    mapa.close();
    return medidas;
  } catch {
    return null;
  }
}

/** Cuenta los segundos desde que `activo` se enciende (para el texto que cambia durante el boceto). */
function useSegundos(activo: boolean): number {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    if (!activo) {
      setSegundos(0);
      return;
    }
    const inicio = Date.now();
    const t = window.setInterval(() => setSegundos(Math.floor((Date.now() - inicio) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [activo]);
  return segundos;
}

/** Teléfono: el panel mide 330 px, así que los textos de ayuda se acortan y las etiquetas pasan a ser marcas de posición. */
function useMovil(): boolean {
  const consulta = '(max-width: 720px)';
  const [movil, setMovil] = useState(() => window.matchMedia?.(consulta).matches ?? false);
  useEffect(() => {
    const lista = window.matchMedia?.(consulta);
    if (!lista) return;
    const alCambiar = () => setMovil(lista.matches);
    lista.addEventListener('change', alCambiar);
    return () => lista.removeEventListener('change', alCambiar);
  }, []);
  return movil;
}

function Barra({ valor, etiqueta }: { valor: number; etiqueta: string }) {
  return (
    <div
      className="cr-generar-barra pj-barra"
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={valor}
    >
      <span style={{ width: `${Math.max(valor, 4)}%` }} />
    </div>
  );
}

export function CrearDesdeImagen(props: Props) {
  const { pj, contexto, nombreSugerido, alVolver, alSeguir, alUsarListo, alGesto } = props;
  const { proceso } = pj;
  const [modo, setModo] = useState<Modo>('foto');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const [descripcion, setDescripcion] = useState('');
  const [errorImagen, setErrorImagen] = useState<string | null>(null);
  const [soltando, setSoltando] = useState(false);
  const [nombre, setNombre] = useState(nombreSugerido === 'Tú' ? '' : nombreSugerido);
  const entrada = useRef<HTMLInputElement>(null);
  const idDescripcion = useId();
  const idNombre = useId();
  const segundos = useSegundos(proceso.fase === 'estilizando');
  // En el vestidor el boceto ocupa el escenario; en la sala no hay escenario y va dentro del panel.
  const imagenEnPanel = contexto === 'sala';
  const movil = useMovil();

  useEffect(() => {
    if (!archivo) {
      setVistaPrevia(null);
      return;
    }
    const url = URL.createObjectURL(archivo);
    setVistaPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  const elegirArchivo = async (candidato: File | undefined) => {
    if (!candidato) return;
    const primera = validarImagenLocal({ tipo: candidato.type, bytes: candidato.size });
    if (primera) return (setErrorImagen(primera), setArchivo(null));
    const medidas = await medir(candidato);
    if (!medidas)
      return (setErrorImagen('No se pudo leer esa imagen. Prueba con otra.'), setArchivo(null));
    const segunda = validarDimensiones(medidas);
    if (segunda) return (setErrorImagen(segunda), setArchivo(null));
    setErrorImagen(null);
    setArchivo(candidato);
  };
  const alSoltar = (e: DragEvent) => {
    e.preventDefault();
    setSoltando(false);
    void elegirArchivo(e.dataTransfer.files[0]);
  };

  const razon = razonNoDisponible(pj.servicio, modo);
  const aviso = errorImagen ?? proceso.mensaje;

  // --- sin proceso: el formulario ---
  if (proceso.fase === 'reposo' || proceso.fase === 'subiendo') {
    const subiendo = proceso.fase === 'subiendo';
    const enviar = (e: FormEvent) => {
      e.preventDefault();
      if (!archivo || razon || subiendo || pj.ocupado) return;
      void pj.subir({ imagen: archivo, modo, descripcion });
    };
    return (
      <form
        className="pj-cuerpo"
        onSubmit={enviar}
        aria-label="Crear un personaje desde una imagen"
      >
        <div className="pj-titulo pj-titulo--forma">
          <h3>Crea tu personaje</h3>
          <p>Sube una imagen y en unos minutos lo manejas en tu sala.</p>
        </div>
        {razon ? (
          <div className="pj-nota pj-nota--bloqueo" role="status">
            <p>{razon}</p>
            <button type="button" className="cr-boton cr-boton--chico" onClick={alVolver}>
              Usar mi avatar de bloques
            </button>
          </div>
        ) : (
          <>
            <div className="pj-modos" role="radiogroup" aria-label="Qué vas a subir">
              {(
                [
                  ['foto', 'Una foto mía'],
                  ['dibujo', 'Un personaje dibujado'],
                ] as const
              ).map(([id, texto]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={modo === id}
                  disabled={subiendo}
                  onClick={() => setModo(id)}
                >
                  {texto}
                </button>
              ))}
            </div>
            <p className="pj-ayuda">
              {modo === 'foto'
                ? 'La convertimos en un personaje del estilo de este mundo.'
                : 'Usamos tu dibujo tal cual, sin pasar por un boceto.'}
            </p>
            <input
              ref={entrada}
              type="file"
              accept="image/png,image/jpeg"
              hidden
              onChange={(e) => {
                void elegirArchivo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className={`pj-soltar${soltando ? ' pj-soltar--sobre' : ''}${archivo ? ' pj-soltar--con' : ''}`}
              disabled={subiendo}
              onClick={() => entrada.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setSoltando(true);
              }}
              onDragLeave={() => setSoltando(false)}
              onDrop={alSoltar}
            >
              {archivo && vistaPrevia ? (
                <>
                  <img src={vistaPrevia} alt="La imagen que elegiste" />
                  <span>
                    <b>{archivo.name}</b>
                    <small>Toca para cambiarla</small>
                  </span>
                </>
              ) : (
                <span>
                  <b>Arrastra una imagen o elige un archivo</b>
                  <small>PNG o JPG, hasta {P.imagenMaxBytes / 1024 / 1024} MB</small>
                </span>
              )}
            </button>
            <label className="pj-campo" htmlFor={idDescripcion}>
              <span>Algo que quieras que se note</span>
              <input
                id={idDescripcion}
                value={descripcion}
                maxLength={P.descripcionMax}
                disabled={subiendo}
                placeholder={movil ? 'Algo que quieras que se note' : 'Lentes, gorro, pelo azul…'}
                autoComplete="off"
                onChange={(e) => setDescripcion(e.target.value)}
              />
            </label>
            {aviso && (
              <p className="pj-error" role="alert">
                {aviso}
              </p>
            )}
            <p className="pj-privado">{avisoDeEnvio(pj.servicio, modo)}</p>
            <button
              type="submit"
              data-principal
              className="cr-boton cr-boton--prim pj-principal"
              disabled={!archivo || subiendo || pj.ocupado}
            >
              {subiendo ? 'Subiendo tu imagen…' : modo === 'foto' ? 'Crear boceto' : 'Continuar'}
              <span aria-hidden="true">↵</span>
            </button>
          </>
        )}
      </form>
    );
  }

  const vista = proceso.vista;

  // --- el servidor dibuja el boceto ---
  if (proceso.fase === 'estilizando') {
    return (
      <div className="pj-cuerpo pj-espera" role="status" aria-live="polite">
        {imagenEnPanel && <div className="pj-marco" aria-hidden="true" />}
        <div className="pj-titulo">
          <h3>{textoDeEspera(segundos)}…</h3>
          <p>El boceto tarda unos 30 segundos.</p>
        </div>
        <Barra valor={vista?.avance ?? 0} etiqueta="Avance del boceto" />
        <ConexionPerdida pj={pj} />
      </div>
    );
  }

  // --- el boceto espera tu respuesta ---
  if (proceso.fase === 'boceto') {
    const bocetos = pj.servicio.tipo === 'ok' ? pj.servicio.bocetosRestantes : null;
    const simulado = pj.servicio.tipo === 'ok' && pj.servicio.simulado;
    const sinBocetos = bocetos !== null && bocetos <= 0 && !simulado;
    const aprobar = (e: FormEvent) => {
      e.preventDefault();
      if (!pj.ocupado) void pj.aprobar(nombre);
    };
    return (
      <form className="pj-cuerpo" onSubmit={aprobar} aria-label="Aprobar el boceto">
        <div className="pj-boceto">
          {imagenEnPanel && vista?.bocetoUrl && (
            <img src={vista.bocetoUrl} alt="Boceto de tu personaje" />
          )}
          <div className="pj-boceto-lado">
            <label className="pj-campo" htmlFor={idNombre}>
              <span>¿Cómo se llama?</span>
              <input
                id={idNombre}
                value={nombre}
                maxLength={P.nombreMax}
                placeholder="¿Cómo se llama?"
                autoComplete="off"
                onChange={(e) => setNombre(e.target.value)}
              />
            </label>
            {proceso.modo !== 'dibujo' && (
              <p className="pj-ayuda">
                {bocetos === null || simulado
                  ? 'Puedes probar otro boceto.'
                  : sinBocetos
                    ? 'Hoy ya no te quedan bocetos.'
                    : `Hoy te quedan ${plural(bocetos, 'boceto', 'bocetos')}.`}
              </p>
            )}
          </div>
        </div>
        {proceso.modo !== 'dibujo' && (
          <label className="pj-campo" htmlFor={idDescripcion}>
            <span>Para el próximo, algo que se note</span>
            <input
              id={idDescripcion}
              value={descripcion}
              maxLength={P.descripcionMax}
              placeholder={movil ? 'Para el próximo, algo que se note' : 'Opcional'}
              autoComplete="off"
              onChange={(e) => setDescripcion(e.target.value)}
            />
          </label>
        )}
        {aviso && (
          <p className="pj-error" role="alert">
            {aviso}
          </p>
        )}
        <div className="pj-acciones">
          {proceso.modo !== 'dibujo' && (
            <button
              type="button"
              className="cr-boton"
              disabled={pj.ocupado || sinBocetos}
              onClick={() => void pj.repetir(descripcion)}
            >
              Probar otro
            </button>
          )}
          <button
            type="submit"
            data-principal
            className="cr-boton cr-boton--prim"
            disabled={pj.ocupado || nombre.trim() === ''}
          >
            Me gusta, crear <span aria-hidden="true">↵</span>
          </button>
        </div>
        <p className="pj-ayuda">
          Crearlo gasta unos {pj.servicio.tipo === 'ok' ? pj.servicio.costoEstimado || 140 : 140}{' '}
          créditos de Tripo{simulado ? ' (en modo de prueba, ninguno)' : ''}.
        </p>
      </form>
    );
  }

  // --- el personaje se está armando ---
  if (proceso.fase === 'generando' && vista) {
    const pasos = pasosDeGeneracion(vista.estado);
    return (
      <div className="pj-cuerpo" role="status" aria-live="polite">
        <div className="pj-generando">
          {imagenEnPanel && vista.bocetoUrl && <img src={vista.bocetoUrl} alt="" />}
          <div className="pj-titulo">
            <h3>{textoDeProgreso(vista.estado)}…</h3>
            <p>
              {proceso.nombre ?? vista.nombre ?? 'Tu personaje'} tarda unos 4 minutos.{' '}
              {contexto === 'vestidor'
                ? 'Puedes seguir: te avisamos cuando esté listo.'
                : 'Puedes seguir en tu sala: te avisamos cuando esté listo.'}
            </p>
          </div>
        </div>
        <Barra valor={vista.avance} etiqueta="Avance del personaje" />
        <ol className="pj-pasos" aria-label="Etapas">
          {pasos.map((p) => (
            <li
              key={p.texto}
              data-estado={p.estado}
              aria-current={p.estado === 'actual' ? 'step' : undefined}
            >
              {p.estado === 'hecho' && <span aria-hidden="true">✓ </span>}
              {p.texto}
            </li>
          ))}
        </ol>
        <ConexionPerdida pj={pj} />
        <button
          type="button"
          data-principal
          className="cr-boton cr-boton--prim pj-principal"
          onClick={alSeguir}
        >
          {contexto === 'vestidor' ? 'Seguir mientras se crea' : 'Seguir en la sala'}
          <span aria-hidden="true">↵</span>
        </button>
      </div>
    );
  }

  // --- listo: se prueba antes de elegirlo ---
  if (proceso.fase === 'listo') {
    const quien = vista?.nombre ?? proceso.nombre ?? 'Tu personaje';
    return (
      <div className="pj-cuerpo" role="status" aria-live="polite">
        <div className="pj-titulo">
          <h3>{quien} está listo</h3>
          <p>Gíralo arrastrando y pruébalo antes de elegirlo.</p>
        </div>
        <div className="pj-acciones">
          <button type="button" className="cr-boton" onClick={() => alGesto?.('saludar')}>
            Saludar
          </button>
          <button type="button" className="cr-boton" onClick={() => alGesto?.('celebrar')}>
            Celebrar
          </button>
        </div>
        <button
          type="button"
          data-principal
          className="cr-boton cr-boton--prim pj-principal"
          onClick={alUsarListo}
        >
          Usar a {quien} <span aria-hidden="true">↵</span>
        </button>
      </div>
    );
  }

  // --- falló una etapa: se retoma sin pagar de nuevo lo que ya salió ---
  return (
    <div className="pj-cuerpo">
      <div className="pj-titulo">
        <h3>No salió esta vez</h3>
        <p role="alert">{vista?.error ?? 'Algo falló al preparar tu personaje.'}</p>
      </div>
      <p className="pj-ayuda">
        Al reintentar se retoma donde quedó: lo que ya estaba hecho no se vuelve a pagar.
      </p>
      {aviso && (
        <p className="pj-error" role="alert">
          {aviso}
        </p>
      )}
      <div className="pj-acciones pj-acciones--columna">
        <button type="button" className="cr-boton" onClick={alVolver}>
          Usar mi avatar de bloques
        </button>
        <button
          type="button"
          data-principal
          className="cr-boton cr-boton--prim"
          disabled={pj.ocupado}
          onClick={() => void pj.reintentar()}
        >
          Reintentar <span aria-hidden="true">↵</span>
        </button>
      </div>
      <button
        type="button"
        className="pj-enlace"
        disabled={pj.ocupado}
        onClick={() => void pj.empezarDeNuevo()}
      >
        Empezar con otra imagen
      </button>
    </div>
  );
}

/** Se cortó la conexión con el servidor: la espera se detuvo hasta que la persona vuelva a intentarlo. */
function ConexionPerdida({ pj }: { pj: Personajes }) {
  if (!pj.proceso.sinConexion) return null;
  return (
    <div className="pj-nota" role="alert">
      <p>{pj.proceso.mensaje}</p>
      <button type="button" className="cr-boton cr-boton--chico" onClick={pj.reconectar}>
        Volver a intentar
      </button>
    </div>
  );
}
