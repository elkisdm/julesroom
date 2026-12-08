import { existsSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import type { ClienteTripo } from './cliente';
import { glbMuestra } from './glbMuestra';

const URL_SIMULADA = 'https://simulado.invalid/modelo.glb';
const URL_BOCETO = 'https://simulado.invalid/boceto.png';
const URL_PERSONAJE = 'https://simulado.invalid/personaje.glb';
const URL_PERSONAJE_EXTRAS = 'https://simulado.invalid/personaje-extras.glb';
const AVANCE = 34;

/** Archivos que entrega el modo simulado para un personaje; los que no existan se reemplazan por una muestra. */
export interface ArchivosSimulados {
  /** Imagen que hace de boceto (la ancla de estilo). */
  boceto?: string;
  /** GLB con malla y clips, y GLB con solo los clips extra. */
  personaje?: string;
  personajeExtras?: string;
}

/** Cuadrado gris de 64 px, PNG válido armado por código (sin binarios en el repo). */
function pngMuestra(): Uint8Array {
  const lado = 64;
  const filas = Buffer.alloc((lado * 3 + 1) * lado, 0xc8);
  for (let y = 0; y < lado; y++) filas[y * (lado * 3 + 1)] = 0;
  const trozo = (tipo: string, datos: Buffer) => {
    const t = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(t) >>> 0);
    return Buffer.concat([largo, t, crc]);
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(lado, 0);
  cabecera.writeUInt32BE(lado, 4);
  cabecera.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      trozo('IHDR', cabecera),
      trozo('IDAT', deflateSync(filas)),
      trozo('IEND', Buffer.alloc(0)),
    ]),
  );
}

function crc32(b: Buffer): number {
  let c = ~0;
  for (const byte of b) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c;
}

const leerSi = (ruta: string | undefined) =>
  ruta && existsSync(ruta) ? new Uint8Array(readFileSync(ruta)) : undefined;

/**
 * Cliente para `SALA_SIMULADA=1`: no toca la red ni gasta créditos. Cada consulta avanza un tercio y
 * la descarga entrega la caja de muestra (o, en personajes, los archivos indicados), así la interfaz
 * recorre los mismos estados que con Tripo.
 */
export function crearClienteSimulado(archivos: ArchivosSimulados = {}): ClienteTripo {
  const avance = new Map<string, number>();
  let n = 0;
  const nueva = (prefijo: string) => {
    const id = `${prefijo}-${++n}`;
    avance.set(id, 0);
    return Promise.resolve(id);
  };
  const descargas: Record<string, () => Uint8Array> = {
    [URL_BOCETO]: () => leerSi(archivos.boceto) ?? pngMuestra(),
    [URL_PERSONAJE]: () => leerSi(archivos.personaje) ?? glbMuestra(),
    [URL_PERSONAJE_EXTRAS]: () => leerSi(archivos.personajeExtras) ?? glbMuestra(),
  };
  const urlDe = (tarea: string): Record<string, string> => {
    if (tarea.startsWith('sim-boceto')) return { imagenUrl: URL_BOCETO };
    if (tarea.startsWith('sim-base')) return { modeloUrl: URL_PERSONAJE };
    if (tarea.startsWith('sim-extras')) return { modeloUrl: URL_PERSONAJE_EXTRAS };
    return tarea.startsWith('sim-modelo') ? { modeloUrl: URL_SIMULADA } : {};
  };
  return {
    crearImagen: () => nueva('sim-imagen'),
    crearModelo: () => nueva('sim-modelo'),
    subirImagen: () => Promise.resolve(`sim-archivo-${++n}`),
    crearBoceto: () => nueva('sim-boceto'),
    crearModeloDeImagen: () => nueva('sim-modelo'),
    crearEsqueleto: () => nueva('sim-esqueleto'),
    crearAnimaciones: (_tarea, _clips, conGeometria) =>
      nueva(conGeometria ? 'sim-base' : 'sim-extras'),
    consultar(tarea) {
      const progreso = Math.min(100, (avance.get(tarea) ?? 0) + AVANCE);
      avance.set(tarea, progreso);
      if (progreso < 100) return Promise.resolve({ estado: 'sigue', progreso });
      return Promise.resolve({ estado: 'exito', progreso, creditos: 0, ...urlDe(tarea) });
    },
    descargar: (url) => Promise.resolve(descargas[url]?.() ?? glbMuestra()),
  };
}
