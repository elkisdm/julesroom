/** Valores iniciales parametrizables del servidor de generación con Tripo. Nada viene de variables de entorno. */
export interface ConfigTripo {
  puerto: number;
  origenesPermitidos: string[];
  /** Tope del cuerpo de `POST /api/tripo/objetos`, en bytes. */
  maxCuerpoBytes: number;
  textoMinimo: number;
  textoMaximo: number;
  /** Objetos que pueden crear tarea en Tripo por día (cada uno gasta unos 35 créditos). */
  topeDiario: number;
  /** Zona en la que se cuenta el día del tope. */
  zonaHoraria: string;
  baseApi: string;
  /** Bloque fijo que se agrega al texto del usuario para que el objeto calce con el mundo de bloques. */
  estilo: string;
  modeloImagen: string;
  tamanoImagen: string;
  modelo3d: string;
  limiteCaras: number;
  versionTextura: string;
  intervaloSondeoMs: number;
  /** Corte por tiempo de cada etapa (imagen, modelo). */
  corteEtapaMs: number;
  /** Corte de cada llamada HTTP individual a Tripo o a la descarga. */
  corteLlamadaMs: number;
  /** Tope del GLB descargado, en bytes. */
  maxModeloBytes: number;

  // Personaje personalizado desde una imagen (ver docs/specs/personaje-personalizado.md).
  /** Personajes que se pueden empezar por día (cada uno gasta unos 140 créditos al aprobarse). */
  topePersonajesDiario: number;
  /** Bocetos (image-to-image, 5 créditos) que se pueden pedir por día, contando los repetidos. */
  topeBocetosDiario: number;
  /** Créditos que cuesta un personaje completo con un solo boceto; solo informativo para la interfaz. */
  costoEstimadoPersonaje: number;
  /** Archivo de la imagen ancla de estilo, dentro de la carpeta de modelos. Sin él, el boceto usa solo el prompt. */
  nombreAncla: string;
  /** Tope de la imagen subida, en bytes (Tripo acepta hasta 20 MB). */
  imagenMaxBytes: number;
  /** Lado mínimo de la imagen subida, en píxeles. */
  imagenLadoMinimo: number;
  /** Proporción máxima ancho/alto (y su inversa) que acepta Tripo. */
  imagenProporcionMax: number;
  /** Largo máximo de la descripción opcional y del nombre del personaje, en caracteres. */
  descripcionMaxima: number;
  nombreMaximo: number;
  /** Prompt del boceto con el ancla de estilo como segunda referencia; el prompt sin ancla usa solo la imagen. */
  promptBocetoConAncla: string;
  promptBocetoSinAncla: string;
  limiteCarasPersonaje: number;
  modeloEsqueleto: string;
  /** Clips que viajan dentro del GLB del personaje (con malla). */
  animacionesBase: string[];
  /** Clips que viajan en un GLB aparte, sin malla. */
  animacionesExtra: string[];
  /** Altura (m) del personaje generado; la del avatar de bloques. */
  altoPersonaje: number;
}

export const ESTILO_JULES_ROOM =
  '3D render of a blocky low-poly video game prop built from simple rounded boxes, flat solid colors, smooth matte plastic, no texture noise, soft even studio lighting, no harsh shadows, single object, centered, full object visible, plain light grey background, three-quarter front view';

const ESTILO_AVATAR =
  'blocky voxel character made of small cubes, big cubic head, short blocky body, flat solid colors';
const POSE_AVATAR =
  'Standing in a relaxed A-pose with arms slightly away from the body, legs apart, facing the camera, full body visible from head to shoes, centered, plain light grey background, soft even studio lighting, no lanyard, no text, no props.';

export const CONFIG_TRIPO: ConfigTripo = {
  puerto: 8799,
  origenesPermitidos: [
    'http://localhost:5352',
    'http://127.0.0.1:5352',
    'http://localhost:5321',
    'http://127.0.0.1:5321',
  ],
  maxCuerpoBytes: 1024,
  textoMinimo: 3,
  textoMaximo: 200,
  topeDiario: 10,
  zonaHoraria: 'America/Santiago',
  baseApi: 'https://openapi.tripo3d.ai/v3',
  estilo: ESTILO_JULES_ROOM,
  modeloImagen: 'seedream_v5',
  tamanoImagen: '2048x2048',
  modelo3d: 'v3.1-20260211',
  limiteCaras: 15000,
  versionTextura: 'v3.5-20260815',
  intervaloSondeoMs: 3000,
  corteEtapaMs: 5 * 60 * 1000,
  corteLlamadaMs: 30_000,
  maxModeloBytes: 20 * 1024 * 1024,
  topePersonajesDiario: 3,
  topeBocetosDiario: 15,
  costoEstimadoPersonaje: 140,
  nombreAncla: 'ancla-estilo.png',
  imagenMaxBytes: 20 * 1024 * 1024,
  imagenLadoMinimo: 64,
  imagenProporcionMax: 3,
  descripcionMaxima: 200,
  nombreMaximo: 40,
  promptBocetoConAncla: `Turn the person from image[1] into a full-body game avatar drawn in exactly the art style of image[2]: ${ESTILO_AVATAR}. Keep the person's identity: hair, skin tone, glasses, facial hair and outfit as seen in image[1]. ${POSE_AVATAR}`,
  promptBocetoSinAncla: `Turn this person into a full-body 3D game avatar: ${ESTILO_AVATAR}, chunky toy proportions. Keep the person's identity: hair, skin tone, glasses, facial hair and outfit as seen in the image. ${POSE_AVATAR}`,
  limiteCarasPersonaje: 30000,
  modeloEsqueleto: 'v1.0-20240301',
  animacionesBase: [
    'preset:biped:idle',
    'preset:biped:walk',
    'preset:biped:run',
    'preset:biped:greet_01',
    'preset:biped:victory_celebration',
  ],
  animacionesExtra: ['preset:biped:jump', 'preset:biped:fall', 'preset:biped:sit'],
  altoPersonaje: 1.7,
};

export function configurarTripo(parcial: Partial<ConfigTripo> = {}): ConfigTripo {
  return { ...CONFIG_TRIPO, ...parcial };
}
