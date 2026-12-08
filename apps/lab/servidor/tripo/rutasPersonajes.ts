import type { Context, Hono } from 'hono';
import type { ConfigTripo } from './config';
import { validarImagen } from './imagenes';
import type { ErrorServicio, ServicioPersonajes } from './flujoPersonaje';
import { sanearDescripcion, sanearNombre } from './personajes';
import { ID_TRABAJO } from './trabajos';

/** Lo que cabe en un formulario además de la imagen (nombres de campo, descripción). */
const MARGEN_FORMULARIO = 64 * 1024;
const codificador = new TextEncoder();

const NOMBRE_ARCHIVO = {
  'boceto.png': 'boceto',
  'modelo.glb': 'modelo',
  'extras.glb': 'extras',
} as const;

/** Lee el cuerpo hasta `maximo` bytes; `undefined` si lo supera (se corta la lectura, no se acumula). */
async function leerLimitado(
  req: Request,
  maximo: number,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (!req.body) return new Uint8Array();
  const lector = req.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximo) {
      await lector.cancel();
      return undefined;
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let desde = 0;
  for (const t of trozos) {
    bytes.set(t, desde);
    desde += t.byteLength;
  }
  return bytes;
}

/**
 * Rutas de `/api/tripo/personajes` (ver docs/specs/personaje-personalizado.md). Validan lo que entra y
 * traducen los errores del servicio; la lógica de etapas, topes y disco vive en `flujoPersonaje.ts`.
 */
