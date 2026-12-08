import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { AnimationMixer, Group, LoopOnce, LoopRepeat, Mesh, Vector3 } from 'three';
import type { AnimationAction, Bone } from 'three';
import { planoCorte } from './casa/planoCorte';
import { buscarClip } from './modelos/clips';
import type { RolClip } from './modelos/clips';
import { huesoCadera, medirApoyoSentadoEnCache } from './modelos/apoyoSentado';
import { fijarEnElLugar } from './modelos/enElLugar';
import { medirZancadaEnCache } from './modelos/zancada';
import { useModelo } from './modelos/useModelo';
import {
  alturaDelGrupo,
  caderaDelAsiento,
  elegirAnimacionPersonaje,
  PARAMETROS_PERSONAJE,
  planSentado,
} from './personaje/animacionModelo';
import type { PasosMedidos, PlanAnimacion } from './personaje/animacionModelo';
import type { EstadoPersonaje } from './personaje/estadoPersonaje';

/** Un GLB como cuerpo del avatar propio: su malla y los archivos con los clips extra (mismo esqueleto). */
export interface PersonajeModeloOficina {
  /** GLB del propio servidor (ver `modelos/origen.ts`) con la malla con esqueleto. */
  url: string;
  /** GLB con el mismo esqueleto y solo clips (salto, caída, sentarse…). */
  clipsExtra?: string;
  /** Altura en metros: la del personaje de bloques para que calce con asientos, puertas y cámara. */
  alto: number;
}

interface Props extends PersonajeModeloOficina {
  /** Lo que `Personas` lee del avatar propio en cada cuadro: posición, rumbo, rapidez y postura. */
  estado: MutableRefObject<EstadoPersonaje>;
  /** Se pone en `true` mientras el modelo está listo: `Personas` deja de dibujar el cuerpo de bloques. */
  listo: MutableRefObject<boolean>;
  /** Hay sombras reales del sol: el modelo las proyecta (si no, `Personas` pone la sombra de contacto). */
  sombras: boolean;
}

const ROLES: readonly RolClip[] = ['reposo', 'caminar', 'correr', 'saltar', 'caer', 'sentar'];

interface Reproduccion {
  mezclador: AnimationMixer;
  acciones: Partial<Record<RolClip, AnimationAction>>;
  disponibles: ReadonlySet<RolClip>;
  /** Rapidez natural medida de los clips de caminar y correr de este modelo. */
  pasos: PasosMedidos;
  actual: RolClip | null;
  /** Lo que la cadera queda sobre lo más bajo de su cuerpo al sentarse (medido del modelo); `null`: sin medida. */
  apoyo: number | null;
  cadera: Bone | null;
  /** Altura de la cadera sobre los pies la última vez que estuvo de pie. */
  caderaDePie: number;
  /** La postura de sentarse está sonando (mezclada con peso `bajada` sobre la animación de base). */
  sentando: boolean;
}

const caderaMundo = new Vector3();
const grupoMundo = new Vector3();

/**
 * El avatar propio con un modelo GLB: se dibuja en la posición, altura y rumbo del avatar (el estado que
 * ya calcula la física, sin cambiarlo) y se anima con sus clips según lo que hace (`animacionModelo`).
 * Lo de alrededor —el anillo de «tú», el nombre, la sombra de contacto y el aro de luz— lo sigue dibujando
 * `Personas` con el rig de siempre, que sigue vivo sin sus piezas. Mientras el modelo carga, o si falla, no
 * dibuja nada y `Personas` sigue mostrando el personaje de bloques: nunca queda un avatar invisible.
 */
