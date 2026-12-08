import { PARAMETROS_GENERADOS, tipoObjeto } from '@oficina/motor';
import type { Generado, TipoObjeto } from '@oficina/motor';

/** Tamaños que elige la persona: lado mayor del objeto, en metros. Valores iniciales parametrizables. */
export const TAMANOS = [
  { id: 'chico', nombre: 'Chico', lado: 0.5 },
  { id: 'mediano', nombre: 'Mediano', lado: 1.0 },
  { id: 'grande', nombre: 'Grande', lado: 1.6 },
] as const;

export type TamanoId = (typeof TAMANOS)[number]['id'];

export const TAMANO_INICIAL: TamanoId = 'mediano';

export const ladoDeTamano = (id: TamanoId): number =>
  TAMANOS.find((t) => t.id === id)?.lado ?? TAMANOS[1].lado;

/** Medidas medidas en el modelo → las de la ficha: al centímetro y dentro del rango que acepta el catálogo. */
export function medidasParaGenerado(m: { ancho: number; fondo: number; alto: number }) {
  const { medidaMin, medidaMax } = PARAMETROS_GENERADOS;
  const ajustar = (v: number) =>
    Number.isFinite(v)
      ? Math.min(medidaMax, Math.max(medidaMin, Math.round(v * 100) / 100))
      : medidaMin;
  return { ancho: ajustar(m.ancho), fondo: ajustar(m.fondo), alto: ajustar(m.alto) };
}

/** Nombre que ve la persona: el texto que escribió, ordenado y con inicial en mayúscula. */
export function nombreDeObjeto(texto: string): string {
  const limpio = texto.trim().replace(/\s+/g, ' ');
  return limpio.charAt(0).toLocaleUpperCase('es') + limpio.slice(1);
}

/** Fichas de los modelos generados de ESTA sala (para volver a colocarlos); las que no resuelven se omiten. */
export function tiposGeneradosDeSala(
  generados: Record<string, Generado> | undefined,
): TipoObjeto[] {
  return Object.keys(generados ?? {})
    .map((id) => tipoObjeto(`gen:${id}`))
    .filter((t): t is TipoObjeto => t !== undefined);
}
