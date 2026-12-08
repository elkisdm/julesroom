import { readFileSync } from 'node:fs';
import { elegirAncla } from './ancla';
import { ErrorTripo, type ClienteTripo, type TareaTripo, type TipoImagen } from './cliente';
import type { ConfigTripo } from './config';
import { leerImagen } from './imagenes';
import {
  MENSAJES_PERSONAJE,
  promptBoceto,
  type AlmacenPersonajes,
  type EtapaPersonaje,
  type Manifiesto,
  type ModoPersonaje,
  type TareasPersonaje,
} from './personajes';
import { nuevoId } from './trabajos';
import type { UsoTripo } from './uso';

export interface OpcionesServicio {
  /** Sin cliente (no hay clave) ninguna operación llama a Tripo: todas responden `sin-clave`. */
  cliente?: ClienteTripo;
  almacen: AlmacenPersonajes;
  /** Cupos diarios separados: personajes empezados y bocetos pedidos. */
  usoPersonajes: UsoTripo;
  usoBocetos: UsoTripo;
  config: ConfigTripo;
  /** Modo `SALA_SIMULADA=1`: no reserva cupo del tope. */
  simulado: boolean;
  /** Imagen ancla de estilo de la persona; si el archivo no existe se usa `rutaAnclaBase`. */
  rutaAncla: string;
  /** Ancla genérica versionada; si tampoco existe el boceto usa solo el prompt. */
  rutaAnclaBase?: string;
  ahora: () => number;
  dormir: (ms: number) => Promise<void>;
}

export type ErrorServicio =
  | 'sin-clave'
  | 'tope-personajes'
  | 'tope-bocetos'
  | 'registro-no-disponible'
  | 'no-existe'
  | 'estado-invalido'
  | 'en-curso'
  | 'no-aplica';

export type Resultado<T> = { ok: true; valor: T } | { ok: false; error: ErrorServicio };

export interface VistaPersonaje {
  id: string;
  nombre?: string;
  estado: Manifiesto['estado'];
  etapa: EtapaPersonaje;
  avance: number;
  bocetoUrl?: string;
  personaje?: { url: string; clipsExtra?: string; alto: number };
  error?: string;
}

export interface ServicioPersonajes {
  estado(): { restantesHoy: number; bocetosRestantesHoy: number; costoEstimado: number };
  crear(entrada: {
    modo: ModoPersonaje;
    imagen: Uint8Array;
    tipo: TipoImagen;
    descripcion?: string;
  }): Resultado<{ id: string }>;
  obtener(id: string): VistaPersonaje | undefined;
  listar(): VistaPersonaje[];
  repetirBoceto(id: string, descripcion?: string): Resultado<VistaPersonaje>;
  confirmar(id: string, nombre?: string): Resultado<VistaPersonaje>;
  borrar(id: string): Resultado<null>;
  /** Archivo servible del personaje y su tipo, o `undefined` si todavía no existe. */
  archivo(
    id: string,
    cual: 'boceto' | 'modelo' | 'extras',
  ): { bytes: Uint8Array<ArrayBuffer>; tipo: string } | undefined;
}

const ESTADO_DE_ETAPA: Record<EtapaPersonaje, Manifiesto['estado']> = {
  boceto: 'estilizando',
  modelo: 'modelando',
  esqueleto: 'esqueleto',
  animaciones: 'animando',
};
type ClaveTarea = keyof TareasPersonaje;
const FIRMA_GLB = [0x67, 0x6c, 0x54, 0x46];

/**
 * Máquina de estados de «personaje personalizado»: boceto (image-to-image) → [aprobación] → modelo →
 * esqueleto → animaciones, con el estado en disco. Cada etapa guarda su tarea de Tripo, de modo que una
 * falla se reintenta retomando donde quedó, sin repetir ni volver a pagar las etapas anteriores.
 */
