# Agregar a Jules Room modelos generados con Tripo: mascotas, personajes y «pídelo y aparece»

**Clasificación**: feat · grande · riesgo alto (clave de un servicio externo, cambio de formato de guardado) · incierto · toca `packages/oficina`, `apps/lab` y `apps/lab/servidor` de `~/Developer/personal/julesroom`
**Tier**: 3
**Origen**: integración de Jules Room con la API de Tripo AI

## Objetivo

Que en Jules Room puedas (1) andar con una mascota que te sigue, (2) encontrarte con personajes nuevos que tienen gestos, y (3) escribir en el modo construir «una máquina de café retro» y que a los dos minutos aparezca en tu sala. Todo con modelos que genera Tripo API.

## Supuestos (corrígeme si alguno está mal)

- Alcance de laboratorio: funciona en local con `pnpm dev:sala`. Que los invitados vean por red tu mascota o tus objetos generados queda fuera (hoy no hay almacenamiento en servidor).
- Los modelos que genera cada persona NO se versionan: se guardan en carpetas ignoradas por git. Solo las cuatro mascotas (`husky`, `bug`, `pato`, `robot`) viven en el repo; ver la nota del 2026-12-08 en el ADR-0015.
- La clave de Tripo vive fuera del código: `~/.config/oficina-agentes/.env` o el `.env` de la raíz del repo (ignorado por git), igual que la de Anthropic; nunca en el cliente.
- «Pídelo y aparece» gasta créditos reales: unos 35 por objeto. Lleva un tope por día configurable, con valor inicial de 10 objetos.

## Criterios de aceptación

- [ ] En `crear.html` una mascota (husky, bug, pato o robot) sigue a tu personaje, camina cuando te mueves, se queda quieta cuando paras y no atraviesa muebles.
- [ ] Un personaje visitante (`?visitante=<id>`, del catálogo de `visitantes.ts`, que viene vacío) aparece en la sala; al acercarte y pulsar E saluda, y puede celebrar.
- [ ] En el modo construir escribes un texto, ves el avance, y el objeto queda en tu mano para colocarlo; choca y se pisa como cualquier mueble.
- [ ] Una sala con objetos generados se guarda, se recarga y se ve igual; una sala antigua sigue abriendo.
- [ ] La clave de Tripo no aparece en ninguna respuesta del servidor, en el paquete del cliente ni en el repo.
- [ ] Sin clave configurada, el botón de generar avisa y el resto de la sala funciona.
- [ ] Con 1 mascota y 3 personajes, la sala no pasa de 150 llamadas de dibujo.

## Archivos y rutas a tocar (verificados contra el código por el explorador)

- `packages/oficina/src/render/modelos/` — nuevo — carga de GLB, normalización (escala en metros, pies en y=0, giro), materiales acordes al mundo, caché y liberación de memoria.
- `packages/oficina/src/render/Mascota.tsx` — nuevo — hermano de `Asistente.tsx`; reutiliza `asistente/seguimiento.ts`.
- `packages/oficina/src/render/Oficina.tsx` (~611–631 y ~739) — modificar — pasar la velocidad del avatar y montar mascota y visitantes.
- `packages/oficina/src/render/Visitante.tsx` — nuevo — personaje GLB con gestos; usa el contrato `gestoAgentes`.
- `packages/oficina/src/editor/catalogo.ts` (198), `editor/formato.ts` (29, 79, 128) — modificar — registro dinámico de tipos y `SalaGuardada` v3 con migración desde v2.
- `apps/lab/src/creacion/construir/PanelConstruir.tsx` (~345), `Objetos3D.tsx`, `piezas.ts` (134), `solidos.ts` — modificar — campo «generar», dibujo de un GLB por tipo, colisión desde la caja del modelo.
- `apps/lab/servidor/tripo/` — nuevo — `env.ts`, `config.ts`, `app.ts`: `POST /api/tripo/objetos`, `GET /api/tripo/objetos/:id`, archivos servidos desde carpeta ignorada.
- `apps/lab/servidor/main.ts`, `apps/lab/vite.config.ts` — modificar — montar el módulo y su proxy.
- `docs/adr/0015-modelos-generados.md` — nuevo — matiza las decisiones que descartaban GLB (`002-mansion.md:12`, `001-render-y-rendimiento.md:50`, ADR-0018).
- `.gitignore` — modificar — carpeta de modelos generados.

