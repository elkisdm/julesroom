import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { ClienteTripo } from './cliente';
import { configurarTripo, type ConfigTripo } from './config';
import { crearServicioPersonajes } from './flujoPersonaje';
import { crearAlmacenPersonajes } from './personajes';
import { registrarRutasPersonajes } from './rutasPersonajes';
import { crearAlmacen, generar, ID_TRABAJO, MENSAJES, nuevoId, type Trabajo } from './trabajos';
import { crearUso } from './uso';

export interface OpcionesApp {
  /** Cliente de Tripo (real o simulado). Sin cliente no hay clave: `POST` responde 503. */
  cliente?: ClienteTripo;
  /** Modo `SALA_SIMULADA=1`: no reserva cupo del tope. */
  simulado?: boolean;
  /** Textos que nunca se escriben en el registro (la clave). */
  secretos?: readonly string[];
  /** Carpeta ignorada por git donde quedan los GLB y el estado de cada trabajo. */
  carpetaModelos: string;
  /**
   * Archivo de uso (carpeta ignorada por git): tope diario y registro de los objetos. Los personajes y sus
   * bocetos llevan cupo propio en `<ruta>-personajes.jsonl` y `<ruta>-bocetos.jsonl`.
   */
  rutaUso: string;
  /** Imagen ancla de estilo de los bocetos; por defecto `<carpetaModelos>/<config.nombreAncla>`. */
  rutaAncla?: string;
  /** Ancla genérica que se usa cuando no existe la de arriba (la versionada en `servidor/tripo/`). */
  rutaAnclaBase?: string;
  config?: Partial<ConfigTripo>;
  /** Reloj inyectable (ms). */
  ahora?: () => number;
  /** Espera entre sondeos, inyectable para las pruebas. */
  dormir?: (ms: number) => Promise<void>;
}

const BASE = '/api/tripo';
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const codificador = new TextEncoder();

/** Lo que ve la interfaz de un trabajo: el error es el mensaje en español, nunca el detalle técnico. */
function vista(t: Trabajo) {
  return {
    id: t.id,
    estado: t.estado,
    progreso: t.progreso,
    ...(t.estado === 'listo' ? { url: `${BASE}/objetos/${t.id}/modelo.glb`, medidas: null } : {}),
    ...(t.estado === 'error' ? { error: MENSAJES[t.codigo ?? 'interno'] } : {}),
  };
}

/**
 * Servidor local de «pídelo y aparece»: recibe un texto, encadena Tripo texto → imagen → modelo, guarda
 * el GLB y lo sirve. La clave no entra aquí (vive dentro del cliente) y el tope diario se reserva antes
 * de llamar a Tripo.
 */
