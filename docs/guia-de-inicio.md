# Guía de inicio

De un clon limpio a una sala funcionando en tu máquina. English version: [getting-started.md](getting-started.md).

## Requisitos

- Node 22 (la versión con la que se prueba).
- pnpm 10. El repo fija `pnpm@10.0.0` en `packageManager`.
- Opcional: `livekit-server` en tu PATH. Es el servidor de voz y posiciones (invitados y voz por cercanía); `pnpm dev:sala` lo lanza solo si lo encuentra. Sin él, la sala arranca individual: sin voz ni invitados, pero con mascotas, personaje propio, objetos generados y agentes. Instálalo siguiendo la documentación de LiveKit.
- Un navegador moderno con WebGL. Para probar la voz, un micrófono.

## Pasos

1. Clona el repositorio y entra en la carpeta.
2. Instala las dependencias:

   ```sh
   pnpm install
   ```

3. Levanta la sala completa desde la raíz:

   ```sh
   pnpm dev:sala
   ```

4. Abre http://localhost:5352/crear.html (con `?mascota=husky` al final, tu mascota te acompaña desde el onboarding hasta la sala).

`pnpm dev:sala` inicia la web y el servidor local (tokens, agentes y objetos generados) y, si `livekit-server` está instalado, LiveKit. Usa estos puertos, solo en loopback: web 5352, tokens 8797, agentes 8798, objetos generados 8799 y, con LiveKit, 7880 (señal), 7881 (TCP) y 7882 (UDP). Si `livekit-server` no está instalado, avisa en una línea («livekit-server no está instalado: la sala arranca individual, sin voz ni invitados») y no reserva los puertos 7880–7882. Para probar ese modo aunque lo tengas instalado: `SALA_SIN_LIVEKIT=1 pnpm dev:sala`. Si alguno está ocupado, el script falla sin tocar el proceso que lo usa. Ctrl+C termina lo que inició.

## Crear tu sala y entrar con un segundo navegador

1. En `crear.html` elige un mundo, un nombre, un personaje y los agentes. Avanza hasta el paso «Invitar».
2. Copia el enlace de invitación y entra tú primero. Quien crea la sala debe permanecer conectado, porque comparte su mundo y sus muebles.
3. Abre el enlace en otro navegador o en otro perfil. La persona invitada elige nombre y ropa, y recibe el mundo y los muebles del dueño.
4. Acerca los dos personajes y pulsa «Usar mi voz». La explicación aparece antes de que el navegador pida permiso de micrófono. Si caminas más de 5,625 metros, dejas de oír al otro.

Para hablar con un agente, acércate y pulsa E, o escribe `@Nombre hola` con el nombre de un agente de tu mundo.

## Modelo de IA: simulado o con tu clave

Sin clave, los agentes usan un proveedor simulado y la interfaz lo indica. No necesitas nada más para probar.

Para usar Claude con tu propia clave, copia `.env.example` como `.env` en la raíz del repo (git lo ignora) y completa `ANTHROPIC_API_KEY`. El servidor también lee `~/.config/oficina-agentes/.env`, y si una variable está en los dos archivos gana el de `~/.config`. Solo el servidor local la lee, en memoria: no la copia, no la registra y nunca llega al navegador. Reinicia `pnpm dev:sala` después de crearlo. Con clave, la conversación con los agentes (E o `@Nombre`) la responde Claude, también si la sala arrancó individual, sin LiveKit.

Para forzar el proveedor simulado aunque tengas clave:

```sh
SALA_SIMULADA=1 pnpm dev:sala
```

## Mascotas, visitantes y personaje propio

- **Mascota**: abre `http://localhost:5352/crear.html?mascota=husky` (también `bug`, `pato` o `robot`). El parámetro se conserva durante todo el onboarding; ya en la sala, te sigue, imita tus saltos, se echa a tu lado cuando te sientas y, con E, la acaricias. Sus modelos están en `apps/lab/public/modelos-generados/`.
- **Visitantes y personajes fijos**: `?visitante=<id>` y `?personaje=<id>` leen los catálogos de `apps/lab/src/creacion/visitantes.ts` y `personajes.ts`, que vienen vacíos: agrega ahí la ficha y deja el GLB en la misma carpeta.
- **Personaje propio desde una imagen**: en el paso «Tú» del onboarding, la pestaña «Desde imagen» convierte una foto o un dibujo en un personaje que te acompaña con el mismo movimiento que el avatar de bloques. Necesita una clave de Tripo (abajo); gasta unos 140 créditos por personaje, 5 de ellos del boceto previo, que puedes repetir.
- **«Pídelo y aparece»**: en el modo construir (tecla B), escribe qué mueble quieres y aparece en tu mano (unos 35 créditos por objeto).

Son funciones de laboratorio y solo locales: los invitados no ven las mascotas, los personajes ni los objetos generados.

### Clave de Tripo

Consigue una clave de Tripo en [developers.tripo3d.ai](https://developers.tripo3d.ai/?invite=5JT6NBPTXE) (ese enlace es el de invitación del autor y da 10 % de descuento). Cópiala en el `.env` de la raíz del repo, en la línea `TRIPO_API_KEY=` (parte de `.env.example`), o en `~/.config/oficina-agentes/.env`, y reinicia `pnpm dev:sala`. El servidor la lee en memoria; nunca llega al navegador. Sin clave, el botón de generar avisa y el resto de la sala funciona. Con `SALA_SIMULADA=1` todo el flujo corre en modo de prueba, sin llamar a Tripo ni gastar créditos.

Cada función tiene un tope diario (10 objetos, 3 personajes y 15 bocetos), parametrizable en `apps/lab/servidor/tripo/config.ts`. Para que el personaje salga en el estilo de la sala, el boceto usa una imagen ancla genérica que viaja con el código (`apps/lab/servidor/tripo/ancla-estilo.png`); si dejas la tuya en `apps/lab/.modelos-tripo/ancla-estilo.png`, se usa esa. La genérica no se ha probado contra el servicio real de Tripo. Detalle: [apps/lab/servidor/README.md](../apps/lab/servidor/README.md).

## Pruebas, typecheck y lint

Desde la raíz:

```sh
pnpm test
pnpm typecheck
pnpm lint
```

Para una sola app o paquete, por ejemplo el motor:

```sh
pnpm -F @oficina/motor test
```

Las pruebas en navegador de la sala necesitan Chrome instalado y la sala corriendo con `SALA_SIMULADA=1 pnpm dev:sala`. En otra terminal:

```sh
node apps/sala/e2e/envivo.mjs --video
node apps/sala/e2e/resiliencia-envivo.mjs
```

## Problemas comunes

- **Puerto ocupado.** El script falla con «Puerto N ocupado». Cierra lo que lo usa y vuelve a intentar.
- **`livekit-server` no se encuentra.** No es un error: la sala arranca individual y lo avisa. Si quieres voz e invitados, instálalo y comprueba que el comando funcione en tu terminal antes de lanzar `pnpm dev:sala`.
- **No oyes al otro personaje.** Acércalos. La voz entra a 4,5 m y se corta a más de 5,6 m. Revisa también el permiso de micrófono del navegador.
- **Los agentes responden con textos de ejemplo.** No hay clave configurada, o `SALA_SIMULADA=1` está activo.
- **Sin servicios de voz.** `pnpm --filter @oficina/lab dev --port 5352` abre la sala individual, sin sala compartida.

El detalle técnico del arranque, la pizarra y las pruebas de extremo a extremo está en [apps/lab/servidor/README.md](../apps/lab/servidor/README.md). Lo que aún no existe (cuentas, guardado en servidor, cobro) está en el [README](../README.md).
