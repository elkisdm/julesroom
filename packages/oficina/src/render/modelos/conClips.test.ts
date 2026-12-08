import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { crearCacheModelos } from './cache';
import type { ModeloCargado } from './cache';
import { tomarConClips } from './conClips';

const ORIGEN = 'http://localhost:5173';
const MALLA = '/modelos/elkis.glb';
const EXTRAS = '/modelos/elkis-extras.glb';

const clip = (nombre: string) => new AnimationClip(nombre, 1, []);

/** Un GLB de pruebas: con malla (el modelo) o sin ella (solo clips). */
function glb(nombres: string[], conMalla: boolean) {
  const geometria = new BoxGeometry();
  const scene = new Group();
  if (conMalla) scene.add(new Mesh(geometria, new MeshStandardMaterial()));
  return { scene, animations: nombres.map(clip), liberada: vi.spyOn(geometria, 'dispose') };
}

function escenario() {
  const archivos: Record<string, ReturnType<typeof glb>> = {
    [MALLA]: glb(['idle', 'walk'], true),
    [EXTRAS]: glb(['jump', 'fall', 'sit'], false),
  };
  const cargar = vi.fn(async (url: string): Promise<ModeloCargado> => {
    const a = archivos[url];
    if (!a) throw new Error(`404 ${url}`);
    return a;
  });
  return { archivos, cargar, cache: crearCacheModelos(cargar, ORIGEN) };
}

describe('tomarConClips', () => {
  it('suma los clips del archivo extra a los del modelo, sin duplicar la malla', async () => {
    const { cache, archivos } = escenario();
    const r = await tomarConClips(cache, MALLA, EXTRAS);
    expect(r.clips.map((c) => c.name)).toEqual(['idle', 'walk', 'jump', 'fall', 'sit']);
    expect(r.modelo.scene).toBe(archivos[MALLA]?.scene);
  });

  it('sin archivo extra entrega solo los clips del modelo', async () => {
    const { cache, cargar } = escenario();
    const r = await tomarConClips(cache, MALLA);
    expect(r.clips.map((c) => c.name)).toEqual(['idle', 'walk']);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it('el archivo extra pasa por el mismo caché: se carga una sola vez aunque lo pidan dos', async () => {
    const { cache, cargar } = escenario();
    await Promise.all([tomarConClips(cache, MALLA, EXTRAS), tomarConClips(cache, MALLA, EXTRAS)]);
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it('el archivo extra pasa por la misma validación de origen: uno ajeno se ignora y el modelo sigue', async () => {
    const { cache, cargar } = escenario();
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = await tomarConClips(cache, MALLA, 'https://otro.example/extras.glb');
    expect(r.clips.map((c) => c.name)).toEqual(['idle', 'walk']);
    expect(cargar).not.toHaveBeenCalledWith('https://otro.example/extras.glb');
    expect(aviso).toHaveBeenCalledOnce();
    aviso.mockRestore();
  });

  it('si el archivo extra no carga el modelo sigue con sus clips', async () => {
    const { cache } = escenario();
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = await tomarConClips(cache, MALLA, '/modelos/no-existe.glb');
    expect(r.clips.map((c) => c.name)).toEqual(['idle', 'walk']);
    aviso.mockRestore();
  });

  it('si el modelo no carga, rechaza', async () => {
    const { cache } = escenario();
    await expect(tomarConClips(cache, '/modelos/no-existe.glb', EXTRAS)).rejects.toThrow('404');
  });

  it('soltar libera el modelo y el archivo extra', async () => {
    const { cache, archivos, cargar } = escenario();
    const r = await tomarConClips(cache, MALLA, EXTRAS);
    r.soltar();
    await Promise.resolve();
    await Promise.resolve();
    expect(archivos[MALLA]?.liberada).toHaveBeenCalledOnce();
    await tomarConClips(cache, MALLA, EXTRAS);
    expect(cargar).toHaveBeenCalledTimes(4);
  });
});
