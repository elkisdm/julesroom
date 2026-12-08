import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Lee una clave (por defecto `ANTHROPIC_API_KEY`) de un .env sin versionar con un parser mínimo.
 * Nunca registra ni imprime la clave, ni siquiera en un error: si algo falla, devuelve `undefined`.
 */
export function leerClave(rutaEnv: string, variable = 'ANTHROPIC_API_KEY'): string | undefined {
  let contenido: string;
  try {
    contenido = readFileSync(rutaEnv, 'utf8');
  } catch {
    return undefined;
  }
  let clave: string | undefined;
  for (const cruda of contenido.split(/\r?\n/)) {
    const linea = cruda.trim().replace(/^export\s+/, '');
    if (linea === '' || linea.startsWith('#')) continue;
    const igual = linea.indexOf('=');
    if (igual === -1 || linea.slice(0, igual).trim() !== variable) continue;
    let valor = linea.slice(igual + 1).trim();
    const comilla = valor[0];
    if ((comilla === '"' || comilla === "'") && valor.endsWith(comilla) && valor.length >= 2) {
      valor = valor.slice(1, -1);
    } else {
      valor = valor.replace(/\s+#.*$/, '');
    }
    clave = valor;
  }
  return clave === undefined || clave === '' ? undefined : clave;
}

/**
 * Los `.env` donde se busca una clave, de mayor a menor precedencia: el que fuerza `AGENTES_ENV`, el de
 * `~/.config/oficina-agentes/` (fuera del repo), el de la raíz del repo (ignorado por git) y, si se indica, un
 * respaldo. Quien define la variable primero gana; las rutas ausentes se saltan.
 */
export function rutasEnv(origen: {
  raiz: string;
  home?: string;
  forzada?: string;
  respaldo?: string;
}): string[] {
  return [
    origen.forzada,
    origen.home ? join(origen.home, '.config', 'oficina-agentes', '.env') : undefined,
    join(origen.raiz, '.env'),
    origen.respaldo,
  ].filter((r): r is string => !!r);
}

/** La primera clave definida entre varios `.env`; los ausentes o malformados no rompen nada. */
export function leerClaveEnRutas(
  rutas: readonly string[],
  variable = 'ANTHROPIC_API_KEY',
): string | undefined {
  for (const ruta of rutas) {
    const clave = leerClave(ruta, variable);
    if (clave) return clave;
  }
  return undefined;
}