export function crearServicioPersonajes(op: OpcionesServicio): ServicioPersonajes {
  const { cliente, almacen, usoPersonajes, usoBocetos, config, simulado, ahora, dormir } = op;
  const ejecutando = new Set<string>();
  /** Tripo admite una sola tarea de imagen a la vez: los bocetos de todos los personajes van en fila. */
  let colaBocetos: Promise<unknown> = Promise.resolve();

  const manifiesto = (id: string) => {
    const m = almacen.obtener(id);
    if (!m) throw new Error(`personaje no encontrado: ${id}`);
    return m;
  };
  function actualizar(id: string, cambios: Partial<Manifiesto>): Manifiesto {
    const m = { ...manifiesto(id), ...cambios };
    almacen.guardar(m);
    return m;
  }
  const ponerTarea = (id: string, clave: ClaveTarea, tarea: string | undefined) => {
    const tareas = { ...manifiesto(id).tareas };
    if (tarea === undefined) delete tareas[clave];
    else tareas[clave] = tarea;
    actualizar(id, { tareas });
  };
  const empezarEtapa = (id: string, etapa: EtapaPersonaje, avance: number) =>
    actualizar(id, { estado: ESTADO_DE_ETAPA[etapa], etapa, avance, codigo: undefined });

  const alAncla = () => {
    const ruta = elegirAncla(op.rutaAncla, op.rutaAnclaBase);
    return ruta === undefined ? undefined : new Uint8Array(readFileSync(ruta));
  };

  /** Sondea una tarea hasta que termina, con corte por tiempo. Anota los créditos que informó Tripo. */
  async function esperar(
    id: string,
    tarea: string,
    clave: ClaveTarea,
    uso: UsoTripo,
    etapaUso: 'boceto' | 'modelo' | 'esqueleto' | 'animaciones' | 'extras',
    escala: (p: number) => number,
  ): Promise<TareaTripo> {
    if (!cliente) throw new ErrorTripo('interno', 'sin cliente');
    const inicio = ahora();
    for (;;) {
      const t = await cliente.consultar(tarea);
      if (t.estado !== 'sigue') {
        uso.registrar({ evento: 'tarea', id, etapa: etapaUso, creditos: t.creditos });
        if (t.estado === 'fallo') {
          ponerTarea(id, clave, undefined);
          throw new ErrorTripo('tarea-fallida', `tarea de ${etapaUso} ${tarea} terminó en fallo`);
        }
        actualizar(id, { avance: escala(100) });
        return t;
      }
      actualizar(id, { avance: escala(t.progreso) });
      if (ahora() - inicio >= config.corteEtapaMs) {
        throw new ErrorTripo('tiempo', `tarea de ${etapaUso} ${tarea} superó el corte`);
      }
      await dormir(config.intervaloSondeoMs);
    }
  }

  /** Sube una imagen guardada en disco y devuelve su `file_token`. */
  async function subir(bytes: Uint8Array): Promise<string> {
    const tipo = leerImagen(bytes)?.tipo;
    if (!cliente || !tipo) throw new ErrorTripo('imagen', 'imagen local ilegible');
    return cliente.subirImagen(bytes, tipo);
  }

  async function etapaBoceto(id: string, cupo: string | undefined): Promise<void> {
    if (!cliente) return;
    empezarEtapa(id, 'boceto', 0);
    await (colaBocetos = colaBocetos.catch(() => undefined).then(() => correrBoceto(id, cupo)));
  }

  async function correrBoceto(id: string, cupo: string | undefined): Promise<void> {
    if (!cliente) return;
    let tarea = manifiesto(id).tareas.boceto;
    if (tarea === undefined) {
      let creada = false;
      try {
        let foto = manifiesto(id).fotoToken;
        if (foto === undefined) {
          const original = almacen.leer(id, 'foto.bin');
          if (!original) throw new ErrorTripo('imagen', 'la foto local ya no existe');
          foto = await subir(original);
          actualizar(id, { fotoToken: foto });
        }
        const bytesAncla = alAncla();
        const ancla = bytesAncla ? await subir(bytesAncla) : undefined;
        const descripcion = manifiesto(id).descripcion;
        tarea = await cliente.crearBoceto({
          foto,
          ...(ancla === undefined ? {} : { ancla }),
          prompt: promptBoceto(config, descripcion, ancla !== undefined),
        });
        creada = true;
      } catch (e) {
        // Sin tarea creada y con rechazo explícito de Tripo, el cupo del boceto no se gastó.
        if (cupo !== undefined && !creada && e instanceof ErrorTripo && e.rechazo) {
          usoBocetos.devolver(cupo);
        }
        if (e instanceof ErrorTripo && e.codigo === 'rechazo') {
          throw new ErrorTripo('imagen', e.detalle, true);
        }
        throw e;
      }
      ponerTarea(id, 'boceto', tarea);
    }
    const final = await esperar(id, tarea, 'boceto', usoBocetos, 'boceto', (p) => p);
    if (!final.imagenUrl)
      throw new ErrorTripo('mal-formada', `tarea de boceto ${tarea} sin imagen`);
    const bytes = await cliente.descargar(final.imagenUrl);
    if (leerImagen(bytes)?.tipo !== 'image/png') {
      throw new ErrorTripo('mal-formada', 'el boceto descargado no es un PNG');
    }
    almacen.escribir(id, 'boceto.png', bytes);
    // La foto original no se conserva después del boceto.
    almacen.borrarArchivo(id, 'foto.bin');
    const m = manifiesto(id);
    const tareas = { ...m.tareas };
    delete tareas.boceto;
    actualizar(id, {
      bocetoListo: true,
      bocetoTipo: 'image/png',
      tareas,
      estado: 'boceto-listo',
      etapa: 'boceto',
      avance: 100,
      codigo: undefined,
    });
    usoBocetos.registrar({ evento: 'listo', id });
  }

  async function descargarGlb(url: string): Promise<Uint8Array> {
    if (!cliente) throw new ErrorTripo('interno', 'sin cliente');
    const bytes = await cliente.descargar(url);
    if (!FIRMA_GLB.every((v, i) => bytes[i] === v)) {
      throw new ErrorTripo('mal-formada', 'el modelo descargado no es un GLB');
    }
    return bytes;
  }

  /** Modelo → esqueleto → animaciones. Cada tramo se salta si ya está hecho (manifiesto o archivo). */
  async function etapasDeModelo(id: string): Promise<void> {
    if (!cliente) return;
    if (!manifiesto(id).modeloListo) {
      empezarEtapa(id, 'modelo', 0);
      let tarea = manifiesto(id).tareas.modelo;
      if (tarea === undefined) {
        const token = await subir(almacen.leer(id, 'boceto.png') ?? new Uint8Array());
        tarea = await cliente.crearModeloDeImagen(token);
        ponerTarea(id, 'modelo', tarea);
      }
      await esperar(id, tarea, 'modelo', usoPersonajes, 'modelo', (p) => Math.round(p * 0.45));
      actualizar(id, { modeloListo: true });
    }
    if (!manifiesto(id).esqueletoListo) {
      empezarEtapa(id, 'esqueleto', 45);
      let tarea = manifiesto(id).tareas.esqueleto;
      if (tarea === undefined) {
        tarea = await cliente.crearEsqueleto(manifiesto(id).tareas.modelo ?? '');
        ponerTarea(id, 'esqueleto', tarea);
      }
      await esperar(
        id,
        tarea,
        'esqueleto',
        usoPersonajes,
        'esqueleto',
        (p) => 45 + Math.round(p * 0.15),
      );
      actualizar(id, { esqueletoListo: true });
    }
    const conAnimaciones: [
      ClaveTarea,
      'modelo.glb' | 'extras.glb',
      boolean,
      readonly string[],
      number,
    ][] = [
      ['animaciones', 'modelo.glb', true, config.animacionesBase, 60],
      ['extras', 'extras.glb', false, config.animacionesExtra, 80],
    ];
    empezarEtapa(id, 'animaciones', 60);
    for (const [clave, archivo, conGeometria, clips, desde] of conAnimaciones) {
      if (almacen.existe(id, archivo)) continue;
      let tarea = manifiesto(id).tareas[clave];
      if (tarea === undefined) {
        tarea = await cliente.crearAnimaciones(
          manifiesto(id).tareas.esqueleto ?? '',
          clips,
          conGeometria,
        );
        ponerTarea(id, clave, tarea);
      }
      const final = await esperar(
        id,
        tarea,
        clave,
        usoPersonajes,
        clave === 'animaciones' ? 'animaciones' : 'extras',
        (p) => desde + Math.round(p * 0.18),
      );
      if (!final.modeloUrl) throw new ErrorTripo('mal-formada', `tarea ${tarea} sin model_url`);
      // La URL de Tripo caduca en minutos: se descarga en el acto.
      almacen.escribir(id, archivo, await descargarGlb(final.modeloUrl));
    }
    actualizar(id, { estado: 'listo', etapa: 'animaciones', avance: 100, codigo: undefined });
    usoPersonajes.registrar({ evento: 'listo', id });
  }

  /** Corre lo que falte del personaje; ante cualquier error lo deja `fallido` en la etapa donde iba. */
  async function correr(id: string, cupo?: string): Promise<void> {
    ejecutando.add(id);
    try {
      if (!manifiesto(id).bocetoListo) await etapaBoceto(id, cupo);
      if (manifiesto(id).bocetoListo && manifiesto(id).confirmado) await etapasDeModelo(id);
    } catch (e) {
      const error =
        e instanceof ErrorTripo
          ? e
          : new ErrorTripo('interno', e instanceof Error ? e.message : 'error desconocido');
      const m = almacen.obtener(id);
      if (m) {
        const uso = m.etapa === 'boceto' ? usoBocetos : usoPersonajes;
        uso.registrar({ evento: 'error', id, codigo: error.codigo, detalle: error.detalle });
        actualizar(id, { estado: 'fallido', codigo: error.codigo });
      }
      console.error(`tripo: el personaje ${id} falló (${error.codigo})`);
    } finally {
      ejecutando.delete(id);
    }
  }
  const lanzar = (id: string, cupo?: string) => {
    correr(id, cupo).catch((e: unknown) => {
      // Último recurso: `correr` ya registra sus fallas; esto solo cubre un error al escribir el estado.
      console.error(
        `tripo: el personaje ${id} quedó sin cerrar (${e instanceof Error ? e.name : 'error'})`,
      );
    });
  };

  const vista = (m: Manifiesto): VistaPersonaje => {
    const base = `/api/tripo/personajes/${m.id}`;
    return {
      id: m.id,
      ...(m.nombre === undefined ? {} : { nombre: m.nombre }),
      estado: m.estado,
      etapa: m.etapa,
      avance: m.avance,
      ...(m.bocetoListo ? { bocetoUrl: `${base}/boceto.png` } : {}),
      ...(m.estado === 'listo'
        ? {
            personaje: {
              url: `${base}/modelo.glb`,
              ...(almacen.existe(m.id, 'extras.glb') ? { clipsExtra: `${base}/extras.glb` } : {}),
              alto: config.altoPersonaje,
            },
          }
        : {}),
      ...(m.estado === 'fallido' ? { error: MENSAJES_PERSONAJE[m.codigo ?? 'interno'] } : {}),
    };
  };

  /** Reserva un cupo de boceto; `undefined` en modo simulado (no se reserva nada). */
  function reservarBoceto(id: string): Resultado<string | undefined> {
    if (simulado) return { ok: true, valor: undefined };
    const cupo = `${id}-b${manifiesto(id).intentosBoceto + 1}`;
    try {
      if (!usoBocetos.reservar(cupo)) return { ok: false, error: 'tope-bocetos' };
    } catch {
      console.error('tripo: no se pudo escribir la reserva; no se llama a Tripo');
      return { ok: false, error: 'registro-no-disponible' };
    }
    actualizar(id, { intentosBoceto: manifiesto(id).intentosBoceto + 1 });
    return { ok: true, valor: cupo };
  }

  return {
    estado: () => ({
      restantesHoy: usoPersonajes.restantesHoy(),
      bocetosRestantesHoy: usoBocetos.restantesHoy(),
      costoEstimado: config.costoEstimadoPersonaje,
    }),

    crear({ modo, imagen, tipo, descripcion }) {
      if (!cliente) return { ok: false, error: 'sin-clave' };
      const id = nuevoId();
      // Desde aquí hasta lanzar el flujo todo es síncrono: las reservas no se intercalan con otra solicitud.
      if (!simulado) {
        if (usoPersonajes.restantesHoy() <= 0) return { ok: false, error: 'tope-personajes' };
        if (modo === 'foto' && usoBocetos.restantesHoy() <= 0) {
          return { ok: false, error: 'tope-bocetos' };
        }
        try {
          if (!usoPersonajes.reservar(id)) return { ok: false, error: 'tope-personajes' };
        } catch {
          console.error('tripo: no se pudo escribir la reserva; no se llama a Tripo');
          return { ok: false, error: 'registro-no-disponible' };
        }
      }
      const nuevo: Manifiesto = {
        version: 1,
        id,
        modo,
        ...(descripcion === undefined || modo === 'dibujo' ? {} : { descripcion }),
        estado: modo === 'foto' ? 'estilizando' : 'boceto-listo',
        etapa: 'boceto',
        avance: modo === 'foto' ? 0 : 100,
        confirmado: false,
        bocetoListo: modo === 'dibujo',
        ...(modo === 'dibujo' ? { bocetoTipo: tipo } : {}),
        modeloListo: false,
        esqueletoListo: false,
        intentosBoceto: 0,
        tareas: {},
        creadoEn: ahora(),
      };
      try {
        almacen.guardar(nuevo);
        // El dibujo es su propio boceto; la foto se guarda solo hasta que termine el boceto.
        almacen.escribir(id, modo === 'dibujo' ? 'boceto.png' : 'foto.bin', imagen);
      } catch (e) {
        almacen.eliminar(id);
        if (!simulado) usoPersonajes.devolver(id);
        throw e;
      }
      if (modo === 'foto') {
        const cupo = reservarBoceto(id);
        if (!cupo.ok) {
          // Las dos reservas se decidieron juntas: si la del boceto falla, no queda nada a medias.
          almacen.eliminar(id);
          if (!simulado) usoPersonajes.devolver(id);
          return cupo;
        }
        lanzar(id, cupo.valor);
      }
      return { ok: true, valor: { id } };
    },

    obtener(id) {
      const m = almacen.obtener(id);
      return m && vista(m);
    },

    listar: () =>
      almacen
        .listar()
        .filter((m) => m.estado === 'listo')
        .sort((a, b) => b.creadoEn - a.creadoEn)
        .map(vista),

    repetirBoceto(id, descripcion) {
      const m = almacen.obtener(id);
      if (!m) return { ok: false, error: 'no-existe' };
      if (!cliente) return { ok: false, error: 'sin-clave' };
      if (ejecutando.has(id)) return { ok: false, error: 'en-curso' };
      if (m.modo !== 'foto') return { ok: false, error: 'no-aplica' };
      const reintento = m.estado === 'fallido' && m.etapa === 'boceto';
      if (m.estado !== 'boceto-listo' && !reintento) return { ok: false, error: 'estado-invalido' };
      // Un boceto cuya tarea ya existe (se cortó la red o el tiempo) se retoma sin pagar otro.
      const retoma = reintento && m.tareas.boceto !== undefined;
      let cupo: string | undefined;
      if (!retoma) {
        const reserva = reservarBoceto(id);
        if (!reserva.ok) return reserva;
        cupo = reserva.valor;
      }
      const cambios: Partial<Manifiesto> = {
        bocetoListo: false,
        estado: 'estilizando',
        etapa: 'boceto',
        avance: 0,
        codigo: undefined,
      };
      if (descripcion !== undefined) cambios.descripcion = descripcion;
      const nuevo = actualizar(id, cambios);
      lanzar(id, cupo);
      return { ok: true, valor: vista(nuevo) };
    },

    confirmar(id, nombre) {
      const m = almacen.obtener(id);
      if (!m) return { ok: false, error: 'no-existe' };
      if (!cliente) return { ok: false, error: 'sin-clave' };
      if (ejecutando.has(id)) return { ok: false, error: 'en-curso' };
      const retoma = m.estado === 'fallido' && m.confirmado && m.bocetoListo;
      if (m.estado !== 'boceto-listo' && !retoma) return { ok: false, error: 'estado-invalido' };
      if (nombre === undefined && !m.nombre) return { ok: false, error: 'estado-invalido' };
      const nuevo = actualizar(id, {
        ...(nombre === undefined ? {} : { nombre }),
        confirmado: true,
        estado: 'modelando',
        etapa: 'modelo',
        avance: 0,
        codigo: undefined,
      });
      lanzar(id);
      return { ok: true, valor: vista(nuevo) };
    },

    borrar(id) {
      const m = almacen.obtener(id);
      if (!m) return { ok: false, error: 'no-existe' };
      if (ejecutando.has(id)) return { ok: false, error: 'en-curso' };
      // El cupo del personaje solo se devuelve si nunca se aprobó (no se gastó nada de modelo).
      if (!simulado && !m.confirmado) usoPersonajes.devolver(id);
      almacen.eliminar(id);
      return { ok: true, valor: null };
    },

    archivo(id, cual) {
      const m = almacen.obtener(id);
      if (!m) return undefined;
      if (cual === 'boceto') {
        const bytes = m.bocetoListo ? almacen.leer(id, 'boceto.png') : undefined;
        return bytes && { bytes, tipo: m.bocetoTipo ?? 'image/png' };
      }
      if (m.estado !== 'listo') return undefined;
      const bytes = almacen.leer(id, cual === 'modelo' ? 'modelo.glb' : 'extras.glb');
      return bytes && { bytes, tipo: 'model/gltf-binary' };
    },
  };
}
