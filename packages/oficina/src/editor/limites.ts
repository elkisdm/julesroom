/** Límites del editor de salas. Valores iniciales parametrizables (ADR-0012): luego se fijan desde el panel por organización. */
export interface LimitesSala {
  /** Objetos máximos que se pueden colocar. */
  maxObjetos: number;
  /** Paso de la rejilla de colocación (m). */
  paso: number;
  /** Pasos de deshacer que se recuerdan. */
  historia: number;
  /** Lado de la celda (m) de la rejilla del chequeo de paso. */
  celdaPaso: number;
  /** Ancho mínimo (m) de pasillo que debe quedar. */
  anchoPaso: number;
}

export const LIMITES_SALA: LimitesSala = {
  maxObjetos: 60,
  paso: 0.5,
  historia: 100,
  celdaPaso: 0.25,
  anchoPaso: 0.6,
};

/** Modelos generados (ADR-0015). Valores iniciales parametrizables: luego se fijan desde el panel por organización. */
export const PARAMETROS_GENERADOS = {
  /** Tipos generados distintos que puede usar una sala. */
  maxPorSala: 12,
  /** Rango sano (m) de cada lado de la caja de un modelo generado. */
  medidaMin: 0.1,
  medidaMax: 4,
  /** Caracteres máximos del nombre (el texto que escribió la persona). */
  nombreMaximo: 60,
};
