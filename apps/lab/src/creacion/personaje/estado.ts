/**
 * El proceso «personaje desde una imagen» como reductor puro: reposo → subiendo → estilizando → boceto →
 * generando → listo | fallido. Solo hay un proceso a la vez; su verdad vive en el servidor y aquí se refleja
 * lo que informa (`vista`), nunca más adelantado salvo al aprobar o repetir, donde la interfaz avanza sin esperar.
 */
import type { EstadoPersonaje, EtapaPersonaje, VistaPersonaje } from './cliente';

export type FaseProceso =
  'reposo' | 'subiendo' | 'estilizando' | 'boceto' | 'generando' | 'listo' | 'fallido';

export interface EstadoProceso {
  fase: FaseProceso;
  id: string | null;
  vista: VistaPersonaje | null;
  modo: 'foto' | 'dibujo' | null;
  /** El nombre con el que se aprobó (el servidor lo devuelve después). */
  nombre: string | null;
  /** Un aviso para la persona: un error al subir, un tope o una pérdida. */
  mensaje: string | null;
  /** No se pudo consultar al servidor: se deja de insistir hasta que la persona reintente. */
  sinConexion: boolean;
}

export type AccionProceso =
  | { tipo: 'subir'; modo: 'foto' | 'dibujo' }
  | { tipo: 'creado'; id: string }
  | { tipo: 'error-subida'; mensaje: string }
  | { tipo: 'vista'; vista: VistaPersonaje }
  | { tipo: 'retomar'; vista: VistaPersonaje }
  | { tipo: 'repetir' }
  | { tipo: 'aprobar'; nombre: string }
  | { tipo: 'reintentar' }
  | { tipo: 'error-accion'; mensaje: string }
  | { tipo: 'sin-conexion'; mensaje: string }
  | { tipo: 'reconectar' }
  | { tipo: 'perdido'; mensaje: string }
  | { tipo: 'descartar' };

export const estadoInicial: EstadoProceso = {
  fase: 'reposo',
  id: null,
  vista: null,
  modo: null,
  nombre: null,
  mensaje: null,
  sinConexion: false,
};

const FASE_DE_ESTADO: Record<EstadoPersonaje, FaseProceso> = {
  estilizando: 'estilizando',
  'boceto-listo': 'boceto',
  modelando: 'generando',
  esqueleto: 'generando',
  animando: 'generando',
  listo: 'listo',
  fallido: 'fallido',
};

/** El avance de una etapa solo sube mientras no cambie de familia (boceto o generación completa). */
const familia = (e: EstadoPersonaje) =>
  e === 'estilizando'
    ? 'boceto'
    : e === 'modelando' || e === 'esqueleto' || e === 'animando'
      ? 'generacion'
      : e;

/** El estado en que quedó la etapa de un personaje fallido (para seguir la misma familia al reintentar). */
const ESTADO_DE_ETAPA: Record<EtapaPersonaje, EstadoPersonaje> = {
  boceto: 'estilizando',
  modelo: 'modelando',
  esqueleto: 'esqueleto',
  animaciones: 'animando',
};

function conVista(s: EstadoProceso, v: VistaPersonaje): EstadoProceso {
  const previa = s.vista;
  const avance =
    previa && familia(previa.estado) === familia(v.estado)
      ? Math.max(previa.avance, v.avance)
      : v.avance;
  return {
    ...s,
    id: v.id,
    fase: FASE_DE_ESTADO[v.estado],
    vista: { ...v, avance },
    nombre: v.nombre ?? s.nombre,
    sinConexion: false,
    mensaje: v.estado === 'fallido' ? null : s.mensaje,
  };
}

