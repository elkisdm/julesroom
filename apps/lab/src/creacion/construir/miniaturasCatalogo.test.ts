import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { CATALOGO_OBJETOS, activarGenerados, limpiarGenerados } from '@oficina/motor';
import { Miniatura } from './Miniatura';
describe('miniaturas del catálogo', () => {
  it('todos los objetos producen una miniatura de sus partes', () => {
    for (const t of CATALOGO_OBJETOS) {
      const svg = renderToStaticMarkup(createElement(Miniatura, { tipo: t.tipo }));
      expect(svg, t.tipo).toContain('<svg');
      expect(svg, t.tipo).toMatch(/<rect|<ellipse/);
    }
  });
  it('la miniatura conserva la transparencia del vidrio', () => {
    expect(renderToStaticMarkup(createElement(Miniatura, { tipo: 'muro-vidrio' }))).toContain(
      'opacity="0.22"',
    );
  });
  it('reutiliza el dibujo y un id desconocido no produce miniatura inventada', () => {
    expect(Miniatura({ tipo: 'arcade' })).toBe(Miniatura({ tipo: 'arcade' }));
    expect(Miniatura({ tipo: 'nada' })).toBeNull();
  });
  it('un objeto generado lleva el ícono propio (cubo con destello), no el cajón gris', () => {
    const id = 'a1b2c3d4e5f60718293a4b5c';
    activarGenerados({
      [id]: {
        nombre: 'Café',
        url: `/api/tripo/objetos/${id}/modelo.glb`,
        ancho: 1,
        fondo: 1,
        alto: 1,
      },
    });
    const svg = renderToStaticMarkup(createElement(Miniatura, { tipo: `gen:${id}` }));
    expect(svg).toContain('<svg');
    expect(svg).toContain('<polygon');
    expect(svg).not.toContain('<rect');
    limpiarGenerados();
  });
});
