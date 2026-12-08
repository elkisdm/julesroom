import { validarPerfilMascota } from '@oficina/motor';
import { describe, expect, it } from 'vitest';
import { MASCOTAS, mascotaDeBusqueda } from './mascotas';

describe('mascotas disponibles', () => {
  it('cada una tiene id único, nombre, archivo GLB y una altura razonable en metros', () => {
    expect(new Set(MASCOTAS.map((m) => m.id)).size).toBe(MASCOTAS.length);
    for (const m of MASCOTAS) {
      expect(m.nombre).not.toBe('');
      expect(m.archivo).toMatch(/^[a-z0-9-]+\.glb$/);
      expect(m.alto).toBeGreaterThan(0.2);
      expect(m.alto).toBeLessThan(1);
    }
  });

  it('trae husky, bug, pato y robot con sus alturas iniciales', () => {
    const altos = Object.fromEntries(MASCOTAS.map((m) => [m.id, m.alto]));
    expect(altos).toEqual({ husky: 0.55, bug: 0.45, pato: 0.5, robot: 0.6 });
    expect(MASCOTAS.map((m) => m.tipo)).toEqual(['cuadrupedo', 'hexapodo', 'bipedo', 'bipedo']);
  });
});

describe('mascotaDeBusqueda', () => {
  it('sin parámetro no hay mascota', () => {
    expect(mascotaDeBusqueda('')).toBeUndefined();
    expect(mascotaDeBusqueda('?visitante=demo')).toBeUndefined();
  });

  it('resuelve la mascota pedida con la ruta de su modelo y su personalidad', () => {
    const husky = MASCOTAS.find((m) => m.id === 'husky')!;
    expect(mascotaDeBusqueda('?mascota=husky')).toEqual({
      url: '/modelos-generados/husky.glb',
      alto: 0.55,
      nombre: 'Husky',
      perfil: husky.perfil,
    });
    expect(mascotaDeBusqueda('?x=1&mascota=bug')?.url).toBe('/modelos-generados/bug.glb');
  });

  it('un id desconocido o con una ruta no da mascota', () => {
    expect(mascotaDeBusqueda('?mascota=dragon')).toBeUndefined();
    expect(mascotaDeBusqueda('?mascota=../../secreto')).toBeUndefined();
    expect(mascotaDeBusqueda('?mascota=')).toBeUndefined();
  });
});

describe('personalidad de cada mascota', () => {
  const por = (id: string) => MASCOTAS.find((m) => m.id === id)!.perfil;

  it('cada perfil trae todos los campos y valores en rango', () => {
    for (const m of MASCOTAS) expect(validarPerfilMascota(m.perfil), m.id).toEqual([]);
  });

  it('el husky es juguetón y enérgico: salta más alto que ninguna y es el que más se menea', () => {
    for (const otra of ['bug', 'pato', 'robot'])
      expect(por('husky').alturaSalto).toBeGreaterThan(por(otra).alturaSalto);
    expect(por('husky').energia).toBeGreaterThan(0.8);
    expect(por('husky').cola).toBe(Math.max(...MASCOTAS.map((m) => m.perfil.cola)));
  });

  it('el bug es nervioso: se sobresalta más que ninguna y es la única que se esconde', () => {
    expect(por('bug').nerviosismo).toBe(Math.max(...MASCOTAS.map((m) => m.perfil.nerviosismo)));
    expect(por('bug').pesos.esconderse).toBeGreaterThan(0);
    for (const otra of ['husky', 'pato', 'robot']) expect(por(otra).pesos.esconderse).toBe(0);
    expect(por('bug').pausa.max).toBeLessThan(por('pato').pausa.max);
  });

  it('el pato se bambolea y aletea con los brazos', () => {
    expect(por('pato').meneo).toBe(Math.max(...MASCOTAS.map((m) => m.perfil.meneo)));
    expect(por('pato').aleteo).toBeGreaterThan(0.5);
    for (const otra of ['husky', 'bug']) expect(por(otra).aleteo).toBe(0);
  });

  it('el robot es metódico: gira en ángulos marcados, escanea mirando a los lados y salta seco', () => {
    expect(por('robot').pasoGiro).toBeGreaterThan(0);
    for (const otra of ['husky', 'bug', 'pato']) expect(por(otra).pasoGiro).toBe(0);
    const { pesos } = por('robot');
    expect(pesos.mirarAlrededor).toBe(Math.max(...Object.values(pesos)));
    expect(por('robot').elasticidad).toBe(Math.min(...MASCOTAS.map((m) => m.perfil.elasticidad)));
  });

  it('ninguna comparte perfil con otra', () => {
    const huellas = MASCOTAS.map((m) => JSON.stringify(m.perfil));
    expect(new Set(huellas).size).toBe(MASCOTAS.length);
  });
});
