import { afterEach, describe, expect, it } from 'vitest';
import { ejemploEquipo } from '../definicion/definicion';
import { escenarioOficina, escenarioTrading } from '../index';
import { tipoObjeto } from './catalogo';
import { evaluarColocacion } from './colocacion';
import { huella } from './rejilla';
import { parsearSala, serializarSala } from './formato';
import { migrarDefinicion, type SalaGuardada } from './formato';
import { limpiarGenerados } from './generados';
import { LIMITES_SALA, PARAMETROS_GENERADOS } from './limites';
import {
  agregarGenerado,
  asignarPuesto,
  cambiarPlantilla,
  colocar,
  duplicar,
  fijarPantalla,
  fijarVariante,
  girarObjeto,
  mover,
  quitar,
} from './operaciones';

const E = escenarioTrading;
const vacia = (): SalaGuardada =>
  migrarDefinicion({ ...ejemploEquipo, plano: { plantilla: 'trading' } });

function hueco(): { x: number; z: number } {
  for (let x = -16; x < 16; x += 0.5)
    for (let z = -12; z < 7; z += 0.5)
      if (
        evaluarColocacion(
          { id: 't', tipo: 'mesa-redonda', x, z, giro: 0 },
          { escenario: E, objetos: [] },
        ).estado === 'libre'
      )
        return { x, z };
  throw new Error('sin hueco');
}

function una() {
  const p = hueco();
  const r = colocar(vacia(), E, { tipo: 'planta-grande', x: p.x + 0.1, z: p.z + 0.1, giro: 0 });
  if (!r.ok) throw new Error(r.motivo);
  return { sala: r.sala, p };
}

describe('operaciones', () => {
  it('colocar ajusta a la rejilla y asigna un id nuevo, sin mutar la sala', () => {
    const base = vacia();
    const p = hueco();
    const r = colocar(base, E, { tipo: 'planta-grande', x: p.x + 0.1, z: p.z + 0.1, giro: 0 });
    expect(r.ok && r.sala.mundo.objetos).toEqual([
      { id: 'obj-1', tipo: 'planta-grande', x: p.x, z: p.z, giro: 0 },
    ]);
    expect(base.mundo.objetos).toEqual([]);
  });

  it('los ids nuevos no se repiten tras quitar', () => {
    const { sala, p } = una();
    const r2 = colocar(sala, E, { tipo: 'maceta-baja', x: p.x + 2, z: p.z, giro: 0 });
    expect(r2.ok && r2.sala.mundo.objetos.map((o) => o.id)).toEqual(['obj-1', 'obj-2']);
    const q = quitar(r2.ok ? r2.sala : sala, 'obj-1');
    const r3 = q.ok && colocar(q.sala, E, { tipo: 'maceta-baja', x: p.x, z: p.z, giro: 0 });
    expect(r3 && r3.ok && r3.sala.mundo.objetos.map((o) => o.id)).toEqual(['obj-2', 'obj-3']);
  });

  it('rechaza colocar encima de otro, fuera de la sala y al llegar al tope', () => {
    const { sala, p } = una();
    const choque = colocar(sala, E, { tipo: 'planta-grande', x: p.x, z: p.z, giro: 0 });
    expect(choque).toMatchObject({ ok: false });
    expect(colocar(sala, E, { tipo: 'planta-grande', x: 500, z: 0, giro: 0 })).toEqual({
      ok: false,
      motivo: 'Fuera de la sala',
    });
    const tope = colocar(
      sala,
      E,
      { tipo: 'maceta-baja', x: p.x + 3, z: p.z, giro: 0 },
      { ...LIMITES_SALA, maxObjetos: 1 },
    );
    expect(tope).toEqual({ ok: false, motivo: 'Llegaste al tope de 1 objetos' });
  });

  it('mover, girar y quitar; un id inexistente da «No existe ese objeto»', () => {
    const { sala, p } = una();
    const m = mover(sala, E, 'obj-1', p.x + 1.1, p.z);
    expect(m.ok && m.sala.mundo.objetos[0]).toMatchObject({ x: p.x + 1, z: p.z });
    const g = girarObjeto(sala, E, 'obj-1', 1);
    expect(g.ok && g.sala.mundo.objetos[0]!.giro).toBe(1);
    const q = quitar(sala, 'obj-1');
    expect(q.ok && q.sala.mundo.objetos).toEqual([]);
    const nada = { ok: false, motivo: 'No existe ese objeto' };
    expect(mover(sala, E, 'x', 0, 0)).toEqual(nada);
    expect(girarObjeto(sala, E, 'x', 1)).toEqual(nada);
    expect(duplicar(sala, E, 'x')).toEqual(nada);
    expect(quitar(sala, 'x')).toEqual(nada);
  });

  it('duplicar busca un hueco libre cercano', () => {
    const { sala } = una();
    const d = duplicar(sala, E, 'obj-1');
    expect(d.ok && d.sala.mundo.objetos).toHaveLength(2);
    if (d.ok) {
      const [a, b] = d.sala.mundo.objetos;
      expect(b!.id).toBe('obj-2');
      expect(a!.x === b!.x && a!.z === b!.z).toBe(false);
    }
  });

  it('fijarPantalla, fijarVariante', () => {
    const s = vacia();
    const p = fijarPantalla(s, 'muro', 'video');
    expect(p.ok && p.sala.mundo.pantallas).toEqual({ muro: 'video' });
    const v = fijarVariante(s, 'noche');
    expect(v.ok && v.sala.mundo.variante).toBe('noche');
    const w = fijarVariante(v.ok ? v.sala : s, undefined);
    expect(w.ok && w.sala.mundo.variante).toBeUndefined();
  });

  it('asignarPuesto: un lugar tiene un solo ocupante', () => {
    const a = asignarPuesto(vacia(), 'eq-1', 'l1');
    const b = a.ok && asignarPuesto(a.sala, 'eq-2', 'l1');
    expect(b && b.ok && b.sala.mundo.puestos).toEqual({ 'eq-2': 'l1' });
    const c = b && b.ok && asignarPuesto(b.sala, 'eq-2', null);
    expect(c && c.ok && c.sala.mundo.puestos).toEqual({});
  });

  it('cambiarPlantilla descarta lo que ya no cabe y vacía ajustes, pantallas y puestos', () => {
    const { sala, p } = una();
    const rica: SalaGuardada = {
      ...sala,
      mundo: {
        ...sala.mundo,
        objetos: [
          ...sala.mundo.objetos,
          { id: 'obj-9', tipo: 'planta-grande', x: 17.5, z: 7, giro: 0 },
        ],
        ajustesMuebles: { m1: 'quitado' },
        pantallas: { muro: 'video' },
        puestos: { 'eq-1': 'l1' },
        variante: 'noche',
      },
    };
    const r = cambiarPlantilla(rica, escenarioOficina);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.sala.plano.plantilla).toBe('oficina');
      expect(r.sala.mundo.ajustesMuebles).toEqual({});
      expect(r.sala.mundo.pantallas).toEqual({});
      expect(r.sala.mundo.puestos).toEqual({});
      expect(r.sala.mundo.variante).toBeUndefined();
      expect(r.descartados).toBe(rica.mundo.objetos.length - r.sala.mundo.objetos.length);
      expect(r.descartados).toBeGreaterThanOrEqual(1);
      expect(p).toBeDefined();
    }
  });
});

