/** Servicios de la sala integrada: solo loopback y sin persistir claves ni prompts. */
import { serve } from '@hono/node-server';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearApp as crearAgentes } from '../../agentes-lab/servidor/app';
import { leerClaveEnRutas, rutasEnv } from '../../agentes-lab/servidor/env';
import { crearApp as crearTokens } from '../../sala/server/app';
import { CREDENCIALES_DEV } from '../../sala/server/config';
import { crearSimulador } from '@oficina/agentes';
import { crearProveedorClaude } from '@oficina/agentes/claude';
import { PLANTILLAS, salaNueva, atuendoInicial } from '../src/creacion/plantillas';
import { equipoDeSala } from '../src/creacion/envivo/equipo';
import { LIMITES_VIVO } from '../src/creacion/envivo/protocolo';
import { crearApp as crearTripo } from './tripo/app';
import { crearClienteTripo } from './tripo/cliente';
import { CONFIG_TRIPO } from './tripo/config';
import { elegirAncla } from './tripo/ancla';
import { crearClienteSimulado } from './tripo/simulado';

const simulada = process.env.SALA_SIMULADA === '1';
/** Las claves salen de `~/.config/oficina-agentes/.env` o, si no están ahí, del `.env` de la raíz del repo. */
const rutas = rutasEnv({
  home: process.env.HOME,
  raiz: fileURLToPath(new URL('../../..', import.meta.url)),
});
const clave = simulada ? undefined : leerClaveEnRutas(rutas);
const claveTripo = simulada ? undefined : leerClaveEnRutas(rutas, 'TRIPO_API_KEY');
const equipo = PLANTILLAS.flatMap((p) =>
  equipoDeSala(
    salaNueva(p.id, { nombre: '', equipo: '', tuNombre: '', atuendo: atuendoInicial(3) }),
  ),
);
const agentes = crearAgentes({
  proveedor: clave ? crearProveedorClaude({ clave }) : crearSimulador({ retardoMs: 65 }),
  equipo,
  clave: !!clave,
  config: {
    puerto: 8798,
    maxMensajesPorMinutoPersona: LIMITES_VIVO.mensajesMinuto,
    maxMensajesPorMinutoConversacion: LIMITES_VIVO.mensajesMinuto,
    origenesPermitidos: ['http://localhost:5352', 'http://127.0.0.1:5352'],
  },
});
/** Modelos y uso de Tripo quedan en carpetas ignoradas por git; la clave solo vive en este proceso. */
const carpetaModelos = fileURLToPath(new URL('../.modelos-tripo', import.meta.url));
/** Ancla de estilo genérica que viaja con el código; la de la persona, en `carpetaModelos`, gana. */
const rutaAnclaBase = fileURLToPath(new URL('./tripo/ancla-estilo.png', import.meta.url));
const rutaAncla = join(carpetaModelos, CONFIG_TRIPO.nombreAncla);
const tripo = crearTripo({
  cliente: simulada
    ? crearClienteSimulado({ boceto: elegirAncla(rutaAncla, rutaAnclaBase) })
    : claveTripo
      ? crearClienteTripo({ clave: claveTripo, fetch, config: CONFIG_TRIPO })
      : undefined,
  simulado: simulada,
  secretos: claveTripo ? [claveTripo] : [],
  carpetaModelos,
  rutaAncla,
  rutaAnclaBase,
  rutaUso: fileURLToPath(new URL('../.uso/tripo.jsonl', import.meta.url)),
  config: simulada ? { intervaloSondeoMs: 400 } : {},
});
const servidores = [
  serve({
    fetch: crearTokens(CREDENCIALES_DEV, LIMITES_VIVO.personas).fetch,
    port: 8797,
    hostname: '127.0.0.1',
  }),
  serve({ fetch: agentes.fetch, port: 8798, hostname: '127.0.0.1' }),
  serve({ fetch: tripo.fetch, port: CONFIG_TRIPO.puerto, hostname: '127.0.0.1' }),
];
const modoTripo = simulada ? 'simulado' : claveTripo ? 'Tripo' : 'sin clave';
console.log(
  `Sala local: tokens 8797, agentes 8798 (${clave ? 'Claude' : 'simulado'}), objetos ${CONFIG_TRIPO.puerto} (${modoTripo})`,
);
for (const senal of ['SIGINT', 'SIGTERM'] as const)
  process.on(senal, () => {
    servidores.forEach((s) => s.close());
  });
