import { afterEach, describe, expect, it } from 'vitest';
import { urlPermitida } from '../render/modelos/origen';
import { tipoObjeto } from './catalogo';
import {
  activarGenerados,
  fichaDeGenerado,
  generadosEnUso,
  idDeTipoGenerado,
  limpiarGenerados,
  tipoDeGenerado,
  type Generado,
} from './generados';
import { PARAMETROS_GENERADOS } from './limites';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const URL = `/api/tripo/objetos/${ID}/modelo.glb`;
const g = (extra: Partial<Generado> = {}): Generado => ({
  nombre: 'Máquina de café retro',
  url: URL,
  ancho: 0.6,
  fondo: 0.5,
  alto: 0.9,
  ...extra,
});

afterEach(() => limpiarGenerados());

describe('ficha de un tipo generado', () => {
  it('deriva la ficha desde las medidas: categoría propia, caja única, no sentable', () => {
    const r = fichaDeGenerado(ID, g());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ficha).toEqual({
      tipo: `gen:${ID}`,
      nombre: 'Máquina de café retro',
      categoria: 'generados',
      ancho: 0.6,
      fondo: 0.5,
      alto: 0.9,
      modelo: { url: URL },
    });
    // Sin `colisiones` (caja única), sin `sentable` y sin `pisable`: manda la regla general del suelo.
    expect(r.ficha.colisiones).toBeUndefined();
    expect(r.ficha.sentable).toBeUndefined();
    expect(r.ficha.pisable).toBeUndefined();
  });

  it('recorta el nombre a 60 caracteres y rechaza uno vacío', () => {
    const r = fichaDeGenerado(ID, g({ nombre: `  ${'x'.repeat(80)}  ` }));
    expect(r.ok && r.ficha.nombre).toBe('x'.repeat(60));
    expect(fichaDeGenerado(ID, g({ nombre: '   ' })).ok).toBe(false);
  });

  it('acepta los límites exactos y rechaza lo que cae fuera del rango sano', () => {
    const { medidaMin, medidaMax } = PARAMETROS_GENERADOS;
    expect(fichaDeGenerado(ID, g({ ancho: medidaMin, fondo: medidaMax, alto: medidaMax })).ok).toBe(
      true,
    );
    for (const m of [medidaMin - 0.01, medidaMax + 0.01, 0, -1, NaN, Infinity]) {
      for (const campo of ['ancho', 'fondo', 'alto'] as const) {
        expect(fichaDeGenerado(ID, g({ [campo]: m })).ok).toBe(false);
      }
    }
  });

  it('el id del modelo son 24 hexadecimales en minúscula', () => {
    for (const malo of ['', 'xyz', ID.toUpperCase(), ID + '0', ID.slice(1), '../' + ID.slice(3)]) {
      expect(fichaDeGenerado(malo, g({ url: `/api/tripo/objetos/${malo}/modelo.glb` })).ok).toBe(
        false,
      );
    }
  });

  it('la url debe ser la ruta relativa del servidor y del MISMO modelo (casos maliciosos)', () => {
    const maliciosas = [
      `https://evil.test/api/tripo/objetos/${ID}/modelo.glb`,
      `//evil.test/api/tripo/objetos/${ID}/modelo.glb`,
      `http://localhost:5352/api/tripo/objetos/${ID}/modelo.glb`,
      `data:model/gltf-binary;base64,AAAA`,
      `blob:http://localhost/${ID}`,
      `javascript:alert(1)`,
      `/api/tripo/objetos/${ID}/../${ID}/modelo.glb`,
      `/api/tripo/objetos/../objetos/${ID}/modelo.glb`,
      `/api/tripo/objetos/${ID}/modelo.glb?x=1`,
      `/api/tripo/objetos/${ID}/modelo.glb#x`,
      `/api/tripo/objetos/${ID}/modelo.glb/`,
      ` /api/tripo/objetos/${ID}/modelo.glb`,
      `/api/tripo/objetos/${ID}/modelo.glb\n`,
      `/api/tripo/objetos/${ID.toUpperCase()}/modelo.glb`,
      `/api/tripo/objetos/b1b2c3d4e5f60718293a4b5c/modelo.glb`,
      `/api/tripo/objetos/${ID}/otro.glb`,
      `/otra/ruta/${ID}/modelo.glb`,
      '',
    ];
    for (const url of maliciosas) {
      expect(fichaDeGenerado(ID, g({ url })).ok, url).toBe(false);
    }
    // Y la única forma válida es también una ruta que el cargador acepta como propia.
    expect(urlPermitida(URL, 'http://localhost:5352')).toBe(true);
  });

  it('una entrada que no es un objeto bien formado se rechaza sin lanzar', () => {
    for (const x of [null, undefined, 3, 'a', [], { ...g(), nombre: 5 }, { ...g(), url: 5 }]) {
      expect(fichaDeGenerado(ID, x as never).ok).toBe(false);
    }
  });
});

describe('registro de tipos generados', () => {
  it('tipoObjeto resuelve primero el catálogo y después los generados activos', () => {
    expect(tipoObjeto(`gen:${ID}`)).toBeUndefined();
    activarGenerados({ [ID]: g() });
    expect(tipoObjeto(`gen:${ID}`)?.modelo).toEqual({ url: URL });
    expect(tipoObjeto('escritorio')?.categoria).toBe('mesas');
  });

  it('un generado nunca puede ocultar un tipo del catálogo', () => {
    activarGenerados({ [ID]: g() });
    expect(tipoObjeto('escritorio')?.modelo).toBeUndefined();
  });

  it('activar otra sala reemplaza los tipos de la anterior; limpiar los quita', () => {
    const otro = 'b1b2c3d4e5f60718293a4b5c';
    activarGenerados({ [ID]: g() });
    activarGenerados({ [otro]: g({ url: `/api/tripo/objetos/${otro}/modelo.glb` }) });
    expect(tipoObjeto(`gen:${ID}`)).toBeUndefined();
    expect(tipoObjeto(`gen:${otro}`)).toBeDefined();
    limpiarGenerados();
    expect(tipoObjeto(`gen:${otro}`)).toBeUndefined();
  });

  it('activar ignora las fichas inválidas (no registra una url ajena)', () => {
    activarGenerados({ [ID]: g({ url: 'https://evil.test/x.glb' }) });
    expect(tipoObjeto(`gen:${ID}`)).toBeUndefined();
  });

  it('ids de tipo: ida y vuelta', () => {
    expect(tipoDeGenerado(ID)).toBe(`gen:${ID}`);
    expect(idDeTipoGenerado(`gen:${ID}`)).toBe(ID);
    expect(idDeTipoGenerado('escritorio')).toBeNull();
  });

  it('generadosEnUso conserva solo los que algún objeto usa', () => {
    const otro = 'b1b2c3d4e5f60718293a4b5c';
    const dic = { [ID]: g(), [otro]: g() };
    expect(generadosEnUso([{ tipo: `gen:${ID}` }, { tipo: 'escritorio' }], dic)).toEqual({
      [ID]: g(),
    });
    expect(generadosEnUso([], dic)).toEqual({});
    expect(generadosEnUso([{ tipo: `gen:${otro}` }], undefined)).toEqual({});
  });
});
