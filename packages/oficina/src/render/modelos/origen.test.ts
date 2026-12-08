import { describe, expect, it } from 'vitest';
import { urlPermitida } from './origen';

const ORIGEN = 'http://localhost:5173';

describe('urlPermitida', () => {
  it('acepta rutas relativas y la URL absoluta del mismo origen', () => {
    expect(urlPermitida('/api/tripo/objetos/x.glb', ORIGEN)).toBe(true);
    expect(urlPermitida('modelos/x.glb', ORIGEN)).toBe(true);
    expect(urlPermitida(`${ORIGEN}/api/tripo/objetos/x.glb`, ORIGEN)).toBe(true);
  });

  it('rechaza otro host, otro puerto y otro esquema', () => {
    expect(urlPermitida('https://evil.example/x.glb', ORIGEN)).toBe(false);
    expect(urlPermitida('http://localhost:9999/x.glb', ORIGEN)).toBe(false);
    expect(urlPermitida('https://localhost:5173/x.glb', ORIGEN)).toBe(false);
    expect(urlPermitida('//evil.example/x.glb', ORIGEN)).toBe(false);
  });

  it('rechaza data:, blob: y javascript:', () => {
    expect(urlPermitida('data:model/gltf-binary;base64,AAAA', ORIGEN)).toBe(false);
    expect(urlPermitida('blob:http://localhost:5173/abc', ORIGEN)).toBe(false);
    expect(urlPermitida('javascript:alert(1)', ORIGEN)).toBe(false);
  });

  it('rechaza una URL mal formada o un origen inválido', () => {
    expect(urlPermitida('http://', ORIGEN)).toBe(false);
    expect(urlPermitida('/x.glb', '')).toBe(false);
  });
});
