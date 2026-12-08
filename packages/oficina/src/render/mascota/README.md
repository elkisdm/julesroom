# Mascota

La mascota que sigue al avatar propio (`../Mascota.tsx`). Todo lo que decide es lógica pura, sin R3F ni three
(salvo `huesos.ts`); `Mascota.tsx` solo aplica el resultado.

## Seguir y animar los pasos

- `seguir.ts`: seguimiento con el navegador y la colisión del asistente. Se queda a ~1,2 m detrás y a un costado,
  camina o corre hacia su puesto, reaparece si queda muy lejos y respeta los topes de rapidez (`fijarTopes`).
  Acepta una `OrdenMascota` de la conducta (`ir` a un punto, `puesto`: volver junto al avatar) y la resuelve con
  la misma navegación y colisión: curiosear, esconderse o echarse al lado nunca atraviesan un sólido.
- `animacion.ts`: qué clip suena y a qué velocidad. La escala de tiempo es `rapidez real / rapidez natural del
clip`, con topes (`PARAMETROS_ANIMACION`); `velocidadesMaximas` limita la rapidez de la mascota a lo que su
  paso permite sin patinar, así que una mascota de patas cortas llega más tarde al avatar que corre y lo alcanza
  cuando frena.
- `../modelos/zancada.ts`: mide esa rapidez natural del propio clip (recorrido del pie apoyado / duración del
  apoyo, ≈ 2R/T), el deslizamiento que quedaría y la pose apoyada para quedarse quieta. Se mide una vez por
  modelo y clip.
- `../modelos/marcha.ts`: trote por código para los modelos cuyo clip no sirve para caminar (mueve pocos
  huesos o arrastra los pies, como los «preset» de cuadrúpedos e insectos de Tripo). Encuentra las patas del
  esqueleto, las pone en contrafase en diagonal y abre el ángulo de cada una según su largo.

Los modelos con clips de caminar completos (bípedos) usan los clips, medidos; el resto, la marcha por código.

## Conducta: carácter y vida propia

Se construye con animación por código sobre el modelo (transformaciones del grupo y, donde el esqueleto lo
permite, de huesos): no pide modelos ni animaciones nuevas. Tres capas, cada una pura y con sus pruebas:

```
perfil.ts   personalidad: datos con nombre (un perfil por mascota)
conducta.ts máquina de estados: qué hace y cuándo        ──▶ orden para seguir.ts
pose.ts     cómo se ve el cuerpo en cada cuadro (resortes)
huesos.ts   cabeza, cola y brazos (detección por nombre y degradación)
corazones.ts, acariciar.ts   la caricia con E
```

Por cuadro, `Mascota.tsx` hace: `avanzarMascota` (seguimiento, con la orden del cuadro anterior) →
`avanzarConducta` (lee al personaje y al seguimiento) → `avanzarPose` → aplica posición, rumbo, escala, inclinación
y huesos. No cambia la física, la cámara ni lo que viaja por red: solo lee `EstadoAvatar`.

### `perfil.ts`: la personalidad como datos

`PerfilMascota`: `energia`, `curiosidad`, `nerviosismo`, `retrasoImitar`, `alturaSalto`, `pausa {min,max}` (frecuencia
de las acciones en reposo), `pesos` (de cada acción de reposo), `elasticidad`, `rebote`, `meneo`, `cola`, `aleteo`,
`acercamiento`, `pasoGiro` (0 = giro continuo), `alturaEchada` y `caricias` (la secuencia de respuestas).
`PERFIL_BASE` es el neutro; `crearPerfil` mezcla cambios sobre él y `validarPerfil` devuelve los campos que faltan o
están fuera de rango (`pausa.max` nunca pasa de 3,2 s: la mascota no queda estatua más de ~4 s). Los de husky, bug,
pato y robot viven con los demás datos de cada mascota en `apps/lab/src/creacion/mascotas.ts`; `<Oficina
mascota={{ perfil }}>` los recibe (un objeto estable: cada cambio de identidad reinicia la conducta).

### `conducta.ts`: qué hace y cuándo

Recibe, por cuadro, `dt`, el estado del avatar (`AvatarConducta`: posición, rumbo, rapidez, de pie o sentado,
contador de saltos), el seguimiento ya avanzado, las caricias, el mundo (`MundoConducta`: ¿cabe ahí?, ¿se llega en
línea recta?) y el azar con semilla (`crearAzar(semillaDe(url))`: la misma semilla da las mismas acciones). Deja en
`Conducta` la acción en curso y su fase 0..1, el rumbo visual, el ánimo, si está echada, los corazones y la `orden`
para `seguir.ts`.

