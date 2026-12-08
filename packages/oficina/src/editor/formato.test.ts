import { afterEach, describe, expect, it } from 'vitest';
import { ejemploEquipo, validarDefinicion } from '../definicion/definicion';
import '../index';
import {
  aDefinicion,
  migrarDefinicion,
  mundoVacio,
  parsearSala,
  serializarSala,
  validarSala,
  type ObjetoColocado,
  type SalaGuardada,
} from './formato';
import { activarGenerados, limpiarGenerados, type Generado } from './generados';
import { PARAMETROS_GENERADOS } from './limites';
import { tipoObjeto } from './catalogo';

const base = { ...ejemploEquipo, plano: { plantilla: 'trading' } };
const sala = (): SalaGuardada => migrarDefinicion(base);
const con = (m: Partial<SalaGuardada['mundo']>): SalaGuardada => ({
  ...sala(),
  mundo: { ...mundoVacio(), ...m },
});
const obj = (id: string, extra: Partial<ObjetoColocado> = {}): ObjetoColocado => ({
  id,
  tipo: 'planta-grande',
  x: 0,
  z: 0,
  giro: 0,
  ...extra,
});

describe('formato de sala', () => {
  it('migrarDefinicion: versión 2 con el mundo vacío; aDefinicion vuelve a una v1 válida', () => {
    const s = sala();
    expect(s.version).toBe(2);
    expect(s.mundo).toEqual(mundoVacio());
    const d = aDefinicion({ ...s, equipo: 'Eq' });
    expect(d).toEqual(base);
    expect(validarDefinicion(d).ok).toBe(true);
  });

  it('una sala válida pasa; ida y vuelta por texto', () => {
    const s = con({ objetos: [obj('obj-1')], variante: 'x' });
    expect(validarSala(s)).toEqual({ ok: true, errores: [] });
    const r = parsearSala(serializarSala(s));
    expect(r).toEqual({ ok: true, sala: s, descartados: [] });
  });

  it.each([
    ['tipo desconocido', con({ objetos: [obj('a', { tipo: 'nada' })] }), /tipo/],
    ['ids repetidos', con({ objetos: [obj('a'), obj('a')] }), /repetido/],
    ['giro fuera de rango', con({ objetos: [obj('a', { giro: 4 as never })] }), /giro/],
    ['número no finito', con({ objetos: [obj('a', { x: Infinity })] }), /x/],
    ['pantalla con contenido inválido', con({ pantallas: { muro: 'otro' as never } }), /pantallas/],
    ['puesto de un ocupante inexistente', con({ puestos: { fantasma: 'l1' } }), /puestos/],
  ])('rechaza: %s', (_n, s, re) => {
    const r = validarSala(s);
    expect(r.ok).toBe(false);
    expect(r.errores.join(' ')).toMatch(re);
  });

  it('rechaza pasar el tope de objetos y respeta límites propios', () => {
    const s = con({ objetos: [obj('a'), obj('b')] });
    const r = validarSala(s, {
      maxObjetos: 1,
      paso: 0.5,
      historia: 1,
      celdaPaso: 0.25,
      anchoPaso: 0.6,
    });
    expect(r.ok).toBe(false);
    expect(r.errores.join(' ')).toMatch(/1 objetos/);
  });

  it('también valida la proyección v1 (plantilla desconocida)', () => {
    const s = { ...sala(), plano: { plantilla: 'no-existe' } };
    expect(validarSala(s).ok).toBe(false);
  });

  it('validarSala no lanza con basura', () => {
    expect(validarSala(null).ok).toBe(false);
    expect(validarSala({ version: 2 }).ok).toBe(false);
  });

  it('parsearSala acepta una v1 y la migra', () => {
    const r = parsearSala(JSON.stringify(base));
    expect(r.ok && r.sala).toEqual(sala());
  });

  it('parsearSala: versión más nueva y JSON inválido dan errores legibles', () => {
    const n = parsearSala(JSON.stringify({ ...sala(), version: 4 }));
    expect(n.ok).toBe(false);
    expect(!n.ok && n.errores[0]).toMatch(/versión más nueva \(4\)/);
    const j = parsearSala('{roto');
    expect(!j.ok && j.errores[0]).toMatch(/JSON/);
  });
});

const ID = 'a1b2c3d4e5f60718293a4b5c';
const ID2 = 'b1b2c3d4e5f60718293a4b5c';
const url = (id: string) => `/api/tripo/objetos/${id}/modelo.glb`;
const gen = (id = ID, extra: Partial<Generado> = {}): Generado => ({
  nombre: 'Máquina de café',
  url: url(id),
  ancho: 0.6,
  fondo: 0.5,
  alto: 0.9,
  ...extra,
});
const conGen = (
  objetos: ObjetoColocado[],
  generados: Record<string, Generado> | undefined,
  version: 2 | 3 = 3,
): SalaGuardada => ({
  ...sala(),
  version,
  ...(generados ? { generados } : {}),
  mundo: { ...mundoVacio(), objetos },
});
const leer = (s: unknown) => parsearSala(JSON.stringify(s));

afterEach(() => limpiarGenerados());

