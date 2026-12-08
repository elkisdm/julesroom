import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { crearUso, diaEn } from './uso';

const CLAVE = 'tsk_prueba-NO-REAL-6b1f0c2e9a';
const ZONA = 'America/Santiago';
/** 23:59 del 16-nov en Santiago (UTC-3 en verano), que en UTC ya es el 17-nov. */
const ANTES_MEDIANOCHE = Date.parse('2026-11-17T02:59:00Z');
const DESPUES_MEDIANOCHE = Date.parse('2026-11-17T03:01:00Z');

const dirs: string[] = [];
function carpeta(): string {
  const d = mkdtempSync(join(tmpdir(), 'uso-tripo-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function montar(ruta: string, reloj: { t: number }, tope = 2) {
  return crearUso({
    ruta,
    topeDiario: tope,
    zonaHoraria: ZONA,
    ahora: () => reloj.t,
    secretos: [CLAVE],
  });
}

describe('diaEn', () => {
  it('cuenta el día en la zona pedida, no en UTC', () => {
    expect(diaEn(ANTES_MEDIANOCHE, ZONA)).toBe('2026-11-16');
    expect(diaEn(DESPUES_MEDIANOCHE, ZONA)).toBe('2026-11-17');
  });
});

describe('crearUso', () => {
  it('reserva hasta el tope y niega la siguiente', () => {
    const uso = montar(join(carpeta(), 'tripo.jsonl'), { t: ANTES_MEDIANOCHE });
    expect(uso.restantesHoy()).toBe(2);
    expect(uso.reservar('a')).toBe(true);
    expect(uso.reservar('b')).toBe(true);
    expect(uso.reservar('c')).toBe(false);
    expect(uso.restantesHoy()).toBe(0);
  });

  it('devolver libera el cupo de esa reserva', () => {
    const uso = montar(join(carpeta(), 'tripo.jsonl'), { t: ANTES_MEDIANOCHE });
    uso.reservar('a');
    uso.reservar('b');
    uso.devolver('b');
    expect(uso.restantesHoy()).toBe(1);
    expect(uso.reservar('c')).toBe(true);
  });

  it('el conteo sobrevive a recrear el módulo leyendo el archivo', () => {
    const ruta = join(carpeta(), 'sub', 'tripo.jsonl');
    const reloj = { t: ANTES_MEDIANOCHE };
    const uno = montar(ruta, reloj);
    uno.reservar('a');
    uno.reservar('b');
    uno.devolver('b');
    const dos = montar(ruta, reloj);
    expect(dos.restantesHoy()).toBe(1);
    expect(dos.reservar('c')).toBe(true);
    expect(montar(ruta, reloj).reservar('d')).toBe(false);
  });

  it('al cambiar el día en Santiago el tope se reinicia', () => {
    const ruta = join(carpeta(), 'tripo.jsonl');
    const reloj = { t: ANTES_MEDIANOCHE };
    const uso = montar(ruta, reloj);
    uso.reservar('a');
    uso.reservar('b');
    expect(uso.reservar('c')).toBe(false);
    reloj.t = DESPUES_MEDIANOCHE;
    expect(uso.restantesHoy()).toBe(2);
    expect(uso.reservar('c')).toBe(true);
    expect(montar(ruta, reloj).restantesHoy()).toBe(1);
  });

  it('si no puede escribir la reserva, lanza y no la cuenta', () => {
    const ruta = join(carpeta(), 'tripo.jsonl');
    writeFileSync(ruta, '');
    const uso = montar(ruta, { t: ANTES_MEDIANOCHE });
    chmodSync(ruta, 0o444);
    expect(() => uso.reservar('a')).toThrow();
    expect(uso.restantesHoy()).toBe(2);
  });

  it('si el archivo existe pero no se puede leer, falla cerrado: sin cupo', () => {
    const ruta = join(carpeta(), 'es-carpeta');
    mkdirSync(ruta);
    const uso = montar(ruta, { t: ANTES_MEDIANOCHE });
    expect(uso.restantesHoy()).toBe(0);
    expect(uso.reservar('a')).toBe(false);
  });

  it('el registro oculta la clave en cualquier texto, aunque venga recortado', () => {
    const ruta = join(carpeta(), 'tripo.jsonl');
    const uso = montar(ruta, { t: ANTES_MEDIANOCHE });
    uso.registrar({
      evento: 'error',
      id: 'a',
      codigo: 'rechazo',
      // La clave cruza el corte de 300 caracteres: ocultar después de recortar dejaría su comienzo.
      detalle: `${'x'.repeat(280)} clave ${CLAVE}`,
    });
    uso.registrar({ evento: 'tarea', id: 'a', etapa: 'imagen', creditos: 5 });
    const texto = readFileSync(ruta, 'utf8');
    expect(texto).not.toContain(CLAVE);
    expect(texto).not.toContain(CLAVE.slice(0, 12));
    expect(texto).toContain('"creditos":5');
  });
});
