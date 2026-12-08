import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { elegirAncla } from './ancla';
import { leerImagen } from './imagenes';

const dirs: string[] = [];
function carpeta(): string {
  const d = mkdtempSync(join(tmpdir(), 'ancla-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('elegirAncla', () => {
  it('la propia gana; sin ella, la genérica; sin ninguna, nada', () => {
    const d = carpeta();
    const propia = join(d, 'propia.png');
    const base = join(d, 'base.png');
    expect(elegirAncla(propia, base)).toBeUndefined();
    expect(elegirAncla(propia)).toBeUndefined();
    writeFileSync(base, 'x');
    expect(elegirAncla(propia, base)).toBe(base);
    writeFileSync(propia, 'x');
    expect(elegirAncla(propia, base)).toBe(propia);
  });
});

describe('ancla genérica versionada', () => {
  it('es un PNG cuadrado de 1024 px', () => {
    const ruta = fileURLToPath(new URL('./ancla-estilo.png', import.meta.url));
    const datos = leerImagen(new Uint8Array(readFileSync(ruta)));
    expect(datos).toMatchObject({ ancho: 1024, alto: 1024 });
  });
});
