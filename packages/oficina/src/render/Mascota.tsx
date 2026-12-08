import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AnimationMixer,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import type { AnimationAction } from 'three';
import { crearMapaDeSuelo } from '../animacion/colision';
import { crearNavegacion } from '../animacion/navegacion';
import { semillaDe } from '../animacion/vida';
import { crearAzar } from '../azar';
import { sueloDe } from '../escenarios/suelo';
import type { NivelCalidad } from '../rendimiento/calidad';
import type { EstadoAvatar } from './Acciones';
import { useGrafica } from './contextoGrafica';
import { useEscenario } from './escenarios/contexto';
import { buscarClip } from './modelos/clips';
import type { RolClip } from './modelos/clips';
import { useModelo } from './modelos/useModelo';
import {
  elegirAnimacion,
  PARAMETROS_ANIMACION,
  respiracion,
  velocidadesMaximas,
} from './mascota/animacion';
import type { MedidasMascota } from './mascota/animacion';
import { avanzarMascota, crearMascota, fijarTopes, PARAMETROS_MASCOTA } from './mascota/seguir';
import { PARAMETROS_ACARICIA, SIN_ALCANCE } from './mascota/acariciar';
import type { ControlMascota } from './mascota/acariciar';
import { avanzarConducta, crearConducta, mundoDeMapa } from './mascota/conducta';
import type { EntradaConducta } from './mascota/conducta';
import {
  corazon,
  crearCorazones,
  hayCorazones,
  PARAMETROS_CORAZONES,
  soltarCorazones,
} from './mascota/corazones';
import type { PuntoCorazon } from './mascota/corazones';
import { buscarHuesos, posarHuesos, reponerHuesos } from './mascota/huesos';
import type { HuesosMascota } from './mascota/huesos';
import { PERFIL_BASE } from './mascota/perfil';
import type { PerfilMascota } from './mascota/perfil';
import { avanzarPose, crearEstadoPose, crearPose } from './mascota/pose';
import {
  avanzarMarcha,
  crearMarcha,
  necesitaMarchaProcedural,
  posarMarcha,
} from './modelos/marcha';
import type { EstadoMarcha, Marcha } from './modelos/marcha';
import { medirZancadaEnCache } from './modelos/zancada';
import { geometria, material } from './recursos';
import { materialBlob } from './texturas';

interface Props {
  /** GLB del propio servidor (ver `modelos/origen.ts`). */
  url: string;
  /** Altura en metros. */
  alto: number;
  /** El avatar propio al que sigue. */
  acompanado: MutableRefObject<EstadoAvatar>;
  /** Hay sombras reales del sol: la mascota las proyecta y no lleva sombra de contacto. */
  sombras: boolean;
  /** Su personalidad (`PERFIL_BASE` si falta). Pasa un objeto estable: cada cambio de identidad reinicia su conducta. */
  perfil?: PerfilMascota;
  /** La acción «acariciar» (la mascota la mueve con ella) y el contador de caricias de la tecla E. */
  control: ControlMascota;
  /** `prefers-reduced-motion`: sin corazones, saltos ni giros. */
  reducirMovimiento: boolean;
  /** Nivel de calidad: a `baja` suelta menos corazones. */
  nivel: NivelCalidad;
}

const ROLES: readonly RolClip[] = ['reposo', 'caminar', 'correr'];

/** `pose`: el clip de caminar detenido en su instante con las patas apoyadas (modelos sin clip de reposo). */
type ClaveAccion = RolClip | 'pose';
/** Lado (m) de la sombra de contacto de las personas, que mide 1,1 m para ~0,5 m de ancho. */
const LADO_SOMBRA = 1.1;
/** Cuánto más ancha que el cuerpo es la sombra de contacto. */
const HOLGURA_SOMBRA = 1.5;
/** Dónde está su centro de giro (fracción de su alto): rodar y cabecear pivotan ahí y no en los pies. */
const CENTRO = 0.4;
/** A qué altura (fracción de su alto) nacen los corazones, sobre su cabeza. */
const ALTURA_CORAZONES = 1.1;
/** Sin hueso de cabeza o de cola, qué parte del movimiento de ese hueso pasa al cuerpo entero. */
const SIN_CABEZA = { yaw: 0.6, cabeceo: 0.5 };
const SIN_COLA = { guinada: 0.45, alabeo: 0.12 };

