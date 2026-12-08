import type { AccionAcariciar } from '../../escenarios/tipos';

/** Valores iniciales parametrizables de la caricia. */
export const PARAMETROS_ACARICIA = {
  /** Alcance (m) desde el personaje a la mascota: algo más que su puesto habitual (1,2 m). */
  radio: 1.6,
  /**
   * Metros que se suman a su puntaje en el arbitraje de E: más que su alcance, así cede ante cualquier
   * otra acción a mano (sentarse, abrir un panel, hablar) y solo se ofrece cuando no hay otra.
   */
  penalizacion: 3,
};

/** Mientras no esté colocada la mascota, la acción no alcanza a nadie. */
export const SIN_ALCANCE = -1;

/**
 * La acción «E · acariciar a …» de una mascota y el contador de caricias. La mascota mueve `accion`
 * (`x`, `z`, `y`, `radio`) con ella en cada cuadro y lee `caricias`; la tecla E (`alEjecutar`) lo sube.
 */
export interface ControlMascota {
  accion: AccionAcariciar;
  caricias: number;
}

export function crearControlMascota(nombre: string): ControlMascota {
  const control: ControlMascota = {
    caricias: 0,
    accion: {
      id: 'mascota:acariciar',
      tipo: 'acariciar',
      nombre,
      x: 0,
      z: 0,
      radio: SIN_ALCANCE,
      penalizacion: PARAMETROS_ACARICIA.penalizacion,
      alEjecutar: () => {
        control.caricias++;
      },
    },
  };
  return control;
}