export function PersonajeModelo({ url, clipsExtra, alto, estado, listo, sombras }: Props) {
  const modelo = useModelo(url, { alto, clipsExtra });
  const grupo = useRef<Group>(null);
  const reproduccion = useRef<Reproduccion | null>(null);
  const modeloListo = modelo.estado === 'listo' ? modelo : null;

  // Los clips se copian y se dejan «en el lugar» una sola vez, con el esqueleto aún en reposo (la posición
  // de reposo de la cadera es la referencia). Los del caché se comparten: no se tocan.
  const clips = useMemo(
    () =>
      modeloListo?.clips.map((original) => {
        const copia = original.clone();
        fijarEnElLugar(copia, modeloListo.raiz);
        return copia;
      }) ?? null,
    [modeloListo],
  );

  useEffect(() => {
    if (!modeloListo || !clips) return;
    // Mide antes de crear el mezclador de este modelo: la medición reproduce los clips en sus huesos.
    // Lo que cada clip recorre a ritmo normal, medido de sus propios pies (una vez por modelo y clip).
    const pasos: PasosMedidos = {};
    for (const rol of ['caminar', 'correr'] as const) {
      const clip = buscarClip(clips, rol);
      if (clip)
        pasos[rol] = medirZancadaEnCache(
          `${url}|${alto}|enelugar|${clip.name}`,
          modeloListo.raiz,
          clip,
          alto,
        ).velocidadNatural;
    }
    // Lo que la cadera queda sobre sus glúteos y muslos en la pose sentada: con ello se apoya sobre el asiento.
    const clipSentar = buscarClip(clips, 'sentar');
    const apoyo = clipSentar
      ? medirApoyoSentadoEnCache(
          `${url}|${alto}|apoyo|${clipSentar.name}`,
          modeloListo.raiz,
          clipSentar,
          PARAMETROS_PERSONAJE.sentar.tope,
        )
      : null;
    const mezclador = new AnimationMixer(modeloListo.raiz);
    const acciones: Partial<Record<RolClip, AnimationAction>> = {};
    for (const rol of ROLES) {
      const clip = buscarClip(clips, rol);
      if (clip) acciones[rol] = mezclador.clipAction(clip);
    }
    modeloListo.raiz.traverse((nodo) => {
      if (!(nodo instanceof Mesh)) return;
      // La malla animada se sale de su caja de reposo: sin esto desaparece al borde de la pantalla.
      nodo.frustumCulled = false;
      nodo.castShadow = sombras;
    });
    reproduccion.current = {
      mezclador,
      acciones,
      disponibles: new Set(Object.keys(acciones) as RolClip[]),
      pasos,
      actual: null,
      apoyo,
      cadera: huesoCadera(modeloListo.raiz),
      caderaDePie: 0,
      sentando: false,
    };
    listo.current = true;
    return () => {
      listo.current = false;
      mezclador.stopAllAction();
      mezclador.uncacheRoot(modeloListo.raiz);
      reproduccion.current = null;
    };
  }, [modeloListo, clips, sombras, listo, url, alto]);

  useFrame((_, delta) => {
    const raiz = grupo.current;
    const repro = reproduccion.current;
    if (!raiz || !repro) return;
    const e = estado.current;
    // Igual que el de bloques: quien está sobre el corte de la casa de muñecas no se dibuja.
    raiz.visible = e.y < planoCorte.constant;
    raiz.position.set(e.x, e.y, e.z);
    raiz.rotation.y = e.rumbo;

    const plan = elegirAnimacionPersonaje(e, repro.disponibles, repro.actual, repro.pasos);
    const accion = plan && repro.acciones[plan.rol];
    if (plan && accion) {
      if (repro.actual !== plan.rol) entrar(repro, plan, accion);
      // Un clip de una vez se queda en su tramo útil (el de caída termina con el personaje en el piso).
      const retenida = plan.tope !== null && accion.time >= plan.tope;
      accion.paused = plan.congelada || retenida;
      accion.timeScale = plan.congelada ? 0 : plan.escalaTiempo;
    }
    mezclarSentado(repro, e.bajada);
    repro.mezclador.update(Math.min(delta, 0.1));
    if (plan && accion && plan.tope !== null && accion.time > plan.tope) accion.time = plan.tope;
    apoyarEnElAsiento(raiz, repro, e);
  });

  if (!modeloListo) return null;
  return (
    <group ref={grupo} dispose={null} visible={false} name="personaje-modelo">
      <primitive object={modeloListo.raiz} />
    </group>
  );
}

/** Cambia de clip con un fundido desde el que sonaba. */
function entrar(repro: Reproduccion, plan: PlanAnimacion, accion: AnimationAction): void {
  const anterior = repro.actual && repro.acciones[repro.actual];
  accion.reset();
  accion.setLoop(plan.enBucle ? LoopRepeat : LoopOnce, plan.enBucle ? Infinity : 1);
  accion.clampWhenFinished = !plan.enBucle;
  accion.time = plan.inicio;
  accion.play();
  if (anterior && anterior !== accion) anterior.crossFadeTo(accion, plan.fundido, false);
  repro.actual = plan.rol;
}

/**
 * La postura de sentarse como una capa: suena mientras el cuerpo está bajando o sentado y su peso es `bajada`
 * (0 de pie … 1 sentado), y la animación de base cede lo mismo. Así las piernas se pliegan al ritmo en que
 * el cuerpo baja y se desliza al asiento (antes se plegaban de golpe y el cuerpo llegaba después).
 */
function mezclarSentado(repro: Reproduccion, bajada: number): void {
  const sentar = repro.acciones.sentar;
  const plan = planSentado(repro.disponibles);
  if (!sentar || !plan) return;
  if (bajada > 0 && !repro.sentando) {
    sentar.reset();
    sentar.setLoop(LoopOnce, 1);
    sentar.clampWhenFinished = true;
    sentar.time = plan.inicio;
    sentar.play();
    repro.sentando = true;
  } else if (bajada <= 0 && repro.sentando) {
    sentar.stop();
    repro.sentando = false;
  }
  for (const rol of ROLES) {
    const accion = repro.acciones[rol];
    if (accion && rol !== 'sentar') accion.weight = 1 - bajada;
  }
  if (!repro.sentando) return;
  sentar.weight = bajada;
  // Se queda en su tramo estable (el clip dura ~7 s).
  sentar.paused = plan.tope !== null && sentar.time >= plan.tope;
  if (plan.tope !== null && sentar.time > plan.tope) sentar.time = plan.tope;
}

/**
 * Con la pose ya puesta, lee a qué altura quedó la cadera y ajusta la del grupo para que, sentado, la cadera
 * quede donde el asiento la pide (`caderaDelAsiento`: lo más bajo del cuerpo sobre su cara) y en el camino
 * vaya en línea recta de la de pie a ella. Mide la cadera de ESTA pose: sirve a cualquier modelo con el mismo
 * esqueleto, sea cual sea su alto o complexión. De pie no toca nada.
 */
function apoyarEnElAsiento(
  grupo: Group,
  repro: Reproduccion,
  e: { y: number; bajada: number; pelvisAsiento: number },
): void {
  if (!repro.cadera) return;
  grupo.updateMatrixWorld(true);
  const caderaLocal =
    repro.cadera.getWorldPosition(caderaMundo).y - grupo.getWorldPosition(grupoMundo).y;
  if (e.bajada <= 0) {
    repro.caderaDePie = caderaLocal;
    return;
  }
  if (repro.apoyo === null || e.pelvisAsiento <= 0) return;
  grupo.position.y = alturaDelGrupo({
    yBase: e.y,
    bajada: e.bajada,
    caderaLocal,
    caderaDePie: repro.caderaDePie,
    caderaAsiento: caderaDelAsiento(e.pelvisAsiento, repro.apoyo),
  });
}
