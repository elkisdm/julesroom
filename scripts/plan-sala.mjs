import { accessSync, constants } from 'node:fs';
import { delimiter, join } from 'node:path';

/** Puertos de la web y del servidor local; con voz se suman los de LiveKit. */
export const PUERTOS_BASE = [5352, 8797, 8798, 8799];
export const PUERTOS_VOZ = [7880, 7881, 7882];
/** La URL que se imprime al final: conserva la mascota durante todo el onboarding hasta la sala. */
export const URL_SALA = 'http://localhost:5352/crear.html?mascota=husky';

const AVISO_SIN_LIVEKIT =
  'livekit-server no está instalado: la sala arranca individual, sin voz ni invitados';
const AVISO_FORZADO = 'SALA_SIN_LIVEKIT=1: la sala arranca individual, sin voz ni invitados';

const esEjecutable = (ruta) => {
  try {
    accessSync(ruta, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

/** Si `nombre` es un ejecutable en alguna carpeta de `pathVar` (con `.exe` en Windows). */
export function hayEnPath(
  nombre,
  pathVar,
  plataforma = process.platform,
  ejecutable = esEjecutable,
) {
  const nombres = plataforma === 'win32' ? [`${nombre}.exe`, `${nombre}.cmd`, nombre] : [nombre];
  return (pathVar ?? '')
    .split(delimiter)
    .filter(Boolean)
    .some((carpeta) => nombres.some((n) => ejecutable(join(carpeta, n))));
}

/**
 * Decide qué levanta `pnpm dev:sala`. Con `livekit-server` en el PATH (y sin `SALA_SIN_LIVEKIT=1`) todo
 * sigue como siempre: voz, invitados y sala en vivo. Sin él, o forzado, arranca individual: solo el servidor
 * local y la web, sin los puertos 7880–7882 y sin `VITE_SALA_EN_VIVO`; `VITE_SERVIDOR_LOCAL=1` hace que la
 * conversación con agentes use el servidor local en vez del simulador del navegador.
 */
export function planSala({ hayLivekit, env }) {
  const forzado = env.SALA_SIN_LIVEKIT === '1';
  const conVoz = hayLivekit && !forzado;
  const procesos = [
    ...(conVoz
      ? [
          {
            cmd: 'livekit-server',
            args: [
              '--dev',
              '--bind',
              '127.0.0.1',
              '--node-ip',
              '127.0.0.1',
              '--rtc.enable_loopback_candidate',
            ],
          },
        ]
      : []),
    { cmd: 'pnpm', args: ['--filter', '@oficina/lab', 'exec', 'tsx', 'servidor/main.ts'] },
    { cmd: 'pnpm', args: ['--filter', '@oficina/lab', 'dev', '--port', '5352'] },
  ];
  return {
    conVoz,
    puertos: conVoz ? [...PUERTOS_BASE, ...PUERTOS_VOZ] : PUERTOS_BASE,
    procesos,
    // VITE_SALA_EN_VIVO enciende la sala compartida en la web (sin él, la sala es individual).
    envWeb: conVoz ? { VITE_SALA_EN_VIVO: '1' } : { VITE_SERVIDOR_LOCAL: '1' },
    aviso: conVoz ? null : forzado ? AVISO_FORZADO : AVISO_SIN_LIVEKIT,
    url: URL_SALA,
  };
}
