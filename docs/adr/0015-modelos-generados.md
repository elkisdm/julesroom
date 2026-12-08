# ADR-0015 — Modelos GLB generados para piezas puntuales

Estado: propuesto. Fecha: 2026-11-17.

## Contexto

`packages/oficina/docs/adr/002-mansion.md` y `packages/oficina/docs/adr/001-render-y-rendimiento.md` descartaron los modelos GLB y la generación con IA por costo, memoria y carga, y el ADR-0018 mantuvo el motor de bloques con la misma razón. La colaboración con Tripo AI pide mostrar mascotas, personajes visitantes y muebles pedidos por el usuario («pídelo y aparece»), que hoy no pueden existir como geometría por código y para los que no hay ningún cargador de GLB.

## Decisión

Se admiten modelos GLB generados solo para piezas puntuales: mascotas, personajes visitantes y muebles pedidos por el usuario. El resto del mundo sigue siendo procedural. Condiciones:

- **Origen propio**: un GLB se carga únicamente desde el propio servidor (ruta relativa o mismo origen); nunca desde otro host, `data:`, `blob:` ni `javascript:`.
- **Normalización**: todo modelo pasa por `render/modelos/normalizar.ts` (frente al +Z del mundo, escala en metros, base en y=0, centrado) y por `acordarMateriales` (material estándar, mate, sin metal ni emisión) para no desentonar con el mundo de bloques.
- **Tope de triángulos por modelo**: valor inicial 15.000 para muebles y 30.000 para personajes, parametrizable.
- **Licencia**: los GLB no se versionan en el repositorio (salvo las cuatro mascotas, ver la nota del 2026-12-08) mientras no se revisen los términos de licencia del generador; viven en una carpeta ignorada por git.
- **Presupuesto de dibujo**: se mantiene el de los ADR previos (la sala no pasa de 150 llamadas de dibujo con 1 mascota y 3 personajes); cada modelo con esqueleto queda fuera de las instancias de personas y aporta pocas llamadas.
- Caché por URL con conteo de referencias y liberación de geometrías, materiales y texturas al llegar a cero.

### Formato de guardado v3 (extiende el ADR-0012)

- Un objeto generado es un tipo de catálogo creado en ejecución: su `tipo` es `gen:<id del modelo>` (24 hexadecimales) y su ficha se deriva de `{ nombre, url, ancho, fondo, alto }` (medidas en metros, de 0,1 a 4 por lado; caja única; sin `sentable`; la regla general del suelo decide si se pisa). Se agrupan en la categoría «Generados». Valores iniciales parametrizables en `PARAMETROS_GENERADOS` (`editor/limites.ts`): 12 tipos distintos por sala, nombre de hasta 60 caracteres.
- `SalaGuardada` gana `generados?: Record<string, { nombre, url, ancho, fondo, alto }>`. `serializarSala` escribe la versión 3 solo si algún objeto usa un modelo generado y guarda únicamente los que se usan; sin ninguno sale la versión 2 idéntica a la de antes. Leer v1, v2 y v3 sigue funcionando; una versión mayor se rechaza.
- La `url` de un generado solo vale si es exactamente `/api/tripo/objetos/<id>/modelo.glb` con el mismo id del modelo (ruta relativa del propio servidor): cualquier otra se rechaza al registrar y se descarta al leer.
- **Regla de descarte al cargar**: un tipo que no se resuelve nunca rompe la carga. `parsearSala` descarta los objetos de tipo desconocido, los generados con ficha inválida (junto con sus objetos) y los que pasan del tope, y los informa en `descartados` (`cargarSala` los entrega como avisos). `validarSala` sigue siendo estricta: valida el documento ya saneado y el paquete `mundo` del invitado.
- El registro de tipos generados es de módulo y lo consulta `tipoObjeto` después del catálogo estático. `parsearSala` no lo toca: quien abre una sala llama a `activarGenerados(sala.generados)`, que reemplaza los tipos de la sala anterior; `agregarGenerado` registra el modelo recién creado.

## Consecuencias

- Aparece el primer cargador de GLB y un caché que hay que mantener; un modelo mal liberado es una fuga de memoria de GPU.
- Los modelos generados pueden variar en estilo y calidad; la normalización y los materiales acotan la diferencia, no la eliminan.
- El tope de triángulos y de llamadas de dibujo limita cuántas piezas generadas caben en una sala.
- Sin los GLB en el repositorio, una sala con piezas generadas no se reproduce desde un clon limpio; la sala sigue abriendo sin ellas.
- Los documentos que afirman «modelos generados por código» (README, ADR-0021, catálogo) deben matizarse.

## Alternativas consideradas

- **Seguir 100 % procedural**: cero costo y estilo coherente, pero no permite el «pídelo y aparece» ni mascotas o personajes con esqueleto propio.
- **Versionar los GLB en el repositorio**: reproducible, pero el repositorio es público y los términos de licencia del generador no están revisados.

## Nota del 2026-12-08: las cuatro mascotas se versionan

Las páginas de ayuda de Tripo (`https://www.tripo3d.ai/help/privacy-policy/how-to-use-tripo-models-commercially` y `https://www.tripo3d.ai/help/privacy-policy/can-i-use-models-commercially`) indican que lo generado con un plan de pago o por la API puede usarse y redistribuirse por quien lo generó. Con eso, el dueño del proyecto decidió versionar las cuatro mascotas (`husky.glb`, `bug.glb`, `pato.glb` y `robot.glb` en `apps/lab/public/modelos-generados/`); el `.gitignore` de esa carpeta deja pasar exactamente esos cuatro archivos y sigue ignorando cualquier otro `.glb`.

No se leyeron los términos legales completos de Tripo, solo esas dos páginas de ayuda: quien republique o adapte estos modelos debe revisarlos. Los modelos de personas y los objetos que genera cada usuario siguen fuera del repositorio.
