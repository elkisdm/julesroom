import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leerClave, leerClaveEnRutas, rutasEnv } from './env';

const dirs: string[] = [];
function env(contenido: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'env-'));
  dirs.push(dir);
  const ruta = join(dir, '.env');
  writeFileSync(ruta, contenido);
  return ruta;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('leerClave', () => {
  it('lee la clave simple', () => {
    expect(leerClave(env('ANTHROPIC_API_KEY=falsa-123\n'))).toBe('falsa-123');
  });
  it('ignora comentarios, otras variables, export y comillas', () => {
    expect(leerClave(env('# nota\nOTRA=x\nexport ANTHROPIC_API_KEY="falsa-456"\n'))).toBe(
      'falsa-456',
    );
  });
  it('quita comentario al final de la línea sin comillas', () => {
    expect(leerClave(env('ANTHROPIC_API_KEY=falsa-789 # mi clave\n'))).toBe('falsa-789');
  });
  it('lee otra variable si se la nombra, sin confundirla con la de Anthropic', () => {
    const ruta = env('ANTHROPIC_API_KEY=falsa-a\nTRIPO_API_KEY=falsa-t\n');
    expect(leerClave(ruta, 'TRIPO_API_KEY')).toBe('falsa-t');
    expect(leerClave(ruta)).toBe('falsa-a');
    expect(leerClave(env('ANTHROPIC_API_KEY=falsa-a\n'), 'TRIPO_API_KEY')).toBeUndefined();
  });
  it('devuelve undefined si falta, está vacía o el archivo no existe', () => {
    expect(leerClave(env('OTRA=1\n'))).toBeUndefined();
    expect(leerClave(env('ANTHROPIC_API_KEY=\n'))).toBeUndefined();
    expect(leerClave('/ruta/que/no/existe/.env')).toBeUndefined();
  });
});

describe('rutasEnv y leerClaveEnRutas', () => {
  it('ordena forzada, ~/.config, raíz y respaldo, y salta las que no se indican', () => {
    expect(
      rutasEnv({ raiz: '/r', home: '/h', forzada: '/f/.env', respaldo: '/r/apps/x/.env' }),
    ).toEqual(['/f/.env', '/h/.config/oficina-agentes/.env', '/r/.env', '/r/apps/x/.env']);
    expect(rutasEnv({ raiz: '/r' })).toEqual(['/r/.env']);
  });

  it('el archivo de ~/.config gana si define la variable; si no, la raíz', () => {
    const config = env('TRIPO_API_KEY=de-config\n');
    const raiz = env('TRIPO_API_KEY=de-raiz\nANTHROPIC_API_KEY=a-raiz\n');
    expect(leerClaveEnRutas([config, raiz], 'TRIPO_API_KEY')).toBe('de-config');
    expect(leerClaveEnRutas([config, raiz])).toBe('a-raiz');
  });

  it('un .env ausente, vacío, malformado o que es una carpeta no rompe: sigue con el siguiente', () => {
    const buenos = env('ANTHROPIC_API_KEY=falsa-ok\n');
    const dir = mkdtempSync(join(tmpdir(), 'env-dir-'));
    dirs.push(dir);
    const basura = env('\u0000\u0001===\n=sin-nombre\n#\nANTHROPIC_API_KEY\n');
    const rutas = ['/no/existe/.env', env(''), basura, dir, buenos];
    expect(leerClaveEnRutas(rutas)).toBe('falsa-ok');
    expect(leerClaveEnRutas(rutas.slice(0, 4))).toBeUndefined();
    expect(leerClaveEnRutas([])).toBeUndefined();
  });

  it('nunca imprime la clave, ni al leerla ni al fallar', () => {
    const consola = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const ruta = env('ANTHROPIC_API_KEY=falsa-secreta-123\n');
    expect(leerClaveEnRutas(['/no/existe/.env', ruta])).toBe('falsa-secreta-123');
    leerClaveEnRutas([env('\u0000basura')]);
    for (const c of consola) {
      expect(JSON.stringify(c.mock.calls)).not.toContain('falsa-secreta-123');
      c.mockRestore();
    }
  });
});