## Pruebas

- Normalización de un GLB: caja, escala y apoyo en el suelo (con un GLB mínimo armado en la prueba).
- Seguimiento de la mascota: distancia, parada, no cruza sólidos (lógica pura, sin montar R3F).
- Registro dinámico: agregar, buscar y rechazar un tipo mal formado.
- Formato v3: ida y vuelta; migración de v2; una sala v3 con tipo desconocido no rompe el resto.
- Servidor: tope diario, tope de tamaño de cuerpo, texto saneado, espera y fallo de Tripo, sin clave.
- Invariantes verificadas en los dos sentidos (ver Ejecución).
- La cobertura no baja.

## Pre-mortem

- **Caminos**: objeto generado entra por generar, cargar sala guardada, importar JSON, deshacer/rehacer y duplicar → todos cubiertos. Generación en curso al salir de construir o al recargar la página → se retoma. Invitado por red → fuera (sin almacenamiento compartido).
- **Fallas**: Tripo caído, lento (2 min normales, corte a 5), tarea fallida, sin créditos (código 2010), URL de descarga vencida (caducan en 5 min: el servidor descarga apenas termina). Todo falla cerrado: sin objeto, con mensaje.
- **Invariantes**: la clave nunca sale del servidor; un tipo desconocido nunca rompe la carga de una sala; el servidor nunca gasta más del tope diario; un GLB nunca se carga desde un origen que no sea el propio servidor.
- **Simetrías**: lo que vale al colocar (colisión, pasillo, límite de 60 objetos) vale para objetos generados; borrar un objeto generado no borra su modelo si otra pieza lo usa.
- **Reutilización**: `asistente/seguimiento.ts` y `navegacion` para la mascota; patrón de `agentes-lab/servidor` (límites, lectura de clave) para Tripo.
- **Consumidores**: `tipoObjeto()` y `validarSala` los leen operaciones, panel, miniaturas, sólidos y el protocolo del invitado (tope de 15.000 bytes) → cada lector se revisa con grep al implementar.
- **Datos reales**: salas v2 ya guardadas en `localStorage` de quien probó el laboratorio → migración sin pérdida.
- **Variantes**: `SALA_SIMULADA=1` y calidad baja/media/alta → la mascota y los visitantes respetan la calidad; en simulado el generador responde con un modelo de muestra sin gastar créditos.
- **Afirmaciones**: README («modelos generados por código»), ADR-0021 y `docs/catalogo/README.md` → se actualizan sin prometer lo que no hace.

## Fuera de alcance

- Que otros usuarios vean por red tus mascotas, visitantes u objetos generados.
- Producción, cuentas, cobro de créditos y almacenamiento en la nube.
- Reemplazar al personaje principal de Jules Room.
- Versionar modelos de personas reales o de objetos generados por cada usuario (las cuatro mascotas sí se versionan, ver ADR-0015).

## Diseño

- Un cargador único de modelos con caché por URL y liberación al desmontar. Los materiales del GLB se pasan a material estándar con rugosidad alta para que no desentonen con el mundo de bloques.
- La mascota y el visitante son mallas con esqueleto y su propio mezclador de animación; quedan fuera del sistema de instancias de las personas (1 a 3 llamadas de dibujo cada uno).
- El objeto generado es un tipo de catálogo creado en ejecución: ficha derivada de la caja del modelo, guardado en la sala como `{id, nombre, url, medidas}` dentro de un diccionario nuevo del formato v3.
- El servidor encadena texto → imagen → 3D con la receta ya probada (bloque de estilo de Jules Room, H3.1, tope de caras), descarga el GLB y lo sirve él mismo.
- Vuelta atrás: todo vive en módulos nuevos; el formato v3 solo se escribe si la sala tiene objetos generados.

