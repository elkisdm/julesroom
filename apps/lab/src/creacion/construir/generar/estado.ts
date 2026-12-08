/**
 * Estado de una generación como reductor puro: reposo → pidiendo → imagen → modelo → descargando →
 * midiendo → listo | error. Solo hay una generación a la vez y lo que llega tarde (tras cancelar) se ignora.
 */
export type Fase =
  'reposo' | 'pidiendo' | 'imagen' | 'modelo' | 'descargando' | 'midiendo' | 'listo' | 'error';

export interface EstadoGeneracion {
  fase: Fase;
  /** Avance global 0–100 de toda la generación. */
  progreso: number;
  texto: string;
  /** Solo en `error`. */
  mensaje: string | null;
}

export type AccionGeneracion =
  | { tipo: 'pedir'; texto: string }
  | { tipo: 'retomar'; texto: string }
  | { tipo: 'avance'; estado: 'imagen' | 'modelo' | 'descargando'; progreso: number }
  | { tipo: 'midiendo' }
  | { tipo: 'listo' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'cancelar' }
  | { tipo: 'reiniciar' };

export const estadoInicial: EstadoGeneracion = {
  fase: 'reposo',
  progreso: 0,
  texto: '',
  mensaje: null,
};

/** Nombre de cada etapa en lenguaje llano (lo que ve la persona junto a la barra). */
export const ETAPAS: Record<'pidiendo' | 'imagen' | 'modelo' | 'descargando' | 'midiendo', string> =
  {
    pidiendo: 'Enviando tu pedido',
    imagen: 'Dibujando la idea',
    modelo: 'Armando el modelo 3D',
    descargando: 'Trayéndolo a tu sala',
    midiendo: 'Ajustando el tamaño',
  };

export const estaActiva = (s: EstadoGeneracion): boolean =>
  s.fase !== 'reposo' && s.fase !== 'listo' && s.fase !== 'error';

const limitar = (n: number) => Math.min(100, Math.max(0, n));

export function reducirGeneracion(s: EstadoGeneracion, a: AccionGeneracion): EstadoGeneracion {
  switch (a.tipo) {
    case 'pedir': {
      const texto = a.texto.trim();
      if (estaActiva(s) || texto === '') return s;
      return { fase: 'pidiendo', progreso: 0, texto, mensaje: null };
    }
    case 'retomar':
      // Tras recargar: la generación ya existe en el servidor; se espera desde el principio de su avance.
      return estaActiva(s) ? s : { fase: 'imagen', progreso: 0, texto: a.texto, mensaje: null };
    case 'avance':
      if (!estaActiva(s)) return s;
      return {
        ...s,
        fase: a.estado,
        // El servidor informa un avance global (0–100 entre las tres etapas): nunca retrocede.
        progreso: Math.max(s.progreso, limitar(a.progreso)),
      };
    case 'midiendo':
      return estaActiva(s) ? { ...s, fase: 'midiendo', progreso: 100 } : s;
    case 'listo':
      return estaActiva(s) ? { ...s, fase: 'listo', progreso: 100 } : s;
    case 'error':
      return estaActiva(s) ? { ...s, fase: 'error', mensaje: a.mensaje } : s;
    case 'cancelar':
      return estaActiva(s) ? estadoInicial : s;
    case 'reiniciar':
      return estadoInicial;
  }
}