export function registrarRutasPersonajes(
  app: Hono,
  servicio: ServicioPersonajes,
  config: ConfigTripo,
  base: string,
): void {
  const ruta = `${base}/personajes`;

  function responderError(c: Context, e: ErrorServicio) {
    switch (e) {
      case 'sin-clave':
        return c.json({ error: 'sin-clave' }, 503);
      case 'registro-no-disponible':
        return c.json({ error: 'registro-no-disponible' }, 503);
      case 'tope-personajes':
        return c.json(
          {
            error: 'tope-diario',
            cupo: 'personajes',
            mensaje: `Llegaste al tope de ${config.topePersonajesDiario} personajes por hoy. Vuelve mañana.`,
          },
          429,
        );
      case 'tope-bocetos':
        return c.json(
          {
            error: 'tope-diario',
            cupo: 'bocetos',
            mensaje: `Llegaste al tope de ${config.topeBocetosDiario} bocetos por hoy. Vuelve mañana.`,
          },
          429,
        );
      case 'no-existe':
        return c.json({ error: 'no-existe' }, 404);
      case 'en-curso':
        return c.json(
          {
            error: 'en-curso',
            mensaje: 'Tu personaje todavía se está generando. Espera a que termine.',
          },
          409,
        );
      case 'no-aplica':
        return c.json(
          { error: 'no-aplica', mensaje: 'Un dibujo es su propio boceto: no se puede repetir.' },
          409,
        );
      case 'estado-invalido':
        return c.json(
          {
            error: 'estado-invalido',
            mensaje: 'Esa acción no corresponde al estado actual del personaje.',
          },
          409,
        );
    }
  }

  /** Cuerpo JSON pequeño y opcional: `{}` si viene vacío; una `Response` si no se puede aceptar. */
  async function leerJson(c: Context): Promise<Record<string, unknown> | Response> {
    const declarado = Number(c.req.header('content-length'));
    if (Number.isFinite(declarado) && declarado > config.maxCuerpoBytes) {
      return c.json({ error: 'cuerpo-demasiado-grande' }, 413);
    }
    const crudo = await c.req.text();
    if (codificador.encode(crudo).length > config.maxCuerpoBytes) {
      return c.json({ error: 'cuerpo-demasiado-grande' }, 413);
    }
    if (crudo.trim() === '') return {};
    try {
      const valor: unknown = JSON.parse(crudo);
      if (typeof valor === 'object' && valor !== null && !Array.isArray(valor)) {
        return valor as Record<string, unknown>;
      }
    } catch {
      // Cae al 400 de abajo.
    }
    return c.json({ error: 'cuerpo-invalido', mensaje: 'El cuerpo debe ser un objeto JSON.' }, 400);
  }

  const idValido = (c: Context) => {
    const id = c.req.param('id') ?? '';
    return ID_TRABAJO.test(id) ? id : undefined;
  };
  const descripcionInvalida = (c: Context) =>
    c.json(
      {
        error: 'descripcion-invalida',
        mensaje: `La descripción puede tener hasta ${config.descripcionMaxima} caracteres.`,
      },
      400,
    );

  app.post(ruta, async (c) => {
    const tipoCuerpo = c.req.header('content-type') ?? '';
    if (!/^multipart\/form-data/i.test(tipoCuerpo)) {
      return c.json(
        { error: 'formulario-invalido', mensaje: 'Envía la imagen en un formulario multipart.' },
        400,
      );
    }
    const maximo = config.imagenMaxBytes + MARGEN_FORMULARIO;
    const demasiado = () =>
      c.json(
        {
          error: 'imagen-demasiado-grande',
          mensaje: 'La imagen pesa demasiado. Prueba con otra más liviana.',
        },
        413,
      );
    const declarado = Number(c.req.header('content-length'));
    if (Number.isFinite(declarado) && declarado > maximo) return demasiado();
    const cuerpo = await leerLimitado(c.req.raw, maximo);
    if (!cuerpo) return demasiado();
    let formulario: FormData;
    try {
      formulario = await new Request(c.req.url, {
        method: 'POST',
        headers: { 'content-type': tipoCuerpo },
        body: cuerpo,
      }).formData();
    } catch {
      return c.json(
        { error: 'formulario-invalido', mensaje: 'No se pudo leer el formulario.' },
        400,
      );
    }

    const modo = formulario.get('modo');
    if (modo !== 'foto' && modo !== 'dibujo') {
      return c.json(
        { error: 'modo-invalido', mensaje: 'El modo debe ser «foto» o «dibujo».' },
        400,
      );
    }
    const archivo = formulario.get('imagen');
    if (archivo === null || typeof archivo === 'string') {
      return c.json({ error: 'imagen-invalida', mensaje: 'Falta la imagen.' }, 400);
    }
    const descripcion = sanearDescripcion(
      formulario.get('descripcion') ?? undefined,
      config.descripcionMaxima,
    );
    if (descripcion === 'invalida') return descripcionInvalida(c);

    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const valida = validarImagen(bytes, {
      maxBytes: config.imagenMaxBytes,
      ladoMinimo: config.imagenLadoMinimo,
      proporcionMax: config.imagenProporcionMax,
    });
    if (!valida.ok) {
      return c.json(
        { error: valida.error, mensaje: valida.mensaje },
        valida.error === 'imagen-demasiado-grande' ? 413 : 400,
      );
    }
    const r = servicio.crear({
      modo,
      imagen: bytes,
      tipo: valida.imagen.tipo,
      ...(descripcion === undefined ? {} : { descripcion }),
    });
    return r.ok ? c.json({ id: r.valor.id }, 202) : responderError(c, r.error);
  });

  app.get(ruta, (c) => c.json(servicio.listar()));

  app.get(`${ruta}/:id`, (c) => {
    const id = idValido(c);
    if (!id) return c.json({ error: 'id-invalido' }, 400);
    const vista = servicio.obtener(id);
    return vista ? c.json(vista) : c.json({ error: 'no-existe' }, 404);
  });

  app.post(`${ruta}/:id/boceto`, async (c) => {
    const id = idValido(c);
    if (!id) return c.json({ error: 'id-invalido' }, 400);
    const cuerpo = await leerJson(c);
    if (cuerpo instanceof Response) return cuerpo;
    const descripcion = sanearDescripcion(cuerpo.descripcion, config.descripcionMaxima);
    if (descripcion === 'invalida') return descripcionInvalida(c);
    const r = servicio.repetirBoceto(id, descripcion);
    return r.ok ? c.json(r.valor, 202) : responderError(c, r.error);
  });

  app.post(`${ruta}/:id/confirmar`, async (c) => {
    const id = idValido(c);
    if (!id) return c.json({ error: 'id-invalido' }, 400);
    const actual = servicio.obtener(id);
    if (!actual) return c.json({ error: 'no-existe' }, 404);
    const cuerpo = await leerJson(c);
    if (cuerpo instanceof Response) return cuerpo;
    const nombre = sanearNombre(cuerpo.nombre, config.nombreMaximo);
    // Retomar una etapa fallida no vuelve a pedir el nombre; la primera aprobación sí.
    if (nombre === undefined && (cuerpo.nombre !== undefined || actual.nombre === undefined)) {
      return c.json(
        {
          error: 'nombre-invalido',
          mensaje: `Ponle un nombre a tu personaje, de 1 a ${config.nombreMaximo} caracteres.`,
        },
        400,
      );
    }
    const r = servicio.confirmar(id, nombre);
    return r.ok ? c.json(r.valor, 202) : responderError(c, r.error);
  });

  app.delete(`${ruta}/:id`, (c) => {
    const id = idValido(c);
    if (!id) return c.json({ error: 'id-invalido' }, 400);
    const r = servicio.borrar(id);
    return r.ok ? c.body(null, 204) : responderError(c, r.error);
  });

  for (const [nombre, cual] of Object.entries(NOMBRE_ARCHIVO)) {
    app.get(`${ruta}/:id/${nombre}`, (c) => {
      const id = idValido(c);
      if (!id) return c.json({ error: 'id-invalido' }, 400);
      const archivo = servicio.archivo(id, cual);
      if (!archivo) return c.json({ error: 'no-existe' }, 404);
      return c.body(archivo.bytes, 200, {
        'content-type': archivo.tipo,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      });
    });
  }
}
