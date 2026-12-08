import { describe, expect, it, vi } from 'vitest';
import { ErrorPersonaje, type VistaPersonaje } from './cliente';
import {
  aprobarBoceto,
  empezarDeNuevo,
  reintentarEtapa,
  repetirBocetoAccion,
  retomarPendiente,
  seguirProceso,
  subirImagen,
  type Contexto,
} from './acciones';
import { estadoInicial, reducirProceso, type AccionProceso, type EstadoProceso } from './estado';

const ID = 'a1b2c3d4e5f60718293a4b5c';
const vista = (parcial: Partial<VistaPersonaje> = {}): VistaPersonaje => ({
  id: ID,
  estado: 'estilizando',
  etapa: 'boceto',
  avance: 0,
  ...parcial,
});

function contexto(api: Partial<Contexto['api']> = {}) {
  const acciones: AccionProceso[] = [];
  const pendiente: (string | null)[] = [];
  const ctx: Contexto = {
    api: {
      crear: vi.fn(async () => ID),
      obtener: vi.fn(async () => vista()),
      repetir: vi.fn(async () => vista()),
      confirmar: vi.fn(async () => vista({ estado: 'modelando', etapa: 'modelo' })),
      borrar: vi.fn(async () => undefined),
      seguir: vi.fn(async () => vista({ estado: 'boceto-listo', avance: 100 })),
      ...api,
    },
    despachar: (a) => acciones.push(a),
    guardarPendiente: (id) => pendiente.push(id),
    borrarPendiente: () => pendiente.push(null),
    refrescarServicio: vi.fn(),
  };
  return { ctx, acciones, pendiente };
}
const imagen = new Blob(['x'], { type: 'image/png' });
const enBoceto: EstadoProceso = [
  { tipo: 'subir', modo: 'foto' },
  { tipo: 'creado', id: ID },
  { tipo: 'vista', vista: vista({ estado: 'boceto-listo', avance: 100 }) },
].reduce<EstadoProceso>((s, a) => reducirProceso(s, a as AccionProceso), estadoInicial);

describe('subirImagen', () => {
  it('sube, guarda el pendiente y avisa el id', async () => {
    const { ctx, acciones, pendiente } = contexto();
    await subirImagen(ctx, { imagen, modo: 'foto', descripcion: 'con lentes' });
    expect(acciones).toEqual([
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'creado', id: ID },
    ]);
    expect(pendiente).toEqual([ID]);
    expect(ctx.refrescarServicio).toHaveBeenCalled();
  });

  it('un tope diario vuelve al reposo con el mensaje y refresca el cupo', async () => {
    const { ctx, acciones, pendiente } = contexto({
      crear: vi.fn(async () => {
        throw new ErrorPersonaje(
          'tope-diario',
          'Llegaste al tope de 3 personajes por hoy.',
          'personajes',
        );
      }),
    });
    await subirImagen(ctx, { imagen, modo: 'foto' });
    expect(acciones).toEqual([
      { tipo: 'subir', modo: 'foto' },
      { tipo: 'error-subida', mensaje: 'Llegaste al tope de 3 personajes por hoy.' },
    ]);
    expect(pendiente).toEqual([]);
    expect(ctx.refrescarServicio).toHaveBeenCalled();
  });

  it('un error que no es del cliente se explica en español, sin detalle técnico', async () => {
    const { ctx, acciones } = contexto({
      crear: vi.fn(async () => {
        throw new TypeError('boom interno');
      }),
    });
    await subirImagen(ctx, { imagen, modo: 'dibujo' });
    const ultimo = acciones.at(-1);
    expect(ultimo).toMatchObject({ tipo: 'error-subida' });
    expect(JSON.stringify(ultimo)).not.toContain('boom');
  });
});

