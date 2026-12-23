# OSU · Órdenes de producción

Programación semanal de producción por puntos para **Salas**, **Colchones** y **Base camas**.

| Capa | Dónde | Qué hace |
|---|---|---|
| Memoria | Google Sheet `Esencial.osu 2` | Pedidos y detalle (los de AppSheet) + hojas nuevas `OP_*` |
| Cerebro | Apps Script (`apps-script/`) | API JSON, clasificación por puntos, orden por área en PDF, correo |
| Vista | GitHub Pages (`docs/`) | Pedidos a la izquierda, semana Lun–Sáb a la derecha, arrastrar y soltar |

## Cómo funciona

1. **Pedidos pendientes**: se leen de `solicitudpedid` / `Osu-colchones` / `Osu Base camas`. Solo se excluye un pedido
   si alguno de los valores de su Estado (AppSheet los separa por coma) es **exactamente** *Entregado* o *Entregada*
   (`OP_Config › ESTADOS_EXCLUIDOS`). *Producido( No entregado)*, *En proceso*, *Se envio la orden…* o sin estado sí aparecen.
   El estado actual (último valor) se muestra en la lista y en el calendario, con filtro por estado.
   Sus productos salen de `Detalle solicitud` / `Detalle Osu-colchones` / `Detalle Base camas` (columna `# solpe` = `IDpedido`).
2. **Puntos**: cada producto cae en una categoría (`OP_Categorias`, valores de OPD.xlsx; *Refacción* de salas = Sala Grande, 2 pts;
   *Accesorios* —cojines, bastidores, almohadas, forros— 0,2 pts en salas y base camas).
   Puntos = puntos de la categoría × unidades programadas.
   - Se clasifica primero por la memoria `OP_Productos` (producto exacto → categoría), luego por palabras clave.
   - En la web se puede cambiar la categoría; el cambio se **recuerda** para ese nombre de producto.
   - Desde el **calendario** (botón de puntos en cada tarjeta) se cambia la categoría o se ajustan a mano los puntos por
     unidad de ese producto (todas sus partes); la capacidad del día se recalcula. Un ✱ marca puntos ajustados a mano.
     Para cambiar el valor de una categoría para todos los productos (p. ej. Prestige = 5), se edita `OP_Categorias`.
3. **Capacidad por área**: `Operarios × MetaDiaPuntos` (o `CapacidadFija`) en `OP_Areas`. Cada día muestra
   *Disponible / Capacidad máxima alcanzada / Sobrecupo*.
   - **⚙ Condiciones** (barra de capacidad, arriba): recuadro para editar desde la web operarios, meta, capacidad fija,
     responsable, correos y las categorías (nombre, puntos, máx/día, palabras clave, orden; agregar/quitar). Guarda en
     `OP_Areas` y `OP_Categorias`; opcionalmente recalcula lo ya programado (respeta los ajustes manuales ✱).
4. **Programación por partes**: al arrastrar un producto con varias unidades, la web pregunta cuántas van ese día
   (atajos: *Todo*, *Lo que cabe hoy*, *Solo 1*); el resto queda pendiente en la lista. Cada parte es una fila en
   `OP_Asignaciones`. Se puede mover de día (si ya hay otra parte del mismo producto ese día, se juntan),
   cambiar su cantidad con ✎, quitarla con × y marcarla *Terminado* con ✓. Nunca se programan más unidades que las del pedido.
5. **Buscador de programados**: sobre el calendario; busca por pedido, cliente o producto en todas las semanas,
   resalta las tarjetas de la semana visible y con un clic salta al día donde quedó programado.
   Los días son anchos (tarjetas en dos columnas) con barra de desplazamiento horizontal.
   Cada tarjeta programada muestra la **fecha de entrega** del pedido (la actual de AppSheet) comparada con el día
   programado: verde *a tiempo*, naranja *justo* (0–2 días antes), rojo *⚠ tarde N días*, o *Sin fecha de entrega*.
