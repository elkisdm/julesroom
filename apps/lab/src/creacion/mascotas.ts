import { crearPerfilMascota } from '@oficina/motor';
import type { PerfilMascota } from '@oficina/motor';

/** Dónde sirve el servidor los GLB generados (carpeta ignorada por git, ver su README). */
export const RUTA_MODELOS = '/modelos-generados/';

export interface DatosMascota {
  id: string;
  /** Nombre visible. */
  nombre: string;
  archivo: string;
  /** Altura inicial (m). */
  alto: number;
  tipo: 'cuadrupedo' | 'hexapodo' | 'bipedo';
  /** Su personalidad: valores iniciales parametrizables (ver `PerfilMascota`). */
  perfil: PerfilMascota;
}

export const MASCOTAS: readonly DatosMascota[] = [
  {
    id: 'husky',
    nombre: 'Husky',
    archivo: 'husky.glb',
    alto: 0.55,
    tipo: 'cuadrupedo',
    // Juguetón y enérgico: salta alto, da vueltas, se echa panza arriba y mueve toda la cola.
    perfil: crearPerfilMascota({
      energia: 0.9,
      curiosidad: 0.6,
      nerviosismo: 0.2,
      retrasoImitar: 0.12,
      alturaSalto: 0.65,
      pausa: { min: 0.5, max: 1.8 },
      pesos: { saltito: 1.4, sacudirse: 1, girar: 1.2, olfatear: 0.8, mirarAlrededor: 0.6 },
      elasticidad: 1.1,
      rebote: 0.05,
      meneo: 0.03,
      cola: 0.7,
      acercamiento: 0.7,
      alturaEchada: 0.65,
      caricias: ['alegria', 'girar', 'sacudirse'],
    }),
  },
  {
    id: 'bug',
    nombre: 'Bug',
    archivo: 'bug.glb',
    alto: 0.45,
    tipo: 'hexapodo',
    // Nervioso: movimientos cortos y rápidos, se sobresalta y se esconde detrás del personaje.
    perfil: crearPerfilMascota({
      energia: 0.8,
      curiosidad: 0.7,
      nerviosismo: 0.95,
      retrasoImitar: 0.12,
      alturaSalto: 0.3,
      pausa: { min: 0.4, max: 1.4 },
      pesos: {
        mirarAlrededor: 1.6,
        olfatear: 0.5,
        saltito: 1.4,
        sacudirse: 1.2,
        girar: 0.4,
        curiosear: 0.8,
        esconderse: 1.2,
        mirarPersonaje: 0.5,
      },
      elasticidad: 0.7,
      rebote: 0.02,
      meneo: 0.02,
      cola: 0.5,
      acercamiento: 0.45,
      alturaEchada: 0.55,
      caricias: ['sacudirse', 'alegria', 'girar'],
    }),
  },
  {
    id: 'pato',
    nombre: 'Pato',
    archivo: 'pato.glb',
    alto: 0.5,
    tipo: 'bipedo',
    // Bamboleante: se mece de lado a lado al caminar y aletea con los brazos cuando está contento.
    perfil: crearPerfilMascota({
      energia: 0.45,
      curiosidad: 0.5,
      nerviosismo: 0.25,
      retrasoImitar: 0.22,
      alturaSalto: 0.3,
      pausa: { min: 1, max: 2.8 },
      pesos: { saltito: 0.5, sacudirse: 1.3, olfatear: 1.2, curiosear: 0.9 },
      elasticidad: 0.9,
      rebote: 0.02,
      meneo: 0.14,
      cola: 0.35,
      aleteo: 0.9,
      alturaEchada: 0.72,
      caricias: ['alegria', 'sacudirse', 'girar'],
    }),
  },
  {
    id: 'robot',
    nombre: 'Robot',
    archivo: 'robot.glb',
    alto: 0.6,
    tipo: 'bipedo',
    // Metódico: gira en ángulos marcados, «escanea» mirando a los lados y salta seco.
    perfil: crearPerfilMascota({
      energia: 0.5,
      curiosidad: 0.8,
      nerviosismo: 0.05,
      retrasoImitar: 0.25,
      alturaSalto: 0.35,
      pausa: { min: 1.2, max: 3 },
      pesos: {
        mirarAlrededor: 2,
        olfatear: 0.4,
        saltito: 0.7,
        sacudirse: 0.2,
        mirarPersonaje: 1.3,
      },
      elasticidad: 0.25,
      rebote: 0.015,
      meneo: 0.01,
      cola: 0,
      acercamiento: 0.9,
      pasoGiro: Math.PI / 2,
      alturaEchada: 0.85,
      caricias: ['girar', 'alegria', 'sacudirse'],
    }),
  },
];

/** La mascota de `?mascota=<id>`, lista para `<Oficina mascota>`; sin parámetro o con un id desconocido, ninguna. */
export function mascotaDeBusqueda(
  busqueda: string,
): { url: string; alto: number; nombre: string; perfil: PerfilMascota } | undefined {
  const id = new URLSearchParams(busqueda).get('mascota');
  const datos = MASCOTAS.find((m) => m.id === id);
  return (
    datos && {
      url: RUTA_MODELOS + datos.archivo,
      alto: datos.alto,
      nombre: datos.nombre,
      perfil: datos.perfil,
    }
  );
}
