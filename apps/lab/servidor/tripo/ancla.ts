import { existsSync } from 'node:fs';

/**
 * La imagen ancla de estilo que se usa: la de la persona (`propia`, en la carpeta ignorada por git) si existe;
 * si no, la genérica versionada (`base`); si ninguna existe, `undefined` y el boceto usa solo el prompt.
 */
export function elegirAncla(propia: string, base?: string): string | undefined {
  if (existsSync(propia)) return propia;
  return base !== undefined && existsSync(base) ? base : undefined;
}
