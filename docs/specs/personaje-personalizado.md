# Personaje personalizado desde una imagen

**Clasificación**: feat · grande · riesgo alto (servicio externo que gasta créditos, fotos de personas) · explorado · toca `apps/lab/servidor/tripo`, `apps/lab/src/creacion` y `packages/oficina`
**Tier**: 3
**Origen**: continuación de [modelos-tripo.md](modelos-tripo.md) (integración con Tripo AI)

## Objetivo

Que cualquier persona que entra a Jules Room pueda tener su propio personaje: sube una foto suya o un dibujo de un personaje, ve un boceto en el estilo del mundo, lo aprueba y a los pocos minutos lo maneja en su sala con el mismo movimiento que el avatar de bloques. El onboarding, la creación de sala y el vestidor lo tratan como una opción de primera clase, no como un parámetro de URL.

## Supuestos

- Alcance local (laboratorio), igual que mascotas y objetos generados. Los invitados por red siguen viendo el avatar de bloques.
- Se aceptan las dos entradas: foto de una persona y dibujo de un personaje ya diseñado.
- Los modelos y las fotos NO se versionan: viven en `apps/lab/.modelos-tripo/` (ignorada por git).

## Hallazgo de la exploración (17-nov)

`POST /generation/image-to-image` con `seedream_v5`, 5 créditos y ~30 s:

- Foto + **imagen ancla de estilo** como segunda referencia (`inputs: [foto, ancla]`, prompt «Turn the person from image[1] into a full-body game avatar drawn in exactly the art style of image[2]…») → personaje de cuerpo completo, en pose A, fondo gris, del mismo mundo que el avatar de bloques, conservando pelo, lentes, barba y ropa.
- La misma foto solo con prompt (sin ancla) → otro estilo (cabeza cúbica gigante). **El ancla es obligatoria para la consistencia.** Jules Room trae una ancla genérica versionada (`apps/lab/servidor/tripo/ancla-estilo.png`: el avatar de bloques por defecto, de frente y cuerpo entero, sobre fondo liso). Si la persona deja la suya en `apps/lab/.modelos-tripo/ancla-estilo.png`, esa gana. La genérica no se ha validado contra el Tripo real.
- Lo que la foto no muestra (piernas, zapatos) lo copia del ancla.

## Flujo y costo

| Etapa              | Llamada a Tripo                                                       | Créditos      | Tiempo |
| ------------------ | --------------------------------------------------------------------- | ------------- | ------ |
| Boceto (solo foto) | image-to-image con ancla                                              | 5 por intento | ~30 s  |
| Modelo             | image-to-model `v3.1-20260211`, `face_limit` 30000, textura v3.5      | 30            | ~90 s  |
| Esqueleto          | rig `v1.0-20240301` bípedo                                            | 25            | ~20 s  |
| Animaciones        | retarget de 8 clips: idle, walk, run, jump, fall, sit, greet, victory | 10 c/u = 80   | ~60 s  |

Total por personaje: ~140 créditos. El boceto se puede repetir barato antes de gastar el resto.

## Contrato del servidor (`/api/tripo/personajes`)

- `GET /api/tripo/estado` suma `personajes: { restantesHoy, bocetosRestantesHoy, costoEstimado }`.
- `POST /api/tripo/personajes` (multipart: `imagen`, `modo` = `foto` | `dibujo`, `descripcion?`) → `{ id }`. Con `foto` lanza el boceto; con `dibujo` el boceto es la imagen subida.
- `GET /api/tripo/personajes/:id` → `{ id, nombre?, estado, etapa, avance, bocetoUrl?, personaje?, error? }` con `estado` ∈ `estilizando` · `boceto-listo` · `modelando` · `esqueleto` · `animando` · `listo` · `fallido`; `personaje = { url, clipsExtra?, alto }`.
- `POST /api/tripo/personajes/:id/boceto` (`descripcion?`) → repite el boceto.
- `POST /api/tripo/personajes/:id/confirmar` (`{ nombre }`) → modelo, esqueleto y animaciones.
- `GET /api/tripo/personajes` → los listos (la biblioteca «mis personajes»).
- `GET /api/tripo/personajes/:id/boceto.png`, `.../modelo.glb`, `.../extras.glb`; `DELETE /api/tripo/personajes/:id`.

## Criterios de aceptación

