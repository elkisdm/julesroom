import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { AnimationMixer, LoopOnce, LoopRepeat, Mesh, Vector3 } from 'three';
import type { AnimationAction, Group } from 'three';
import { buscarClip, fijarEnElLugar, useModelo, useReduceMotion } from '@oficina/motor';
import type { RolClip } from '@oficina/motor';
import type { PersonajeElegido } from '../personajes';
import type { ControlVestidor } from '../pasos/Vestidor3D';
import { PARAMETROS_VESTIDOR as P } from '../pasos/encuadreVestidor';

/** Los gestos que se pueden probar en el vestidor. */
export type GestoVestidor = 'saludar' | 'celebrar';

const ROLES: readonly RolClip[] = ['reposo', 'saludar', 'celebrar'];
const FUNDIDO = 0.25;
/** Dónde está el centro de la cabeza, como fracción de la altura del personaje. */
const CABEZA = 0.88;

interface Reproduccion {
  mezclador: AnimationMixer;
  acciones: Partial<Record<RolClip, AnimationAction>>;
  /** Último gesto pedido que ya se reprodujo. */
  gestoVisto: number;
}

/**
 * El personaje generado en el vestidor: de frente, en reposo, que se gira arrastrando y con un par de gestos
 * para probar (saludar y celebrar, con sus propios clips). Mientras carga, o si falla, no dibuja nada y el
 * vestidor muestra el avatar de bloques: nunca queda una escena vacía.
 */
export function PersonajeVestidor({
  personaje,
  control,
  posicion,
  alEstado,
}: {
  personaje: PersonajeElegido;
  control: MutableRefObject<ControlVestidor>;
  posicion: { x: number; y: number; z: number };
  /** Avisa si el modelo está dibujado, para que el vestidor oculte el avatar de bloques. */
  alEstado: (listo: boolean) => void;
}) {
  const modelo = useModelo(personaje.url, {
    alto: personaje.alto,
    clipsExtra: personaje.clipsExtra,
  });
  const reducido = useReduceMotion();
  const grupo = useRef<Group>(null);
  const reproduccion = useRef<Reproduccion | null>(null);
  const cabeza = useRef(new Vector3());
  const listo = modelo.estado === 'listo' ? modelo : null;

  useEffect(() => {
    if (!listo) return;
    const mezclador = new AnimationMixer(listo.raiz);
    const acciones: Partial<Record<RolClip, AnimationAction>> = {};
    for (const rol of ROLES) {
      const original = buscarClip(listo.clips, rol);
      if (!original) continue;
      // Los clips del caché se comparten: se copian antes de dejarlos «en el lugar».
      const clip = original.clone();
      fijarEnElLugar(clip, listo.raiz);
      acciones[rol] = mezclador.clipAction(clip);
    }
    listo.raiz.traverse((nodo) => {
      // La malla animada se sale de su caja de reposo: sin esto desaparece al borde de la pantalla.
      if (nodo instanceof Mesh) nodo.frustumCulled = false;
    });
    const reposo = acciones.reposo;
    if (reposo) {
      reposo.setLoop(LoopRepeat, Infinity);
      reposo.play();
    }
    // Al terminar un gesto vuelve al reposo con un fundido.
    const alTerminar = ({ action }: { action: AnimationAction }) => {
      if (action === reposo || !reposo) return;
      reposo.reset().play();
      action.crossFadeTo(reposo, FUNDIDO, false);
    };
    mezclador.addEventListener('finished', alTerminar);
    reproduccion.current = {
      mezclador,
      acciones,
      gestoVisto: control.current.gesto?.n ?? 0,
    };
    alEstado(true);
    return () => {
      alEstado(false);
      mezclador.removeEventListener('finished', alTerminar);
      mezclador.stopAllAction();
      mezclador.uncacheRoot(listo.raiz);
      reproduccion.current = null;
    };
  }, [listo, control, alEstado]);

  useFrame((_, dt) => {
    const raiz = grupo.current;
    const repro = reproduccion.current;
    if (!raiz || !repro) return;
    const c = control.current;
    if (!c.arrastrando) c.giro *= reducido ? 0 : Math.exp(-dt * P.retorno);
    raiz.position.set(posicion.x, posicion.y, posicion.z);
    raiz.rotation.y = c.giro;
    const pedido = c.gesto;
    if (pedido && pedido.n !== repro.gestoVisto) {
      repro.gestoVisto = pedido.n;
      const accion = repro.acciones[pedido.rol];
      const reposo = repro.acciones.reposo;
      if (accion && accion !== reposo) {
        accion.reset().setLoop(LoopOnce, 1);
        accion.clampWhenFinished = true;
        accion.play();
        if (reposo) reposo.crossFadeTo(accion, FUNDIDO, false);
      }
    }
    // Con movimiento reducido el reposo queda quieto; los gestos, que se piden a propósito, sí se ven.
    repro.mezclador.update(Math.min(dt, 0.1));
    if (reducido && repro.acciones.reposo && repro.acciones.reposo.isRunning()) {
      repro.acciones.reposo.time = 0;
    }
    // El centro de la cabeza, como el del avatar de bloques: la etiqueta se pone encima.
    cabeza.current.set(posicion.x, posicion.y + personaje.alto * CABEZA, posicion.z);
    c.cabeza = cabeza.current;
  });

  if (!listo) return null;
  return (
    <group ref={grupo} dispose={null} name="personaje-vestidor">
      <primitive object={listo.raiz} />
    </group>
  );
}
