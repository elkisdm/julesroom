import { describe, expect, it } from 'vitest';
import { PARAMETROS_GENERADOS, activarGenerados, limpiarGenerados } from '@oficina/motor';
import {
  TAMANOS,
  TAMANO_INICIAL,
  ladoDeTamano,
  medidasParaGenerado,
  nombreDeObjeto,
  tiposGeneradosDeSala,
} from './medidas';

const ID = 'a1b2c3d4e5f60718293a4b5c';

describe('tamaños', () => {
  it('chico 0,5 m, mediano 1,0 m y grande 1,6 m de lado mayor; mediano al empezar', () => {
    expect(TAMANOS.map((t) => [t.id, t.lado])).toEqual([
      ['chico', 0.5],
      ['mediano', 1.0],
      ['grande', 1.6],
    ]);
    expect(TAMANO_INICIAL).toBe('mediano');
    expect(ladoDeTamano('grande')).toBe(1.6);
  });
});

describe('medidasParaGenerado', () => {
  it('redondea al centímetro', () => {
    expect(medidasParaGenerado({ ancho: 0.50004, fondo: 0.333333, alto: 1.0049 })).toEqual({
      ancho: 0.5,
      fondo: 0.33,
      alto: 1,
    });
  });

  it('sube lo demasiado fino al mínimo que acepta la ficha y baja lo enorme al máximo', () => {
    const { medidaMin, medidaMax } = PARAMETROS_GENERADOS;
    expect(medidasParaGenerado({ ancho: 0.001, fondo: 9, alto: 1 })).toEqual({
      ancho: medidaMin,
      fondo: medidaMax,
      alto: 1,
    });
  });

  it('una medida no finita no pasa a la ficha: cae al mínimo', () => {
    expect(medidasParaGenerado({ ancho: Number.NaN, fondo: 1, alto: 1 }).ancho).toBe(
      PARAMETROS_GENERADOS.medidaMin,
    );
  });
});

describe('nombreDeObjeto', () => {
  it('recorta espacios, junta los repetidos y pone la primera en mayúscula', () => {
    expect(nombreDeObjeto('  una   máquina de café retro ')).toBe('Una máquina de café retro');
  });
});

describe('tiposGeneradosDeSala', () => {
  it('lista las fichas de los generados de esta sala y nada más', () => {
    activarGenerados({
      [ID]: {
        nombre: 'Máquina de café',
        url: `/api/tripo/objetos/${ID}/modelo.glb`,
        ancho: 0.5,
        fondo: 0.4,
        alto: 0.8,
      },
    });
    const lista = tiposGeneradosDeSala({
      [ID]: { nombre: 'x', url: '', ancho: 1, fondo: 1, alto: 1 },
      ffffffffffffffffffffffff: { nombre: 'sin registrar', url: '', ancho: 1, fondo: 1, alto: 1 },
    });
    expect(lista.map((t) => t.tipo)).toEqual([`gen:${ID}`]);
    expect(lista[0]!.nombre).toBe('Máquina de café');
    limpiarGenerados();
  });

  it('sin generados devuelve una lista vacía', () => {
    expect(tiposGeneradosDeSala(undefined)).toEqual([]);
  });
});