describe('formato v3: modelos generados (ADR-0015)', () => {
  it('sin generados se sigue escribiendo la v2 idéntica a la de siempre', () => {
    const s = con({ objetos: [obj('obj-1')], variante: 'x' });
    expect(serializarSala(s)).toBe(JSON.stringify(s, null, 2));
    expect(JSON.parse(serializarSala(s)).version).toBe(2);
    // Aunque la sala en memoria arrastre una v3 con generados sin uso, sale v2 sin el diccionario.
    const sinUso = conGen([obj('obj-1')], { [ID]: gen() });
    expect(serializarSala(sinUso)).toBe(
      JSON.stringify({ ...con({ objetos: [obj('obj-1')] }) }, null, 2),
    );
  });

  it('lee una v2 antigua sin cambios', () => {
    const s = con({ objetos: [obj('obj-1')] });
    const r = leer(s);
    expect(r).toEqual({ ok: true, sala: s, descartados: [] });
  });

  it('ida y vuelta v3: escribe versión 3 y recupera los generados', () => {
    const s = conGen([obj('obj-1', { tipo: `gen:${ID}` }), obj('obj-2')], { [ID]: gen() });
    const texto = serializarSala(s);
    expect(JSON.parse(texto).version).toBe(3);
    const r = parsearSala(texto);
    expect(r).toEqual({ ok: true, sala: s, descartados: [] });
    expect(validarSala(s)).toEqual({ ok: true, errores: [] });
  });

  it('un generado que ningún objeto usa no se guarda', () => {
    const s = conGen([obj('obj-1', { tipo: `gen:${ID}` })], { [ID]: gen(), [ID2]: gen(ID2) });
    expect(Object.keys(JSON.parse(serializarSala(s)).generados)).toEqual([ID]);
  });

  it('INVARIANTE: un tipo desconocido no rompe la carga; se descarta y se informa', () => {
    const s = con({
      objetos: [obj('a'), obj('b', { tipo: 'no-existe' }), obj('c', { tipo: `gen:${ID}` })],
    });
    const r = leer(s);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sala.mundo.objetos.map((o) => o.id)).toEqual(['a']);
    expect(r.descartados).toHaveLength(2);
    expect(r.descartados.join(' ')).toMatch(/«b».*no-existe/);
    expect(r.descartados.join(' ')).toMatch(/«c»/);
  });

  it('un tipo desconocido en una v3 conserva el resto, incluidos los generados válidos', () => {
    const s = conGen([obj('a', { tipo: `gen:${ID}` }), obj('b', { tipo: 'no-existe' }), obj('c')], {
      [ID]: gen(),
    });
    const r = leer(s);
    expect(r.ok && r.sala.mundo.objetos.map((o) => o.id)).toEqual(['a', 'c']);
    expect(r.ok && r.sala.generados).toEqual({ [ID]: gen() });
  });

  it('INVARIANTE: un generado con url ajena se descarta junto con sus objetos', () => {
    const urls = [
      'https://evil.test/m.glb',
      '//evil.test/m.glb',
      'data:model/gltf-binary;base64,AAAA',
      `/api/tripo/objetos/${ID}/../${ID}/modelo.glb`,
      `${url(ID)}?x=1`,
      `http://localhost:5352${url(ID)}`,
    ];
    for (const u of urls) {
      const s = conGen([obj('a', { tipo: `gen:${ID}` }), obj('b')], { [ID]: gen(ID, { url: u }) });
      const r = leer(s);
      expect(r.ok, u).toBe(true);
      if (!r.ok) continue;
      expect(r.sala.mundo.objetos.map((o) => o.id)).toEqual(['b']);
      expect(r.sala.generados).toEqual({});
      expect(r.descartados.join(' ')).toMatch(/servidor propio/);
    }
  });

  it('validarSala (estricta) rechaza un tipo generado sin ficha y una ficha con url ajena', () => {
    expect(validarSala(conGen([obj('a', { tipo: `gen:${ID}` })], {})).ok).toBe(false);
    const mala = conGen([obj('a', { tipo: `gen:${ID}` })], {
      [ID]: gen(ID, { url: 'https://x.test/a.glb' }),
    });
    const r = validarSala(mala);
    expect(r.ok).toBe(false);
    expect(r.errores.join(' ')).toMatch(/servidor propio/);
  });

  it('tope de generados por sala: el exceso se descarta con sus objetos', () => {
    const ids = Array.from({ length: PARAMETROS_GENERADOS.maxPorSala + 1 }, (_, i) =>
      i.toString(16).padStart(24, '0'),
    );
    const s = conGen(
      ids.map((id, i) => obj(`o${i}`, { tipo: `gen:${id}` })),
      Object.fromEntries(ids.map((id) => [id, gen(id)])),
    );
    expect(validarSala(s).ok).toBe(false);
    const r = leer(s);
    expect(r.ok && Object.keys(r.sala.generados!)).toHaveLength(PARAMETROS_GENERADOS.maxPorSala);
    expect(r.ok && r.sala.mundo.objetos).toHaveLength(PARAMETROS_GENERADOS.maxPorSala);
    expect(r.ok && r.descartados.some((d) => d.includes(ids.at(-1)!))).toBe(true);
  });

  it('ids como «constructor» no se cuelan por el prototipo', () => {
    const s = con({ objetos: [obj('a', { tipo: 'gen:constructor' }), obj('b')] });
    const r = leer({ ...s, version: 3, generados: {} });
    expect(r.ok && r.sala.mundo.objetos.map((o) => o.id)).toEqual(['b']);
  });

  it('parsearSala no toca el registro: lo activa quien abre la sala', () => {
    const s = conGen([obj('a', { tipo: `gen:${ID}` })], { [ID]: gen() });
    const r = parsearSala(serializarSala(s));
    expect(tipoObjeto(`gen:${ID}`)).toBeUndefined();
    if (r.ok) activarGenerados(r.sala.generados);
    expect(tipoObjeto(`gen:${ID}`)?.modelo?.url).toBe(url(ID));
  });

  it('aDefinicion no arrastra el diccionario de generados', () => {
    const s = conGen([obj('a', { tipo: `gen:${ID}` })], { [ID]: gen() });
    expect(aDefinicion(s)).toEqual(base);
  });
});
