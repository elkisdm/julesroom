import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const IGNORADOS = new Set(['node_modules', 'dist', '.git', 'coverage', '.turbo', 'knowledge']);

function* archivos(dir: string, extensiones: RegExp): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORADOS.has(e.name)) continue;
    const ruta = join(dir, e.name);
    if (e.isDirectory()) yield* archivos(ruta, extensiones);
    else if (extensiones.test(e.name)) yield ruta;
  }
}

describe('las claves solo viven en el servidor', () => {
  it('el código del navegador no nombra las variables de clave ni el lector de .env', () => {
    const lab = join(RAIZ, 'apps', 'lab');
    const fuentes = [
      ...archivos(join(lab, 'src'), /\.(tsx?|css|html)$/),
      ...archivos(lab, /\.html$/),
    ].filter((f) => !/\.test\./.test(f));
    expect(fuentes.length).toBeGreaterThan(50);
    for (const f of fuentes) {
      const texto = readFileSync(f, 'utf8');
      expect(texto, relative(RAIZ, f)).not.toMatch(/TRIPO_API_KEY|ANTHROPIC_API_KEY|leerClave/);
    }
  });

  it('Vite no expone variables sin prefijo VITE_ ni define claves', () => {
    const config = readFileSync(join(RAIZ, 'apps', 'lab', 'vite.config.ts'), 'utf8');
    expect(config).not.toMatch(/envPrefix|TRIPO|ANTHROPIC|define\s*:/);
  });

  it('todos los lectores de .env pasan por la misma función de env.ts', () => {
    const lectores = [
      ...archivos(join(RAIZ, 'apps'), /\.ts$/),
      ...archivos(join(RAIZ, 'packages'), /\.ts$/),
    ]
      .filter((f) => !/\.test\.ts$/.test(f))
      .filter((f) => {
        const texto = readFileSync(f, 'utf8');
        return /readFileSync/.test(texto) && /\.env['`"]/.test(texto);
      })
      .map((f) => relative(RAIZ, f));
    expect(lectores).toEqual(['apps/agentes-lab/servidor/env.ts']);
    for (const main of ['apps/agentes-lab/servidor/main.ts', 'apps/lab/servidor/main.ts']) {
      const texto = readFileSync(join(RAIZ, main), 'utf8');
      expect(texto, main).toContain('leerClaveEnRutas');
      expect(texto, main).not.toMatch(/readFileSync|leerClave\(/);
    }
  });
});