6. **Orden de producción del área**: botón *Orden de producción* → un día o la semana (una hoja por día) con lo que el
   área debe producir y por lo que responde, con el rótulo del formato (logo Osuhome, código, versión, emisión, fecha y
   No. Orden consecutivo), columnas *Hecho ✓* y *Observaciones*, y firmas *Entrega producción / Recibe área*.
   - *PDF + correo*: se guarda en Drive y se envía (correos de `OP_Areas` o `OP_Config`).
   - *Imprimir aquí*: imprime desde el navegador (carta horizontal).
   Cada orden queda registrada en `OP_Ordenes`.
7. **Control (cruce AppSheet ↔ producción)**: botón *Control* (con un contador rojo de lo que falta). Compara, producto
   por producto y en las tres áreas, lo pedido en AppSheet (no entregado) con lo programado (`OP_Asignaciones`) y con las
   órdenes generadas/impresas (`OP_Ordenes`):
   - **Sin programar**: está en AppSheet y no se ha programado ninguna unidad.
   - **Parcial**: faltan unidades por programar.
   - **Programado (sin orden)**: todo está en el calendario, pero la orden de algún día aún no se ha generado ni impreso.
   - **En orden**: todo salió en órdenes de producción con número.
   Muestra % de unidades programadas por área, puntos pendientes, pedidos con entrega vencida sin programar, filtros y
   un botón *Programar →* que lleva al pedido. La hoja **`OP_Cruce`** guarda el mismo cruce en el Sheet: se actualiza
   desde la web (*Actualizar hoja OP_Cruce*) y cada hora si se corre una vez `instalarCruceAutomatico`.

8. **Control de remisiones**: botón *Remisiones* (contador rojo = producidos sin remisión). Cruza los pedidos que ya están
   en la programación (todas las áreas, también los ya *Entregados* en AppSheet) con la hoja **`Repositorio remisiones`**
   (`OP_Config › HOJA_REMISIONES`). Esa hoja no tiene columna IDpedido: el N° de pedido se toma de `idremisiones`
   (`616`, `2992 , 2989` = dos pedidos, `1001-2` = 2.ª entrega del 1001, ceros a la izquierda ignorados) y, si no, de los
   comentarios (`OP 784`, `OP#2981`, `O. P. 1419`), respetando la *Línea productiva* (Salas / Colchonera / Base camas).
   - **Sin remisión**: ya se produjo (día anterior a hoy) y no hay remisión. Muestra cuántos días lleva.
   - **Producción hoy · sin remisión**: se produce hoy y aún no hay remisión de salida.
   - **Remisión parcial**: tiene remisión, pero hay días producidos después de la última.
   - **Aún en producción**: sus días programados son futuros.
   - **Con remisión**: muestra N°, fecha, 📷 si tiene foto y el comentario.
   Abajo lista las remisiones que no corresponden a ningún pedido (claves de AppSheet, espumera, entregas sin código).
   **Generar la remisión**: botón *🧾 Remisión* en cada fila (o *+ Nueva remisión* con área y N° de pedido). Trae el cliente,
   el medio de pago (del pedido), cédula, celular, dirección y ciudad (hoja `Clientes`, cruzada por nombre) y los productos
   del detalle con su *Valor venta* como valor unitario; todo se puede corregir antes de imprimir (cantidades para entregas
   parciales, líneas extra, mostrar u ocultar valores, observaciones). Se imprime con el formato del talonario (original y
   copia en una hoja carta, fondo blanco) con número consecutivo propio, registrado en **`OP_RemisionesEmitidas`**
   (`OP_Config › REMISION_INICIAL` para continuar la numeración del talonario). Una remisión impresa cuenta como remisión
   en el control. Datos de la empresa en `OP_Config` (`EMPRESA_NIT`, `EMPRESA_DIRECCION`, `EMPRESA_TELEFONO`, `EMPRESA_WEB`).
   La hoja **`OP_Remisiones`** guarda el mismo control (botón en el tablero y cada hora con `instalarCruceAutomatico`).