const escalaCero = new Vector3(0, 0, 0);
const SIN_RESPIRAR = { y: 1, xz: 1 };
const respirando = { y: 1, xz: 1 };
const posicionCorazon = new Vector3();
const escalaCorazon = new Vector3();
const derecha = new Vector3();
const arriba = new Vector3();
const matrizCorazon = new Matrix4();
const orientacionCorazon = new Quaternion();
const puntoCorazon: PuntoCorazon = { x: 0, y: 0, escala: 0 };

/** Un corazón de lado a lado de 1 m de alto, con la punta hacia abajo (curva paramétrica clásica). */
function geometriaCorazon(): ShapeGeometry {
  return geometria('mascota-corazon', () => {
    const forma = new Shape();
    const puntos = 24;
    for (let i = 0; i < puntos; i++) {
      const t = (i / puntos) * 2 * Math.PI;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      if (i === 0) forma.moveTo(x / 29, (y + 2.5) / 29);
      else forma.lineTo(x / 29, (y + 2.5) / 29);
    }
    return new ShapeGeometry(forma);
  });
}

const materialCorazon = () =>
  material(
    'mascota-corazon',
    () => new MeshBasicMaterial({ color: '#ff4d85', side: DoubleSide, toneMapped: false }),
  );

/**
 * Mascota que sigue al avatar propio: hermana de `Asistente`, con su mismo navegador, sin atravesar sólidos.
 * Es una malla con esqueleto y su propio mezclador (1 llamada de dibujo). Mientras el modelo carga, o si
 * falla, no dibuja nada y la sala sigue igual.
 */
