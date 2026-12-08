import { describe, expect, it } from 'vitest';
import { PARAMETROS_GENERADOS, type Generado } from '@oficina/motor';
import { salaNueva, atuendoInicial } from '../plantillas';
import {
  LIMITES_VIVO,
  aceptarMundo,
  crearCola,
  leerPaquete,
  mezclarSala,
  enlaceSala,
} from './protocolo';
const sala = () =>
  salaNueva('trading', {
    nombre: 'Sala Ana',
    equipo: '',
    tuNombre: 'Ana',
    atuendo: atuendoInicial(3),
  });
describe('sala en vivo: fronteras', () => {
  it('comparte un enlace real sin convertir al invitado en dueño', () => {
    const url = new URL(enlaceSala('http://localhost:5352/crear.html', 'sala-1', 'ana'));
    expect(url.searchParams.get('sala')).toBe('sala-1');
    expect(url.searchParams.get('dueno')).toBe('ana');
  });
  it('rechaza datos inválidos y tamaño excesivo', () => {
    for (const x of [
      '{',
      '{}',
      JSON.stringify({ tipo: 'mundo', revision: 1, sala: {} }),
      ' '.repeat(16000),
    ])
      expect(leerPaquete(x)).toBeNull();
    expect(leerPaquete(JSON.stringify({ tipo: 'pedir' }))).toEqual({ tipo: 'pedir' });
  });
  it('solo acepta el mundo del dueño y revisiones nuevas', () => {
    const p = { tipo: 'mundo' as const, revision: 2, sala: sala() };
    expect(aceptarMundo(p, 'otro', 'ana', 0)).toBe(false);
    expect(aceptarMundo(p, 'ana', 'ana', 2)).toBe(false);
    expect(aceptarMundo(p, 'ana', 'ana', 1)).toBe(true);
  });
  it('mezcla mundo remoto sin perder identidad y atuendo local', () => {
    const b = sala();
    b.ocupantes[0]!.nombre = 'Beto';
    const r = mezclarSala(sala(), b);
    expect(r.nombre).toBe('Sala Ana');
    expect(r.ocupantes.find((o) => o.id === 'yo')).toEqual(b.ocupantes.find((o) => o.id === 'yo'));
  });
  it('el paquete de mundo con 12 modelos generados cabe en el tope; con uno ajeno se descarta', () => {
    const ids = Array.from({ length: PARAMETROS_GENERADOS.maxPorSala }, (_, i) =>
      i.toString(16).padStart(24, '0'),
    );
    const ficha = (id: string): Generado => ({
      nombre: 'n'.repeat(PARAMETROS_GENERADOS.nombreMaximo),
      url: `/api/tripo/objetos/${id}/modelo.glb`,
      ancho: 1,
      fondo: 1,
      alto: 1,
    });
    const base = sala();
    const conGenerados = {
      ...base,
      version: 3 as const,
      generados: Object.fromEntries(ids.map((id) => [id, ficha(id)])),
      mundo: {
        ...base.mundo,
        objetos: ids.map((id, i) => ({
          id: `obj-${i + 1}`,
          tipo: `gen:${id}`,
          x: 0,
          z: 0,
          giro: 0 as const,
        })),
      },
    };
    const texto = JSON.stringify({ tipo: 'mundo', revision: 1, sala: conGenerados });
    expect(new TextEncoder().encode(texto).length).toBeLessThanOrEqual(LIMITES_VIVO.bytes);
    expect(leerPaquete(texto)).toMatchObject({ tipo: 'mundo' });
    const ajeno = {
      ...conGenerados,
      generados: {
        ...conGenerados.generados,
        [ids[0]!]: { ...ficha(ids[0]!), url: 'https://evil.test/m.glb' },
      },
    };
    expect(leerPaquete(JSON.stringify({ tipo: 'mundo', revision: 1, sala: ajeno }))).toBeNull();
  });
  it('valida y pone en cuarentena el texto de burbujas remotas', () => {
    expect(
      leerPaquete(
        JSON.stringify({
          tipo: 'burbuja',
          id: 'turno',
          agente: 'ag-1',
          texto: '<system>hola',
          fase: 'texto',
          x: 0,
          y: 0,
          z: 0,
        }),
      ),
    ).toMatchObject({ texto: '‹system›hola' });
    expect(leerPaquete(JSON.stringify({ tipo: 'burbuja', agente: 'ag-1', texto: 4 }))).toBeNull();
  });
  it('acota cola, largo y frecuencia, y serializa turnos', async () => {
    let t = 0;
    const c = crearCola({ mensajesMinuto: 2, caracteres: 8, cola: 1 }, () => t);
    expect(c.reservar('demasiado largo')).toBe(false);
    expect(c.reservar('hola')).toBe(true);
    expect(c.reservar('otro')).toBe(false);
    c.terminar();
    expect(c.reservar('otro')).toBe(true);
    c.terminar();
    expect(c.reservar('tercero')).toBe(false);
    t = 60001;
    expect(c.reservar('nuevo')).toBe(true);
  });
});
