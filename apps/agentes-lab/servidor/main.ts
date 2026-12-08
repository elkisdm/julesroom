import { serve } from '@hono/node-server';
import { crearProveedorClaude } from '@oficina/agentes/claude';
import { EQUIPO_EJEMPLO, ErrorProveedor, type Proveedor } from '@oficina/agentes';
import { fileURLToPath } from 'node:url';
import { crearApp } from './app';
import { CONFIG_INICIAL } from './config';
import { leerClaveEnRutas, rutasEnv } from './env';
import { crearRegistroUsoArchivo } from './registroUso';

/**
 * La clave se busca en `~/.config/oficina-agentes/.env`, luego en el `.env` de la raíz del repo (ignorado por git)
 * y por último en `apps/agentes-lab/.env` (sin versionar). `AGENTES_ENV` fuerza otra ruta y gana a todas.
 */
const rutas = rutasEnv({
  forzada: process.env.AGENTES_ENV,
  home: process.env.HOME,
  raiz: fileURLToPath(new URL('../../..', import.meta.url)),
  respaldo: fileURLToPath(new URL('../.env', import.meta.url)),
});
const rutaUso = fileURLToPath(new URL('../.uso/uso.jsonl', import.meta.url));

const clave = leerClaveEnRutas(rutas);
/** Sin clave la sala sigue: el agente lo dice en su voz (`sin-clave`). */
const sinClave: Proveedor = {
  async *transmitir() {
    throw new ErrorProveedor('sin-clave');
  },
};
const proveedor = clave ? crearProveedorClaude({ clave }) : sinClave;

const app = crearApp({
  proveedor,
  clave: clave !== undefined,
  registroUso: crearRegistroUsoArchivo(rutaUso),
});

const servidor = serve(
  { fetch: app.fetch, port: CONFIG_INICIAL.puerto, hostname: '127.0.0.1' },
  () => {
    console.log(
      `agentes-lab servidor: puerto ${CONFIG_INICIAL.puerto}, modelo ${EQUIPO_EJEMPLO[0]?.modelo}, clave ${clave ? 'sí' : 'no'}`,
    );
  },
);

function cerrar(): void {
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
