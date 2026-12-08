import { describe, expect, it } from 'vitest';
import { leerImagen, validarImagen, type LimitesImagen } from './imagenes';
import { jpegFalso, pngFalso } from './tripoFalso';

const LIMITES: LimitesImagen = { maxBytes: 1000, ladoMinimo: 64, proporcionMax: 3 };

describe('leerImagen: tipo por firma y dimensiones', () => {
  it('lee un PNG y un JPEG', () => {
    expect(leerImagen(pngFalso(640, 480))).toEqual({ tipo: 'image/png', ancho: 640, alto: 480 });
    expect(leerImagen(jpegFalso(300, 900))).toEqual({
      tipo: 'image/jpeg',
      ancho: 300,
      alto: 900,
    });
  });

  it('no se deja engañar por el contenido: texto, GIF, WebP y archivos vacíos son undefined', () => {
    const enc = new TextEncoder();
    expect(leerImagen(enc.encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeUndefined();
    expect(leerImagen(enc.encode('GIF89a\u0001\u0000\u0001\u0000'))).toBeUndefined();
    expect(leerImagen(enc.encode('RIFF....WEBPVP8 '))).toBeUndefined();
    expect(leerImagen(new Uint8Array())).toBeUndefined();
  });

  it('una firma sin cabecera completa (truncada) es undefined', () => {
    expect(leerImagen(pngFalso().slice(0, 20))).toBeUndefined();
    expect(leerImagen(jpegFalso().slice(0, 22))).toBeUndefined();
    expect(leerImagen(new Uint8Array([0xff, 0xd8, 0xff]))).toBeUndefined();
  });

  it('un JPEG sin marco de imagen antes del fin es undefined', () => {
    const sinMarco = new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 0, 0, 0, 0]);
    expect(leerImagen(sinMarco)).toBeUndefined();
  });
});

describe('validarImagen', () => {
  it('acepta una imagen dentro de los límites, incluidas las proporciones de borde 1/3 y 3', () => {
    expect(validarImagen(pngFalso(512, 768), LIMITES).ok).toBe(true);
    expect(validarImagen(pngFalso(300, 100), LIMITES).ok).toBe(true);
    expect(validarImagen(jpegFalso(100, 300), LIMITES).ok).toBe(true);
  });

  it.each([
    ['más ancha que 3:1', pngFalso(301, 100)],
    ['más alta que 1:3', jpegFalso(100, 301)],
    ['con un lado menor al mínimo', pngFalso(63, 64)],
    ['con alto cero', pngFalso(500, 0)],
  ])('rechaza una imagen %s', (_n, bytes) => {
    const r = validarImagen(bytes, LIMITES);
    expect(r).toMatchObject({ ok: false, error: 'imagen-invalida' });
  });

  it('rechaza lo que no es PNG ni JPEG, aunque lo suban con extensión de imagen', () => {
    const r = validarImagen(new TextEncoder().encode('esto es un script'), LIMITES);
    expect(r).toMatchObject({ ok: false, error: 'imagen-invalida' });
  });

  it('rechaza lo que pesa más que el tope, y acepta justo el tope', () => {
    expect(validarImagen(pngFalso(512, 512, 1001), LIMITES)).toMatchObject({
      ok: false,
      error: 'imagen-demasiado-grande',
    });
    expect(validarImagen(pngFalso(512, 512, 1000 - 33), LIMITES).ok).toBe(true);
  });
});