- **Orientación.** Caminando mira hacia donde avanza. Quieta, tras `esperaAlinear` (0,5 s) gira con suavidad hasta mirar
  como el personaje (el robot, con `pasoGiro`, lo hace en ángulos marcados con una pausa entre uno y otro). Cada cierto
  tiempo `mirarPersonaje` gira la cabeza (hasta `limiteCabeza`) y, si hace falta, el cuerpo, y vuelve.
- **Imitar.** Un salto del personaje (`saltos` sube) agenda su salto `retrasoImitar` s después; sentado el personaje
  o echada ella, no imita.
- **Sentarse el personaje.** Pide `ir` a un punto libre a `acercamiento` m a su lado (si no hay, `puesto`) y se
  echa al llegar; se levanta cuando él se levanta.
- **Vida propia.** Con el personaje quieto `esperaReposo` s y ella quieta, elige entre `mirarAlrededor`, `olfatear`,
  `saltito`, `sacudirse`, `girar`, `curiosear` (excursión `ir → estar → volver` a un punto libre de 1–2 m), `mirarPersonaje`
  y `esconderse` (detrás del personaje), según `pesos` × rasgos del perfil, sin repetir la anterior, con una pausa
  `pausa` entre una y otra. Un movimiento del personaje abandona la excursión.
- **Reacciones.** Alegría al detenerse el personaje tras correr y al reencontrarse (volvió de más de 5 m o
  reapareció); respingo si pasa corriendo muy cerca (más sensible con `nerviosismo`).
- **Caricia.** La tecla E junto a ella (`acariciar.ts`: acción `acariciar`, con `penalizacion` para ceder ante
  cualquier otra acción a mano) la hace responder con la secuencia de su perfil (la secuencia vuelve a empezar tras
  5 s sin acariciar), sube el ánimo y suelta corazones.
- **Prioridad.** Autónoma 1 < reacción 2 < caricia 3: una acción solo la interrumpe otra de igual o mayor prioridad.
- **`prefers-reduced-motion`.** Sin saltos, giros ni sacudidas: las reacciones se reducen a mirar al personaje y no
  hay corazones.

### `pose.ts`: cómo se ve el cuerpo

`PoseMascota`: altura sobre el piso, escala (x, y, z), cabeceo, alabeo, giro extra, giro de cabeza, cola y aleteo.
`poseDeAccion(id, fase)` es una función pura de la fase y vale la pose neutra en 0 y en 1 (sin deriva); las escalas
conservan el volumen (aplastar y estirar). `avanzarPose` suma el peso y el jugo del movimiento con resortes
(`animacion/resorte`): estirón al arrancar, aplastón al frenar, inclinación hacia el giro, rebote y balanceo del paso
(`rebote`, `meneo`), la echada y el meneo de cola; quieta, todo vuelve a neutro sin oscilar. El salto
(`duracionSalto`) se agacha (anticipación), se estira en el aire y se aplasta al caer; `elasticidad` lo vuelve seco
(robot) o de goma (husky).

### `huesos.ts`: cabeza, cola y brazos

Busca por nombre con tolerancia (`tripoHead_0`, `Head`, `cabeza`, `Tail`, `L_Upperarm`…, sin los huesos de torsión) y,
para la cola, por geometría (la hoja centrada, alta y atrás). Gira sobre los ejes del MODELO, no sobre los de cada
hueso (en estos esqueletos generados no significan nada). Cada cuadro `Mascota.tsx` restituye el reposo, deja
actuar al mezclador de clips y aplica encima la cabeza, la cola y el aleteo (`reponerHuesos` → `mezclador.update` →
`posarHuesos`). Sin hueso de cabeza el gesto pasa al cuerpo entero; sin cola, el cuerpo menea su parte trasera;
sin brazos no aletea.

### `corazones.ts`: la caricia visible

Una ráfaga de hasta 6 corazones (3 en calidad baja, ninguno con movimiento reducido) que nacen escalonados, suben meciéndose y
se encogen. Es una sola `InstancedMesh` con una geometría de unas 24 caras sin texturas: **1 llamada de dibujo solo
mientras duran** y ninguna el resto del tiempo.
