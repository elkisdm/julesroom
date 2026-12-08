# Levantar una sala completa en local

Desde la raíz, con dependencias instaladas (`pnpm install`):

```sh
pnpm dev:sala
```

`livekit-server` es opcional. Si está en el PATH, `pnpm dev:sala` lo lanza y la sala es compartida (voz por
cercanía e invitados). Si no está, o con `SALA_SIN_LIVEKIT=1`, avisa en una línea («livekit-server no está
instalado: la sala arranca individual, sin voz ni invitados») y levanta solo este servidor y la web, sin
reservar los puertos 7880–7882. En ese modo funcionan las mascotas, el personaje desde imagen, los objetos
generados y la conversación con agentes (E o `@Nombre`): `dev-sala` enciende `VITE_SERVIDOR_LOCAL=1` y la
conversación pasa por el servidor de agentes (con clave, Claude; sin ella, el simulador del servidor). La
decisión vive en `scripts/plan-sala.mjs`.

Abre **http://localhost:5352/crear.html** (con `?mascota=husky`, la mascota te acompaña desde el onboarding). Elige mundo, nombre, personaje y agentes. Copia la invitación
y entra primero. Abre el enlace en otro navegador o perfil: el invitado elige nombre y ropa y recibe
el mundo y los muebles del dueño. Acerca los personajes y pulsa «Usar mi voz»; la explicación aparece
antes de solicitar permiso. Prueba silencio y camina más de 5,625 metros para dejar de oír al otro.
Acércate a un agente y pulsa E, o escribe `@Nova hola` (usa el nombre de un agente de tu mundo).
Ambos ven su respuesta con streaming.

Servicios propios: web 5352, tokens 8797, agentes 8798, objetos generados 8799, LiveKit 7880 (señal), 7881 (TCP), 7882 (UDP).
Solo escuchan en loopback. LiveKit anuncia su candidato de loopback y el cliente usa `iceServers: []`: la presencia no consulta STUN externo ni necesita permiso previo del micrófono. Ctrl+C termina los grupos que inició el script; si un puerto ya estaba
ocupado, falla sin tocar el proceso ajeno. No usa LiveKit Cloud ni despliega nada.

El servidor reutiliza `agentes-lab/servidor/app.ts` y `sala/server/app.ts`. Las claves salen de
`~/.config/oficina-agentes/.env` y, si no están ahí, del `.env` de la raíz del repo (git lo ignora; `.env.example`
trae las variables vacías): gana el de `~/.config`. Un `.env` ausente o mal formado no rompe el arranque. Se leen en
memoria; no se copian ni se registran. Sin clave usa
el proveedor simulado y la interfaz lo indica. Para pruebas automáticas SIEMPRE:

```sh
SALA_SIMULADA=1 pnpm dev:sala
# En otra terminal, desde la raíz:
node apps/sala/e2e/envivo.mjs --video
node apps/sala/e2e/resiliencia-envivo.mjs
pnpm test
pnpm typecheck
pnpm lint
```

E2E usa Chrome instalado, dos contextos aislados y micrófono falso. La prueba de rechazo usa Chrome sin `--use-fake-ui-for-media-stream` para que Chrome respete la denegación de permisos. Capturas y video van en
Una carpeta local de capturas. El video captura ambos Canvas a 60 fps con tiempo real
(sin reloj virtual que altere WebRTC); el MP4 los presenta lado a lado. La UI HTML se documenta en
las capturas, no forma parte del flujo de los Canvas grabados.

## Objetos generados («pídelo y aparece»)

En el modo construir (tecla B), la pestaña **Agregar** tiene un campo para describir un objeto. El
servidor `apps/lab/servidor/tripo` (puerto 8799, solo loopback; Vite lo expone en `/api/tripo`) encadena
texto → imagen → modelo 3D con la API de Tripo, guarda el GLB en `apps/lab/.modelos-tripo/` (ignorada por
git) y lo sirve él mismo. El objeto queda en la mano para colocarlo como un mueble más. Es una función de
laboratorio, solo local: los invitados no ven los objetos generados.

- **Clave**: `TRIPO_API_KEY` en el `.env` de la raíz del repo o en `~/.config/oficina-agentes/.env` (el mismo
  archivo que usa la de los agentes; gana este último). Se consigue en
  [developers.tripo3d.ai](https://developers.tripo3d.ai/?invite=5JT6NBPTXE) (enlace de invitación del autor, con
  10 % de descuento). El servidor la lee en memoria; nunca llega al navegador ni a las respuestas. Sin clave,
  el botón **Generar** queda deshabilitado con el aviso y el resto de la sala funciona.
- **Tope diario**: 10 objetos por día (valor inicial parametrizable en `servidor/tripo/config.ts`); cada
  objeto gasta unos 35 créditos. El panel muestra «Te quedan N hoy». El conteo vive en `apps/lab/.uso/`.
- **Modo simulado**: con `SALA_SIMULADA=1` no se llama a Tripo ni se gasta nada; el servidor pasa por los
  mismos estados y entrega una caja de muestra. El panel avisa «Modo de prueba».