- [ ] Subo una foto, veo el boceto en ~30 s, puedo repetirlo o aprobarlo.
- [ ] Al aprobar veo el avance por etapas y al terminar manejo ese personaje (caminar, correr, saltar, sentarse) sin recargar.
- [ ] El personaje queda en «mis personajes»; al volver a entrar la sala lo recuerda.
- [ ] En el onboarding, el paso «Tú» ofrece armar el avatar de bloques o crear uno desde una imagen, y el resto del flujo (agentes, entrar) sigue igual.
- [ ] Un proceso interrumpido (recarga, cierre) se retoma; un fallo de Tripo deja un mensaje y no cobra de más.
- [ ] Sin clave de Tripo, la opción avisa y el resto funciona. En modo simulado todo el flujo corre sin gastar.
- [ ] La clave no aparece en ninguna respuesta; el servidor no pasa los topes diarios.

## Pre-mortem

- **Caminos**: crear desde onboarding, crear desde la sala ya armada, elegir uno de la biblioteca, recargar a mitad, borrar el que está en uso (vuelve al de bloques).
- **Fallas**: Tripo caído o lento, tarea fallida en cualquiera de las 4 etapas (se reintenta la etapa, no todo), sin créditos, imagen inválida (tipo, tamaño, proporción fuera de 1/3–3), foto sin persona (el boceto sale raro: el usuario lo rechaza, costó 5).
- **Invariantes**: la clave nunca sale del servidor; nunca se gasta más que el tope diario; nunca se pasa a modelar sin una confirmación explícita; un GLB solo se carga desde el propio servidor.
- **Simetrías**: lo que vale para el personaje de catálogo (`?personaje=<id>`) vale para el generado (física, asientos, cámara, mascota).
- **Reutilización**: `servidor/tripo/{cliente,trabajos,uso,simulado}.ts`, `construir/generar/{cliente,estado,flujo,pendiente}.ts`, `PersonajeModelo.tsx`, `creacion/personajes.ts`.
- **Consumidores**: `personajeDeBusqueda`, `Crear.tsx` (prop `personajeModelo`), paso `Personaje.tsx` y `estadoFlujo.ts`.
- **Datos reales**: salas y atuendos ya guardados en `localStorage` siguen abriendo con el avatar de bloques.
- **Variantes**: `SALA_SIMULADA=1`, sin clave, movimiento reducido, teléfono.
- **Afirmaciones**: README del servidor y `modelos-tripo.md`.
- **Privacidad**: la foto sale hacia Tripo; la interfaz lo dice antes de subirla. La foto original no se conserva después del boceto.

## Fuera de alcance

- Que los invitados vean el personaje por red; cuentas, cobro y almacenamiento en la nube.
- Editar el personaje por partes (ropa, colores) después de generado.

## Cierre verificado (17-nov, tarea 3: flujo en onboarding, sala y biblioteca)

Todo en modo simulado (`SALA_SIMULADA`): no se llamó a Tripo ni se gastó nada.

- **Paso «Tú»** con tres pantallas siempre visibles: Armar avatar (el vestidor, intacto), Desde imagen y Mis personajes.
  Desde imagen: foto o dibujo, subir (arrastrar, elegir archivo o galería/cámara en teléfono), «algo que quieras que se
  note», aviso de que la imagen se envía a Tripo y cupo del día, boceto grande en el escenario con «Me gusta, crear» /
  «Probar otro», avance por etapas, personaje vivo en el vestidor (girar, saludar, celebrar) y «Usar a …».
- **No bloquea**: durante el modelado se puede seguir a Agentes y Entrar; al terminar se avisa y pasa a usarse sin recargar.
- **Persistencia**: el elegido y el proceso en curso viven en `localStorage` (no en el documento de la sala: ver README de
  `creacion/pasos`). Recarga a mitad (boceto sin decidir, generando), personaje borrado en el servidor (404) y
  `?personaje=<id>` ganando sobre lo guardado, comprobados en navegador.
- **En la sala**: botón «Mi personaje» junto a «Construir» (para invitados no aparece): elegir otro, crear uno o borrar
  el generado (con confirmación; si estaba en uso se vuelve a bloques). La altura la da el servidor (`alto`).
- **Pruebas**: `src/creacion/personaje/*.test.ts` (cliente, reductor, acciones, pendiente, elegido, biblioteca, textos):
  120 pruebas; `vitest run src/creacion`: 573 verdes; typecheck y eslint de `apps/lab` y `packages/oficina` limpios.
- **Pendiente / límites**: falla en una etapa (reintento sin volver a pagar) y servidor sin clave probados con
  servidores simulados con falla inyectada; la falla real de Tripo, la foto real y el modelado real no (no se han
  probado contra el Tripo real). Tras recargar, un boceto de «dibujo» ofrece «Probar otro» y el servidor responde
  que no se puede (la vista del servidor no trae el modo). Un fallo posterior a la aprobación que se abandona queda en el
  servidor sin biblioteca ni cupo devuelto.
