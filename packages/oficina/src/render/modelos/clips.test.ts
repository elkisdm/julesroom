import { describe, expect, it } from 'vitest';
import { buscarClip, combinarClips } from './clips';

const clips = (...nombres: string[]) => nombres.map((name) => ({ name }));

describe('buscarClip', () => {
  it('encuentra los clips por nombre exacto', () => {
    const lista = clips('idle', 'walk', 'run', 'greet_01', 'victory_celebration');
    expect(buscarClip(lista, 'reposo')?.name).toBe('idle');
    expect(buscarClip(lista, 'caminar')?.name).toBe('walk');
    expect(buscarClip(lista, 'correr')?.name).toBe('run');
    expect(buscarClip(lista, 'saludar')?.name).toBe('greet_01');
    expect(buscarClip(lista, 'celebrar')?.name).toBe('victory_celebration');
  });

  it('tolera los prefijos de preset, las mayúsculas y los sufijos numéricos', () => {
    expect(buscarClip(clips('preset:hexapod:walk'), 'caminar')?.name).toBe('preset:hexapod:walk');
    expect(buscarClip(clips('preset:quadruped:walk'), 'caminar')?.name).toBe(
      'preset:quadruped:walk',
    );
    expect(buscarClip(clips('Armature|Idle'), 'reposo')?.name).toBe('Armature|Idle');
    expect(buscarClip(clips('Greet_02'), 'saludar')?.name).toBe('Greet_02');
  });

  it('devuelve null si no hay clip para ese rol', () => {
    expect(buscarClip(clips('preset:hexapod:walk'), 'reposo')).toBeNull();
    expect(buscarClip(clips('preset:hexapod:walk'), 'correr')).toBeNull();
    expect(buscarClip([], 'caminar')).toBeNull();
  });

  it('no confunde un nombre que solo contiene la palabra en medio', () => {
    expect(buscarClip(clips('walk_to_idle_blend'), 'caminar')).toBeNull();
    expect(buscarClip(clips('running_start'), 'correr')).toBeNull();
  });
});

describe('buscarClip: clips de aire y asiento', () => {
  it('encuentra salto, caída y sentarse, con o sin prefijo de preset', () => {
    const lista = clips('jump', 'fall', 'sit', 'dance_01', 'wave_goodbye_01');
    expect(buscarClip(lista, 'saltar')?.name).toBe('jump');
    expect(buscarClip(lista, 'caer')?.name).toBe('fall');
    expect(buscarClip(lista, 'sentar')?.name).toBe('sit');
    expect(buscarClip(clips('preset:biped:jump'), 'saltar')?.name).toBe('preset:biped:jump');
    expect(buscarClip(clips('preset:biped:sit_01'), 'sentar')?.name).toBe('preset:biped:sit_01');
  });

  it('no toma un baile por un clip de aire ni "sit_up" por sentarse', () => {
    expect(buscarClip(clips('dance_01', 'wave_goodbye_01'), 'saltar')).toBeNull();
    expect(buscarClip(clips('sit_up_fast', 'jumping_jacks'), 'sentar')).toBeNull();
    expect(buscarClip(clips('sit_up_fast', 'jumping_jacks'), 'saltar')).toBeNull();
  });
});

describe('combinarClips', () => {
  it('suma los clips extra a los del modelo sin tocar las listas de origen', () => {
    const base = clips('idle', 'walk');
    const extra = clips('jump', 'sit');
    const todos = combinarClips(base, extra);
    expect(todos.map((c) => c.name)).toEqual(['idle', 'walk', 'jump', 'sit']);
    expect(base).toHaveLength(2);
  });

  it('si un nombre se repite manda el del modelo', () => {
    const base = [{ name: 'idle', origen: 'modelo' }];
    const extra = [
      { name: 'idle', origen: 'extra' },
      { name: 'jump', origen: 'extra' },
    ];
    const todos = combinarClips(base, extra);
    expect(todos.find((c) => c.name === 'idle')?.origen).toBe('modelo');
    expect(todos.map((c) => c.name)).toEqual(['idle', 'jump']);
  });

  it('sin extras devuelve lo del modelo', () => {
    expect(combinarClips(clips('idle'), [])).toEqual(clips('idle'));
  });
});
