import type { TipoImagen } from './cliente';

export interface DatosImagen {
  tipo: TipoImagen;
  ancho: number;
  alto: number;
}

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const empieza = (b: Uint8Array, firma: number[]) => firma.every((v, i) => b[i] === v);

function dimensionesPng(b: Uint8Array): DatosImagen | undefined {
  // Firma (8) + largo del trozo (4) + «IHDR» (4) + ancho (4) + alto (4).
  if (b.length < 24 || String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!) !== 'IHDR') {
    return undefined;
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { tipo: 'image/png', ancho: v.getUint32(16), alto: v.getUint32(20) };
}

/** Recorre los segmentos hasta el primer «start of frame», que trae el alto y el ancho. */
function dimensionesJpeg(b: Uint8Array): DatosImagen | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return undefined;
    const marca = b[i + 1]!;
    if (marca === 0xff) {
      i += 1;
      continue;
    }
    if (marca === 0x01 || (marca >= 0xd0 && marca <= 0xd8)) {
      i += 2;
      continue;
    }
    if (marca === 0xd9 || marca === 0xda) return undefined;
    const largo = v.getUint16(i + 2);
    const esMarcoDeImagen = marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca);
    if (esMarcoDeImagen) {
      if (i + 9 > b.length) return undefined;
      return { tipo: 'image/jpeg', alto: v.getUint16(i + 5), ancho: v.getUint16(i + 7) };
    }
    i += 2 + largo;
  }
  return undefined;
}

/**
 * Tipo real de la imagen por su firma (la extensión y el `Content-Type` del cliente no cuentan) y sus
 * dimensiones. Solo PNG y JPEG; `undefined` si no lo son o la cabecera está truncada.
 */
export function leerImagen(bytes: Uint8Array): DatosImagen | undefined {
  if (empieza(bytes, FIRMA_PNG)) return dimensionesPng(bytes);
  if (empieza(bytes, [0xff, 0xd8, 0xff])) return dimensionesJpeg(bytes);
  return undefined;
}

export interface LimitesImagen {
  maxBytes: number;
  ladoMinimo: number;
  proporcionMax: number;
}

export type ResultadoImagen =
  | { ok: true; imagen: DatosImagen }
  | { ok: false; error: 'imagen-demasiado-grande' | 'imagen-invalida'; mensaje: string };

/** Valida lo que se sube: tamaño, tipo real y proporción (Tripo acepta entre 1/3 y 3). */
export function validarImagen(bytes: Uint8Array, limites: LimitesImagen): ResultadoImagen {
  if (bytes.length > limites.maxBytes) {
    const mb = Math.round(limites.maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: 'imagen-demasiado-grande',
      mensaje: `La imagen pesa demasiado. El máximo es ${mb} MB.`,
    };
  }
  const imagen = leerImagen(bytes);
  if (!imagen || imagen.ancho === 0 || imagen.alto === 0) {
    return {
      ok: false,
      error: 'imagen-invalida',
      mensaje: 'Sube una imagen JPEG o PNG válida.',
    };
  }
  if (Math.min(imagen.ancho, imagen.alto) < limites.ladoMinimo) {
    return {
      ok: false,
      error: 'imagen-invalida',
      mensaje: `La imagen es muy pequeña: cada lado debe tener al menos ${limites.ladoMinimo} píxeles.`,
    };
  }
  const proporcion = imagen.ancho / imagen.alto;
  if (proporcion > limites.proporcionMax || proporcion < 1 / limites.proporcionMax) {
    return {
      ok: false,
      error: 'imagen-invalida',
      mensaje: `La proporción de la imagen no sirve: el ancho y el alto no pueden diferir más de ${limites.proporcionMax} veces.`,
    };
  }
  return { ok: true, imagen };
}
