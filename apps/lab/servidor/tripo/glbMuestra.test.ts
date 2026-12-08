import { describe, expect, it } from 'vitest';
import { glbMuestra } from './glbMuestra';

const JSON_TIPO = 0x4e4f534a;
const BIN_TIPO = 0x004e4942;

describe('glbMuestra', () => {
  const bytes = glbMuestra();
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  it('tiene cabecera glTF versión 2 con el largo total real', () => {
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('glTF');
    expect(vista.getUint32(4, true)).toBe(2);
    expect(vista.getUint32(8, true)).toBe(bytes.byteLength);
    expect(bytes.byteLength % 4).toBe(0);
  });

  it('trae un trozo JSON y uno BIN alineados a 4 bytes que llenan el archivo', () => {
    const largoJson = vista.getUint32(12, true);
    expect(vista.getUint32(16, true)).toBe(JSON_TIPO);
    expect(largoJson % 4).toBe(0);
    const inicioBin = 20 + largoJson;
    const largoBin = vista.getUint32(inicioBin, true);
    expect(vista.getUint32(inicioBin + 4, true)).toBe(BIN_TIPO);
    expect(largoBin % 4).toBe(0);
    expect(inicioBin + 8 + largoBin).toBe(bytes.byteLength);

    const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + largoJson))) as {
      asset: { version: string };
      buffers: { byteLength: number }[];
      bufferViews: { byteOffset?: number; byteLength: number }[];
      accessors: { min?: number[]; max?: number[]; count: number }[];
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
    };
    expect(gltf.asset.version).toBe('2.0');
    expect(gltf.buffers[0]!.byteLength).toBeLessThanOrEqual(largoBin);
    for (const v of gltf.bufferViews) {
      expect((v.byteOffset ?? 0) + v.byteLength).toBeLessThanOrEqual(gltf.buffers[0]!.byteLength);
    }
    const posicion = gltf.accessors[gltf.meshes[0]!.primitives[0]!.attributes.POSITION]!;
    expect(posicion.min).toHaveLength(3);
    expect(posicion.max).toHaveLength(3);
  });
});
