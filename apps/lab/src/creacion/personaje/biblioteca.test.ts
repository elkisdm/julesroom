import { describe, expect, it } from 'vitest';
import type { VistaPersonaje } from './cliente';
import { entradasBiblioteca, esRespuestaDeModelo } from './biblioteca';
import { personajeDeCatalogoGuardable } from './elegido';
import type { DatosPersonaje } from '../personajes';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const OTRO = 'b1b2c3d4e5f60718293a4b5c';
const listo = (id: string, nombre: string): VistaPersonaje => ({
  id,
  nombre,
  estado: 'listo',
  etapa: 'animaciones',
  avance: 100,
  bocetoUrl: `/api/tripo/personajes/${id}/boceto.png`,
  personaje: { url: `/api/tripo/personajes/${id}/modelo.glb`, alto: 1.7 },
});
const FICHAS: readonly DatosPersonaje[] = [
  { id: 'demo', nombre: 'Demo', archivo: 'demo.glb', clipsExtra: 'demo-extras.glb', alto: 1.7 },
  {
    id: 'demo-2',
    nombre: 'Demo 2',
    archivo: 'demo-2.glb',
    clipsExtra: 'demo-2-extras.glb',
    alto: 1.6,
  },
];
const catalogo = FICHAS.map((f) => personajeDeCatalogoGuardable(f.id, FICHAS)!);

describe('entradasBiblioteca', () => {
  it('primero el avatar de bloques, luego los generados y al final el catálogo', () => {
    const e = entradasBiblioteca({
      generados: [listo(ID, 'Lía'), listo(OTRO, 'Teo')],
      catalogo,
      elegidoId: null,
    });
    expect(e.map((x) => x.nombre)).toEqual([
      'Mi avatar de bloques',
      'Lía',
      'Teo',
      'Demo',
      'Demo 2',
    ]);
    expect(e[0]).toMatchObject({ clave: 'bloques', personaje: null });
    expect(e[1]).toMatchObject({
      clave: `generado:${ID}`,
      miniatura: `/api/tripo/personajes/${ID}/boceto.png`,
      personaje: { origen: 'generado', id: ID },
    });
    expect(e[3]).toMatchObject({ clave: 'catalogo:demo', personaje: { origen: 'catalogo' } });
    expect(e[3]!.miniatura).toBeUndefined();
  });

  it('marca como activa la entrada del personaje elegido y, sin elegido, la de bloques', () => {
    const sin = entradasBiblioteca({ generados: [listo(ID, 'Lía')], catalogo, elegidoId: null });
    expect(sin.filter((x) => x.activa).map((x) => x.clave)).toEqual(['bloques']);
    const con = entradasBiblioteca({ generados: [listo(ID, 'Lía')], catalogo, elegidoId: ID });
    expect(con.filter((x) => x.activa).map((x) => x.clave)).toEqual([`generado:${ID}`]);
  });

  it('un personaje elegido que no está en el listado igual deja a bloques sin marcar', () => {
    const e = entradasBiblioteca({ generados: [], catalogo: [], elegidoId: 'desconocido' });
    expect(e.some((x) => x.activa)).toBe(false);
  });

  it('solo los generados se pueden borrar', () => {
    const e = entradasBiblioteca({ generados: [listo(ID, 'Lía')], catalogo, elegidoId: null });
    expect(e.filter((x) => x.borrable).map((x) => x.clave)).toEqual([`generado:${ID}`]);
  });
});

describe('esRespuestaDeModelo', () => {
  it('acepta un archivo real', () => {
    expect(esRespuestaDeModelo({ ok: true, tipo: 'model/gltf-binary' })).toBe(true);
    expect(esRespuestaDeModelo({ ok: true, tipo: 'application/octet-stream' })).toBe(true);
  });

  it('rechaza un 404 y la página de arranque que el servidor de desarrollo devuelve en su lugar', () => {
    expect(esRespuestaDeModelo({ ok: false, tipo: '' })).toBe(false);
    expect(esRespuestaDeModelo({ ok: true, tipo: 'text/html; charset=utf-8' })).toBe(false);
  });
});