- Los términos de Tripo se revisan antes de publicar cualquier modelo: no se versionan en el repo.

## Personajes personalizados (desde una foto o un dibujo)

El mismo servidor (`servidor/tripo`, puerto 8799) crea un personaje con el movimiento del avatar de bloques a
partir de una imagen. Contrato y decisiones: `docs/specs/personaje-personalizado.md`. Solo local, como los objetos.

| Ruta (`/api/tripo/…`)                                       | Qué hace                                                                                                                                                   |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET estado`                                                | Suma `personajes: { restantesHoy, bocetosRestantesHoy, costoEstimado }`.                                                                                   |
| `POST personajes` (multipart)                               | `imagen`, `modo` (`foto` \| `dibujo`), `descripcion?` → `202 { id }`.                                                                                      |
| `GET personajes/:id`                                        | `{ id, nombre?, estado, etapa, avance, bocetoUrl?, personaje?, error? }`.                                                                                  |
| `POST personajes/:id/boceto`                                | `{ descripcion? }`: repite el boceto (también reintenta uno fallido).                                                                                      |
| `POST personajes/:id/confirmar`                             | `{ nombre }`: aprueba el boceto y lanza modelo, esqueleto y animaciones; sobre un personaje `fallido` retoma la etapa que falló (el nombre ya no se pide). |
| `GET personajes`                                            | Arreglo con los personajes `listo` (la biblioteca), del más nuevo al más antiguo.                                                                          |
| `GET personajes/:id/boceto.png`, `modelo.glb`, `extras.glb` | Archivos; el GLB solo cuando está `listo`.                                                                                                                 |
| `DELETE personajes/:id`                                     | Borra todo lo del personaje (`409` mientras corre una etapa).                                                                                              |

- **Etapas**: `estilizando` (boceto, image-to-image con la foto y el ancla de estilo) → `boceto-listo` (espera al
  usuario) → `modelando` → `esqueleto` → `animando` → `listo`; `fallido` con `etapa` y `error` en español. Un
  dibujo es su propio boceto: pasa directo a `boceto-listo` sin llamar a Tripo. Costo: ~140 créditos por
  personaje (boceto 5, modelo 30, esqueleto 25, 8 animaciones 80); el costo real de cada tarea queda en el
  archivo de uso (`credits_consumed`).
- **Aprobación**: nada de modelo, esqueleto ni animaciones se pide sin `confirmar`.
- **Topes diarios** (valores iniciales parametrizables en `servidor/tripo/config.ts`): 3 personajes y 15
  bocetos por día; se reservan antes de llamar a Tripo y un exceso responde `429 tope-diario` (con
  `cupo: 'personajes' | 'bocetos'`) sin tocarlo. El cupo de personaje se toma al subir la imagen y se
  devuelve si se borra sin haber aprobado. Los conteos viven en `apps/lab/.uso/tripo-personajes.jsonl` y
  `tripo-bocetos.jsonl` (junto al de objetos).
- **Estado en disco**: `apps/lab/.modelos-tripo/personajes/<id>/` con `manifiesto.json`, `boceto.png`,
  `modelo.glb` y `extras.glb`. Reiniciar el servidor no pierde un boceto ni un personaje listo; lo que
  estaba corriendo queda `fallido` (`interrumpido`) y se retoma con `confirmar` o `boceto`. Cada etapa
  guarda su tarea de Tripo: un reintento retoma la misma tarea o la etapa que falló, sin repetir (ni volver a
  pagar) las anteriores.
- **Ancla de estilo**: `apps/lab/.modelos-tripo/ancla-estilo.png` (ignorada por git; el nombre es
  `nombreAncla` en la configuración) si existe; si no, la ancla genérica versionada
  `servidor/tripo/ancla-estilo.png` (el avatar de bloques por defecto, de frente y cuerpo entero, 1024 px). La de la
  persona gana. Sin ninguna, el boceto usa solo el prompt y el estilo sale distinto. La genérica no se ha
  validado contra el Tripo real.
- **Imagen subida**: PNG o JPEG por su firma (no por la extensión), hasta 20 MB, lados de al menos 64 px y
  proporción entre 1/3 y 3. Del archivo solo se usa el contenido: el nombre no se guarda ni se envía.
  La foto sale hacia Tripo y se borra del disco en cuanto termina el boceto; para repetir el boceto se
  reutiliza su `file_token`. Si Tripo ya no lo acepta, el personaje queda `fallido` con el mensaje de
  «imagen» y hay que crearlo de nuevo subiendo la foto.
- **Modo simulado** (`SALA_SIMULADA=1`): recorre todas las etapas con esperas cortas, sin llamar a Tripo ni
  reservar cupo; entrega como boceto el ancla (la de la persona o la genérica) y como personaje un modelo de muestra.
- Las pruebas (`servidor/tripo/*.test.ts`) usan un Tripo falso (`tripoFalso.ts`): nunca gastan créditos.

Sin servicios locales, `pnpm --filter @oficina/lab dev --port 5352` permite usar la sala individual.
No es una entrega de producción: faltan identidad/autorización del dueño, almacenamiento servidor,
TLS, historial compartido, cuotas autenticadas, observabilidad y pruebas de red y carga.

## Pizarra inteligente D8 (sin Docker ni claves de API)

Desde la raíz, en dos terminales:

```sh
pnpm --filter @oficina/lab exec vite --host 127.0.0.1 --port 5381 --strictPort
pnpm --filter @oficina/lab pizarra
```

Abre `http://127.0.0.1:5381/crear.html`, entra a tu sala y abre **Pizarra**. Pega el código
que imprime el puente y pulsa **Conectar**. Solo el anfitrión autorizado tiene controles.
Pulsa **Poner pizarra aquí** en un espacio abierto; el tablero mide 6 × 3,375 m y se apoya
sobre el suelo. Si no cabe sin cruzar obstáculos, el panel pide otra ubicación.
**Mirar en el mundo** encuadra el tablero; **Volver a caminar** restaura la cámara anterior.
**Ver grande** abre la lámina completa. Mantén V o pulsa **Dictar** (es-CL); el navegador
puede requerir permiso de micrófono y su servicio de reconocimiento. Escribir siempre funciona.
**Explicar** no permite herramientas; **Investigar** permite solo WebSearch/WebFetch y exige fuentes.
**Ampliar** añade contexto a la pizarra actual; ←/→ recorren hasta 30 versiones en esta sesión.
Comandos completos de voz/texto: «borra la pizarra», «siguiente» y «vuelve».

Para ensayar sin llamar a Claude:

```sh
PIZARRA_SIMULADA=1 pnpm --filter @oficina/lab pizarra
```

En modo simulado escribe `idea`, `pasos`, `mapa`, `comparacion`, `linea-tiempo`, `barras` o
`capas` dentro de la idea. Las respuestas son ejemplos fijos, identificados en el panel.
No se simula una investigación real. El modo normal requiere `claude` instalado y una sesión
por suscripción iniciada previamente. No lee archivos `.env` ni pasa claves API a la CLI;
usa `--safe-mode`, sin personalizaciones, sin MCP y sin persistir sesiones. No registra dictados.

| Variable                    | Valor inicial                           |
| --------------------------- | --------------------------------------- |
| `PIZARRA_ORIGEN`            | `http://127.0.0.1:5381`                 |
| `PIZARRA_MODELO_EXPLICAR`   | `claude-haiku-5-5`                      |
| `PIZARRA_MODELO_INVESTIGAR` | `claude-sonnet-5-5`                     |
| `PIZARRA_EXPLICAR_MS`       | `20000`                                 |
| `PIZARRA_INVESTIGAR_MS`     | `60000`                                 |
| `PIZARRA_CODIGO`            | Código aleatorio nuevo en cada arranque |

El puente escucha exclusivamente en `127.0.0.1:5390`. Para un cliente publicado, usa su origen
exacto en `PIZARRA_ORIGEN`; el panel muestra el comando correspondiente. Permite el acceso a la
red local si el navegador lo solicita. El preflight incluye `Access-Control-Allow-Private-Network`.
CORS no sustituye el código. Una petición activa, hasta dos en espera; el timeout abarca ambos
intentos y mata el proceso CLI. Dos JSON inválidos producen una guía de respaldo explícita.
Sin puente puedes mostrar una idea escrita a mano; no se presenta como investigación.

La pizarra viaja por el canal fiable existente en mensajes `d8:*` acotados, aceptados solo del
anfitrión confirmado por la sesión. Los invitados dibujan su propia textura; no reciben el código
ni llaman a localhost. La entrada tardía pide una foto; el dueño repite su estado cada 5 segundos
para recuperar reconexiones. Solo se guarda historial en memoria del anfitrión. Una lámina puede
obtenerse con `laminaActual()` desde `creacion/envivo/pizarra/PizarraViva` para integrarla en el cine.

Verificación sin llamadas reales:

```sh
pnpm --filter @oficina/lab exec vitest run src/creacion/envivo/pizarra --maxWorkers=2
pnpm --filter @oficina/motor exec vitest run src/index.test.ts src/guardia.test.ts --maxWorkers=2
pnpm --filter @oficina/lab typecheck
pnpm --filter @oficina/lab lint
pnpm --filter @oficina/motor typecheck
pnpm --filter @oficina/motor lint
```

Las pruebas inyectan un cerebro falso y un canal de 20 invitados en memoria. No prueban transporte
LiveKit real, voz humana ni investigación web real. Ctrl+C termina cada servidor local.

Con los dos procesos abiertos y el puente en modo simulado, el recorrido reproducible (una pestaña,
siete tipos, ampliar, historial, 1440/390/320, capturas y video) se ejecuta desde la raíz:

```sh
D8_CODIGO=el-codigo-de-tu-terminal node apps/lab/src/creacion/envivo/pizarra/e2e.mjs
```

Escribe la idea, coloca el tablero hacia donde mira la cámara y muévete a un lado para no taparlo
con tu avatar. En teléfono, **Ver grande → Acercar para leer** permite recorrer la lámina con el dedo.
