import {
  BoxGeometry,
  Bone,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SkinnedMesh,
  Skeleton,
  SRGBColorSpace,
  Texture,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { acordarMateriales } from './materiales';

describe('acordarMateriales', () => {
  it('reemplaza el material conservando mapa y color, mate y con sombras', () => {
    const mapa = new Texture();
    const original = new MeshPhysicalMaterial({
      color: new Color(0x336699),
      map: mapa,
      roughness: 0.1,
      metalness: 1,
      emissive: new Color(0xff0000),
    });
    const espia = vi.spyOn(original, 'dispose');
    const malla = new Mesh(new BoxGeometry(), original);
    const raiz = new Group().add(malla);

    acordarMateriales(raiz);

    const m = malla.material as MeshStandardMaterial;
    expect(m).not.toBe(original);
    expect(m.type).toBe('MeshStandardMaterial');
    expect(m.map).toBe(mapa);
    expect(mapa.colorSpace).toBe(SRGBColorSpace);
    expect(m.color.getHex()).toBe(0x336699);
    expect(m.roughness).toBeGreaterThanOrEqual(0.8);
    expect(m.metalness).toBe(0);
    expect(m.emissive.getHex()).toBe(0);
    expect(malla.castShadow).toBe(true);
    expect(malla.receiveShadow).toBe(true);
    expect(espia).toHaveBeenCalledOnce();
  });

  it('respeta una rugosidad ya mayor y acepta material de arreglo', () => {
    const a = new MeshStandardMaterial({ roughness: 0.95 });
    const b = new MeshBasicMaterial();
    const malla = new Mesh(new BoxGeometry(), [a, b]);
    acordarMateriales(malla);
    const [ma, mb] = malla.material as MeshStandardMaterial[];
    expect(ma?.roughness).toBe(0.95);
    expect(mb?.roughness).toBeGreaterThanOrEqual(0.8);
  });

  it('con SkinnedMesh conserva el esqueleto', () => {
    const hueso = new Bone();
    const esqueleto = new Skeleton([hueso]);
    const malla = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial({ metalness: 1 }));
    malla.add(hueso);
    malla.bind(esqueleto);
    acordarMateriales(malla);
    expect(malla.skeleton).toBe(esqueleto);
    expect((malla.material as MeshStandardMaterial).metalness).toBe(0);
  });
});
