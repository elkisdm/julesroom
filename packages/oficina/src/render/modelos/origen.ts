/**
 * Un GLB nunca se carga desde un origen que no sea el propio servidor: solo se aceptan rutas relativas
 * (una sola barra inicial) o URLs absolutas del mismo origen. Rechaza otros hosts, `data:`, `blob:`,
 * `javascript:`, rutas protocolo-relativas (`//host`) y URLs mal formadas.
 */
export function urlPermitida(url: string, origen: string): boolean {
  let base: URL;
  try {
    base = new URL(origen);
  } catch {
    return false;
  }
  if (base.origin === 'null') return false;
  let destino: URL;
  try {
    destino = new URL(url, base);
  } catch {
    return false;
  }
  // `blob:` hereda el origen de la página, por eso se exige además el mismo esquema.
  return destino.protocol === base.protocol && destino.origin === base.origin;
}
