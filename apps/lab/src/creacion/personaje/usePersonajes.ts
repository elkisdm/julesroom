/**
 * «Tu personaje desde una imagen» conectado a la interfaz: el proceso (`estado.ts`), el servicio y sus cupos,
 * la biblioteca del servidor y el personaje elegido. Vive por encima de los pasos (en `Crear`): seguir con el
 * onboarding, entrar a la sala o recargar no corta la espera; al terminar, el personaje pasa a usarse solo.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Almacen } from '@oficina/motor';
import {
  apiReal,
  aprobarBoceto,
  empezarDeNuevo,
  reintentarEtapa,
  repetirBocetoAccion,
  retomarPendiente,
  seguirProceso,
  subirImagen,
  type Contexto,
} from './acciones';
import { almacenLocal } from './almacen';
import { esRespuestaDeModelo } from './biblioteca';
import {
  ErrorPersonaje,
  borrarPersonaje,
  consultarEstadoPersonajes,
  listarPersonajes,
  obtenerPersonaje,
  type EntradaPersonaje,
  type EstadoPersonajes,
  type VistaPersonaje,
} from './cliente';
import { PERSONAJES } from '../personajes';
import {
  guardarElegido,
  leerElegido,
  personajeDeCatalogoGuardable,
  personajeDeVista,
  reconciliarElegido,
  type PersonajeGuardado,
} from './elegido';
import { estadoInicial, reducirProceso, seguirConsultando } from './estado';
import { borrarPendiente, guardarPendiente, leerPendiente } from './pendiente';

/** Lo que sabemos del servicio: cargando, caído (con la razón) o su estado real. */
export type ServicioPersonajes =
  { tipo: 'cargando' } | { tipo: 'caido'; razon: string } | (EstadoPersonajes & { tipo: 'ok' });

interface Opciones {
  /** El paso «Tú» está abierto: ahí el personaje listo se muestra para confirmar en vez de adoptarse solo. */
  enPersonaje: boolean;
  /** Una línea para la persona cuando algo termina o cambia fuera de la vista del proceso. */
  alAviso: (texto: string) => void;
}

