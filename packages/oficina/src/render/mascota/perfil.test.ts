import { describe, expect, it } from 'vitest';
import { crearPerfil, PERFIL_BASE, validarPerfil } from './perfil';

describe('perfil de personalidad', () => {
  it('el perfil base trae todos los campos y valores en rango', () => {
    expect(validarPerfil(PERFIL_BASE)).toEqual([]);
  });

  it('crearPerfil mezcla lo pedido sobre el base, también los pesos', () => {
    const p = crearPerfil({ energia: 0.9, pesos: { saltito: 5 } });
    expect(p.energia).toBe(0.9);
    expect(p.pesos.saltito).toBe(5);
    expect(p.pesos.olfatear).toBe(PERFIL_BASE.pesos.olfatear);
    expect(p.retrasoImitar).toBe(PERFIL_BASE.retrasoImitar);
  });

  it('no deja pasar valores fuera de rango, campos que faltan ni una pausa invertida', () => {
    expect(validarPerfil(crearPerfil({ energia: 1.5 }))).toContain('energia');
    expect(validarPerfil(crearPerfil({ elasticidad: 2 }))).toContain('elasticidad');
    expect(validarPerfil(crearPerfil({ retrasoImitar: 0.5 }))).toContain('retrasoImitar');
    expect(validarPerfil(crearPerfil({ pausa: { min: 2, max: 1 } }))).toContain('pausa');
    expect(validarPerfil(crearPerfil({ pausa: { min: 1, max: 9 } }))).toContain('pausa');
    expect(validarPerfil(crearPerfil({ caricias: [] }))).toContain('caricias');
    expect(validarPerfil(crearPerfil({ pesos: { saltito: -1 } }))).toContain('pesos');
    const sinCampo: Record<string, unknown> = { ...PERFIL_BASE };
    delete sinCampo.rebote;
    expect(validarPerfil(sinCampo as never)).toContain('rebote');
  });

  it('exige al menos una acción de reposo con peso', () => {
    const ceros = crearPerfil({
      pesos: {
        mirarAlrededor: 0,
        olfatear: 0,
        saltito: 0,
        sacudirse: 0,
        girar: 0,
        curiosear: 0,
        mirarPersonaje: 0,
        esconderse: 0,
      },
    });
    expect(validarPerfil(ceros)).toContain('pesos');
  });
});