const ID = 'a1b2c3d4e5f60718293a4b5c';
const modelo = (id = ID) => ({
  id,
  nombre: 'Máquina de café retro',
  url: `/api/tripo/objetos/${id}/modelo.glb`,
  ancho: 1.2,
  fondo: 1.2,
  alto: 0.75,
});

/** Coloca el tipo en el primer punto de la rejilla donde cabe. */
function colocarEnHueco(sala: SalaGuardada, tipo: string): SalaGuardada {
  for (let x = -16; x < 16; x += 0.5)
    for (let z = -12; z < 7; z += 0.5) {
      const r = colocar(sala, E, { tipo, x, z, giro: 0 });
      if (r.ok) return r.sala;
    }
  throw new Error('sin hueco');
}

describe('objetos generados en la sala', () => {
  afterEach(() => limpiarGenerados());

  it('agregarGenerado registra el tipo y devuelve la sala v3, la ficha y el tipo', () => {
    const base = vacia();
    const r = agregarGenerado(base, modelo());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tipo).toBe(`gen:${ID}`);
    expect(r.ficha.modelo).toEqual({ url: modelo().url });
    expect(tipoObjeto(r.tipo)).toBe(r.ficha);
    expect(r.sala.version).toBe(3);
    expect(r.sala.generados?.[ID]?.nombre).toBe('Máquina de café retro');
    expect(base.generados).toBeUndefined();
  });

  it('rechaza una ficha inválida sin registrar nada', () => {
    const base = vacia();
    expect(agregarGenerado(base, { ...modelo(), url: 'https://evil.test/m.glb' }).ok).toBe(false);
    expect(agregarGenerado(base, { ...modelo(), alto: 9 }).ok).toBe(false);
    expect(tipoObjeto(`gen:${ID}`)).toBeUndefined();
  });

  it('tope de 12 tipos generados en uso; repetir un id vigente es inocuo', () => {
    let sala = vacia();
    const ids = Array.from({ length: PARAMETROS_GENERADOS.maxPorSala }, (_, i) =>
      i.toString(16).padStart(24, '0'),
    );
    ids.forEach((id) => {
      const a = agregarGenerado(sala, { ...modelo(id), ancho: 0.2, fondo: 0.2 });
      if (!a.ok) throw new Error(a.motivo);
      const c = colocarEnHueco(a.sala, a.tipo);
      sala = c;
    });
    const otro = agregarGenerado(sala, modelo('f'.repeat(24)));
    expect(otro).toEqual({ ok: false, motivo: 'Llegaste al tope de 12 modelos generados' });
    expect(agregarGenerado(sala, { ...modelo(ids[0]!), ancho: 0.2, fondo: 0.2 }).ok).toBe(true);
  });

  it('los generados sin objeto no ocupan cupo del tope', () => {
    const a = agregarGenerado(vacia(), modelo());
    const b = a.ok && agregarGenerado(a.sala, modelo('b'.repeat(24)));
    expect(b && b.ok && Object.keys(b.sala.generados!)).toEqual(['b'.repeat(24)]);
  });

  it('colocar, duplicar, quitar, deshacer y rehacer conservan el tipo generado', () => {
    const a = agregarGenerado(vacia(), modelo());
    if (!a.ok) throw new Error(a.motivo);
    const p = hueco();
    const c = colocar(a.sala, E, { tipo: a.tipo, x: p.x, z: p.z, giro: 0 });
    expect(c.ok && c.sala.mundo.objetos[0]).toMatchObject({ tipo: `gen:${ID}` });
    if (!c.ok) return;
    const d = duplicar(c.sala, E, 'obj-1');
    expect(d.ok && d.sala.mundo.objetos.map((o) => o.tipo)).toEqual([`gen:${ID}`, `gen:${ID}`]);
    const q = quitar(c.sala, 'obj-1');
    // Quitar el último objeto no borra el diccionario en memoria: deshacer (la sala anterior) y rehacer siguen resolviendo.
    expect(q.ok && q.sala.generados?.[ID]).toBeDefined();
    expect(q.ok && JSON.parse(serializarSala(q.sala)).version).toBe(2);
    expect(c.sala.generados?.[ID]).toBeDefined();
    const ida = parsearSala(serializarSala(c.sala));
    expect(ida.ok && ida.sala.mundo.objetos[0]!.tipo).toBe(`gen:${ID}`);
  });

  it('cuenta para el tope de objetos', () => {
    const a = agregarGenerado(vacia(), modelo());
    if (!a.ok) throw new Error(a.motivo);
    const p = hueco();
    const lleno = colocar(
      a.sala,
      E,
      { tipo: a.tipo, x: p.x, z: p.z, giro: 0 },
      { ...LIMITES_SALA, maxObjetos: 0 },
    );
    expect(lleno).toEqual({ ok: false, motivo: 'Llegaste al tope de 0 objetos' });
  });

  it('respeta colisión, límites de la sala, pasillo y rejilla como un mueble de la misma caja', () => {
    const a = agregarGenerado(vacia(), modelo());
    if (!a.ok) throw new Error(a.motivo);
    const igual = tipoObjeto('mesa-redonda')!;
    expect([igual.ancho, igual.fondo, igual.alto]).toEqual([1.2, 1.2, 0.75]);
    const vistos = new Set<string>();
    for (let x = -18; x <= 18; x += 0.75) {
      for (let z = -13; z <= 8; z += 0.75) {
        const g = evaluarColocacion(
          { id: 't', tipo: a.tipo, x, z, giro: 1 },
          { escenario: E, objetos: [] },
        );
        const m = evaluarColocacion(
          { id: 't', tipo: 'mesa-redonda', x, z, giro: 1 },
          { escenario: E, objetos: [] },
        );
        expect(g).toEqual(m);
        vistos.add(g.estado);
      }
    }
    // El barrido cubre choque con la plantilla y fuera de la sala, no solo huecos libres.
    expect(vistos.has('libre') && vistos.has('choca') && vistos.has('fuera')).toBe(true);
    // Choca con otro objeto, y la rejilla ajusta la posición.
    const p = hueco();
    const c = colocar(a.sala, E, { tipo: a.tipo, x: p.x + 0.1, z: p.z + 0.1, giro: 0 });
    expect(c.ok && c.sala.mundo.objetos[0]).toMatchObject({ x: p.x, z: p.z });
    if (!c.ok) return;
    expect(colocar(c.sala, E, { tipo: 'planta-grande', x: p.x, z: p.z, giro: 0 })).toMatchObject({
      ok: false,
      motivo: expect.stringMatching(/Choca con Máquina de café retro/),
    });
    const h = huella({ tipo: a.tipo, x: 0, z: 0, giro: 1 });
    expect(h.x1 - h.x0).toBeCloseTo(1.2);
  });
});
