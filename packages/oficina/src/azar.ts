/** Fuente de azar inyectable: devuelve un número en [0, 1). */
export type Azar = () => number;

/** Azar reproducible (mulberry32): la misma semilla da siempre la misma secuencia. */
export function crearAzar(semilla: number): Azar {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
