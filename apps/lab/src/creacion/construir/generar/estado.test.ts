import { describe, expect, it } from 'vitest';
import {
  ETAPAS,
  estaActiva,
  estadoInicial,
  reducirGeneracion,
  type EstadoGeneracion,
} from './estado';

const pedido = reducirGeneracion(estadoInicial, { tipo: 'pedir', texto: 'una máquina de café' });

describe('reducirGeneracion', () => {
  it('parte en reposo y pedir pasa a pidiendo', () => {
    expect(estadoInicial.fase).toBe('reposo');
    expect(pedido).toMatchObject({ fase: 'pidiendo', progreso: 0, texto: 'una máquina de café' });
    expect(estaActiva(pedido)).toBe(true);
  });

  it('recorre imagen → modelo → descargando con su progreso', () => {
    let s: EstadoGeneracion = pedido;
    for (const estado of ['imagen', 'modelo', 'descargando'] as const) {
      s = reducirGeneracion(s, { tipo: 'avance', estado, progreso: 40 });
      expect(s).toMatchObject({ fase: estado, progreso: 40 });
    }
  });

  it('el progreso se limita a 0–100 y nunca retrocede', () => {
    let s = reducirGeneracion(pedido, { tipo: 'avance', estado: 'imagen', progreso: 150 });
    expect(s.progreso).toBe(100);
    s = reducirGeneracion(pedido, { tipo: 'avance', estado: 'imagen', progreso: -5 });
    expect(s.progreso).toBe(0);
    s = reducirGeneracion(
      reducirGeneracion(pedido, { tipo: 'avance', estado: 'modelo', progreso: 60 }),
      { tipo: 'avance', estado: 'modelo', progreso: 30 },
    );
    expect(s.progreso).toBe(60);
  });

  it('después de descargar mide y luego queda listo', () => {
    const s = reducirGeneracion(
      reducirGeneracion(pedido, { tipo: 'avance', estado: 'descargando', progreso: 90 }),
      { tipo: 'midiendo' },
    );
    expect(s.fase).toBe('midiendo');
    expect(estaActiva(s)).toBe(true);
    const listo = reducirGeneracion(s, { tipo: 'listo' });
    expect(listo).toMatchObject({ fase: 'listo', progreso: 100 });
    expect(estaActiva(listo)).toBe(false);
  });

  it('solo se lanza una generación a la vez', () => {
    for (const fase of [
      pedido,
      reducirGeneracion(pedido, { tipo: 'avance', estado: 'modelo', progreso: 10 }),
      reducirGeneracion(pedido, { tipo: 'midiendo' }),
    ]) {
      expect(reducirGeneracion(fase, { tipo: 'pedir', texto: 'otra cosa' })).toBe(fase);
    }
  });

  it('un texto vacío no lanza nada', () => {
    expect(reducirGeneracion(estadoInicial, { tipo: 'pedir', texto: '   ' })).toBe(estadoInicial);
  });

  it('el error guarda el mensaje y permite pedir de nuevo', () => {
    const e = reducirGeneracion(pedido, { tipo: 'error', mensaje: 'Falla.' });
    expect(e).toMatchObject({ fase: 'error', mensaje: 'Falla.' });
    expect(reducirGeneracion(e, { tipo: 'pedir', texto: 'otro' }).fase).toBe('pidiendo');
  });

  it('cancelar vuelve a reposo sin mensaje y descarta avances tardíos', () => {
    const c = reducirGeneracion(pedido, { tipo: 'cancelar' });
    expect(c).toEqual(estadoInicial);
    expect(reducirGeneracion(c, { tipo: 'avance', estado: 'modelo', progreso: 50 })).toBe(c);
    expect(reducirGeneracion(c, { tipo: 'listo' })).toBe(c);
    expect(reducirGeneracion(c, { tipo: 'error', mensaje: 'x' })).toBe(c);
  });

  it('cancelar sin generación activa no cambia nada', () => {
    expect(reducirGeneracion(estadoInicial, { tipo: 'cancelar' })).toBe(estadoInicial);
  });

  it('reiniciar limpia un resultado o un error', () => {
    const e = reducirGeneracion(pedido, { tipo: 'error', mensaje: 'Falla.' });
    expect(reducirGeneracion(e, { tipo: 'reiniciar' })).toEqual(estadoInicial);
  });

  it('cada etapa activa tiene su texto en lenguaje llano', () => {
    expect(ETAPAS.imagen).toBe('Dibujando la idea');
    expect(ETAPAS.modelo).toBe('Armando el modelo 3D');
    expect(ETAPAS.descargando).toBe('Trayéndolo a tu sala');
  });

  it('retomar tras recargar deja una generación activa en la etapa de imagen', () => {
    const r = reducirGeneracion(estadoInicial, { tipo: 'retomar', texto: 'una lámpara' });
    expect(r).toMatchObject({ fase: 'imagen', progreso: 0, texto: 'una lámpara' });
    expect(estaActiva(r)).toBe(true);
  });

  it('no se puede retomar mientras hay otra generación', () => {
    expect(reducirGeneracion(pedido, { tipo: 'retomar', texto: 'otra' })).toBe(pedido);
  });

  it('un retomado se cierra como cualquier otra: error (p. ej. 404) o listo', () => {
    const r = reducirGeneracion(estadoInicial, { tipo: 'retomar', texto: 'x' });
    expect(reducirGeneracion(r, { tipo: 'error', mensaje: 'Se perdió.' }).fase).toBe('error');
    expect(reducirGeneracion(r, { tipo: 'listo' }).fase).toBe('listo');
  });
});
