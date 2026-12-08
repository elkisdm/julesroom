import { describe, expect, it } from 'vitest';
import { CATALOGO_OBJETOS, activarGenerados, limpiarGenerados } from '@oficina/motor';
import {
  PARAMETROS_INSTANCIAS_OBJETOS,
  claveInstancia,
  indiceInstanciaAObjeto,
  llamadasInstanciadas,
  llamadasSinInstanciar,
  objetosPruebaMezclados,
  piezaDe,
  repartirDibujo,
  urlModeloDe,
} from './piezas';

describe('instancias de objetos colocados', () => {
  const tipos = CATALOGO_OBJETOS.map((t) => t.tipo);
  const muestra = objetosPruebaMezclados(tipos, PARAMETROS_INSTANCIAS_OBJETOS.cantidadPrueba);

  it('60 objetos mezclados bajan de ~300 mallas sueltas a pocas llamadas por tipo', () => {
    const sin = llamadasSinInstanciar(muestra);
    const con = llamadasInstanciadas(muestra);
    expect(sin).toBeGreaterThan(200);
    expect(con).toBeLessThan(sin / 3);
    expect(con).toBeLessThanOrEqual(PARAMETROS_INSTANCIAS_OBJETOS.topeLlamadas);
  });

  it('el índice de instancia devuelve el objeto correcto', () => {
    const clave = claveInstancia(piezaDe(muestra[0]!.tipo)[0]!);
    const id = indiceInstanciaAObjeto(muestra, clave, 0);
    expect(id).toBe(muestra[0]!.id);
  });
});

describe('objetos con modelo GLB frente a primitivas', () => {
  const ID = 'a1b2c3d4e5f60718293a4b5c';
  const URL_GLB = `/api/tripo/objetos/${ID}/modelo.glb`;
  const objetos = [
    { id: 'a', tipo: 'puff' },
    { id: 'b', tipo: `gen:${ID}` },
    { id: 'c', tipo: 'sillon' },
  ];

  it('un tipo generado se dibuja con su GLB y el resto con piezas', () => {
    activarGenerados({ [ID]: { nombre: 'Café', url: URL_GLB, ancho: 0.5, fondo: 0.4, alto: 0.8 } });
    const r = repartirDibujo(objetos);
    expect(r.primitivos.map((o) => o.id)).toEqual(['a', 'c']);
    expect(r.conModelo).toEqual([{ objeto: objetos[1], url: URL_GLB }]);
    expect(urlModeloDe(`gen:${ID}`)).toBe(URL_GLB);
    expect(urlModeloDe('puff')).toBeNull();
    limpiarGenerados();
  });

  it('un tipo generado sin registrar cae a primitivas (caja genérica) en vez de desaparecer', () => {
    limpiarGenerados();
    const r = repartirDibujo(objetos);
    expect(r.conModelo).toEqual([]);
    expect(r.primitivos).toHaveLength(3);
    expect(piezaDe(`gen:${ID}`)).toHaveLength(1);
  });

  it('los objetos con modelo no suman llamadas instanciadas', () => {
    activarGenerados({ [ID]: { nombre: 'Café', url: URL_GLB, ancho: 0.5, fondo: 0.4, alto: 0.8 } });
    const { primitivos } = repartirDibujo(objetos);
    expect(llamadasInstanciadas(primitivos)).toBe(llamadasInstanciadas([objetos[0]!, objetos[2]!]));
    limpiarGenerados();
  });
});