## Invariantes

Servidor de Tripo: la clave de Tripo nunca sale del servidor ni queda en el árbol, y el servidor nunca gasta más del tope diario → prueba que recorre cada respuesta y el registro buscando la clave, y prueba que pide un objeto más que el tope.

## Definición de listo

- [x] Objetivo y criterios verificables.
- [x] Archivos y rutas verificados contra el código (exploración del 17-nov).
- [x] Supuestos de alto impacto declarados.
- [x] Dependencias externas identificadas (Tripo API, créditos, clave).
- [x] Requisitos no funcionales: seguridad (clave, origen de los GLB), rendimiento (llamadas de dibujo), costo (tope diario), licencias (solo las cuatro mascotas están en el repo; ver ADR-0015).

## Personaje propio con modelo

**Objetivo.** Que un modelo GLB sea el cuerpo del avatar que controla el usuario (`?personaje=<id>`, un personaje del catálogo de `personajes.ts`, que viene vacío), con el mismo comportamiento que el de bloques: controles, física (`avanzarAvatar`), cámara, colisiones, escaleras y asientos. Solo cambia qué se dibuja y cómo se anima. Cada personaje del catálogo es un GLB con sus clips de reposo, caminar y correr, más un segundo GLB opcional (`<nombre>-extras.glb`) con el mismo esqueleto y los clips de salto, caída y sentarse.

**Diseño.**

- `render/personaje/estadoPersonaje.ts` lee, sin modificar nada, el estado del `Avatar` en cada cuadro; `render/personaje/animacionModelo.ts` decide clip, velocidad, bucle y fundido (valores en `PARAMETROS_PERSONAJE`); `render/PersonajeModelo.tsx` dibuja el GLB.
- `useModelo(url, { clipsExtra })` suma los clips de un segundo GLB por el mismo caché y la misma validación de origen (`modelos/conClips.ts`); los clips se dejan «en el lugar» (`modelos/enElLugar.ts`: el de correr del modelo traía la cadera ~0,3 por delante).
- `<Oficina personajeModelo>`: con el modelo cargado, `Personas` no dibuja las piezas de bloques del avatar propio, pero conserva su marca verde, el aro de luz, el nombre y la sombra de contacto. Mientras carga o si falla, se ve el de bloques.

**Criterios.**

- Sin `personajeModelo` todo es idéntico a hoy (las pruebas existentes siguen verdes).
- La física y lo que se envía a la red no dependen del modelo: prueba que compara el avatar tras un guion de mandos con y sin lectura.
- Despegue → `jump`, caída → `fall`, aterrizaje → reposo o caminar; sentado → `sit`; la zancada se escala con la rapidez real, con tope. Sin un clip, se degrada (sin `fall` suena `jump`, sin `sit` el reposo).
- Altura 1,70 m, la del personaje de bloques (cabeza a 0,62 + 0,83 m más el pelo); sentado, el modelo queda sobre el asiento.
- Con `?personaje=<id>&visitante=<id>` del mismo modelo no se duplica a la persona: se omite el visitante.

**Fuera de alcance.**

- Los demás usuarios, conectados por red, siguen viendo el personaje de bloques de quien lleva modelo (la presencia solo envía posición, rumbo y postura).
- El selector de los personajes del catálogo fijo: se eligen por la URL (`?personaje=<id>`); los personajes propios, desde «Mis personajes» (ver `personaje-personalizado.md`).

## Mascota con personalidad