describe('repetirBocetoAccion', () => {
  it('pide el boceto y recién entonces cambia de estado, con la vista del servidor', async () => {
    const { ctx, acciones } = contexto();
    await repetirBocetoAccion(ctx, ID, 'más sonriente');
    expect(ctx.api.repetir).toHaveBeenCalledWith(ID, 'más sonriente');
    expect(acciones.map((a) => a.tipo)).toEqual(['repetir', 'vista']);
  });

  it('el tope de bocetos deja el boceto a la vista con el aviso', async () => {
    const { ctx, acciones } = contexto({
      repetir: vi.fn(async () => {
        throw new ErrorPersonaje('tope-diario', 'Llegaste al tope de 15 bocetos.', 'bocetos');
      }),
    });
    await repetirBocetoAccion(ctx, ID);
    expect(acciones).toEqual([
      { tipo: 'error-accion', mensaje: 'Llegaste al tope de 15 bocetos.' },
    ]);
    expect(ctx.refrescarServicio).toHaveBeenCalled();
  });

  it('si el servidor perdió el personaje, vuelve al reposo y limpia el pendiente', async () => {
    const { ctx, acciones, pendiente } = contexto({
      repetir: vi.fn(async () => {
        throw new ErrorPersonaje('perdido', 'El servidor ya no tiene este personaje.');
      }),
    });
    await repetirBocetoAccion(ctx, ID);
    expect(acciones).toEqual([
      { tipo: 'perdido', mensaje: 'El servidor ya no tiene este personaje.' },
    ]);
    expect(pendiente).toEqual([null]);
  });
});

describe('aprobarBoceto', () => {
  it('confirma con el nombre y pasa a generar', async () => {
    const { ctx, acciones } = contexto();
    await aprobarBoceto(ctx, ID, '  Lía ');
    expect(ctx.api.confirmar).toHaveBeenCalledWith(ID, 'Lía');
    expect(acciones[0]).toEqual({ tipo: 'aprobar', nombre: 'Lía' });
    expect(acciones[1]).toMatchObject({ tipo: 'vista' });
  });

  it('sin nombre no llama al servidor y lo pide', async () => {
    const { ctx, acciones } = contexto();
    await aprobarBoceto(ctx, ID, '   ');
    expect(ctx.api.confirmar).not.toHaveBeenCalled();
    expect(acciones).toEqual([{ tipo: 'error-accion', mensaje: expect.stringMatching(/nombre/i) }]);
  });

  it('un nombre más largo que el permitido se recorta, no se rechaza', async () => {
    const { ctx } = contexto();
    await aprobarBoceto(ctx, ID, 'a'.repeat(80));
    expect(ctx.api.confirmar).toHaveBeenCalledWith(ID, 'a'.repeat(40));
  });

  it('un tope de personajes se muestra y no cambia de fase', async () => {
    const { ctx, acciones } = contexto({
      confirmar: vi.fn(async () => {
        throw new ErrorPersonaje(
          'tope-diario',
          'Llegaste al tope de 3 personajes por hoy.',
          'personajes',
        );
      }),
    });
    await aprobarBoceto(ctx, ID, 'Lía');
    expect(acciones).toEqual([
      { tipo: 'error-accion', mensaje: 'Llegaste al tope de 3 personajes por hoy.' },
    ]);
  });
});

describe('reintentarEtapa', () => {
  const fallidoModelo = reducirProceso(
    reducirProceso(enBoceto, { tipo: 'aprobar', nombre: 'Lía' }),
    {
      tipo: 'vista',
      vista: vista({
        estado: 'fallido',
        etapa: 'esqueleto',
        avance: 45,
        error: 'Tripo tardó demasiado.',
      }),
    },
  );

  it('tras aprobar, retoma confirmando sin nombre (no vuelve a cobrar lo hecho)', async () => {
    const { ctx, acciones } = contexto();
    await reintentarEtapa(ctx, fallidoModelo);
    expect(ctx.api.confirmar).toHaveBeenCalledWith(ID, undefined);
    expect(ctx.api.repetir).not.toHaveBeenCalled();
    expect(acciones.map((a) => a.tipo)).toEqual(['reintentar', 'vista']);
  });

  it('un boceto fallido se retoma repitiendo el boceto', async () => {
    const fallidoBoceto = reducirProceso(
      reducirProceso(estadoInicial, { tipo: 'retomar', vista: vista({ estado: 'estilizando' }) }),
      { tipo: 'vista', vista: vista({ estado: 'fallido', etapa: 'boceto', error: 'x' }) },
    );
    const { ctx } = contexto();
    await reintentarEtapa(ctx, fallidoBoceto);
    expect(ctx.api.repetir).toHaveBeenCalledWith(ID, undefined);
    expect(ctx.api.confirmar).not.toHaveBeenCalled();
  });

  it('no hace nada si no hay un fallo que retomar', async () => {
    const { ctx, acciones } = contexto();
    await reintentarEtapa(ctx, enBoceto);
    expect(acciones).toEqual([]);
  });
});