export function Mascota({
  url,
  alto,
  acompanado,
  sombras,
  perfil = PERFIL_BASE,
  control,
  reducirMovimiento,
  nivel,
}: Props) {
  const modelo = useModelo(url, { alto });
  const { tecnicas } = useGrafica();
  const escenario = useEscenario();
  const seguimiento = useMemo(() => {
    const mapa = crearMapaDeSuelo(sueloDe(escenario));
    const nav = crearNavegacion(mapa, PARAMETROS_MASCOTA.celda, PARAMETROS_MASCOTA.radioRuta);
    return crearMascota(nav, escenario.entradas[0] ?? { x: 0, y: 0, z: 0 });
  }, [escenario]);
  // Qué hace (conducta pura) y cómo se ve su cuerpo (pose pura); lo único de este componente es aplicarlo.
  const conducta = useMemo(() => crearConducta(perfil, crearAzar(semillaDe(url))), [perfil, url]);
  const mundo = useMemo(() => mundoDeMapa(seguimiento.nav.mapa), [seguimiento]);
  const estadoPose = useMemo(crearEstadoPose, []);
  const pose = useMemo(crearPose, []);
  const corazones = useMemo(crearCorazones, []);
  const corazonesVistos = useRef(0);
  const entrada = useRef<EntradaConducta | null>(null);
  const grupo = useRef<Group>(null);
  const cuerpo = useRef<Group>(null);
  const pivote = useRef<Group>(null);
  const instancias = useRef<InstancedMesh>(null);
  const sombra = useRef<Mesh>(null);
  useEffect(
    () => () => {
      control.accion.radio = SIN_ALCANCE;
    },
    [control],
  );
  const reproduccion = useRef<{
    mezclador: AnimationMixer;
    acciones: Partial<Record<ClaveAccion, AnimationAction>>;
    disponibles: ReadonlySet<RolClip>;
    medidas: MedidasMascota;
    /** Marcha por código (modelos cuyo clip no mueve todas las patas); sin clips de caminar. */
    marcha: Marcha | null;
    estadoMarcha: EstadoMarcha;
    /** Cabeza, cola y brazos del esqueleto (listas vacías si el modelo no los tiene). */
    huesos: HuesosMascota;
    actual: ClaveAccion | null;
  } | null>(null);

  const listo = modelo.estado === 'listo' ? modelo : null;
  useEffect(() => {
    if (!listo) return;
    // Patas del modelo en reposo (antes de animar nada) y lo que cada clip recorre a ritmo normal, medido de
    // sus propios pies (una vez por modelo).
    const huesos = buscarHuesos(listo.raiz, alto);
    const patas = crearMarcha(listo.raiz, alto);
    const medidas: MedidasMascota = {};
    for (const rol of ['caminar', 'correr'] as const) {
      const clip = buscarClip(listo.clips, rol);
      if (clip)
        medidas[rol] = medirZancadaEnCache(`${url}|${alto}|${clip.name}`, listo.raiz, clip, alto);
    }
    // Un clip que no mueve todas las patas las dejaría deslizar: ese modelo camina con la marcha por código.
    const marcha =
      patas && (!medidas.caminar || necesitaMarchaProcedural(medidas.caminar)) ? patas : null;
    const mezclador = new AnimationMixer(listo.raiz);
    const acciones: Partial<Record<ClaveAccion, AnimationAction>> = {};
    let disponibles: ReadonlySet<RolClip>;
    if (marcha) {
      disponibles = new Set<RolClip>(['caminar']);
      medidas.caminar = {
        velocidadNatural: marcha.velocidadNatural,
        tiempoPose: 0,
        pies: marcha.patas.length,
        deslizamiento: 0,
        fraccionAnimada: 1,
      };
      delete medidas.correr;
    } else {
      for (const rol of ROLES) {
        const clip = buscarClip(listo.clips, rol);
        if (clip) acciones[rol] = mezclador.clipAction(clip);
      }
      const caminar = buscarClip(listo.clips, 'caminar');
      if (caminar && !acciones.reposo) acciones.pose = mezclador.clipAction(caminar.clone());
      disponibles = new Set(ROLES.filter((rol) => acciones[rol]));
    }
    fijarTopes(
      seguimiento,
      velocidadesMaximas(disponibles, medidas, PARAMETROS_MASCOTA.locomocion),
    );
    listo.raiz.traverse((nodo) => {
      if (!(nodo instanceof Mesh)) return;
      // La malla animada se sale de su caja de reposo: sin esto desaparece al borde de la pantalla.
      nodo.frustumCulled = false;
      nodo.castShadow = sombras;
    });
    reproduccion.current = {
      mezclador,
      acciones,
      disponibles,
      medidas,
      marcha,
      estadoMarcha: { fase: 0, amplitud: 0 },
      huesos,
      actual: null,
    };
    return () => {
      mezclador.stopAllAction();
      mezclador.uncacheRoot(listo.raiz);
      reproduccion.current = null;
    };
  }, [listo, sombras, url, alto, seguimiento]);

  useFrame((estado, delta) => {
    const raiz = grupo.current;
    const repro = reproduccion.current;
    if (!raiz || !repro || !listo) return;
    const avatar = acompanado.current;
    const s = avanzarMascota(seguimiento, avatar, delta, conducta.orden);
    const datos = (entrada.current ??= { avatar, seg: s, caricias: 0, mundo, reducido: false });
    datos.avatar = avatar;
    datos.seg = s;
    datos.mundo = mundo;
    datos.caricias = control.caricias;
    datos.reducido = reducirMovimiento;
    avanzarConducta(conducta, datos, delta);
    avanzarPose(estadoPose, conducta, s, perfil, alto, delta, pose);

    // La acción «acariciar» acompaña a la mascota: solo se ofrece cerca de ella y en su mismo piso.
    const acariciar = control.accion;
    acariciar.x = s.x;
    acariciar.z = s.z;
    acariciar.y = s.y;
    acariciar.radio = PARAMETROS_ACARICIA.radio;

    // Sin hueso de cabeza o de cola, ese gesto lo hace el cuerpo entero.
    const { huesos } = repro;
    let guinada = pose.guinada;
    let cabeceo = pose.cabeceo;
    let alabeo = pose.alabeo;
    if (!huesos.cabeza.length) {
      guinada += SIN_CABEZA.yaw * pose.cabezaYaw;
      cabeceo += SIN_CABEZA.cabeceo * pose.cabezaCabeceo;
    }
    if (!huesos.cola.length) {
      guinada += SIN_COLA.guinada * pose.cola;
      alabeo += SIN_COLA.alabeo * pose.cola;
    }
    raiz.visible = true;
    raiz.position.set(s.x, s.y + pose.y, s.z);
    raiz.rotation.y = conducta.rumbo + guinada;
    if (sombra.current) {
      sombra.current.visible = true;
      sombra.current.position.set(s.x, s.y + 0.015, s.z);
    }

    const plan = elegirAnimacion(s.estado, s.rapidez, repro.disponibles, repro.medidas);
    const clave: ClaveAccion | null = plan && (plan.congelada ? 'pose' : plan.rol);
    const accion = clave && repro.acciones[clave];
    if (repro.marcha) {
      avanzarMarcha(
        repro.estadoMarcha,
        Boolean(plan && !plan.congelada),
        plan?.escalaTiempo ?? 1,
        Math.min(delta, 0.1),
      );
      posarMarcha(repro.marcha, repro.estadoMarcha.fase, repro.estadoMarcha.amplitud);
    }
    if (plan && clave && accion) {
      if (repro.actual !== clave) {
        const anterior = repro.actual && repro.acciones[repro.actual];
        accion.reset();
        // Arranca desde la pose apoyada: el paso sigue de donde quedó, sin salto de patas.
        if (clave === 'pose') accion.time = plan.tiempoPose;
        else if (repro.actual === 'pose' && clave === 'caminar')
          accion.time = repro.medidas.caminar?.tiempoPose ?? 0;
        accion.play();
        if (anterior) anterior.crossFadeTo(accion, PARAMETROS_ANIMACION.fundido, false);
        repro.actual = clave;
      }
      accion.paused = plan.congelada;
      accion.timeScale = plan.congelada ? 0 : plan.escalaTiempo;
    }
    // Los huesos expresivos parten del reposo cada cuadro y se animan sobre lo que dejó el mezclador.
    reponerHuesos(huesos);
    repro.mezclador.update(Math.min(delta, 0.1));
    posarHuesos(listo.raiz, huesos, pose);

    if (cuerpo.current) {
      // Respira solo quieta y apoyada: con marcha por código, cuando las patas ya volvieron a su reposo.
      const quieta = repro.marcha
        ? plan?.congelada && repro.estadoMarcha.amplitud === 0
        : repro.actual === 'pose';
      const respira = quieta ? respiracion(estado.clock.elapsedTime, respirando) : SIN_RESPIRAR;
      cuerpo.current.scale.set(pose.sx * respira.xz, pose.sy * respira.y, pose.sz * respira.xz);
    }
    pivote.current?.rotation.set(cabeceo, 0, alabeo);

    // Corazones de la caricia: una sola llamada de dibujo y solo mientras duran.
    const cantidad = reducirMovimiento
      ? 0
      : nivel === 'baja'
        ? Math.min(3, PARAMETROS_CORAZONES.maximo)
        : PARAMETROS_CORAZONES.maximo;
    const t = estado.clock.elapsedTime;
    if (conducta.corazones !== corazonesVistos.current) {
      corazonesVistos.current = conducta.corazones;
      if (cantidad) soltarCorazones(corazones, t);
    }
    const malla = instancias.current;
    if (!malla) return;
    const hay = cantidad > 0 && hayCorazones(corazones, t, cantidad);
    malla.visible = hay;
    if (!hay) return;
    derecha.set(1, 0, 0).applyQuaternion(estado.camera.quaternion);
    arriba.set(0, 1, 0).applyQuaternion(estado.camera.quaternion);
    orientacionCorazon.copy(estado.camera.quaternion);
    for (let i = 0; i < PARAMETROS_CORAZONES.maximo; i++) {
      if (i < cantidad && corazon(corazones, i, t, puntoCorazon)) {
        posicionCorazon
          .set(s.x, s.y + pose.y + alto * ALTURA_CORAZONES, s.z)
          .addScaledVector(derecha, puntoCorazon.x)
          .addScaledVector(arriba, puntoCorazon.y);
        matrizCorazon.compose(
          posicionCorazon,
          orientacionCorazon,
          escalaCorazon.setScalar(puntoCorazon.escala),
        );
      } else matrizCorazon.compose(posicionCorazon, orientacionCorazon, escalaCero);
      malla.setMatrixAt(i, matrizCorazon);
    }
    malla.instanceMatrix.needsUpdate = true;
  });

  if (!listo) return null;
  const lado = (Math.max(listo.medida.ancho, listo.medida.fondo) * HOLGURA_SOMBRA) / LADO_SOMBRA;
  return (
    <>
      <group ref={grupo} dispose={null} visible={false}>
        <group ref={cuerpo}>
          <group ref={pivote} position={[0, alto * CENTRO, 0]}>
            <group position={[0, -alto * CENTRO, 0]}>
              <primitive object={listo.raiz} />
            </group>
          </group>
        </group>
      </group>
      {!sombras && tecnicas.blob && (
        <mesh
          ref={sombra}
          visible={false}
          scale={[lado, 1, lado]}
          geometry={geometria('plano-blob', () =>
            new PlaneGeometry(LADO_SOMBRA, LADO_SOMBRA).rotateX(-Math.PI / 2),
          )}
          material={materialBlob()}
          raycast={() => null}
        />
      )}
      <instancedMesh
        ref={instancias}
        args={[geometriaCorazon(), materialCorazon(), PARAMETROS_CORAZONES.maximo]}
        visible={false}
        frustumCulled={false}
        raycast={() => null}
      />
    </>
  );
}
