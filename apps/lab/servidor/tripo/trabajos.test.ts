import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { crearAlmacen, ID_TRABAJO, nuevoId } from './trabajos';

const dirs: string[] = [];
function carpeta(): string {
  const d = mkdtempSync(join(tmpdir(), 'trabajos-tripo-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('crearAlmacen', () => {
  it('nuevoId calza con la regex estricta de ids', () => {
    for (let i = 0; i < 20; i++) expect(ID_TRABAJO.test(nuevoId())).toBe(true);
    expect(ID_TRABAJO.test('../x')).toBe(false);
    expect(ID_TRABAJO.test('a'.repeat(24) + '.glb')).toBe(false);
  });

  it('guarda el modelo de forma atómica y lo marca listo', () => {
    const dir = carpeta();
    const almacen = crearAlmacen(dir);
    const id = nuevoId();
    almacen.crear(id);
    almacen.guardarModelo(id, new Uint8Array([1, 2, 3, 4]));
    expect(almacen.obtener(id)).toEqual({ id, estado: 'listo', progreso: 100 });
    expect(almacen.rutaModelo(id)).toBe(join(dir, `${id}.glb`));
    expect(readdirSync(dir).some((f) => f.endsWith('.parcial'))).toBe(false);
  });

  it('al fallar borra cualquier modelo del trabajo', () => {
    const dir = carpeta();
    const almacen = crearAlmacen(dir);
    const id = nuevoId();
    almacen.crear(id);
    writeFileSync(join(dir, `${id}.glb.parcial`), 'a medias');
    almacen.fallar(id, 'descarga');
    expect(almacen.obtener(id)).toMatchObject({ estado: 'error', codigo: 'descarga' });
    expect(readdirSync(dir).filter((f) => f.includes('.glb'))).toEqual([]);
    expect(almacen.rutaModelo(id)).toBeUndefined();
  });

  it('al reiniciar, lo que estaba en curso queda como error interrumpido y lo listo sigue listo', () => {
    const dir = carpeta();
    const uno = crearAlmacen(dir);
    const enCurso = nuevoId();
    const listo = nuevoId();
    const sinArchivo = nuevoId();
    uno.crear(enCurso);
    uno.avanzar(enCurso, 'modelo', 50);
    uno.crear(listo);
    uno.guardarModelo(listo, new Uint8Array([1]));
    uno.crear(sinArchivo);
    uno.guardarModelo(sinArchivo, new Uint8Array([1]));
    rmSync(join(dir, `${sinArchivo}.glb`));
    writeFileSync(join(dir, `${enCurso}.glb.parcial`), 'a medias');

    const dos = crearAlmacen(dir);
    expect(dos.obtener(enCurso)).toMatchObject({ estado: 'error', codigo: 'interrumpido' });
    expect(dos.obtener(listo)).toMatchObject({ estado: 'listo', progreso: 100 });
    expect(dos.obtener(sinArchivo)).toMatchObject({ estado: 'error', codigo: 'interrumpido' });
    expect(existsSync(join(dir, `${enCurso}.glb.parcial`))).toBe(false);
  });

  it('ignora archivos de estado corruptos o con nombre ajeno', () => {
    const dir = carpeta();
    writeFileSync(join(dir, `${'b'.repeat(24)}.json`), '{no es json');
    writeFileSync(join(dir, 'otro.json'), JSON.stringify({ id: 'otro', estado: 'listo' }));
    const almacen = crearAlmacen(dir);
    expect(almacen.obtener('b'.repeat(24))).toBeUndefined();
    expect(almacen.obtener('otro')).toBeUndefined();
  });
});