describe('empezarDeNuevo', () => {
  it('borra lo que hay en el servidor, limpia el pendiente y vuelve al reposo', async () => {
    const { ctx, acciones, pendiente } = contexto();
    await empezarDeNuevo(ctx, enBoceto);
    expect(ctx.api.borrar).toHaveBeenCalledWith(ID);
    expect(acciones).toEqual([{ tipo: 'descartar' }]);
    expect(pendiente).toEqual([null]);
    expect(ctx.refrescarServicio).toHaveBeenCalled();
  });

  it('si el borrado falla igual vuelve al reposo (el servidor guarda el resto)', async () => {
    const { ctx, acciones } = contexto({
      borrar: vi.fn(async () => {
        throw new ErrorPersonaje('conflicto', 'Se está generando.');
      }),
    });
    await empezarDeNuevo(ctx, enBoceto);
    expect(acciones).toEqual([{ tipo: 'descartar' }]);
  });

  it('sin proceso no llama al servidor', async () => {
    const { ctx } = contexto();
    await empezarDeNuevo(ctx, estadoInicial);
    expect(ctx.api.borrar).not.toHaveBeenCalled();
  });
});

describe('retomarPendiente', () => {
  it('toma la vista que sigue en el servidor', async () => {
    const { ctx, acciones } = contexto({
      obtener: vi.fn(async () => vista({ estado: 'animando', etapa: 'animaciones', avance: 70 })),
    });
    await retomarPendiente(ctx, ID);
    expect(acciones).toEqual([
      { tipo: 'retomar', vista: expect.objectContaining({ estado: 'animando' }) },
    ]);
  });

  it('si el servidor ya no lo conoce, limpia el pendiente y avisa', async () => {
    const { ctx, acciones, pendiente } = contexto({ obtener: vi.fn(async () => null) });
    await retomarPendiente(ctx, ID);
    expect(pendiente).toEqual([null]);
    expect(acciones).toEqual([{ tipo: 'perdido', mensaje: expect.stringMatching(/ya no está/) }]);
  });

  it('sin servidor conserva el pendiente para el próximo intento y no molesta', async () => {
    const { ctx, acciones, pendiente } = contexto({
      obtener: vi.fn(async () => {
        throw new ErrorPersonaje('sin-servidor', 'No hay servidor.');
      }),
    });
    await retomarPendiente(ctx, ID);
    expect(acciones).toEqual([]);
    expect(pendiente).toEqual([]);
  });
});

describe('seguirProceso', () => {
  it('manda cada vista al reductor', async () => {
    const { ctx, acciones } = contexto({
      seguir: vi.fn(async (_id, o) => {
        o.alVista?.(vista({ avance: 30 }));
        return vista({ estado: 'boceto-listo', avance: 100 });
      }),
    });
    await seguirProceso(ctx, ID, new AbortController().signal);
    expect(acciones).toEqual([{ tipo: 'vista', vista: expect.objectContaining({ avance: 30 }) }]);
  });

  it('un personaje perdido limpia el pendiente y avisa', async () => {
    const { ctx, acciones, pendiente } = contexto({
      seguir: vi.fn(async () => {
        throw new ErrorPersonaje('perdido', 'El servidor perdió tu personaje.');
      }),
    });
    await seguirProceso(ctx, ID, new AbortController().signal);
    expect(acciones).toEqual([{ tipo: 'perdido', mensaje: 'El servidor perdió tu personaje.' }]);
    expect(pendiente).toEqual([null]);
  });

  it('un corte de red lo marca sin perder el pendiente', async () => {
    const { ctx, acciones, pendiente } = contexto({
      seguir: vi.fn(async () => {
        throw new ErrorPersonaje('sin-servidor', 'No se encontró el servidor.');
      }),
    });
    await seguirProceso(ctx, ID, new AbortController().signal);
    expect(acciones).toEqual([
      { tipo: 'sin-conexion', mensaje: expect.stringMatching(/conexión/) },
    ]);
    expect(pendiente).toEqual([]);
  });

  it('cancelar la espera no cambia nada', async () => {
    const { ctx, acciones } = contexto({
      seguir: vi.fn(async () => {
        throw new ErrorPersonaje('cancelado', 'Cancelado.');
      }),
    });
    await seguirProceso(ctx, ID, new AbortController().signal);
    expect(acciones).toEqual([]);
  });
});