export function usePersonajes({ enPersonaje, alAviso }: Opciones) {
  const [proceso, despachar] = useReducer(reducirProceso, estadoInicial);
  const [servicio, setServicio] = useState<ServicioPersonajes>({ tipo: 'cargando' });
  const [generados, setGenerados] = useState<VistaPersonaje[]>([]);
  const [elegido, setElegido] = useState<PersonajeGuardado | null>(() =>
    leerElegido(almacenLocal()),
  );
  const [catalogo, setCatalogo] = useState<PersonajeGuardado[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const almacen = useRef<Almacen | null>(null);
  const guardia = () => (almacen.current ??= almacenLocal());
  const vivo = useRef({ proceso, enPersonaje, alAviso });
  vivo.current = { proceso, enPersonaje, alAviso };

  const refrescarServicio = useCallback(async () => {
    try {
      setServicio({ ...(await consultarEstadoPersonajes()), tipo: 'ok' });
    } catch (e) {
      setServicio({
        tipo: 'caido',
        razon:
          e instanceof ErrorPersonaje
            ? e.message
            : 'No se pudo consultar el servidor de personajes.',
      });
    }
  }, []);

  const refrescarBiblioteca = useCallback(async () => {
    try {
      setGenerados(await listarPersonajes());
    } catch {
      // Sin servidor la biblioteca solo ofrece el catálogo fijo; `servicio` ya explica por qué.
    }
  }, []);

  const contexto = useMemo<Contexto>(
    () => ({
      api: apiReal,
      despachar,
      guardarPendiente: (id) => guardarPendiente(guardia(), id),
      borrarPendiente: () => borrarPendiente(guardia()),
      refrescarServicio: () => void refrescarServicio(),
    }),
    [refrescarServicio],
  );

  /** Una acción del servidor a la vez: los botones se deshabilitan mientras tanto. */
  const conOcupado = useCallback(async (accion: () => Promise<void>) => {
    setOcupado(true);
    try {
      await accion();
    } finally {
      setOcupado(false);
    }
  }, []);

  // Al abrir: cupos, biblioteca, el proceso que quedó a medias y el personaje elegido que ya no exista.
  useEffect(() => {
    void refrescarServicio();
    void refrescarBiblioteca();
    const pendiente = leerPendiente(guardia());
    if (pendiente) void retomarPendiente(contexto, pendiente);
    const guardado = leerElegido(guardia());
    if (guardado?.origen !== 'generado') return;
    void obtenerPersonaje(guardado.id).then(
      (vista) => {
        const r = reconciliarElegido(guardado, vista);
        if (r.tipo === 'quitar') {
          guardarElegido(guardia(), null);
          setElegido(null);
          vivo.current.alAviso(
            'Tu personaje ya no está en este equipo: volviste a tu avatar de bloques.',
          );
        } else if (r.tipo === 'actualizar') {
          guardarElegido(guardia(), r.personaje);
          setElegido(r.personaje);
        }
      },
      () => undefined, // Sin servidor se conserva: si el GLB no carga, la sala dibuja el avatar de bloques.
    );
  }, [refrescarServicio, refrescarBiblioteca, contexto]);

  // Del catálogo fijo solo se ofrecen los modelos que de verdad están en este equipo.
  useEffect(() => {
    let vigente = true;
    const candidatos = PERSONAJES.flatMap((p) => personajeDeCatalogoGuardable(p.id) ?? []);
    void Promise.all(
      candidatos.map((c) =>
        fetch(c.url, { method: 'HEAD' }).then(
          (r) => esRespuestaDeModelo({ ok: r.ok, tipo: r.headers.get('content-type') ?? '' }),
          () => false,
        ),
      ),
    ).then((hay) => {
      if (vigente) setCatalogo(candidatos.filter((_, i) => hay[i]));
    });
    return () => {
      vigente = false;
    };
  }, []);

  // Sigue al servidor mientras trabaja (boceto o generación); se detiene en boceto listo, listo o fallido.
  const seguir = seguirConsultando(proceso);
  const idProceso = proceso.id;
  useEffect(() => {
    if (!seguir || idProceso === null) return;
    const control = new AbortController();
    void seguirProceso(contexto, idProceso, control.signal);
    return () => control.abort();
  }, [seguir, idProceso, contexto]);

  const elegir = useCallback((personaje: PersonajeGuardado | null) => {
    guardarElegido(guardia(), personaje);
    setElegido(personaje);
  }, []);

  /** Pasa a usar el personaje que terminó de generarse y cierra el proceso. */
  const adoptar = useCallback(() => {
    const vista = vivo.current.proceso.vista;
    const personaje = vista && personajeDeVista(vista);
    if (!personaje) return;
    elegir(personaje);
    borrarPendiente(guardia());
    despachar({ tipo: 'descartar' });
    void refrescarBiblioteca();
    void refrescarServicio();
  }, [elegir, refrescarBiblioteca, refrescarServicio]);

  // Un personaje que acaba de quedar listo ya está en la biblioteca del servidor.
  useEffect(() => {
    if (proceso.fase === 'listo') void refrescarBiblioteca();
  }, [proceso.fase, refrescarBiblioteca]);

  // Terminó fuera del paso «Tú»: se avisa y pasa a usarlo sin recargar.
  useEffect(() => {
    if (proceso.fase !== 'listo' || enPersonaje) return;
    const nombre = proceso.vista?.nombre ?? proceso.nombre;
    adoptar();
    alAviso(
      nombre ? `${nombre} está listo: ya lo manejas.` : 'Tu personaje está listo: ya lo manejas.',
    );
  }, [proceso.fase, enPersonaje, adoptar, alAviso]);

  const borrar = useCallback(
    async (id: string) => {
      try {
        await borrarPersonaje(id);
      } catch (e) {
        alAviso(e instanceof ErrorPersonaje ? e.message : 'No se pudo borrar el personaje.');
        return;
      }
      if (leerElegido(guardia())?.id === id) {
        elegir(null);
        alAviso('Borraste tu personaje: volviste a tu avatar de bloques.');
      }
      void refrescarBiblioteca();
      void refrescarServicio();
    },
    [alAviso, elegir, refrescarBiblioteca, refrescarServicio],
  );

  return {
    servicio,
    proceso,
    ocupado,
    generados,
    catalogo,
    elegido,
    subir: (entrada: EntradaPersonaje) => conOcupado(() => subirImagen(contexto, entrada)),
    repetir: (descripcion?: string) =>
      proceso.id === null
        ? Promise.resolve()
        : conOcupado(() => repetirBocetoAccion(contexto, proceso.id!, descripcion)),
    aprobar: (nombre: string) =>
      proceso.id === null
        ? Promise.resolve()
        : conOcupado(() => aprobarBoceto(contexto, proceso.id!, nombre)),
    reintentar: () => conOcupado(() => reintentarEtapa(contexto, proceso)),
    reconectar: () => despachar({ tipo: 'reconectar' }),
    empezarDeNuevo: () => conOcupado(() => empezarDeNuevo(contexto, proceso)),
    adoptar,
    elegir,
    borrar,
    refrescar: () => {
      void refrescarServicio();
      void refrescarBiblioteca();
    },
  };
}

export type Personajes = ReturnType<typeof usePersonajes>;
