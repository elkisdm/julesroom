import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { AnimationMixer, Group, LoopOnce, Mesh, PlaneGeometry } from 'three';
import type { AnimationAction } from 'three';
import { suavizarAnguloExp } from '../animacion/resorte';
import { alturaEn, SIN_SUELO, sueloDe } from '../escenarios/suelo';
import type { EstadoAvatar } from './Acciones';
import { useGrafica } from './contextoGrafica';
import { useEscenario } from './escenarios/contexto';
import { buscarClip } from './modelos/clips';
import type { RolClip } from './modelos/clips';
import { useModelo } from './modelos/useModelo';
import { elegirClipVisitante, PARAMETROS_VISITANTE, rumboObjetivo } from './visitante/logica';
import type { GestoVisitante, VisitanteOficina } from './visitante/logica';
import { geometria } from './recursos';
import { materialBlob } from './texturas';

interface Props extends VisitanteOficina {
  /** El avatar propio, al que mira cuando se acerca. */
  avatar: MutableRefObject<EstadoAvatar>;
  /** Cada cambio de `n` reproduce el gesto una vez y vuelve al reposo con un fundido. */
  gesto?: { tipo: GestoVisitante; n: number } | null;
  /** Hay sombras reales del sol: el visitante las proyecta y no lleva sombra de contacto. */
  sombras: boolean;
}

const ROLES: readonly RolClip[] = ['reposo', 'saludar', 'celebrar'];
const LADO_SOMBRA = 1.1;
const ANCHO_SOMBRA = 0.9;
/** Sobre la cabeza (m) donde cuelga su nombre. */
const SOBRE_CABEZA = 0.2;

const ESTILO_ETIQUETA = {
  background: 'rgba(18,20,24,0.9)',
  color: '#eef0f2',
  font: '600 12px/1 system-ui, sans-serif',
  padding: '6px 10px',
  borderRadius: 8,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
} as const;

/**
 * Personaje GLB parado en un punto de la sala. Gira despacio para mirar al avatar cuando se acerca y, al
 * recibir un gesto, lo reproduce una vez y vuelve al reposo. Mientras carga, o si el modelo falla, no dibuja
 * nada y la sala sigue igual.
 */
export function Visitante({ id, nombre, url, alto, x, z, rumbo, avatar, gesto, sombras }: Props) {
  const modelo = useModelo(url, { alto });
  const escenario = useEscenario();
  const { tecnicas } = useGrafica();
  // Los pies a la altura del piso bajo su punto (una tarima, un entrepiso).
  const y = useMemo(() => {
    const piso = escenario.entradas[0]?.y ?? 0;
    const h = alturaEn(sueloDe(escenario), x, z, piso);
    return h === SIN_SUELO ? piso : h;
  }, [escenario, x, z]);
  const grupo = useRef<Group>(null);
  const reproduccion = useRef<{
    mezclador: AnimationMixer;
    acciones: Partial<Record<RolClip, AnimationAction>>;
    actual: RolClip | null;
  } | null>(null);
  const giro = useRef(rumbo);

  const listo = modelo.estado === 'listo' ? modelo : null;

  // Reposo en bucle; al terminar un gesto vuelve a él.
  useEffect(() => {
    if (!listo) return;
    const mezclador = new AnimationMixer(listo.raiz);
    const acciones: Partial<Record<RolClip, AnimationAction>> = {};
    for (const rol of ROLES) {
      const clip = buscarClip(listo.clips, rol);
      if (clip) acciones[rol] = mezclador.clipAction(clip);
    }
    listo.raiz.traverse((nodo) => {
      if (!(nodo instanceof Mesh)) return;
      nodo.frustumCulled = false;
      nodo.castShadow = sombras;
    });
    const repro = { mezclador, acciones, actual: null as RolClip | null };
    const reposo = elegirClipVisitante(null, new Set(Object.keys(acciones) as RolClip[]));
    const base = reposo && acciones[reposo.rol];
    if (base) {
      base.play();
      repro.actual = reposo.rol;
    }
    const alTerminar = ({ action }: { action: AnimationAction }) => {
      if (!base || action === base) return;
      base.reset().play();
      action.crossFadeTo(base, PARAMETROS_VISITANTE.fundido, false);
      repro.actual = 'reposo';
    };
    mezclador.addEventListener('finished', alTerminar);
    reproduccion.current = repro;
    return () => {
      mezclador.removeEventListener('finished', alTerminar);
      mezclador.stopAllAction();
      mezclador.uncacheRoot(listo.raiz);
      reproduccion.current = null;
    };
  }, [listo, sombras]);

  useEffect(() => {
    const repro = reproduccion.current;
    if (!gesto || !repro) return;
    const eleccion = elegirClipVisitante(
      gesto.tipo,
      new Set(Object.keys(repro.acciones) as RolClip[]),
    );
    const accion = eleccion?.unaVez ? repro.acciones[eleccion.rol] : undefined;
    if (!accion) return;
    const anterior = repro.actual && repro.acciones[repro.actual];
    accion.reset();
    accion.setLoop(LoopOnce, 1);
    accion.clampWhenFinished = true;
    accion.play();
    if (anterior && anterior !== accion)
      anterior.crossFadeTo(accion, PARAMETROS_VISITANTE.fundido, false);
    repro.actual = eleccion!.rol;
    // Solo reacciona a un gesto nuevo (`n`), no a que el modelo termine de cargar.
  }, [gesto?.n]);

  useFrame((_, delta) => {
    const raiz = grupo.current;
    const repro = reproduccion.current;
    if (!raiz || !repro) return;
    raiz.visible = true;
    const dt = Math.min(delta, 0.1);
    const meta = rumboObjetivo({ x, z, rumbo }, avatar.current);
    giro.current = suavizarAnguloExp(giro.current, meta, PARAMETROS_VISITANTE.mediaVidaGiro, dt);
    raiz.rotation.y = giro.current;
    repro.mezclador.update(dt);
  });

  if (!listo) return null;
  const lado = (Math.max(listo.medida.ancho, listo.medida.fondo, ANCHO_SOMBRA) * 1.4) / LADO_SOMBRA;
  return (
    <>
      <group
        ref={grupo}
        position={[x, y, z]}
        dispose={null}
        visible={false}
        name={`visitante-${id}`}
      >
        <primitive object={listo.raiz} />
        <Html
          position={[0, alto + SOBRE_CABEZA, 0]}
          center
          zIndexRange={[20, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div style={ESTILO_ETIQUETA}>{nombre}</div>
        </Html>
      </group>
      {!sombras && tecnicas.blob && (
        <mesh
          position={[x, y + 0.015, z]}
          scale={[lado, 1, lado]}
          geometry={geometria('plano-blob', () =>
            new PlaneGeometry(LADO_SOMBRA, LADO_SOMBRA).rotateX(-Math.PI / 2),
          )}
          material={materialBlob()}
          raycast={() => null}
        />
      )}
    </>
  );
}
