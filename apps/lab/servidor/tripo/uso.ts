import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Una línea JSON por evento en el archivo de uso (carpeta ignorada por git). */
export interface RegistroTripo {
  t: number;
  /** Día en la zona del tope; solo en `reserva` y `devolucion`, que son las que cuentan. */
  dia?: string;
  evento: 'reserva' | 'devolucion' | 'tarea' | 'error' | 'listo';
  id: string;
  etapa?: 'imagen' | 'modelo' | 'boceto' | 'esqueleto' | 'animaciones' | 'extras';
  creditos?: number;
  codigo?: string;
  /** Detalle técnico para quien opera el servidor; nunca llega al usuario. */
  detalle?: string;
}

export interface UsoTripo {
  /** Reserva atómica de un cupo del día (síncrona: dos solicitudes simultáneas no saltan el tope). Lanza si no puede persistirla. */
  reservar(id: string): boolean;
  /** Devuelve el cupo de una reserva cuya creación Tripo rechazó. */
  devolver(id: string): void;
  restantesHoy(): number;
  registrar(registro: Omit<RegistroTripo, 't' | 'dia'>): void;
}

export interface OpcionesUso {
  ruta: string;
  topeDiario: number;
  zonaHoraria: string;
  ahora: () => number;
  /** Textos que nunca se escriben (la clave): se reemplazan antes de recortar. */
  secretos: readonly string[];
}

const MAX_TEXTO = 300;
const OCULTA = '[oculta]';

/** Fecha `AAAA-MM-DD` de `t` en `zona`. */
export function diaEn(t: number, zona: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(t);
}

export function crearUso(opciones: OpcionesUso): UsoTripo {
  const { ruta, topeDiario, zonaHoraria, ahora } = opciones;
  const secretos = opciones.secretos.filter((s) => s !== '');
  const porDia = new Map<string, number>();
  const diaDeReserva = new Map<string, string>();
  /** Si el archivo existe y no se puede leer, no se sabe cuánto se gastó: se niega todo. */
  let bloqueado = false;

  const sumar = (dia: string, n: number) => porDia.set(dia, (porDia.get(dia) ?? 0) + n);

  try {
    for (const linea of readFileSync(ruta, 'utf8').split('\n')) {
      if (linea.trim() === '') continue;
      let r: Partial<RegistroTripo>;
      try {
        r = JSON.parse(linea) as Partial<RegistroTripo>;
      } catch {
        continue;
      }
      if (typeof r.dia !== 'string' || typeof r.id !== 'string') continue;
      if (r.evento === 'reserva') {
        sumar(r.dia, 1);
        diaDeReserva.set(r.id, r.dia);
      } else if (r.evento === 'devolucion') {
        sumar(r.dia, -1);
        diaDeReserva.delete(r.id);
      }
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') bloqueado = true;
  }

  const limpiar = (texto: string) => {
    let limpio = texto;
    for (const s of secretos) limpio = limpio.split(s).join(OCULTA);
    return limpio.length > MAX_TEXTO ? limpio.slice(0, MAX_TEXTO) : limpio;
  };

  function escribir(registro: RegistroTripo): void {
    const linea = JSON.stringify(registro, (_k, v: unknown) =>
      typeof v === 'string' ? limpiar(v) : v,
    );
    mkdirSync(dirname(ruta), { recursive: true });
    appendFileSync(ruta, `${linea}\n`);
  }

  const usadosHoy = () => porDia.get(diaEn(ahora(), zonaHoraria)) ?? 0;

  return {
    reservar(id) {
      if (bloqueado || usadosHoy() >= topeDiario) return false;
      const t = ahora();
      const dia = diaEn(t, zonaHoraria);
      escribir({ t, dia, evento: 'reserva', id });
      sumar(dia, 1);
      diaDeReserva.set(id, dia);
      return true;
    },
    devolver(id) {
      const dia = diaDeReserva.get(id);
      if (dia === undefined) return;
      escribir({ t: ahora(), dia, evento: 'devolucion', id });
      sumar(dia, -1);
      diaDeReserva.delete(id);
    },
    restantesHoy() {
      return bloqueado ? 0 : Math.max(0, topeDiario - usadosHoy());
    },
    registrar(registro) {
      try {
        escribir({ t: ahora(), ...registro });
      } catch {
        console.error('tripo: no se pudo escribir el registro de uso');
      }
    },
  };
}
