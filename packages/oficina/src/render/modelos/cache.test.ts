import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { crearCacheModelos } from './cache';

const ORIGEN = 'http://localhost:5173';
const URL_OK = '/api/tripo/objetos/x.glb';

function modelo() {
  const geometria = new BoxGeometry();
  const mapa = new Texture();
  const material = new MeshStandardMaterial({ map: mapa });
  const scene = new Group().add(new Mesh(geometria, material));
  return {
    scene,
    animations: [],
    espias: {
      geometria: vi.spyOn(geometria, 'dispose'),
      material: vi.spyOn(material, 'dispose'),
      mapa: vi.spyOn(mapa, 'dispose'),
    },
  };
}

describe('crearCacheModelos', () => {
  it('dos tomar de la misma URL (también en vuelo) hacen una sola carga', async () => {
    const cargar = vi.fn(async () => modelo());
    const cache = crearCacheModelos(cargar, ORIGEN);
    const [a, b] = await Promise.all([cache.tomar(URL_OK), cache.tomar(URL_OK)]);
    expect(a).toBe(b);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it('soltar hasta cero libera; un nuevo tomar vuelve a cargar', async () => {
    const m = modelo();
    const cargar = vi.fn(async () => m);
    const cache = crearCacheModelos(cargar, ORIGEN);
    await cache.tomar(URL_OK);
    await cache.tomar(URL_OK);
    cache.soltar(URL_OK);
    await Promise.resolve();
    expect(m.espias.geometria).not.toHaveBeenCalled();
    cache.soltar(URL_OK);
    await Promise.resolve();
    await Promise.resolve();
    expect(m.espias.geometria).toHaveBeenCalledOnce();
    expect(m.espias.material).toHaveBeenCalledOnce();
    expect(m.espias.mapa).toHaveBeenCalledOnce();
    await cache.tomar(URL_OK);
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it('una carga fallida no queda en caché', async () => {
    const cargar = vi
      .fn<() => Promise<ReturnType<typeof modelo>>>()
      .mockRejectedValueOnce(new Error('red'))
      .mockResolvedValue(modelo());
    const cache = crearCacheModelos(cargar, ORIGEN);
    await expect(cache.tomar(URL_OK)).rejects.toThrow('red');
    await expect(cache.tomar(URL_OK)).resolves.toBeDefined();
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it('una URL no permitida rechaza sin llamar al cargador', async () => {
    const cargar = vi.fn(async () => modelo());
    const cache = crearCacheModelos(cargar, ORIGEN);
    await expect(cache.tomar('https://evil.example/x.glb')).rejects.toThrow(/origen no permitido/);
    expect(cargar).not.toHaveBeenCalled();
  });
});
