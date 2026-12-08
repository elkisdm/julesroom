# Modelos generados

Aquí viven los GLB de las mascotas de la sala (`husky`, `bug`, `pato`, `robot`) y los de los personajes y
visitantes fijos que agregues a `src/creacion/personajes.ts` y `visitantes.ts`. Se generaron con la API de
Tripo (texto o imagen a 3D, con esqueleto y animaciones).

- Las cuatro mascotas **sí se versionan**: el `.gitignore` de esta carpeta deja pasar exactamente `husky.glb`,
  `bug.glb`, `pato.glb` y `robot.glb`. Las páginas de ayuda de Tripo indican que lo generado con un plan de
  pago o por la API puede usarse y redistribuirse por quien lo generó (nota del 2026-12-08 en
  `docs/adr/0015-modelos-generados.md`, que también dice qué no se revisó).
- Cualquier otro `.glb` que pongas aquí **no se versiona**: `.gitignore` lo ignora (los modelos de personas
  quedan fuera del repositorio).

Sin un GLB la sala funciona igual: la mascota o el visitante simplemente no se dibuja.
La lista de mascotas disponibles y sus alturas está en `apps/lab/src/creacion/mascotas.ts`; se eligen con
`?mascota=husky` (también `bug`, `pato` o `robot`).