9. **Reporte de programación**: botón *Reporte* (pantalla completa con vista previa en vivo: arriba el periodo y las
   áreas, luego una *vista rápida* por área con indicadores y barras de puntos por día contra la capacidad, y abajo el
   documento exactamente como se imprime). Periodo rápido (esta semana, últimas 2/3/4 semanas, este mes, mes
   anterior) o fechas libres, y áreas. Sale un documento imprimible (carta horizontal): resumen por área (días con
   programación, órdenes generadas, pedidos, productos, unidades, terminadas ✓, puntos, capacidad del periodo y % de uso)
   y el detalle día por día con No. de orden, pedido, cliente, producto, cantidad, puntos, fecha de entrega, estado en
   AppSheet, **comentarios del pedido** (columna *Comentarios* de salas y base camas, *Comentarios u observaciones* de
   colchones: ahí se anotan las actualizaciones de estado), si quedó terminado y si tiene remisión impresa. *Descargar Excel (CSV)* baja las mismas filas para Excel.

10. **Propuesta de programación (optimización de tiempos)**: botón *⚡ Proponer programación* sobre el calendario.
    Toma lo pendiente del área, lo ordena por **fecha de entrega** (vencidos primero) y llena los días hacia adelante
    (desde mañana, sin domingos y opcionalmente sin sábados) respetando la capacidad diaria, el máx/día de cada categoría y
    lo ya programado; un producto con varias unidades puede quedar repartido en varios días. Para cada producto calcula
    **cuándo sale** = día en que se empieza + *días de producción* de su categoría (columna `DiasProceso` de
    `OP_Categorias`, editable en ⚙ Condiciones; 5 por defecto) − 1, en días hábiles, y lo compara con la fecha de entrega:
    🟢 a tiempo, 🟠 justo, 🔴 tarde N días. Muestra hasta cuándo queda copada la producción y una tabla *"si entra hoy un
    pedido nuevo, ¿para cuándo sale?"* por categoría. Nada cambia hasta **Aplicar** (todo o lo seleccionado), que programa en
    lote (`asignarVarios`).

## Reportes

Botón **Reportes**: *Reporte general* (programación por periodo, resumen y detalle día por día) y *Reporte de entregas* (pedidos cuya fecha de entrega proveedor a cliente = día programado + 1 cae en el periodo: hoy, mañana, semana…; una hoja por día, por área, con terminado, fecha pactada, remisión y casillas de despacho).

## Prioridad

Cada parte programada tiene prioridad Máxima / Media / Baja (automática por el margen con la fecha de entrega, o fijada a mano desde la tarjeta). Las órdenes y el reporte salen ordenados por prioridad, con el recuadro *EMPEZAR POR*.

## En proceso

Botón **En proceso**: casillas por producto pendiente con los materiales de su área (OP_Componentes); las marcas se guardan en OP_Avance. Filtros por lo que falta, alerta ⚠ si ya está programado y le falta material, impresión y CSV.

## Instalación

Guía detallada paso a paso y archivos listos para subir: carpeta `entrega/` (`GUIA_INSTALACION.md`).

### 1. Apps Script
1. Crear un **proyecto nuevo e independiente** en https://script.google.com (no hace falta vincularlo al Sheet: lo abre por ID).
2. Pegar `apps-script/Code.gs` (y en Configuración del proyecto activar "Mostrar appsscript.json" y pegar `apps-script/appsscript.json`).
3. Ejecutar **`setup`** una vez (pide permisos). Crea `OP_Config`, `OP_Areas`, `OP_Categorias`, `OP_Productos`,
   `OP_Asignaciones`, `OP_Ordenes`. **No toca** las hojas de AppSheet y no pisa hojas que ya existan.
