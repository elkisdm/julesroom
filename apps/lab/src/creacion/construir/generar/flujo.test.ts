import { describe, expect, it, vi } from 'vitest';
import { generarModelo, retomarModelo, type Pasos } from './flujo';
import { ErrorGeneracion } from './cliente';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const URL_GLB = `/api/tripo/objetos/${ID}/modelo.glb`;

function pasos(sobre: Partial<Pasos> = {}): Pasos {
  return {
    pedir: vi.fn(async () => ID),
    esperar: vi.fn(async (_id, o) => {
      o.alAvance({ estado: 'modelo', progreso: 50 });
      return { url: URL_GLB };
    }),
    medir: vi.fn(async () => ({ ancho: 0.4, fondo: 0.5, alto: 1 })),
    ...sobre,
  };
}

describe('generarModelo', () => {
  it('pide, espera, mide con el lado del tamaño elegido y devuelve lo que necesita la ficha', async () => {
    const p = pasos();
    const alAvance = vi.fn();
    const alMedir = vi.fn();
    const r = await generarModelo('una máquina de café', 'grande', p, { alAvance, alMedir });
    expect(p.pedir).toHaveBeenCalledWith('una máquina de café', undefined);
    expect(p.medir).toHaveBeenCalledWith(URL_GLB, 1.6);
    expect(alAvance).toHaveBeenCalledWith({ estado: 'modelo', progreso: 50 });
    expect(alMedir).toHaveBeenCalledOnce();
    expect(r).toEqual({
      id: ID,
      url: URL_GLB,
      nombre: 'Una máquina de café',
      medidas: { ancho: 0.4, fondo: 0.5, alto: 1 },
    });
  });

  it('el tamaño chico y el mediano miden con 0,5 y 1,0 m', async () => {
    const p = pasos();
    await generarModelo('lámpara', 'chico', p, {});
    await generarModelo('lámpara', 'mediano', p, {});
    expect((p.medir as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1])).toEqual([0.5, 1]);
  });

  it('un error al pedir corta todo: no espera ni mide', async () => {
    const p = pasos({
      pedir: vi.fn().mockRejectedValue(new ErrorGeneracion('tope-diario', 'Tope.')),
    });
    await expect(generarModelo('algo', 'mediano', p, {})).rejects.toMatchObject({
      codigo: 'tope-diario',
    });
    expect(p.esperar).not.toHaveBeenCalled();
    expect(p.medir).not.toHaveBeenCalled();
  });

  it('si el GLB no se puede medir, falla con un mensaje claro', async () => {
    const p = pasos({ medir: vi.fn().mockRejectedValue(new Error('GLB roto')) });
    await expect(generarModelo('algo', 'mediano', p, {})).rejects.toMatchObject({
      codigo: 'servidor',
      message: expect.stringContaining('modelo'),
    });
  });

  it('cancelar justo cuando el modelo llegó evita medirlo y no deja objeto', async () => {
    const control = new AbortController();
    const p = pasos({
      esperar: vi.fn(async () => {
        control.abort();
        return { url: URL_GLB };
      }),
    });
    await expect(generarModelo('algo', 'mediano', p, {}, control.signal)).rejects.toMatchObject({
      codigo: 'cancelado',
    });
    expect(p.medir).not.toHaveBeenCalled();
  });
});

describe('alPedido y retomarModelo', () => {
  it('avisa el id apenas el servidor lo da, antes de esperar (para poder retomarlo)', async () => {
    const orden: string[] = [];
    const p = pasos({
      pedir: vi.fn(async () => {
        orden.push('pedir');
        return ID;
      }),
      esperar: vi.fn(async () => {
        orden.push('esperar');
        return { url: URL_GLB };
      }),
    });
    await generarModelo('algo', 'mediano', p, { alPedido: (id) => orden.push(`id:${id}`) });
    expect(orden).toEqual(['pedir', `id:${ID}`, 'esperar']);
  });

  it('retomar sigue desde el id: no pide otro objeto y mide con el tamaño guardado', async () => {
    const p = pasos();
    const r = await retomarModelo(ID, 'una lámpara', 'chico', p, {});
    expect(p.pedir).not.toHaveBeenCalled();
    expect(p.esperar).toHaveBeenCalledWith(ID, expect.anything());
    expect(p.medir).toHaveBeenCalledWith(URL_GLB, 0.5);
    expect(r).toMatchObject({ id: ID, nombre: 'Una lámpara', url: URL_GLB });
  });

  it('si el servidor ya no conoce el trabajo (404) retomar falla con «perdido»', async () => {
    const p = pasos({
      esperar: vi.fn().mockRejectedValue(new ErrorGeneracion('perdido', 'Se perdió.')),
    });
    await expect(retomarModelo(ID, 'algo', 'mediano', p, {})).rejects.toMatchObject({
      codigo: 'perdido',
    });
    expect(p.medir).not.toHaveBeenCalled();
  });

  it('si el trabajo quedó en error, retomar entrega el mensaje del servidor', async () => {
    const p = pasos({
      esperar: vi.fn().mockRejectedValue(new ErrorGeneracion('fallo', 'Tripo falló.')),
    });
    await expect(retomarModelo(ID, 'algo', 'mediano', p, {})).rejects.toMatchObject({
      message: 'Tripo falló.',
    });
  });
});