**Objetivo.** Que la mascota se sienta un ser vivo con carácter: que mire al frente cuando el personaje mira al frente, imite sus saltos, se eche a su lado cuando él se sienta, haga cosas por su cuenta y responda a una caricia. Todo con animación por código sobre el modelo (grupo y, donde el esqueleto lo permite, huesos), sin pedir modelos ni animaciones nuevas a ninguna API, y con las cuatro mascotas (husky, bug, pato, robot) aunque sus esqueletos sean distintos o pobres.

**Comportamientos.**

- Orientación: caminando mira hacia donde avanza; al detenerse, tras un instante, gira hasta mirar como el personaje y cada cierto tiempo lo mira y vuelve.
- Imitar: salta con un retraso de 0,12–0,25 s según su personalidad (agacharse, estirón en el aire, aplastón al caer); se echa o se sienta a su lado cuando el personaje se sienta y se levanta cuando él se levanta.
- Vida propia en reposo: mirar alrededor, olfatear, un saltito, sacudirse, girar, alejarse 1–2 m a curiosear y volver, esconderse detrás del personaje (bug), con pausas; con semilla fija es reproducible y nunca queda estatua más de ~4 s.
- Reacciones: alegría al parar tras correr y al reencontrarse, respingo si el personaje pasa corriendo muy cerca.
- Tecla E: «acariciar a <nombre>» (cede ante cualquier otra acción a mano); responde con una secuencia que varía y suelta corazones.
- Peso y jugo: estirón al arrancar, aplastón al frenar, inclinación hacia el giro y rebote al trotar, con resortes.
- Personalidad como datos (`PerfilMascota`), una por mascota: husky juguetón y enérgico, bug nervioso, pato bamboleante, robot metódico.

**Diseño.** Máquina de estados pura (`conducta.ts`) → pose pura (`pose.ts`) → `Mascota.tsx` solo aplica; los gestos de cabeza, cola y brazos usan los huesos que encuentra por nombre y degradan sin romper. La navegación y la colisión siguen siendo las de `seguir.ts` (que ahora acepta una orden `ir`/`puesto`). Detalle en `packages/oficina/src/render/mascota/README.md`.

**Criterios.**

- Sin mascota, todo es idéntico a hoy; la física, la cámara y lo que se envía por red no cambian (la conducta solo lee `EstadoAvatar`, que ahora trae el contador de saltos).
- Un salto del personaje produce un salto de la mascota con su retraso, y sin salto no hay salto (probado en los dos sentidos).
- En 90 s de reposo con semillas distintas hace al menos cuatro acciones distintas y nunca pasa de 4 s sin moverse; la medida detecta una estatua real (probado en los dos sentidos).
- Curiosear, esconderse y echarse al lado nunca entran en un sólido.
- Cada acción empieza y termina en la pose neutra, sin deriva; aplastar y estirar conservan el volumen; el salto vuelve exactamente a 0.
- Con `prefers-reduced-motion` no hay saltos, giros ni corazones; los corazones suman una llamada de dibujo solo mientras duran.

**Fuera de alcance.**

- Que otros usuarios vean la mascota (hoy solo la ve quien la lleva).
- Animación a partir de clips nuevos o de modelos con más huesos; mascotas fuera de las cuatro.
- Sonidos de la mascota y que hable.
- Que otro avatar (no el propio) acaricie o interactúe con ella.

## Pose sentada

**Lo que se veía mal** (medido con capturas de cerca en sillón, sofá, taburete y butaca, y una ráfaga de ~16 cuadros por segundo al sentarse y levantarse):

- La cadera del modelo se apoyaba con una constante a ojo (`elevacionSentado` = 0,12 m): quedaba 3 cm sobre la cara del asiento, así que glúteos y muslos (la cadera queda ~0,18 m sobre lo más bajo de su cuerpo) se hundían en el asiento y casi no se veían las piernas.
- Al sentarse la cadera se hundía a 0,37 m (7 cm bajo la cara del asiento, que está en 0,44) antes de subir a su sitio, y al levantarse rebotaba a 0,64 m (11 cm sobre la altura de pie, 0,53 m): las piernas se plegaban en 0,25 s mientras el cuerpo tardaba 0,8 s en bajar y deslizarse al asiento.