export function crearApp(opciones: OpcionesApp): Hono {
  const config = configurarTripo(opciones.config);
  const ahora = opciones.ahora ?? Date.now;
  const dormir = opciones.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const { cliente } = opciones;
  const simulado = opciones.simulado ?? false;
  const almacen = crearAlmacen(opciones.carpetaModelos);
  const uso = crearUso({
    ruta: opciones.rutaUso,
    topeDiario: config.topeDiario,
    zonaHoraria: config.zonaHoraria,
    ahora,
    secretos: opciones.secretos ?? [],
  });

  const sufijo = (nombre: string) => opciones.rutaUso.replace(/\.jsonl$/, '') + `-${nombre}.jsonl`;
  const usoDe = (ruta: string, topeDiario: number) =>
    crearUso({
      ruta,
      topeDiario,
      zonaHoraria: config.zonaHoraria,
      ahora,
      secretos: opciones.secretos ?? [],
    });
  const personajes = crearServicioPersonajes({
    cliente,
    almacen: crearAlmacenPersonajes(join(opciones.carpetaModelos, 'personajes')),
    usoPersonajes: usoDe(sufijo('personajes'), config.topePersonajesDiario),
    usoBocetos: usoDe(sufijo('bocetos'), config.topeBocetosDiario),
    config,
    simulado,
    rutaAncla: opciones.rutaAncla ?? join(opciones.carpetaModelos, config.nombreAncla),
    ...(opciones.rutaAnclaBase === undefined ? {} : { rutaAnclaBase: opciones.rutaAnclaBase }),
    ahora,
    dormir,
  });

  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: (origen) => (config.origenesPermitidos.includes(origen) ? origen : null),
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  );

  app.onError((e, c) => {
    console.error(`tripo: error interno (${e.name})`);
    return c.json({ error: 'interno' }, 500);
  });

  app.get(`${BASE}/estado`, (c) =>
    c.json({
      disponible: cliente !== undefined,
      restantesHoy: uso.restantesHoy(),
      simulado,
      personajes: personajes.estado(),
    }),
  );
  registrarRutasPersonajes(app, personajes, config, BASE);

  app.post(`${BASE}/objetos`, async (c) => {
    const declarado = Number(c.req.header('content-length'));
    if (Number.isFinite(declarado) && declarado > config.maxCuerpoBytes) {
      return c.json({ error: 'cuerpo-demasiado-grande' }, 413);
    }
    const crudo = await c.req.text();
    if (codificador.encode(crudo).length > config.maxCuerpoBytes) {
      return c.json({ error: 'cuerpo-demasiado-grande' }, 413);
    }
    let texto: string | undefined;
    try {
      const cuerpo: unknown = JSON.parse(crudo);
      const valor = (cuerpo as { texto?: unknown } | null)?.texto;
      if (typeof valor === 'string') texto = valor.trim();
    } catch {
      texto = undefined;
    }
    const largo = texto === undefined ? 0 : [...texto].length;
    if (
      texto === undefined ||
      largo < config.textoMinimo ||
      largo > config.textoMaximo ||
      CONTROL.test(texto)
    ) {
      return c.json(
        {
          error: 'texto-invalido',
          mensaje: `Describe el objeto en ${config.textoMinimo} a ${config.textoMaximo} caracteres, sin saltos de línea ni caracteres de control.`,
        },
        400,
      );
    }
    if (!cliente) return c.json({ error: 'sin-clave' }, 503);

    // Desde aquí hasta lanzar el flujo todo es síncrono: la reserva no puede intercalarse con otra solicitud.
    const id = nuevoId();
    if (!simulado) {
      let reservado: boolean;
      try {
        reservado = uso.reservar(id);
      } catch {
        console.error('tripo: no se pudo escribir la reserva; no se llama a Tripo');
        return c.json({ error: 'registro-no-disponible' }, 503);
      }
      if (!reservado) {
        return c.json(
          {
            error: 'tope-diario',
            mensaje: `Llegaste al tope de ${config.topeDiario} objetos por hoy. Vuelve mañana.`,
          },
          429,
        );
      }
    }
    const trabajo = almacen.crear(id);
    generar({
      id,
      texto,
      cliente,
      almacen,
      uso,
      config,
      reservado: !simulado,
      ahora,
      dormir,
    }).catch((e: unknown) => {
      // Último recurso: `generar` ya registra sus fallas; esto solo cubre un error al escribir el estado.
      console.error(
        `tripo: el objeto ${id} quedó sin cerrar (${e instanceof Error ? e.name : 'error'})`,
      );
    });
    return c.json({ id, estado: trabajo.estado }, 202);
  });

  app.get(`${BASE}/objetos/:id`, (c) => {
    const id = c.req.param('id');
    if (!ID_TRABAJO.test(id)) return c.json({ error: 'id-invalido' }, 400);
    const trabajo = almacen.obtener(id);
    return trabajo ? c.json(vista(trabajo)) : c.json({ error: 'no-existe' }, 404);
  });

  app.get(`${BASE}/objetos/:id/modelo.glb`, (c) => {
    const id = c.req.param('id');
    if (!ID_TRABAJO.test(id)) return c.json({ error: 'id-invalido' }, 400);
    const ruta = almacen.rutaModelo(id);
    if (!ruta) return c.json({ error: 'no-existe' }, 404);
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = new Uint8Array(readFileSync(ruta));
    } catch {
      return c.json({ error: 'no-existe' }, 404);
    }
    return c.body(bytes, 200, {
      'content-type': 'model/gltf-binary',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    });
  });

  return app;
}