4. Revisar `OP_Config` (token, correos), `OP_Areas` (operarios reales y responsable) y `OP_Categorias`.
5. **Implementar › Nueva implementación › Aplicación web** — ejecutar como *yo*, acceso *cualquier usuario*. Copiar la URL `/exec`.
   (Cada cambio al código requiere *Gestionar implementaciones › Editar › Nueva versión*.)

### 2. Web (GitHub Pages)
1. Subir este repo a GitHub → **Settings › Pages** → Branch `main`, carpeta `/docs`.
2. Abrir la página → ⚙ → pegar URL `/exec`, el `API_TOKEN` de `OP_Config` y tu nombre.
   Sin URL la página corre en **modo demo** con datos ficticios.

## Hojas `OP_*`

| Hoja | Columnas |
|---|---|
| OP_Config | Clave, Valor, Descripcion (`API_TOKEN`, `ESTADOS_EXCLUIDOS`, `CORREOS_PDF`, `CARPETA_PDF_ID`, `EMPRESA`, `FORMATO_TITULO`, `FORMATO_SUBTITULO`, `FORMATO_CODIGO`, `FORMATO_VERSION`, `FORMATO_EMISION`) |
| OP_Areas | Area, Operarios, MetaDiaPuntos, CapacidadFija, Responsable, Correos |
| OP_Categorias | Area, Categoria, Puntos, MaxDia, PalabrasClave (separadas por `\|`, se evalúan en orden), Orden, DiasProceso (días de producción; vacío = 5) |
| OP_Productos | Area, Producto, Categoria (memoria de clasificación) |
| OP_Asignaciones | IDAsignacion, Area, IDpedido, IDdetalle, Cliente, Producto, Descripcion, Cantidad, CantidadPedido, Categoria, PuntosUnit, PuntosTotal, Fecha, FechaEntrega, Estado, Usuario, Actualizado, Prioridad (Máxima/Media/Baja; vacío = automática según la fecha de entrega) |
| OP_Cruce | Reporte (se reescribe): Área, N° Pedido, Cliente, Estado AppSheet, F. Entrega, Producto, Cantidad, Programadas, Pendientes, Días (No. Orden), Situación |
| OP_Remisiones | Reporte (se reescribe): Área, N° Pedido, Cliente, Estado AppSheet, F. Entrega, Días producción, Unidades, Remisiones (fecha), Días sin remisión, Situación |
| OP_RemisionesEmitidas | NoRemision, Area, IDpedido, Cliente, Fecha, Items, Unidades, Total, Datos (JSON de lo impreso), Generada, Usuario |
| OP_Componentes | Area, Componente, Orden (materiales del módulo *En proceso*; se crea sola con Salas: Tela pedida, Tela cosida, Esqueleto · Colchones: Tapas, Fuelles, Bandas · Base camas: Tela, Esqueleto, Estructura) |
| OP_Avance | Area, IDpedido, IDdetalle, Producto, Componente, Tiene (Sí/No), Usuario, Actualizado (una fila por producto y material) |
| OP_Ordenes | NoOrden (consecutivo, uno por área y día), Area, Fecha, Items, Puntos, URL_PDF, EnviadaA, Generada, Usuario |

Área = `salas` · `colchones` · `basecamas`.

## Cupos apartados por comercial (OP_Reservas)

Los asesores usan el **Calendario comercial**, que es otro repositorio y otro Apps Script. Ahí ven esta
programación sin poder editarla y pueden **apartar cupos**, que se guardan en la hoja `OP_Reservas`.

En el calendario de producción cada cupo aparece como una tarjeta amarilla punteada (🔖 Cupo apartado).
- Cuenta en el total y la capacidad del día, en la advertencia de sobrecupo y en "Proponer programación".
- **Usada**: ya programaste ese pedido y el cupo se libera. Si la reserva tiene N° de pedido, se cierra sola cuando programas ese pedido en el área.
- **Liberar**: cancela la reserva. El asesor la ve como Liberada.
- No sale en la orden de producción ni en los reportes, porque todavía no es un pedido.