**Qué se hace ahora.**

- `modelos/apoyoSentado.ts` mide, del propio modelo y su clip de sentarse, cuánto queda la cadera sobre lo más bajo de su cuerpo de apoyo (vértices de la malla cuyo hueso dominante es cadera, pelvis o muslo). Una vez por modelo.
- `personaje/animacionModelo.ts`: `caderaDelAsiento` pide que ese punto más bajo descanse en la cara del asiento menos `sentar.hundimiento` (valor inicial parametrizable: 0,03 m, el cojín cede); `alturaDelGrupo` mueve la cadera del mundo en línea recta de la de pie a ese punto, con la pose que sea mezclada en ese momento. Nada depende de un asiento ni de un personaje concretos: otro personaje con el mismo esqueleto y otras proporciones se apoya solo.
- La postura de sentarse es una capa con peso `bajada` (0 de pie … 1 sentado) sobre la animación de base (`planSentado`): las piernas se pliegan al ritmo en que el cuerpo baja y se desliza.
- `estadoPersonaje.ts` entrega `pelvisAsiento` (la `y` del asiento vigente) para calcular lo anterior.

**Resultado medido** (sillón privado): sin hundimiento ni rebote, la cadera va de 0,53 m a 0,59 m de forma monótona al sentarse y de 0,59 m a 0,53 m al levantarse.

**Queda como límite conocido.**

- Las piernas del clip son cortas (chibi) y, en asientos hondos con faldón (sillón, sofá), pantorrillas y pies quedan dentro del faldón; es el mismo compromiso del avatar de bloques. Y en asientos de 0,45 m los pies cuelgan 0,2–0,3 m sobre el piso: las piernas no llegan.
- El torso queda erguido (el clip no se recuesta), a unos centímetros del respaldo.
- La ropa negra sobre asientos oscuros se lee poco en los planos laterales.

## Arranque sin LiveKit y claves

Pensado para quien instala Jules Room sin programar: un solo comando y que lo de Tripo y los agentes funcione.

- **Arranque sin LiveKit.** `pnpm dev:sala` detecta si `livekit-server` está en el PATH. Si no está, o si viene `SALA_SIN_LIVEKIT=1`, avisa en una línea («livekit-server no está instalado: la sala arranca individual, sin voz ni invitados») y levanta solo el servidor local (`apps/lab/servidor/main.ts`) y la web, sin reservar los puertos 7880–7882 y sin `VITE_SALA_EN_VIVO`. La decisión es una función pura (`scripts/plan-sala.mjs`) con su prueba. Con LiveKit todo sigue igual.
- **Agentes en la sala individual.** Sin modo en vivo, `Conversacion` responde con el simulador del navegador aunque haya clave de Anthropic. En ese arranque `dev-sala` enciende `VITE_SERVIDOR_LOCAL=1` (solo en desarrollo) para que la conversación (E o `@Nombre`) pase por el servidor local de agentes: con clave responde Claude, sin clave el simulador del servidor. La demo pública no cambia.
- **Claves en la raíz.** `TRIPO_API_KEY` y `ANTHROPIC_API_KEY` se leen de `~/.config/oficina-agentes/.env` y, como segunda fuente, de `<raíz del repo>/.env` (ignorado por git; `.env.example` trae las dos variables vacías). Gana el archivo de `~/.config` si define la variable. Todos los lectores pasan por `leerClave` / `leerClaveEnRutas` (`apps/agentes-lab/servidor/env.ts`). Un `.env` ausente o malformado no rompe el arranque; la clave nunca se imprime, ni llega a una respuesta HTTP ni al paquete del navegador.
- **Ancla de estilo genérica.** El servidor de Tripo usa `apps/lab/.modelos-tripo/ancla-estilo.png` si existe y, si no, la ancla versionada `apps/lab/servidor/tripo/ancla-estilo.png`. No está validada contra el Tripo real.
