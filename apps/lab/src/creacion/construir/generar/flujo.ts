import { ErrorGeneracion, type Avance } from './cliente';
import { ladoDeTamano, nombreDeObjeto, type TamanoId } from './medidas';

/** Los tres pasos de una generación; se inyectan para probarla sin red ni WebGL. */
export interface Pasos {
  pedir: (texto: string, senal?: AbortSignal) => Promise<string>;
  esperar: (
    id: string,
    opciones: { alAvance: (a: Avance) => void; senal?: AbortSignal },
  ) => Promise<{ url: string }>;
  medir: (
    url: string,
    ladoMaximo: number,
  ) => Promise<{ ancho: number; fondo: number; alto: number }>;
}

interface Ganchos {
  /** El servidor dio el id: desde aquí la generación se puede retomar tras recargar. */
  alPedido?: (id: string) => void;
  alAvance?: (a: Avance) => void;
  alMedir?: () => void;
}

const cancelado = () => new ErrorGeneracion('cancelado', 'Generación cancelada.');

/** Espera un objeto ya pedido y mide su GLB con el tamaño elegido. No toca la sala. */
async function completar(
  id: string,
  texto: string,
  tamano: TamanoId,
  pasos: Pasos,
  ganchos: Ganchos,
  senal?: AbortSignal,
) {
  const { url } = await pasos.esperar(id, {
    alAvance: ganchos.alAvance ?? (() => undefined),
    senal,
  });
  if (senal?.aborted) throw cancelado();
  ganchos.alMedir?.();
  let medidas;
  try {
    medidas = await pasos.medir(url, ladoDeTamano(tamano));
  } catch (e) {
    console.error('No se pudo medir el modelo generado', e);
    throw new ErrorGeneracion(
      'servidor',
      'El modelo llegó, pero no se pudo leer. Vuelve a pedirlo.',
    );
  }
  if (senal?.aborted) throw cancelado();
  return { id, url, nombre: nombreDeObjeto(texto), medidas };
}

/** Pide el objeto, espera a que esté listo y lo mide. */
export async function generarModelo(
  texto: string,
  tamano: TamanoId,
  pasos: Pasos,
  ganchos: Ganchos,
  senal?: AbortSignal,
) {
  const id = await pasos.pedir(texto, senal);
  ganchos.alPedido?.(id);
  return completar(id, texto, tamano, pasos, ganchos, senal);
}

/** Sigue una generación ya pedida (tras recargar): si el servidor no la conoce o falló, rechaza. */
export const retomarModelo = completar;
