import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { medirEnCache } from './medir';
import type { CacheModelos } from './cache';

function cacheCon(x: number, y: number, z: number) {
  const scene = new Group().add(new Mesh(new BoxGeometry(x, y, z), new MeshBasicMaterial()));
  const soltar = vi.fn<(url: string) => void>();
  const cache: CacheModelos = { tomar: async () => ({ scene, animations: [] }), soltar };
  return Object.assign(cache, { soltar });
}

describe('medirEnCache', () => {
  it('escala el lado mayor al pedido y conserva las proporciones (giro base de Tripo)', async () => {
    // Caja de 2 × 1 × 0,5 en el modelo: con el giro −π/2 el ancho del mundo es el fondo del modelo.
    const m = await medirEnCache(cacheCon(2, 1, 0.5), '/api/tripo/objetos/x/modelo.glb', 1);
    expect(m.fondo).toBeCloseTo(1);
    expect(m.alto).toBeCloseTo(0.5);
    expect(m.ancho).toBeCloseTo(0.25);
  });

  it('no deforma: el mismo modelo a 1,6 m es 1,6 veces el de 1 m', async () => {
    const a = await medirEnCache(cacheCon(1, 2, 1), '/u', 1);
    const b = await medirEnCache(cacheCon(1, 2, 1), '/u', 1.6);
    expect(b.alto / a.alto).toBeCloseTo(1.6);
  });

  it('suelta la referencia del caché al terminar y también si falla', async () => {
    const ok = cacheCon(1, 1, 1);
    await medirEnCache(ok, '/u', 1);
    expect(ok.soltar).toHaveBeenCalledWith('/u');

    const mal = cacheCon(0, 0, 0);
    await expect(medirEnCache(mal, '/u', 1)).rejects.toThrow();
    expect(mal.soltar).toHaveBeenCalledWith('/u');
  });

  it('si el caché rechaza la url (origen ajeno) no hay nada que soltar', async () => {
    const soltar = vi.fn<(url: string) => void>();
    const cache: CacheModelos = {
      tomar: () => Promise.reject(new Error('origen no permitido')),
      soltar,
    };
    await expect(medirEnCache(cache, 'https://otro/x.glb', 1)).rejects.toThrow('origen');
    expect(soltar).not.toHaveBeenCalled();
  });
});
