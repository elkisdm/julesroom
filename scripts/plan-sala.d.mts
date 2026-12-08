export declare const PUERTOS_BASE: number[];
export declare const PUERTOS_VOZ: number[];
export declare const URL_SALA: string;
export declare function hayEnPath(
  nombre: string,
  pathVar: string | undefined,
  plataforma?: string,
  ejecutable?: (ruta: string) => boolean,
): boolean;
export declare function planSala(entrada: {
  hayLivekit: boolean;
  env: Record<string, string | undefined>;
}): {
  conVoz: boolean;
  puertos: number[];
  procesos: { cmd: string; args: string[] }[];
  envWeb: Record<string, string>;
  aviso: string | null;
  url: string;
};
