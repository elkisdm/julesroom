import { describe, expect, it } from 'vitest';
import {
  hayEnPath,
  planSala,
  PUERTOS_BASE,
  PUERTOS_VOZ,
  URL_SALA,
} from '../../../scripts/plan-sala.mjs';

describe('planSala', () => {
  it('con livekit-server: voz, sala en vivo y los siete puertos, como siempre', () => {
    const p = planSala({ hayLivekit: true, env: {} });
    expect(p.conVoz).toBe(true);
    expect(p.aviso).toBeNull();
    expect(p.puertos).toEqual([...PUERTOS_BASE, ...PUERTOS_VOZ]);
    expect(p.procesos.map((x) => x.cmd)).toEqual(['livekit-server', 'pnpm', 'pnpm']);
    expect(p.envWeb).toEqual({ VITE_SALA_EN_VIVO: '1' });
  });

  it('sin livekit-server: individual, avisa en una línea y no reserva 7880–7882', () => {
    const p = planSala({ hayLivekit: false, env: {} });
    expect(p.conVoz).toBe(false);
    expect(p.aviso).toBe(
      'livekit-server no está instalado: la sala arranca individual, sin voz ni invitados',
    );
    expect(p.aviso).not.toContain('\n');
    expect(p.puertos).toEqual(PUERTOS_BASE);
    expect(p.puertos).not.toContain(7880);
    expect(p.procesos.map((x) => x.cmd)).toEqual(['pnpm', 'pnpm']);
    expect(p.procesos.some((x) => x.args.includes('servidor/main.ts'))).toBe(true);
    expect(p.envWeb).not.toHaveProperty('VITE_SALA_EN_VIVO');
    expect(p.envWeb).toEqual({ VITE_SERVIDOR_LOCAL: '1' });
  });

  it('SALA_SIN_LIVEKIT=1 fuerza el modo individual aunque livekit-server exista', () => {
    const p = planSala({ hayLivekit: true, env: { SALA_SIN_LIVEKIT: '1' } });
    expect(p.conVoz).toBe(false);
    expect(p.aviso).toContain('SALA_SIN_LIVEKIT=1');
    expect(p.puertos).toEqual(PUERTOS_BASE);
    expect(p.envWeb).not.toHaveProperty('VITE_SALA_EN_VIVO');
  });

  it('otro valor de SALA_SIN_LIVEKIT no fuerza nada', () => {
    expect(planSala({ hayLivekit: true, env: { SALA_SIN_LIVEKIT: '0' } }).conVoz).toBe(true);
  });

  it('imprime la URL con la mascota', () => {
    expect(planSala({ hayLivekit: false, env: {} }).url).toBe(URL_SALA);
    expect(URL_SALA).toBe('http://localhost:5352/crear.html?mascota=husky');
  });
});

describe('hayEnPath', () => {
  const existen = new Set(['/usr/bin/livekit-server']);
  const esta = (ruta: string) => existen.has(ruta);
  it('lo encuentra en cualquier carpeta del PATH', () => {
    expect(hayEnPath('livekit-server', '/bin:/usr/bin', 'linux', esta)).toBe(true);
  });
  it('no lo encuentra si no está, o si el PATH está vacío o ausente', () => {
    expect(hayEnPath('livekit-server', '/bin:/opt', 'linux', esta)).toBe(false);
    expect(hayEnPath('livekit-server', '', 'linux', esta)).toBe(false);
    expect(hayEnPath('livekit-server', undefined, 'linux', esta)).toBe(false);
  });
});