export function reducirProceso(s: EstadoProceso, a: AccionProceso): EstadoProceso {
  switch (a.tipo) {
    case 'subir':
      return s.fase === 'reposo' ? { ...estadoInicial, fase: 'subiendo', modo: a.modo } : s;
    case 'creado':
      return s.fase === 'subiendo' ? { ...s, fase: 'estilizando', id: a.id } : s;
    case 'error-subida':
      return s.fase === 'subiendo' ? { ...estadoInicial, mensaje: a.mensaje } : s;
    case 'vista':
      return s.id === a.vista.id ? conVista(s, a.vista) : s;
    case 'retomar':
      return s.id === null && s.fase === 'reposo' ? conVista(s, a.vista) : s;
    case 'repetir': {
      if (s.fase !== 'boceto' || !s.vista) return s;
      // El servidor retira el boceto anterior mientras dibuja el nuevo.
      const vista: VistaPersonaje = {
        ...s.vista,
        estado: 'estilizando',
        etapa: 'boceto',
        avance: 0,
      };
      delete vista.bocetoUrl;
      return { ...s, fase: 'estilizando', mensaje: null, vista };
    }
    case 'aprobar':
      return s.fase === 'boceto' && s.vista
        ? {
            ...s,
            fase: 'generando',
            nombre: a.nombre,
            mensaje: null,
            vista: { ...s.vista, estado: 'modelando', etapa: 'modelo', avance: 0 },
          }
        : s;
    case 'reintentar': {
      if (s.fase !== 'fallido' || !s.vista) return s;
      const estado = ESTADO_DE_ETAPA[s.vista.etapa];
      const vista: VistaPersonaje = { ...s.vista, estado };
      delete vista.error;
      return { ...s, fase: FASE_DE_ESTADO[estado], mensaje: null, vista };
    }
    case 'error-accion':
      return { ...s, mensaje: a.mensaje };
    case 'sin-conexion':
      return s.id === null ? s : { ...s, sinConexion: true, mensaje: a.mensaje };
    case 'reconectar':
      return { ...s, sinConexion: false, mensaje: null };
    case 'perdido':
      return { ...estadoInicial, mensaje: a.mensaje };
    case 'descartar':
      return estadoInicial;
  }
}

/** Algo está corriendo (la persona puede seguir con el onboarding mientras tanto). */
export const enCurso = (s: EstadoProceso): boolean =>
  s.fase === 'subiendo' || s.fase === 'estilizando' || s.fase === 'generando';

/** El servidor trabaja y hay que preguntarle cómo va. */
export const seguirConsultando = (s: EstadoProceso): boolean =>
  s.id !== null && !s.sinConexion && (s.fase === 'estilizando' || s.fase === 'generando');

/** Un fallo se retoma con la misma acción que lo causó: repetir el boceto o confirmar la etapa. */
export const accionDeReintento = (s: EstadoProceso): 'boceto' | 'confirmar' =>
  s.vista?.etapa === 'boceto' ? 'boceto' : 'confirmar';

const TEXTOS_ESPERA: readonly (readonly [number, string])[] = [
  [0, 'Mirando tu imagen'],
  [6, 'Dibujando a tu personaje'],
  [14, 'Cuidando el estilo de Jules Room'],
  [22, 'Puliendo los detalles'],
];

/** El texto que acompaña la espera del boceto (~30 s): cambia con los segundos transcurridos. */
export function textoDeEspera(segundos: number): string {
  let texto = TEXTOS_ESPERA[0]![1];
  for (const [desde, t] of TEXTOS_ESPERA) if (segundos >= desde) texto = t;
  return texto;
}

export interface PasoGeneracion {
  texto: string;
  estado: 'hecho' | 'actual' | 'pendiente';
}

const PASOS: readonly { clave: EstadoPersonaje; texto: string }[] = [
  { clave: 'modelando', texto: 'Modelando' },
  { clave: 'esqueleto', texto: 'Esqueleto' },
  { clave: 'animando', texto: 'Animando' },
];

/** Las tres etapas de la generación con lo hecho, lo que corre y lo que falta. */
export function pasosDeGeneracion(estado: EstadoPersonaje): PasoGeneracion[] {
  const actual = estado === 'listo' ? PASOS.length : PASOS.findIndex((p) => p.clave === estado);
  return PASOS.map((p, i) => ({
    texto: p.texto,
    estado: i < actual ? 'hecho' : i === actual ? 'actual' : 'pendiente',
  }));
}
