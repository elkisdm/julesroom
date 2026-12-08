/**
 * «Pídelo y aparece»: conecta el cliente del servidor de objetos, el estado de la generación y la sala.
 * Vive por encima del panel (en `Crear`): cerrar el panel o salir de construir no corta la espera. Al
 * terminar, registra el modelo como un tipo de la sala (`agregarGenerado`); en construir queda en la mano
 * y fuera de construir avisa. El id del trabajo se guarda para retomarlo si se recarga la página.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { agregarGenerado, medirModelo } from '@oficina/motor';
import type { Almacen, SalaGuardada } from '@oficina/motor';
import {
  consultarEstado,
  type Avance,
  ErrorGeneracion,
  esperarObjeto,
  pedirObjeto,
  type EstadoServicio,
} from './cliente';
import { estadoInicial, reducirGeneracion } from './estado';
import { generarModelo, retomarModelo, type Pasos } from './flujo';
import { medidasParaGenerado, type TamanoId } from './medidas';
import { borrarPendiente, guardarPendiente, leerPendiente, type Pendiente } from './pendiente';

const PASOS: Pasos = {
  pedir: (texto, senal) => pedirObjeto(texto, { senal }),
  esperar: (id, { alAvance, senal }) => esperarObjeto(id, { alAvance, senal }),
  medir: medirModelo,
};

export const AVISO_LISTO = 'Tu objeto está listo: ábrelo en construir';

/** `localStorage` (como la sala); si no responde, un almacén en memoria. */
function almacenLocal(): Almacen {
  try {
    const ls = window.localStorage;
    ls.getItem('jules-room/prueba');
    return ls;
  } catch {
    const m = new Map<string, string>();
    return {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    };
  }
}

/** Lo que sabemos del servicio: cargando, caído (con la razón) o su estado real. */
export type Servicio =
  { tipo: 'cargando' } | { tipo: 'caido'; razon: string } | (EstadoServicio & { tipo: 'ok' });

interface Opciones {
  sala: SalaGuardada;
  aplicar: (s: SalaGuardada) => void;
  tomar: (tipo: string) => void;
  /** Solo dentro de la sala se registra el objeto; fuera, la generación espera (o se retoma al volver). */
  activo: boolean;
  construyendo: boolean;
  /** Aviso discreto cuando algo termina o falla con el modo construir cerrado. */
  alAviso: (texto: string) => void;
}

export function useGenerar(opciones: Opciones) {
  const [estado, despachar] = useReducer(reducirGeneracion, estadoInicial);
  const [servicio, setServicio] = useState<Servicio>({ tipo: 'cargando' });
  const [ultimoTipo, setUltimoTipo] = useState<string | null>(null);
  const control = useRef<AbortController | null>(null);
  const almacen = useRef<Almacen | null>(null);
  const vivo = useRef(opciones);
  vivo.current = opciones;
  const guardia = () => (almacen.current ??= almacenLocal());

  const refrescar = useCallback(async () => {
    try {
      setServicio({ ...(await consultarEstado()), tipo: 'ok' });
    } catch (e) {
      setServicio({
        tipo: 'caido',
        razon:
          e instanceof ErrorGeneracion ? e.message : 'No se pudo consultar el servidor de objetos.',
      });
    }
  }, []);

  /** Una generación nueva o una retomada; solo una a la vez. */
  const correr = useCallback(
    async (modo: { nuevo: { texto: string; tamano: TamanoId } } | { retomar: Pendiente }) => {
      if (control.current) return;
      const c = new AbortController();
      control.current = c;
      const { texto, tamano } = 'nuevo' in modo ? modo.nuevo : modo.retomar;
      despachar({ tipo: 'nuevo' in modo ? 'pedir' : 'retomar', texto });
      const ganchos = {
        alPedido: (id: string) => guardarPendiente(guardia(), { id, texto, tamano }),
        alAvance: (a: Avance) => despachar({ tipo: 'avance', ...a }),
        alMedir: () => despachar({ tipo: 'midiendo' }),
      };
      const fallar = (mensaje: string) => {
        despachar({ tipo: 'error', mensaje });
        if (!vivo.current.construyendo) vivo.current.alAviso(mensaje);
      };
      try {
        const r =
          'nuevo' in modo
            ? await generarModelo(texto, tamano, PASOS, ganchos, c.signal)
            : await retomarModelo(modo.retomar.id, texto, tamano, PASOS, ganchos, c.signal);
        if (!vivo.current.activo) {
          // Se salió de la sala: el trabajo sigue pendiente y se retoma al volver a entrar.
          despachar({ tipo: 'cancelar' });
          return;
        }
        const agregado = agregarGenerado(vivo.current.sala, {
          id: r.id,
          nombre: r.nombre,
          url: r.url,
          ...medidasParaGenerado(r.medidas),
        });
        borrarPendiente(guardia());
        if (!agregado.ok) {
          fallar(agregado.motivo);
          return;
        }
        vivo.current.aplicar(agregado.sala);
        setUltimoTipo(agregado.tipo);
        if (vivo.current.construyendo) vivo.current.tomar(agregado.tipo);
        else vivo.current.alAviso(AVISO_LISTO);
        despachar({ tipo: 'listo' });
      } catch (e) {
        // Cancelado: lo decide `cancelar` (borra el pendiente) o el desmontaje (lo conserva para retomar).
        if (e instanceof ErrorGeneracion && e.codigo === 'cancelado') return;
        console.error('Falló la generación del objeto', e);
        // Sin servidor no se sabe si el trabajo existe: se conserva para el próximo intento de retomar.
        if (!(e instanceof ErrorGeneracion && e.codigo === 'sin-servidor'))
          borrarPendiente(guardia());
        fallar(
          e instanceof ErrorGeneracion
            ? e.message
            : 'No se pudo generar el objeto. Inténtalo de nuevo.',
        );
      } finally {
        if (control.current === c) control.current = null;
        void refrescar();
      }
    },
    [refrescar],
  );

  useEffect(() => {
    void refrescar();
    // Cerrar la página corta la espera, pero el pendiente queda guardado y se retoma al volver.
    return () => control.current?.abort();
  }, [refrescar]);

  // Al entrar a la sala con un trabajo pendiente (recarga o vuelta de «Mis salas»), se retoma.
  const { activo } = opciones;
  useEffect(() => {
    if (!activo || control.current) return;
    const pendiente = leerPendiente(guardia());
    if (pendiente) void correr({ retomar: pendiente });
  }, [activo, correr]);

  const generar = useCallback(
    async (texto: string, tamano: TamanoId) => {
      if (texto.trim() === '') return;
      await correr({ nuevo: { texto, tamano } });
    },
    [correr],
  );

  const cancelar = useCallback(() => {
    control.current?.abort();
    control.current = null;
    borrarPendiente(guardia());
    despachar({ tipo: 'cancelar' });
  }, []);

  return { estado, servicio, ultimoTipo, generar, cancelar };
}

export type Generacion = ReturnType<typeof useGenerar>;
