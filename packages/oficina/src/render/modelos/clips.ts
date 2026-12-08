/** Para qué sirve un clip de animación dentro de la sala. */
export type RolClip =
  'reposo' | 'caminar' | 'correr' | 'saludar' | 'celebrar' | 'saltar' | 'caer' | 'sentar';

/** El nombre real del clip termina en una de estas palabras (tras quitar prefijo de preset y número final). */
const PATRONES: Readonly<Record<RolClip, RegExp>> = {
  reposo: /(^|[^a-z])idle$/,
  caminar: /(^|[^a-z])walk$/,
  correr: /(^|[^a-z])run$/,
  saludar: /(^|[^a-z])(greet|greeting|wave|hello)$/,
  celebrar: /(^|[^a-z])(celebration|celebrate|victory)$/,
  saltar: /(^|[^a-z])jump$/,
  caer: /(^|[^a-z])fall$/,
  sentar: /(^|[^a-z])sit$/,
};

/** `preset:hexapod:walk` → `walk`; `Greet_02` → `greet`. */
const raizDelNombre = (nombre: string) =>
  (nombre.toLowerCase().split(/[:|/]/).pop() ?? '').replace(/[_\-\s]?\d+$/, '');

/**
 * El clip de un rol, buscado por coincidencia tolerante: cada generador nombra distinto (`idle`,
 * `preset:quadruped:walk`, `greet_01`…). Devuelve el primero que coincide, o `null` si el modelo no lo trae.
 */
export function buscarClip<C extends { name: string }>(
  clips: readonly C[],
  rol: RolClip,
): C | null {
  const patron = PATRONES[rol];
  return clips.find((c) => patron.test(raizDelNombre(c.name))) ?? null;
}

/**
 * Los clips de un modelo más los de un archivo aparte con el mismo esqueleto (`clipsExtra`): si un nombre
 * está en ambos, manda el del modelo. No modifica las listas de origen.
 */
export function combinarClips<C extends { name: string }>(
  base: readonly C[],
  extra: readonly C[],
): C[] {
  const nombres = new Set(base.map((c) => c.name));
  return [...base, ...extra.filter((c) => !nombres.has(c.name))];
}
