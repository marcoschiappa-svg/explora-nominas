### SEÑALIZACIÓN DE LA VERSIÓN ACTUAL - MANTENER ACTUALIZADO

VERSION_ACTUAL: 1.2.8

# Changelog — Portal Explora

Versionado semántico: **MAYOR.MENOR.PARCHE**

- **PARCHE** (x.x.N): fixes, detalles, cambios menores
- **MENOR** (x.N.x): nuevas funciones, cambios medianos
- **MAYOR** (N.x.x): reescritura completa del portal, o una decisión de gran impacto

Cada versión, además de esta entrada, se marca con un tag de git con el
formato `Portal-vX.Y.Z` (por ejemplo `Portal-v1.0.1`).

Las versiones más nuevas van arriba.

---
## Sin publicar

### v1.2.8 — Tarifario: pendientes sin forma de aprobarse

**Síntoma.** En Tarifario → Actualizaciones (solo admin) había maestras con
`pendiente` sin ninguna forma de aprobarlas ni descartarlas. En producción, 48,
venidas de restaurar la versión "Foto previa a CATAMP (15/12/2026)".

**Causa raíz.** `paso` era estado local y arrancaba siempre en 1; Aprobar/
Descartar solo existen en el Paso 3, al que solo se llegaba desde
`generarPendientes()`. Restaurar no cambiaba de paso, y al recargar o volver
otro día los pendientes quedaban inaccesibles. Además `cargarPendientes()` pisa
sin avisar el `pendiente` existente y `aplicarIndicador()` calculaba sobre
`tarifa_vigente` con pendientes sin resolver.

**Decisión de diseño (bloqueo).** Mientras exista al menos una maestra con
`pendiente`, no se puede generar otra tanda, ni por indicador ni por
restauración: primero se aprueba o se descarta. El paso se deduce de los datos
(con pendientes, siempre Paso 3).

**Archivos.**

- `src/logica-tarifario.js`: `hayPendientes(rutas)`; `aplicarIndicador` y
  `restaurarVersion` lo rechazan sin escribir nada.
- `src/pages/nuevo-tarifario/Actualizaciones.js`: paso deducido de los datos,
  "Restaurar" y "+ Aplicar otro indicador" bloqueados con pendientes,
  `pendBusy` contra doble click, indicador de pasos clickeable solo en el 3.
- `src/logica-tarifario.test.js`: tests de `hayPendientes` y del rechazo.
- `NuevoTarifario.js` no cambia: el aviso lleva a la pestaña, que abre en el Paso 3.

**Pruebas manuales.**

1. Con los 48 pendientes de producción, Tarifario → Actualizaciones abre en el Paso 3 con los 48 y los botones Aprobar/Descartar.
2. Click en el aviso "48 tarifas pendientes de aprobación" desde otra pestaña: cae en el Paso 3.
3. Con pendientes, los "Restaurar" están deshabilitados y no se ve "+ Aplicar otro indicador".
4. Aprobar todos: desaparece el aviso, vuelve al Paso 1 y el Registro vigente muestra las tarifas nuevas.
5. Sin pendientes: Indicador → Vista previa → Volver no escribe nada.
6. Sin pendientes: Generar pendientes → Paso 3; recargar → sigue en el Paso 3.
7. Sin pendientes: Restaurar una versión → Paso 3 con las rutas restauradas.
8. Descartar todos → vuelve al Paso 1 y las tarifas vigentes no cambian.

### v1.2.7 — Tarifario: el comercial genera, edita y desactiva sus rutas derivadas

**Síntoma.** El comercial veía las rutas derivadas pero no podía generar
ninguna: sin la pestaña "Generar derivada", y el guardado exigía rol
administrador o coordinador.

**Causa raíz.** El chequeo de rol de `crearRutaDerivada` y las reglas de
`rutas` se escribieron cuando la derivada era solo del coordinador; al abrir la
lectura al comercial no se abrió la escritura.

**Qué cambió (cambio de permisos).**

- El rol **comercial** puede generar y guardar rutas derivadas, y editar o
  desactivar **las suyas**, con las mismas condiciones que el coordinador (el
  admin sigue pudiendo con todas). Las derivadas de otros las ve en solo
  lectura.
- `logica-tarifario.js`: `exigirCoordinadorOAdmin` pasa a
  `exigirPuedeGenerarDerivada` (admin, coordinador o comercial) y se exporta
  `puedeGenerarDerivada(usuario)`, que usa la pantalla para mostrar la pestaña.
- `firestore.rules.produccion`: nueva `generaDerivadas()` (coordinador o
  comercial); `create` y `update` de `rutas` la usan. `historial`, `tarifas` y
  `rutas_versiones` no cambian.
- **Sigue siendo solo del admin:** crear y editar maestras, Actualizaciones,
  versiones, pendientes e indicadores. El comercial consulta el Registro
  vigente en solo lectura.
- Tests: `src/logica-tarifario.test.js` y `reglas-tests/tarifario.reglas.test.js`.

**Requiere publicar `firestore.rules.produccion` en staging y en producción.**
Sin las reglas publicadas, el comercial ve la pestaña "Generar derivada" pero
el guardado rebota con `permission-denied`.

**Cómo verificar.** Como comercial: generar una derivada y verla en "Rutas
derivadas"; abrirla, editarla y desactivarla; abrir una de otro usuario (solo
lectura); en Registro vigente no aparecen "+ Nueva ruta maestra", la pestaña
Actualizaciones ni acciones de edición.

### v1.2.7 — Lecturas compartidas y caché persistente de Firestore

**Síntoma.** `explora-portal` superó la cuota diaria gratuita de Firestore:
114k lecturas contra 1k escrituras en un día.

**Causa raíz.** La navegación del portal es por estado (`modulo` en `App.js`):
cada pantalla abría `onSnapshot` sobre colecciones COMPLETAS al montarse y las
cerraba al salir, así que volver a entrar releía todo (Programación sola son 10
colecciones enteras, Pedidos 9). Además Firestore se inicializaba sin caché
persistente: cada F5 o pestaña nueva también releía todo.

**Qué cambió.**

- Nuevo `src/suscripciones-compartidas.js`: catálogo fijo de 13 consultas
  (mismas colecciones, `where` y `orderBy` que antes; sin índices nuevos ni
  cambios de reglas) y un almacén con una sola suscripción viva por consulta,
  compartida entre pantallas. Al salir de la última pantalla que la usa, la
  suscripción sigue viva 10 minutos: si se vuelve a entrar antes, no se relee
  nada. Hook `useColeccionCompartida(clave | null)`.
- Pedidos, Programación, Organizaciones (pantalla, ficha y gestión de
  domicilios), Productos, Calendario operativo, Usuarios (`organizaciones`, y
  `usuarios` completa para el admin; la consulta filtrada del transportista
  queda igual) y Seguimiento (admin/coordinador) leen del almacén. Lo que
  ven y hacen las pantallas no cambia. Los listeners filtrados (por
  organización, pedido, DNI, etc.) quedan como estaban.
- Seguimiento, para admin/coordinador: lee `viajes`, `organizaciones` y
  `usuarios` del almacén y separa en memoria vivos (RECIBIDO/EN_VIAJE),
  historial (FINALIZADO) y transportistas. El transportista que ve solo su
  empresa sigue exactamente igual.
- `src/firebase.js`: caché persistente en IndexedDB compartida entre pestañas
  (`persistentLocalCache` + `persistentMultipleTabManager`). Sin IndexedDB
  (p. ej. navegación privada de Firefox) el SDK cae solo a caché en memoria y
  el portal funciona como antes.
- Nuevo `src/cerrar-sesion.js` (`cerrarSesionCompleta`): el logout cierra las
  suscripciones, hace `signOut`, termina Firestore, borra la caché local y
  **recarga la página**. `App.js` además cierra todas las suscripciones cuando
  Auth informa que no hay usuario o que cambió el uid.
- Logout desde otra pestaña: las demás pestañas que tenían una sesión cargada
  **se recargan solas** y quedan en Login con Firestore nuevo (sin esto,
  quedaban con Firestore terminado y había que apretar F5 para volver a
  entrar). La pestaña que cierra la sesión no recarga a mitad del proceso
  (bandera en `cerrar-sesion.js`), y no recargan la carga inicial en Login ni
  el login rechazado por falta de acceso (se sigue viendo el mensaje).
- Tests: `src/suscripciones-compartidas.test.js`.

**Cómo verificar.** En la consola del navegador:

1. `exploraLecturasReiniciar()`.
2. Entrar a Programación, volver a Home, entrar a Pedidos y otra vez a
   Programación.
3. `exploraLecturas()` muestra una tabla por colección con una sola lectura
   completa de cada una (más los cambios reales que hayan llegado), no una por
   visita.
4. F5 en Programación y `exploraLecturas()` de nuevo: suma solo lo que cambió
   en el servidor, no las colecciones enteras.

El contador es una **aproximación** (documentos recibidos del servidor por las
suscripciones compartidas), no la facturación real: el número de verdad está
en la consola de Firebase → Firestore → Uso.

**Limitaciones conocidas.**

- Las pestañas que se enteran de un logout (hecho en otra pestaña, o por sesión
  vencida/revocada) se recargan: lo que se estuviera escribiendo en un
  formulario se pierde (antes también, al pasar a Login).
- Cerrar sesión descarta las escrituras hechas sin conexión que todavía no se
  enviaron.
- Si se cierra el navegador sin cerrar sesión, la caché local queda en esa
  máquina hasta el próximo logout.
- Una colección leída sigue suscripta hasta 10 minutos después de salir de la
  pantalla: los cambios de ese lapso se leen igual.
- Para admin/coordinador, entrar SOLO a Seguimiento lee `viajes` completa (con
  cancelados) en vez de dos consultas por estado; combinado con Programación
  se lee una sola vez.

### v1.2.6 — Seguimiento: traza en vivo y estado del seguimiento

**Encuadre inicial del mapa.** En notebooks el mapa quedaba como un recuadro
gris hasta cambiar el zoom del navegador o el tamaño de la ventana: Leaflet
medía el contenedor antes de que tuviera su tamaño final. Ahora el mapa se
re-mide con un `ResizeObserver` (un solo `requestAnimationFrame` pendiente,
ignorando medidas 0) y la vista inicial se aplica en la primera medida válida.
La vista inicial pasa de Argentina entera a **Rosario al centro**, con el zoom
que hace entrar Córdoba, Santa Fe, Paraná y Buenos Aires
(`seguimiento-encuadre.js`, con test; zoom en pasos de 0,25). Mientras el
usuario no mueva el mapa ni seleccione un viaje, cada cambio de tamaño
re-aplica esa vista; "En vivo" la vuelve a aplicar.

**Traza del viaje en curso.** En la prueba del 24/11 el coordinador no vio
ningún recorrido: solo el Historial (viajes finalizados) dibujaba trazas y
ningún viaje llegó a finalizarse desde la app. La traza parcial de un viaje en
vivo se había sacado en el rediseño sin consultarlo. Ahora, al seleccionar un
viaje **En viaje** (tarjeta, alerta o marcador), se dibuja su recorrido hasta
el momento con la "A" en el primer punto, y se actualiza solo a medida que
llegan puntos, sin mover el mapa (encuadra solo la primera vez). Hay una sola
suscripción abierta a la vez y se cierra al deseleccionar, al elegir otro
viaje, al cambiar de pestaña, con "En vivo", cuando el viaje se cierra y al
salir de la pantalla. La primera lectura trae todos los puntos del viaje (hasta
unos 3000 en un día): por eso solo se abre al seleccionar.

**Estado del seguimiento.** TrackEx 1.1.2 informa en cada viaje si el
seguimiento es completo, limitado (solo registra con la app abierta) o sin
permiso de ubicación. La tarjeta muestra "seguimiento limitado" o "sin permiso
de ubicación" y se suman a las alertas, separados de "sin señal". Los viajes
iniciados con la app 1.1.1 o anterior no muestran nada (no informan).

**Historial.** Los recorridos de la app 1.1.1 tenían cada punto dos veces: se
dejan de dibujar los duplicados (mismas coordenadas a menos de 1 s). La tarjeta
muestra la cantidad real de puntos del viaje seleccionado, una vez cargado, en
vez del contador `puntos_registrados` (que sube de más cuando la app reenvía un
lote). Si el recorrido no se puede cargar, aparece "No se pudo cargar el
recorrido". El cierre manual deja el viaje en FINALIZADO, así que esos viajes
también entran al Historial.

- Nuevo: `src/pages/logica-seguimiento.js` (`prepararTraza`, `resumenTraza`,
  `alertaSeguimiento`) y `src/pages/logica-seguimiento.test.js`;
  `src/pages/seguimiento-encuadre.js` y su test (encuadre).
- Modificado: `src/pages/Seguimiento.js`.
- No cambia: reglas, lógica compartida, app.

**Pruebas manuales** (en claro y en oscuro, con un viaje en curso de TrackEx
1.1.2):

1. Notebook (1280x650 y 1366x768) y 1920x1080: el mapa se ve sin gris, con
   Rosario al centro; con zoom del navegador 125 % y 150 % también.
2. Seleccionar el viaje en curso desde la tarjeta: acerca, abre el popup,
   dibuja la traza con la "A" y encuadra la traza.
3. Dejarla abierta unos minutos con el chofer en movimiento: la línea crece sin
   que el mapa se mueva; mover o acercar el mapa a mano y verificar que no
   vuelve a encuadrar.
4. Tocar la tarjeta de nuevo: la traza desaparece. Seleccionar otro viaje: se
   ve solo la traza del nuevo. Seleccionar desde el marcador y desde una alerta:
   igual que desde la tarjeta.
5. Un viaje Recibido no dibuja traza.
6. Con la traza abierta, cambiar a Historial y volver a "En vivo": no queda
   traza y la vista vuelve a Rosario.
7. Cerrar a mano el viaje con la traza abierta: la traza desaparece, el viaje
   sale de "En vivo" y aparece en Historial con su recorrido y la cantidad de
   puntos.
8. Un teléfono sin "Permitir siempre": su tarjeta muestra "seguimiento
   limitado" y aparece la alerta ámbar; sin permiso de ubicación, la roja.
9. Historial: un viaje de la app 1.1.1 dibuja el recorrido sin puntos dobles, y
   la cantidad aparece recién después de cargarlo.

Acompaña a **TrackEx v1.1.2** (app). La línea `VERSION_ACTUAL` se actualiza al
publicar (Procedimiento.md, Paso 9).

**Herramienta nueva: `scripts/asignar-claves-choferes.js`.** Asigna a todos los
choferes activos la contraseña `<primer nombre>2026` (minúsculas, sin acentos,
solo a-z; "Iván Pérez" -> `ivan2026`), para darles acceso a TrackEx v1.1.1. Es
una decisión del responsable **mientras el sistema está en modo de prueba**; el
chofer la puede cambiar desde la app (TrackEx v1.1.1, Frente F). Simula por
defecto (la tabla muestra la contraseña de cada uno y marca con ⚠ los nombres de
una sola palabra o todo en mayúsculas, donde el orden nombre/apellido es
dudoso); con `--ejecutar` cambia la contraseña en Firebase Auth. Incluye a los
que ya iniciaron sesión (los informa aparte: cambiarles la contraseña puede
cerrarles la sesión). Excluye las cuentas sin Auth, deshabilitadas, con un email
distinto de `<dni>@explora-portal.com`, o con un nombre no utilizable. `--dni`
limita a choferes puntuales; `--salida` (opcional, fuera del repo, archivo
inexistente) guarda un CSV. No escribe en Firestore. **Limitación:** la
contraseña es predecible (alcanza con el nombre y el DNI para entrar) y hay que
revisarla al salir del modo de prueba. No cambia el portal, las reglas ni el
Apps Script.

### Cambios que acompañan a TrackEx v1.1.2 — GPS (parte 1: base compartida y reglas)

**Qué se corrigió.** El primer uso real de TrackEx v1.1.1 (24/11/2026, tres
viajes) mostró cuatro defectos de GPS:

- **A — Subida trabada en segundo plano.** El GPS capturó bien con la pantalla
  apagada, pero las escrituras del SDK web de Firestore quedaron pendientes
  horas: 558 puntos de 14:42 a 03:19 llegaron juntos a las 03:20. Causa raíz:
  una escritura del SDK sin confirmar no falla, queda pendiente sin error ni
  log. La app pasará a subir por la API REST con `fetch` y límite de tiempo
  (prompt 2); acá queda construida y testeada esa subida.
- **B — Lotes rechazados enteros (`permission-denied`).** Dos fuentes grababan
  la misma lectura y se disparaban descargas superpuestas con puntos repetidos.
  Causa raíz: `set()` sobre un punto existente es un update, y la regla de
  `gps_puntos` decía `allow update: if false`: un punto repetido rechazaba el
  lote entero. Además, una descarga exitosa vaciaba el buffer completo y perdía
  los puntos de otra descarga en vuelo.
- **C — Seguimiento limitado invisible.** Un teléfono sin permiso de segundo
  plano siguió el viaje solo con la app abierta sin que nadie se enterara.
  Causa raíz: el estado de permisos y servicio vivía solo en el teléfono.
- **D — Hora del punto equivocada.** El punto se sellaba con `new Date()` al
  procesar, no con la hora de la lectura; `precision` y `velocidad` llegaban
  `null`.

**Archivos nuevos.**

- `src/shared/logica-gps.js`: lógica de GPS pura (filtros, buffer por viaje,
  lotes de hasta 200, migración del buffer de la 1.1.1, commit REST,
  clasificación de respuestas) y `crearGestorGPS`, el orquestador con cola
  serial, una sola descarga en vuelo, timeout de 20 s y descarte de viajes
  cerrados y puntos inválidos sin trabar el resto.
- `src/shared/logica-gps.test.js`: unitarios y los escenarios del 24/11 contra
  un servidor falso con la semántica de las reglas, incluidos los datos reales
  de `src/shared/__fixtures__/gps-24-11-2026.json`.
- `src/shared/logica-viajes-seguimiento.test.js`.
- `reglas-tests/gps-y-viajes.reglas.test.js`: 16 casos de reglas contra el
  emulador (`node:test`).

`src/shared/logica-viajes.js` suma `cambiosEstadoSeguimiento`,
`registrarEstadoSeguimiento`, `estadoSeguimiento`, `ETIQUETA_SEGUIMIENTO` y
`COLOR_SEGUIMIENTO`; `registrarPuntos` no cambia (queda para la app ≤ 1.1.1).
`package.json` suma la devDependency `@firebase/rules-unit-testing` 5.0.1 y el
script `test:reglas`.

**Parte 2 (app).** `src/shared/logica-gps.js` suma solo dos funciones puras,
`urlDocumentoRest` y `leerEstadoViajeRest`, para que la app consulte el estado
del viaje por REST (con tres tests nuevos en `logica-gps.test.js`); el resto de
su API no cambia. La app sube por XHR con timeout nativo en vez de `fetch` (ver
`explora-app/CHANGELOG.md`, v1.1.2).

**Cambio de reglas (`firestore.rules.produccion`). Solo agrega permisos.**

- `camposDelChofer()` suma `seguimiento_estado`,
  `seguimiento_permiso_ubicacion`, `seguimiento_permiso_segundo_plano`,
  `seguimiento_notificaciones`, `seguimiento_servicio`,
  `seguimiento_version_app` y `seguimiento_ts`; el update del chofer exige que
  `seguimiento_estado` sea `completo`, `limitado` o `sin_ubicacion`.
- `gps_puntos`: el chofer puede reescribir un punto de su viaje solo si queda
  idéntico. Hace idempotente el reenvío de un lote cuya respuesta se perdió.
  Borrar sigue prohibido.

**Cómo se verifica.** Desde `portal`:

- `CI=true npm test -- --watchAll=false` (todo verde).
- `firebase emulators:exec --only firestore --project demo-explora-reglas "npm run test:reglas"`
  (requiere Java).

**Orden de despliegue.** Primero las reglas: staging y después producción,
siguiendo el Paso 8 de `Procedimiento.md`. Son inocuas para la app instalada:
la 1.1.1 no se ve afectada y deja de tener rechazos por reescritura idéntica
apenas se publiquen. La app 1.1.2 (prompt 2) se publica después.

**Limitación conocida.** `puntos_registrados` es un `increment`: un lote
reenviado suma de nuevo aunque los puntos se reescriban idénticos. El contador
puede quedar por encima de los documentos reales de `gps_puntos`.

---
## v1.2.5 — 11/11/2026 — Programación, Tarifario y Seguimiento

**A — Chofer nominado visible en el modal de Programación.** Cada despacho con
chofer muestra un bloque "Chofer" entre la fila del despacho y los botones:
nombre (resuelto contra `usuarios` por `chofer_uid`; si no hay, "DNI <dni>"),
DNI, "Tractor <patente> · Semi <patente>" y el estado del viaje como pastilla
(`ETIQUETA_VIAJE`), en vez de la línea chica "Chofer <DNI> · … · viaje
RECIBIDO". Lógica pura nueva `nombreChofer()` en
`programacion/logica-vista.js`, con tests. Usa la suscripción a `usuarios` que
la pantalla ya tenía (no suma consultas).

**B — Lista de Programación alineada.** Cada fila pasa a un grid de columnas
fijas (estado | cliente | producto | cantidad | chips | OV/OC); la celda de
chips existe siempre, la cantidad va a la derecha con dígitos tabulares y
cliente/producto largos se cortan con "…" (texto completo al pasar el mouse).

**C — Un solo Tarifario.** Sale el tile del Tarifario legacy; el que antes se
llamaba "Nuevo Tarifario" pasa a llamarse "Tarifario" (mismo `id`
`nuevo_tarifario`, mismos roles: admin, coordinador, comercial). `Tarifario.js`
queda en el repo sin referencias; sus datos no se tocan.

**D — Mapa con Leaflet + OpenStreetMap.** Seguimiento deja Google Maps. La
marca de agua "For development purposes only" la ponía Google porque la clave
no tenía facturación habilitada, no por el código; pasar a Leaflet 1.9.4 con
teselas de OpenStreetMap la elimina sin depender de una clave paga. Mismos
colores y comportamiento de marcadores, popups, traza y marcadores A/B. Modo
oscuro con un filtro sobre las teselas (los marcadores conservan sus colores).
Se pierden el selector de tipo de mapa y la pantalla completa (sin equivalente
directo en Leaflet).

**E — Mapa de tamaño fijo y centrado en Argentina.** Seguimiento ocupa el alto
de la ventana debajo de la barra superior, sin scroll de página; la lista
scrollea sin mover el mapa. La cadena de alto se había vuelto a cortar en
`App.js` cuando la página pasó a "sticky footer"; ahora solo Seguimiento pide
alto fijo y el resto de las pantallas scrollea igual que antes. Al abrir y al
volver a "En vivo" el mapa encuadra Argentina completa.

Sin cambios en el modelo de datos ni en las reglas de Firestore.

**Pruebas manuales (en claro y en oscuro):**
- Programación: un despacho nominado muestra nombre, DNI, patentes y estado
  del viaje legibles. La lista queda alineada en columnas con y sin chips.
- Home: un solo tile "Tarifario" que abre el tarifario vigente, con el mismo
  comportamiento para admin, coordinador y comercial.
- Seguimiento: sin marca de agua; al abrir se ve Argentina completa; la lista
  scrollea sin mover el mapa; no hay scroll de página; redimensionar la
  ventana no deja teselas grises; seleccionar un viaje acerca y abre su popup;
  el historial dibuja la traza con A/B; "volver a vivo" re-centra en
  Argentina.

---
## v1.2.4 — 04/11/2026 — cambios que acompañan a TrackEx v1.1.1

**Textos de los avisos al chofer (TrackEx v1.1.1, Frente C).** Solo cambian
textos y un campo nuevo; **no cambian reglas de Firestore** en este frente, y el
Apps Script solo cambia por el Frente D (más abajo). Los avisos al transportista
quedan como están.

- **Viaje nominado:** la fecha de carga se muestra en `dd/mm/aaaa` ("Carga:
  28/10/2026") y no en ISO. Si no hay fecha válida, se omite ese tramo. El
  conjunto de campos del aviso no cambia.
- **Cancelación:** el aviso al chofer ya no dice "Se canceló el despacho 123"
  (el chofer no ve números de despacho). Ahora identifica el viaje por producto y
  destino, con la fecha de carga y el motivo: "Glicerina · Planta MAPEI Escobar.
  Carga: 28/10/2026. Motivo: Cliente sin espacio".
- **Cambio de destino:** el aviso al chofer ya no menciona el número de pedido;
  usa producto y fecha de carga ("Glicerina · carga 28/10/2026. Nuevo destino:
  ..."). Pasa a ser **un aviso por viaje** (antes, uno por chofer) y lleva el
  campo nuevo `viaje_id`. El aviso de cambio de destino de **una entrega**
  (`editarDestinoEntrega`) también lleva `viaje_id` y dice lo mismo, porque
  ambos usan ahora la misma función de armado del texto.
- **Función nueva `formatoFechaCorta`** en `formatos.js`: `YYYY-MM-DD` →
  `dd/mm/aaaa` sin crear un `Date` (evita el corrimiento de un día por la zona
  horaria). Devuelve `''` si el valor no sirve.

**Avisos al coordinador por demora y finalización (TrackEx v1.1.1, Frente D).**
Apps Script: `Notificaciones.gs` y `Codigo.gs`. Es un **parche que se descarta en
portal v1.2.4**, cuando los avisos pasen a la API de Vercel (fase 4).

- La app TrackEx manda `chofer_demora` y `chofer_finalizo`, pero esas acciones no
  existían en `ACCIONES`: el script respondía "Acción no reconocida" con HTTP 200
  y los avisos nunca salieron.
- `Codigo.gs` registra las dos acciones. `Notificaciones.gs` suma la sección
  "MAILS DEL CHOFER": `enviarEmailChoferDemora` (mail 12),
  `enviarEmailChoferFinalizo` (mail 13) y el auxiliar `bloqueViajeChofer`. Con
  esto son 13 mails.
- Limitaciones: los mails van a `DESTINATARIOS_RESPALDO` más `COPIA_FIJA` (la app
  no manda la lista de coordinadores); el asunto sale con "[—]" porque el viaje
  no tiene la OV; la app v1.1.0 manda un payload más chico y sus mails salen con
  "—" en los campos que faltan.

**Regla nueva de `configuracion_app` (TrackEx v1.1.1, Frente E).**
`firestore.rules.produccion` suma `match /configuracion_app/{docId}` con lectura
que **exige sesión** (`logueado()`; la verificación de versión mínima corre
después del login) y escritura cerrada (el administrador edita el documento
`trackex` desde la consola de Firebase). Una primera versión tenía lectura
pública, pero no pasaba el control del Paso 8 de Procedimiento.md. **Requiere
desplegar reglas en los dos proyectos** (staging y producción). Sin la regla, la
lectura falla y la app simplemente no bloquea.

**Baja de `BorrarDespacho.gs` (Apps Script del Plan de Producción).**
`borrarDespacho` estaba definida dos veces: en `BorrarDespacho.gs` (busca el
marcador viejo `"Pedido:  " + id`) y en `PlanDeProduccion.gs` (busca el marcador
actual `"[ " + id + " |"`, el que escribe `escribirEnPlan`). En Apps Script gana
la que se carga última: si ganaba la vieja, cancelar un despacho no sacaba su
bloque del Plan de Producción. Se elimina el archivo y queda una sola definición.

**Orden de despliegue del Apps Script.**

0. Borrar el archivo `BorrarDespacho.gs` en el editor, si existe, antes de crear
   la nueva versión.
1. Pegar `Notificaciones.gs` y `Codigo.gs` **JUNTOS** (solo esos dos archivos).
   Una función referenciada en `ACCIONES` que no esté definida rompe TODAS las
   acciones al cargar el script (pasó el 18/09 y el 02/10): si se pega uno solo,
   el script queda roto.
2. Publicar desde "Administrar implementaciones → lápiz → Nueva versión →
   Implementar", **nunca** con "Nueva implementación" (cambiaría la URL que usan
   el portal y la app).

---
## v1.2.3 — 21/10/2026

**Todos los pedidos del modelo anterior pasan al modelo nuevo, cerrados, y se
dan de baja las pantallas viejas.** Cambia una regla de Firestore (ver "Fix
aparte — cerrar un viaje deja la entrega `cumplida`"); sin cambios en el Apps
Script ni en TrackEx (el arreglo de TrackEx llega con su próxima build).
**Requiere correr scripts sobre los datos antes de mergear** (ver "Orden de
despliegue").

**Migración del modelo anterior.** Cada documento de `pedidos_portal` se traduce
a `pedidos`, `entregas`, `despachos`, `viajes` (con su recorrido en
`viajes/{id}/gps_puntos`, sin los puntos duplicados) e `historial`, con el número
visible viejo en `numero` y `origen_carga: 'migracion_legacy'` (más
`legacy_doc_id` y `legacy_numero`). **Todos quedan cerrados**, sin importar la
fecha; los pedidos viejos suspendidos quedan suspendidos, con el mismo efecto en
datos que "Suspender pedido" (despachos vivos y viajes abiertos cancelados,
entregas suspendidas), sin avisos ni mails. El documento viejo se marca con
`migrado_a` y `migrado_en` y **no se borra** ni se modifica nada más. Los
clientes de prueba (los `null` de `mapa-normalizacion.js`) no se migran. Lo que
no se puede resolver contra los catálogos (cliente, transporte, producto,
domicilio, estado desconocido) **frena la corrida antes de escribir** y se
informa agrupado, para resolverlo de una vez; los choferes sin usuario nuevo y
los pedidos sin `creado_por_uid` solo se informan. El reporte lista además los
usuarios activos de `usuarios_portal` sin perfil en `usuarios` (los que pierden
su pantalla con esta baja).

Lo que frenó la simulación contra producción se resuelve así:
- **Tipos con nombre viejo:** "Retiro del cliente" se migra como "Entrega en
  planta" y "Retiro de proveedor" como "Retiro de Proveedores" (tabla
  `TIPOS_LEGACY`); el original queda en `legacy_tipo`.
- **Despachos sin `entrega_nro`** (junio y julio de 2026, antes de que existiera
  el campo): si el pedido tiene una sola entrega, todos van a la entrega 1 (la
  entrega migrada puede quedar con varios despachos entregados); con varias,
  `Dn` va a la entrega `n` si existe, con aviso; si no, frena.
- **Entrega 1 sin `volumen_entrega1` con cronograma:** su volumen es el del pedido
  menos la suma del cronograma, solo si da mayor que 0 (con aviso y la cuenta);
  si no, frena.
- **Domicilios, desde el relevamiento:** la migración usa las `variantes` de
  `scripts/datos-domicilios.js` (los textos exactos de `lugar` del modelo viejo,
  ya confirmados en `MAPA_DOMICILIOS.md`): una dirección vieja que coincide con
  una variante resuelve al domicilio canónico, sin copiarla a mano.
- **La dirección vieja es la planta de Explora** (pedidos de "Retiro del cliente" y
  "Retiro de proveedor", hoy "Entrega en planta" y "Retiro de Proveedores"): la
  dirección pasa a ser el destino y `origen_domicilio_id` queda en `null`, con un
  aviso; no se inventa el origen. Con "Entrega al cliente" frena.
- **Cronograma que ya cubre todo el pedido** (PED-260722-580, PED-260721-265): las
  entregas salen solo del cronograma, con `numero = nro`, y `fecha_entrega` se
  ignora con aviso.
- **Domicilios que todavía no coinciden:** dos mapas explícitos en
  `mapa-normalizacion.js`, `DOMICILIOS_LEGACY` (por dirección) y
  `DOMICILIOS_LEGACY_POR_PEDIDO` (para los "(sin dirección)"), que se completan a
  mano; el domicilio tiene que estar vinculado a la organización. El reporte
  muestra, debajo de cada dirección sin resolver, los domicilios que la
  organización ya tiene con su clave.
- **Cliente fuera de `CLIENTES`** (INSUAGRO): se agrega la entrada al mapa a
  mano; no cambia nada más.
- Script `scripts/migrar-pedidos-legacy.js` (simula por defecto, `--ejecutar`
  para escribir, idempotente: si una corrida se corta, la siguiente completa lo
  que falta sin crear un segundo pedido). Lógica en
  `src/logica-migracion-legacy.js`.
- `scripts/cargar-entidades.js`: solo el encabezado — el criterio "NO migra
  pedidos" quedó reemplazado.

**Cierre administrativo de pedidos anteriores al corte.** Hay pedidos del modelo
nuevo que ya se cumplieron en la realidad (todas sus entregas son anteriores al
15/10/2026) pero quedaron abiertos. El cierre, en cascada: los viajes abiertos
pasan a `FINALIZADO` como un cierre manual, pero con **`fin_ts` en `null`** (no se
inventa una hora de llegada: el ciclo de vida muestra "Sin registro") y
`cierre_administrativo: true`; **todo despacho vivo que no esté entregado pasa a
`ENTREGADO`** (con `cierre_administrativo` y `cierre_motivo`), con viaje o sin
él; las entregas, a `cumplida`; y los contadores del pedido se recuentan (queda
`cumplido`). Un solo registro de historial `cierre_administrativo`. **No se
mandan mails ni se toca el Plan de Producción.** No aplica a pedidos suspendidos, ya cumplidos ni a
los que tienen todas sus entregas suspendidas.
- Script `scripts/cerrar-pedidos-anteriores.js`, con `--corte AAAA-MM-DD`
  obligatorio (se corre con `--corte 2026-10-15`): cierra solo los pedidos cuyas
  entregas y despachos vivos son TODOS anteriores al corte, y lista aparte los
  que quedan afuera y por qué. Lógica en `src/logica-cierre-administrativo.js`.
- Campos nuevos documentados en `MODELO_DATOS_TOBE.md`: `cierre_administrativo`,
  `cierre_motivo` y `cierre_ts` en el pedido; `cierre_administrativo` en
  entregas y viajes; `cierre_administrativo` y `cierre_motivo` en el despacho;
  y `legacy_tipo` en el pedido migrado.
- Criterio: los despachos vivos pasan a `ENTREGADO`, no a `CANCELADO`. La
  simulación en producción mostró que ninguno de los 61 pedidos a cerrar tenía
  viaje (los despachos quedaron aceptados o asignados y nadie nominó en el
  portal) y el camión fue; cancelarlos dejaba mal el ciclo de vida y los
  reportes, y `estadoEntrega()` derivaba `pendiente`. Las entregas sin ningún
  despacho siguen pasando a `cumplida`. La suspensión de los pedidos migrados no
  cambia: ahí los despachos vivos sí se cancelan.

**Home sin la marca "Nuevo".** Los módulos ya son el día a día. El mecanismo
(barra punteada y pastilla) sigue disponible para un módulo nuevo de verdad.

**Baja de seis pantallas del modelo anterior.** Salen de la vista y del repo:

| Pantalla que se va | La reemplaza |
| --- | --- |
| Pedidos anteriores | Pedidos |
| Programación anterior | Programación |
| Despachos anteriores | Mis despachos |
| Viajes anteriores | Mis viajes |
| Administración | Usuarios, Importar flota, y el cierre manual de Programación y del ciclo de vida |
| Ciclo de vida | el modal dentro del pedido |

Se pueden recuperar desde el tag `Portal-v1.2.2`.

**El ciclo de vida pasa a ser un modal dentro del pedido.** "Ver ciclo de vida"
en el detalle de cada pedido (admin, coordinador y comercial; también en
cumplidos y suspendidos), debajo de "Ver historial". Muestra un selector con las
entregas del pedido y la línea de tiempo completa de la elegida; el cierre
manual de un viaje abierto sigue disponible para admin y coordinador. Una entrega
cerrada administrativamente lo dice, con el motivo y la fecha, y la etapa
"Entregado" de un viaje cerrado así, o de un despacho cerrado sin viaje, aclara
que no hay hora de llegada registrada en vez de mostrar "Sin registro" o la hora
del cierre. El detalle del pedido también indica el cierre
administrativo y si el pedido fue "Migrado del modelo anterior". Como el
historial, el ciclo reemplaza al detalle mientras está abierto: nunca se montan
dos modales a la vez.

**Fix aparte — suspender un pedido con una entrega ya cumplida fallaba a mitad
de camino.**
- Síntoma: "Suspender pedido" sobre un pedido con alguna entrega entregada
  tiraba error y dejaba despachos cancelados con el pedido sin suspender.
- Causa raíz: `suspenderPedido()` (`logica-pedidos.js`) armaba `vivos` con
  `despachoVivo()`, que solo excluye RECHAZADO y CANCELADO; un despacho
  ENTREGADO entraba en la lista y `cancelarDespacho()` lo rechaza
  (`puedeCancelar()`). Como cada cancelación es una transacción independiente,
  los despachos anteriores ya habían quedado CANCELADOS y el pedido nunca se
  marcaba suspendido.
- Alcance: se excluye también `DESPACHO.ENTREGADO` al armar `vivos`.
  `despachoVivo()` y `shared/` no cambian (el criterio es correcto para los
  contadores y lo usa TrackEx). La fecha de carga del mail sigue saliendo de un
  despacho que efectivamente se cancela. Un pedido que ya quedó a medias se
  arregla volviendo a suspenderlo.

**Fix aparte — cerrar un viaje deja la entrega `cumplida`.**
- Síntoma: `verificar-contadores.js --produccion` mostraba 6 pedidos con
  `entregas_cumplidas = 1` y su única entrega en `programada`, con el despacho
  `ENTREGADO` y el viaje `FINALIZADO`. Pedidos mostraba "Programada" (pastillas,
  filtros "sin cubrir" y "esta semana", que leen `entrega.estado` guardado) en
  entregas ya entregadas, y los contadores no cuadraban con las entregas.
- Causa raíz: `finalizarViaje()` (`shared/logica-viajes.js`) pasaba el viaje a
  `FINALIZADO`, el despacho a `ENTREGADO` y sumaba 1 a `entregas_cumplidas`, pero
  nunca escribía la entrega (el chofer no puede leer ni escribir `entregas`).
  Todo cierre —TrackEx, `MisViajes.js`, manual desde Programación o el ciclo de
  vida— la dejaba en `programada`. Caso real: PED-2026-000007, cerrado a mano el
  7/10, sin ningún `recalcular_estado` sobre la entrega.
- Alcance:
  - **Cierre manual:** lee la entrega dentro de la transacción y, si no está
    `cumplida` ni `suspendida`, la pasa a `cumplida` (con `despacho_cumplido_id`
    e historial `recalcular_estado` derivado). El contador sale de
    `deltaContadores(estadoAnterior, 'cumplida')` con el estado real: una entrega
    ya `cumplida` o `suspendida` no suma. La transacción pasa a 4 registros de
    historial. Funciona apenas se publique el portal.
  - **Cierre del chofer:** `nominar()` guarda `entrega_id` en el viaje y, al
    cerrar, `finalizarViaje()` actualiza la entrega sin leerla. Viajes sin
    `entrega_id` (anteriores a esta versión) cierran como antes.
  - **Reglas (`firestore.rules.produccion`):** `match /entregas` suma una rama de
    `update` para el chofer, solo para ese cambio (`estado: 'cumplida'`, con
    `estado_ts`, `actualizado_en` y `despacho_cumplido_id`; no sobre una entrega
    `suspendida`; validada con `getAfter()` contra un despacho de esa entrega,
    `ENTREGADO` y del chofer por DNI). Además el chofer no puede modificar
    `entrega_id` de su viaje. `firestore.rules.emulador` ya permite todo.
  - **Script de reparación** `scripts/reparar-entregas-cumplidas.js` (simula por
    defecto, `--ejecutar` escribe): pasa a `cumplida` las entregas trabadas (no
    `cumplida` ni `suspendida`, con despachos vivos y todos `ENTREGADO`), con
    historial `recalcular_estado`, y **recuenta** los contadores del pedido desde
    las entregas; además completa `entrega_id` en los viajes abiertos que no lo
    tienen. Lógica y tests en `logica-reparar-entregas.js`.
- **TrackEx:** el arreglo para los cierres desde la app llega con su **próxima
  build**. La app instalada sigue cerrando sin escribir la entrega y la regla
  nueva no la afecta (es solo una rama extra de `update`); esas entregas quedan
  trabadas hasta correr el script.

**Sin cambios:** Apps Script y TrackEx. Reglas de Firestore: solo la rama
nueva de `entregas` y `noCambia('entrega_id')` en `viajes`.

**Pendientes conocidos:**
- No hay tests de reglas contra el emulador en el repo: la rama nueva de
  `entregas` se verifica a mano (ver el comentario en las reglas).
- `sesion.js` sigue leyendo `usuarios_portal` como respaldo del login.
- Las reglas del modelo viejo siguen publicadas.
- La rama `usaModeloViejo` de `puedeVerModulo()` y la lista de módulos `legacy`
  de Home quedan sin uso (se limpian junto con `sesion.js`).

**Orden de despliegue:**
1. En staging: migración (`--simular`, resolver los pendientes que informe,
   `--ejecutar`), cierre (`--simular`, `--ejecutar`) y
   `scripts/verificar-contadores.js`.
2. Lo mismo en producción, **antes** de mergear, en la misma sesión.
3. Publicar las reglas (`firebase deploy --only firestore:rules`, ver el
   encabezado de `firestore.rules.produccion`): primero staging, después
   producción. Son inocuas sin el portal nuevo.
4. Mergear el portal.
5. Con el portal publicado: `scripts/reparar-entregas-cumplidas.js` (primero
   `--simular`, después `--ejecutar`) y `scripts/verificar-contadores.js` sin
   diferencias. Repetirlo cuando salga la build nueva de TrackEx, por los
   cierres hechos desde la app instalada.

---
## v1.2.2 — 15/10/2026

**Correos múltiples por organización.** Una organización (cliente o
transportista) puede tener uno o más correos, con alias y uno principal.
Colección nueva `organizacion_emails` (un documento por correo, igual que
`organizacion_domicilios`). **Requiere publicar las reglas de Firestore.**

- Organizaciones: botón "Correos (n)" por fila y modal "Correos — <razón
  social>" (agregar, quitar, hacer principal). Edita: admin siempre, comercial
  solo clientes, coordinador solo transportistas; el resto lo ve en solo
  lectura. La lista muestra el correo principal junto al CUIT. Toda alta, baja
  y cambio queda en el historial (`agregar_email`, `quitar_email`,
  `marcar_email_principal`).
- Edición de una organización: se saca el input "Correo" y `organizaciones.email`
  deja de escribirse (el campo viejo NO se borra de los documentos). En el alta
  el correo es opcional y, si viene, se crea en la misma transacción como
  principal. `telefono` de la organización no cambia.
- Usuarios de la organización: cada usuario muestra su teléfono (solo lectura).
  Los teléfonos siguen siendo del usuario.
- Avisos por mail: los de Programación al transportista (aceptar, asignar,
  editar) van a los correos de sus usuarios MÁS los de la organización, sin
  repetidos. Si la consulta de los correos de la organización falla, se sigue
  con los de los usuarios. Ya no se exige un usuario activo con correo para
  asignar un transporte: alcanza con algún correo.
- Script `scripts/migrar-emails-organizacion.js`: copia `organizaciones.email`
  a `organizacion_emails` (simula por defecto, `--ejecutar` para escribir,
  idempotente).
- `package.json`: `"version"` pasa a `1.2.2` (figuraba `0.1.0`; nada lo lee, la
  versión que se muestra sale del tag de git).

**Rediseño del modal de organización.** Ahora tiene pestañas (Datos generales,
Domicilios, Correos, Usuarios, Productos, con contadores) y una "Ficha completa"
(porcentaje y checklist según el tipo de organización, con "Agregar →" que salta
a la pestaña). Correos, domicilios, productos y baja se escriben al instante con
un aviso breve; "Cambios sin guardar" y "Guardar cambios" aplican solo a Datos
generales. La baja pide el motivo dentro del propio pie del modal (antes un
cuadro del navegador). Usuarios lista a TODOS los usuarios con su teléfono y
marca posibles duplicados (antes mostraba 4). Arreglo: "Última modificación"
mostraba el `Timestamp` crudo de Firestore; ahora "hace N días · dd/mm/aaaa hh:mm".
Solo interfaz: sin cambios en reglas ni en el modelo de datos.

**Fix aparte — el aviso de "despacho editado" no le llegaba al transportista.**
- Síntoma: al editar la fecha u horario de un despacho programado, el
  transportista no recibía ningún mail (los coordinadores sí).
- Causa raíz: `Programacion.js` mandaba `editar_despacho` con
  `email_transportista` pero sin `destinatarios`, y `enviarEmailEditarDespacho`
  (`Notificaciones.gs`) solo escribe al transportista si
  `data.destinatarios.transportista` trae elementos.
- Alcance: `editar_despacho` ahora manda `destinatarios` con
  `armarDestinatarios()` y `correosDeTransportista()`, igual que aceptar y
  asignar (efecto colateral: los coordinadores de ese mail pasan de la lista de
  respaldo del script a la lista viva). Misma causa en `reprogramar_despacho`
  de la pantalla vieja `Coordinador.js`: se manda `destinatarios.transportista`
  con los correos que ya usaba, sin tocar a los coordinadores. La cancelación
  de un despacho no manda mail (solo aviso interno y `borrar_despacho` al Plan)
  y `suspender_pedido` no manda al transportista a propósito: sin cambios.
  `Notificaciones.gs` no se modifica.

**Orden de despliegue:**
1. Publicar las reglas en staging y probar.
2. Migración en staging: `--simular` y luego `--ejecutar`.
3. Lo mismo en producción (reglas, migración `--simular`, `--ejecutar`).
4. Recién ahí, mergear el portal.

---
## v1.2.1 — 5/10/2026

**Reorganización interna, sin cambios visibles.** `estados.js`, `datos.js`,
`logica-viajes.js` y `ui/tokens.js` (con el test de `logica-viajes`) se mudan
a `src/shared/`, el código que va a compartir la app TrackEx. Los archivos de
`shared/` ya no importan `./firebase`: `crear`, `actualizar`, `desactivar`,
`reactivar`, `enTransaccion(db, fn)`, `iniciarViaje`, `reportarDemora`,
`finalizarViaje` y `registrarPuntos(db, ...)` reciben `db` por parámetro y
fallan con un mensaje claro si falta. Todos los llamadores se actualizaron.

---
## v1.2.0 — 2/10/2026

**Paso 0 — Ajustes de RF-02.** `COMPORTAMIENTO.md` corregido: el cierre
manual de un viaje vale desde `RECIBIDO` o `EN_VIAJE` (decía "`EN_VIAJE`
únicamente", desactualizado desde que `logica-viajes.js` lo extendió a
`RECIBIDO`). El conmutador "Viajes abiertos vencidos" de Programación deja
su clave propia de `localStorage` y pasa a vivir dentro del mismo objeto de
preferencias que el resto de los filtros (`filtros-listado.js`, campo
`soloVencidos`); la clave vieja se migra una sola vez y se borra
(`migrarSoloVencidosLegacy` en `Programacion.js`). `App.test.js` — el test
por defecto de Create React App ("learn react"), roto desde antes de RF-01
— se reemplaza por un smoke test sobre `modulos.js`.

**RF-03 — Usuario transportista desde Organizaciones.** La validación y el
alta completa de un usuario (cuenta de Firebase Auth + perfil en
`usuarios/{uid}`) se sacan de `Usuarios.js` a `src/alta-usuarios.js`
(`validarAltaUsuario`, `darDeAltaUsuario`) — una sola implementación, que
ahora reusa también `Organizaciones.js`. Al dar de alta una organización
`es_transportista`, se ofrece (con opción de saltear) crear en el mismo
flujo su usuario transportista: nombre, email y teléfono, con
`organizacion_id` fijo y `roles: ['transportista']`; la clave se muestra
una sola vez, mismo patrón que `Usuarios.js`. El detalle de una
organización transportista (botón "Usuarios" en la lista, admin y
coordinador — el comercial no lo ve) lista sus usuarios y ofrece el mismo
alta si ninguno tiene el rol `transportista`; editar y desactivar siguen
siendo cosa de `Usuarios.js`.

**`firestore.rules.produccion` cambia por RF-03**: en `usuarios`, el
coordinador puede crear un documento con `roles: ['transportista']` cuando
la organización de destino es `es_transportista == true`
(`usuarioTransportistaValidoDelCoordinador()`) — cualquier otro rol sigue
siendo exclusivo del admin.

**RF-04 — Importación de choferes, tractores y acoplados.** Un
transportista (o un admin en su nombre) importa su flota desde un Excel,
con el mismo mecanismo que la carga masiva de pedidos: descargar plantilla
(generada en el navegador con SheetJS, tres hojas — Choferes, Tractores,
Acoplados) → subir el archivo completo → vista previa por hoja, fila por
fila, con estado (nueva / existente / con error) → confirmar (solo se
escriben las filas nuevas; error y existentes se informan, no se tocan) →
progreso → resumen. Entra desde "Importar desde Excel" en Mi Flota
(`Camiones.js`), visible para admin y transportista — nunca coordinador,
que no puede crear choferes.

La validación de cada chofer es `validarAltaUsuario()`
(`src/alta-usuarios.js`) y la de cada tractor/acoplado es `validarUnidad()`
(`src/logica-flota.js`, nuevo — ahí también se mudan
`normalizarPatente`/`patenteValida`/`mostrarPatente`, que antes vivían en
`Camiones.js`): la misma función que usa el formulario, sin una segunda
implementación de la misma regla. `src/importar-flota.js` (nuevo) es la
interpretación pura de la planilla: agrega solo lo que un alta de a una no
necesita — duplicado dentro del propio archivo (error) y fila "ya cargada"
(existente, se saltea). Tope de 100 filas por hoja, igual que la carga
masiva de pedidos; una hoja que lo supera se rechaza entera.

Si se creó al menos un chofer, un botón "Descargar credenciales" genera con
SheetJS un `.xlsx` (Nombre, DNI, Contraseña) — se puede descargar una sola
vez por importación, después queda deshabilitado. Las contraseñas viven
solo en el estado del componente (`ImportarFlota.js`, nuevo) y nunca se
escriben en Firestore, `localStorage` ni consola; si se sale de la pantalla
sin descargarlas, se avisa que se pierden.

No hacen falta reglas nuevas para RF-04: el chofer se crea con la misma
regla que ya usa `Usuarios.js` (admin, o transportista sobre su propia
organización), y las unidades con la de `Camiones.js`.

**RF-01 — Filtros y orden en Pedidos y Programación.** Una sola barra de
filtros y orden, construida una vez (`src/filtros-listado.js` para la lógica
pura, `src/ui/BarraFiltros.js` para la presentación) y usada por
`Pedidos.js` y `Programacion.js` — lo que el encabezado v1.1.3 de
`Pedidos.js` dejaba explícitamente pendiente para esta versión. Todo el
filtrado y el orden son en memoria sobre lo que cada pantalla ya carga: sin
consultas nuevas a Firestore, sin índices ni reglas nuevas.

Filtros nuevos, selección múltiple combinada con Y entre filtros distintos
y con O dentro del mismo filtro: cliente, producto, tipo de operación y
creado por (las dos pantallas); transportista, con la opción extra "Sin
asignar", y fecha de carga (solo Programación); fecha de creación (solo
Pedidos). Los rangos de fecha (entrega/creación/carga) tienen los atajos
Hoy, Próximos 7 días, Este mes y Personalizado, con bordes inclusivos.
"Solo sin cubrir" (Programación) pasa a vivir dentro del mismo objeto de
filtros, con el mismo criterio de siempre (`entregaSinCubrir`). "Mis
pedidos"/"Todos" (Pedidos) no cambia: sigue siendo un alcance aparte, por
fuera de la barra.

Orden con sentido ascendente/descendente en los dos, "sin dato al final" en
los dos sentidos y desempate estable por número de pedido. Pedidos suma
"Producto" y "Creado por" a los cuatro criterios que ya tenía; Programación
—que no tenía orden elegible— suma los seis, con "Fecha de entrega más
próxima" ascendente por defecto y "Fecha de carga más próxima" (la menor
entre los despachos vivos del pedido) como el único criterio nuevo propio
de esa pantalla.

Los conteos de las pastillas de estado se calculan con todos los demás
filtros ya aplicados. "Limpiar filtros" (visible solo con algún filtro
activo) limpia filtros, texto y pastilla de estado, pero no toca el orden
ni "Mis pedidos"/"Todos". Las opciones de cada selector salen de los datos
presentes en la pantalla, no de la colección entera — un cliente sin
pedidos no se ofrece.

Persistencia por usuario y por pantalla en `localStorage`
(`explora:listado:v1:<pantalla>:<uid>`), con debounce de 300ms: selecciones,
rangos (el id del atajo, no fechas fijas, salvo en "Personalizado"),
pastilla de estado, orden y sentido, "Solo sin cubrir" y, en Pedidos,
"Mis pedidos"/"Todos". El texto del buscador nunca se persiste. Un valor
guardado ilegible, de otra versión, o con IDs que ya no existen se descarta
en silencio (los IDs inexistentes se filtran de la selección, el resto se
conserva) — nunca rompe la pantalla.

**RF-07 — Visibilidad de módulos por rol.** Quién ve y puede usar cada
módulo del portal pasa a decidirse en un solo lugar: `src/modulos.js`, una
tabla única con id/roles/categoría/textos por módulo. `Home.js` arma sus
tiles con `modulosVisibles()` y `App.js` rutea con `puedeVerModulo()` — antes
cada uno tenía su propia lista de roles, y podían divergir (`tarifario` era
el caso real: `App.js` solo exigía "no ser transportista", sin el límite de
roles que sí tenía el tile de `Home.js`). Los cuatro módulos "anteriores"
(`pedidos_legacy`, `coordinador`, `transportista`, `chofer`) más `admin`
quedan marcados `usaModeloViejo: true`: además del rol, exigen que el
usuario tenga documento en `usuarios_portal` — sin él, las reglas viejas
rechazan cualquier escritura, así que ver el tile sin poder usarlo no suma
nada.

Cambios de matriz: el coordinador entra a **Mis despachos** (en modo
consulta de solo lectura sobre todos los transportistas, sin aceptar/
rechazar/nominar) y a **Organizaciones** (da de alta y edita transportes,
nunca clientes, salvo que también sea comercial). El comercial entra a
**Productos** (alta, edición y baja — sin eliminar, como ya era para admin).
**Tarifario** pasa a evaluarse contra `perfil.roles` en vez del `rol` legacy,
con pestañas por nivel: admin ve las cuatro (incluida aprobar tarifas y
guardar versiones), coordinador ve Consulta y Generador sin aprobar ni
guardar (llega en RF-09), comercial solo Consulta. Se elimina por completo
el modo admin por contraseña de `Tarifario.js` (login/logout, cambio de
clave): el nivel de acceso sale del rol real, no de una clave compartida.

Las colecciones `portal`, `tarifario_versiones` y `catac_versiones` — hasta
ahora con `request.auth != null` para leer Y escribir, heredado de antes de
que existieran los roles nuevos — pasan a `esInterno()` para leer y
`esAdmin()` del modelo nuevo para escribir. `organizaciones` y `productos`
suman las reglas de banderas por rol que sostienen la matriz de arriba (ver
`firestore.rules.produccion`, Partes 2 y 5).

**RF-02 — Cierre manual de viajes con modal, y "Viajes abiertos vencidos".**
El botón "Cerrar viaje a mano" deja de ser un `window.prompt()` pidiendo
solo el motivo como texto libre: abre `ModalCierreManual.js` (nuevo,
compartido entre Programación y Seguimiento), con motivo de una lista
cerrada (`MOTIVOS_CIERRE_MANUAL`, con "Otro" + detalle obligatorio) y fecha
y hora de fin obligatoria — sin hora de inicio, nunca: un viaje cerrado
desde `RECIBIDO` queda sin esa marca siempre, el cierre manual no inventa un
dato que no se tiene. `validarCierreManual()` (`logica-viajes.js`) valida
que el fin no sea futuro (5 minutos de tolerancia), no sea anterior a la
fecha de carga menos un día, y sea posterior al inicio si el viaje llegó a
tener uno — la corre el modal antes de guardar, y `finalizarViaje()` la
vuelve a correr dentro de la transacción, sobre el viaje releído.

Seguimiento suma el mismo botón sobre un viaje vivo, visible solo para
admin y coordinador — nunca el transportista.

Programación suma un conmutador "Viajes abiertos vencidos" junto a "Solo
sin cubrir": un pedido pasa si algún despacho vivo tiene un viaje abierto
con fecha de carga anterior a hoy (`viajeVencido()`, nuevo en
`estados.js`). Participa de los conteos de las pastillas y de "Limpiar
filtros"; se persiste con su propia clave de `localStorage` (no pasa por
`filtros-listado.js`, fuera del alcance de esta tarea). La tarjeta de un
despacho vencido muestra la etiqueta "Vencido".

**RF-08 — Qué productos transporta cada transportista.** Campo nuevo
`organizaciones.productos_ids: string[]`, solo con sentido en
organizaciones `es_transportista` — ausente o vacío es "sin declarar".
`Organizaciones.js` suma el checklist "Productos que transporta" (admin y
coordinador, sobre productos activos y no genéricos) y, en la lista, las
pastillas de productos declarados por cada transporte. En Programación,
el único selector de transportista que existe (crear despacho o
asignar/reasignar uno existente) agrupa sus opciones en "Declaran
&lt;producto&gt;" / "No declaran este producto" cuando el producto del
pedido no es genérico — elegir del segundo grupo pide confirmación, no
bloquea.

**`firestore.rules.produccion` cambia por RF-08**: `organizaciones` suma
una validación de forma sobre `productos_ids` (lista de como mucho 50
elementos si el campo viene en la escritura) — no cambia quién puede
escribir, eso ya lo define RF-07. Las reglas se publican en producción y en
staging antes de mergear esta rama, junto con el resto de v1.2.0.

**RF-10 — Calendario operativo.** Un único calendario para marcar los días
sin despacho o sin operación (`src/logica-calendario.js`, nuevo — lógica
pura, con `logica-calendario.test.js`). Dos colecciones nuevas:
`calendario_operativo` (un documento por fecha `YYYY-MM-DD`, tipo + motivo +
`estado`) y `calendario_reglas/semanal` (un tipo por día de semana, para
"domingos sin operación" sin cargar 52 documentos) — un día marcado
explícitamente y activo gana sobre la regla semanal; desmarcar un día no
anula la regla semanal (limitación documentada: no hay un tipo "abierto").
Módulo nuevo **Calendario operativo** (`pages/CalendarioOperativo.js`, admin
y coordinador), vista mensual con navegación y sección de reglas semanales,
sin librería de calendario.

La fecha de CARGA de un despacho se **bloquea** contra el calendario, tanto
en `Programacion.js` como dentro de `logica-despachos.js`
(`aceptarEntrega()`/`editarDespacho()`, ver V1 de las verificaciones previas
de la tarea) — `sin_operacion` bloquea cualquier tipo de pedido,
`sin_despacho` bloquea solo "Entrega al cliente". La fecha de ENTREGA solo
**advierte**, nunca bloquea: en el alta de un pedido, al editar la fecha de
una entrega, al agregar entregas (`Pedidos.js`) y en la carga masiva
(`carga-masiva.js` suma un campo `advertencias`, separado de `errores` — la
fila se carga igual).

**`firestore.rules.produccion` cambia por RF-10**: dos colecciones nuevas
con reglas nuevas — `read` para cualquier interno (admin/coordinador/
comercial), `create`/`update` solo admin y coordinador, `delete: false` (se
desactiva, no se borra). Validación de forma: `tipo` dentro de los dos
valores válidos y `motivo` un string no vacío. Se publican en producción y
en staging antes de mergear esta rama, junto con el resto de v1.2.0.

**RF-05 — Vista de ciclo de vida.** Módulo nuevo, de solo lectura, **Ciclo de
vida** (`pages/CicloVida.js`, admin/coordinador/comercial): por entrega, en
qué etapa del ciclo está (Entrega solicitada → Despacho creado → Transporte
asignado → Aceptado → Nominado → Viaje recibido → En viaje → Entregado),
cuándo pasó por cada una, quién la ejecutó y cuánto tardó. La lógica que
arma el ciclo es pura (`src/logica-ciclo-vida.js`, nuevo, con
`logica-ciclo-vida.test.js`): cada etapa sale de un campo del documento (la
fecha) y de un registro de `historial` sin `derivado: true` (quién) — lo que
no tiene fuente se muestra "Sin registro", nunca se estima. Incluye ramas
cerradas (despachos rechazados o cancelados, con sus propias etapas, motivo
y quién los cerró) y marcas (cierre manual, sin inicio, demorado, fuera de
fecha, suspendida, reactivada).

La lista es una fila por entrega, de TODOS los pedidos —incluidos los
cumplidos y suspendidos, es una vista histórica— con las mismas colecciones
que ya carga `Programacion.js`, sin consultas nuevas por fila: la etapa
actual sale de campos, no de `historial` (que se lee recién al abrir el
detalle de una entrega, con el mismo índice `pedido_id + ts` de v1.1.3).
Filtros con `BarraFiltros` (mismos criterios que Pedidos), pastillas por
ETAPA ACTUAL en vez de por estado del pedido, y orden por fecha de entrega,
cliente, días en la etapa actual (descendente por defecto) o número de
pedido. Si la entrega tiene un viaje abierto, admin y coordinador ven el
botón "Cerrar viaje a mano" que abre `ModalCierreManual` (el mismo de RF-02,
sin reescribirlo) — el comercial no lo ve.

`extractores-pedidos.js` (nuevo) recibe las dos utilidades puras que ya
vivían dentro de `Pedidos.js` (`proximaFechaPendiente`, `formatoFechaTs`),
sin cambiar su implementación, para que `CicloVida.js` las reuse — el
comportamiento de `Pedidos.js` no cambia y sus tests de RF-01 siguen en
verde.

**RF-09 (rehecho) — NuevoTarifario: registro maestro, rutas derivadas y
actualización por indicador. El Tarifario existente queda como legacy, sin
tocarse.** La primera versión de RF-09 reemplazaba por completo el Tarifario
existente. Esa decisión se revierte: **`Tarifario.js` no se modifica ni una
línea** — sigue con su modo admin por contraseña, `T_BASE` y todo su
funcionamiento sobre `portal/*`, tal como estaba antes de v1.2.0. Se retira
más adelante, cuando se apruebe y se adopte la pantalla nueva. `App.js` le
sigue pasando `userRole`/`userEmail` (los campos legacy de la sesión,
`usuario.rol`/`usuario.email`), no el objeto `usuario`.

En paralelo se agrega **`NuevoTarifario.js`**, un módulo nuevo
(`nuevo_tarifario` en `modulos.js`, mismos roles que `tarifario`) con su
propio registro maestro de rutas, reutilizando lo que ya había construido la
primera versión de RF-09: la colección **`rutas`**, la subcolección
`rutas/{id}/tarifas`, `src/calculo-tarifario.js` y `src/logica-tarifario.js`.
**La ruta no lleva cliente**: se identifica por origen, destino y producto
(`clave_normalizada`).

Dos clases, en la misma colección, mostradas como **maestra** y **derivada**
(el campo `tipo` conserva sus valores `'parametro'`/`'referencia'` para no
romper lo ya cargado en staging). **Maestra**: datos maestros, las escribe
solo el admin, las leen admin, coordinador y comercial; se agregan
`tarifa_actualizada_en`/`tarifa_actualizada_por` (`{uid, nombre}`), escritos en
el alta y en cada aprobación — es la "Fecha de actualización" del registro.
**Derivada**: la arma un coordinador o el admin con el Generador, a partir de
una maestra **elegida y fija** (`ruta_maestra_id`, ya no la vecina más cercana
recalculada de la primera versión); guarda `tarifa_al_crear`/`fecha_calculo`
como foto informativa, nunca como verdad — su tarifa se calcula siempre en el
momento, `catac(km_derivada) × (tarifa_vigente_maestra / catac(km_maestra))`
(`calcularTarifaDerivada()`, nueva en `calculo-tarifario.js`), así que se
mueve sola cuando la maestra se actualiza o cambia la tabla CATAC. Si la
maestra se desactiva, la derivada queda "Maestra inactiva" (sin tarifa
calculada) hasta que se le asigna otra. Las leen admin, coordinador y
comercial (comercial: solo lectura) — a diferencia de la primera versión, que
se lo escondía. Una sola ruta activa por clave, contando las dos clases.

**Las tarifas maestras solo cambian por indicador, aprobado por el admin**
(`aplicarIndicador()`, nueva en `logica-tarifario.js`): CATAMP (factor
compuesto de una grilla de meses) o CATAC (un porcentaje simple), con alcance
todas las maestras o una categoría. Guarda la foto en la colección nueva
**`rutas_versiones`** (no `tarifario_versiones`, que sigue siendo del
Tarifario legacy, con su propio formato por `idx`) y deja cada maestra
afectada con `pendiente`, reusando `cargarPendientes()`; el admin aprueba o
descarta desde la tabla de pendientes. **No hay edición manual tarifa por
tarifa ni ajuste libre por porcentaje** fuera de un indicador —
`editarTarifa()` y `promoverReferencia()` ("Promover a ruta parámetro") se
eliminan de `logica-tarifario.js`, sin otro uso. Restaurar una versión de
`rutas_versiones` ya no pisa `tarifa_vigente` directo: la carga como
pendientes, con motivo "Restauración de versión \<fecha\>", para que pase por
la misma aprobación.

`NuevoTarifario.js` (nuevo, `pages/`): Registro vigente (maestras,
filtrable y exportable a Excel), Historial (por ruta y general, con filtros),
Rutas derivadas (con tarifa calculada al día), Generar ruta derivada
(admin+coordinador) y, solo admin, Actualizar por indicador + pendientes +
versiones y Nueva ruta maestra. Usa `crearEstilos(colores, oscuro)` +
`useEstilos()` con los tokens de `ui/tokens.js`, modo claro y oscuro.
`Tarifario.rf09.js` (la pantalla completa de la primera versión de RF-09)
queda solo como material de referencia para componentes y selectores — no se
importa desde ningún lado, Ivan puede borrarlo.

**`firestore.rules.produccion`**: las reglas de `portal`, `tarifario_versiones`
y `catac_versiones` vuelven a ser **idénticas** a las que tenían antes de la
primera versión de RF-09 (`portal/{docId}`: escritura abierta a cualquier
autenticado, el gate real es la contraseña dentro de la app;
`tarifario_versiones`/`catac_versiones`: admin por `usuarios_portal.rol`, sin
pasar por el `esAdmin()` del modelo nuevo) — el Tarifario legacy depende de
que sigan así, sin tocarse. **Limitación conocida:** `portal/config` (con la
contraseña de administrador) queda legible y escribible por cualquier
autenticado; se resuelve cuando se retire el Tarifario legacy. Colección
`rutas`: el `read` se simplifica a `esInterno()` liso (antes le escondía las
derivadas al comercial); `create`/`update`/`delete` no cambian. Subcolección
`rutas/{id}/tarifas`: sin cambios. Colección nueva `rutas_versiones`: lectura
interna, alta solo admin, `update`/`delete` en `false`.
`firestore.indexes.json` no cambia.

**Script `scripts/migrar-rutas-tarifario.js` se renombra a
`scripts/cargar-registro-maestro.js`** — ya no es una "migración" que
reemplaza al Tarifario (el legacy no se toca), es la carga inicial de
`NuevoTarifario.js`. Mismo funcionamiento (`--simular` por defecto,
`--ejecutar`, `--mapa`, idempotente por `legacy.idx`, no toca `portal/*`);
agrega `tarifa_actualizada_en`/`tarifa_actualizada_por` por ruta migrada: si
tiene historial, de la fecha (parseada de `DD/M/AAAA`) del último cambio —el
historial legacy nunca guardó QUIÉN hizo cada cambio, así que el autor queda
"Autor no registrado (historial migrado)"—; si no, la fecha de la carga con
autor `carga-inicial`. Sigue sin adivinar el domicilio con más de uno
vinculado, y la suposición `proveedor = origen` sigue a la vista en el reporte
del simulacro.

**RF-09b — Las rutas de NuevoTarifario son texto, no vínculos a
organizaciones/domicilios/productos.** Ajuste sobre RF-09: `origen_domicilio_id`,
`destino_domicilio_id` y `producto_id` se eliminan del modelo de `rutas`, de
`logica-tarifario.js` y de `NuevoTarifario.js`. Pasan a ser `origen`,
`destino` y `producto`: texto libre estandarizado (hasta 120 caracteres, sin
espacios en los extremos), con `clave_normalizada` armada normalizando cada
uno por separado con `claveNormalizada()` de `mapa-normalizacion.js` —el
mismo normalizador que ya usa el resto del portal— en vez de concatenar tres
ids. El tarifario resuelve por ruta CONVENIDA, no por domicilio operativo ni
por producto del catálogo de pedidos: no tiene por qué depender de esas
colecciones.

`validarRuta()` exige los tres campos no vacíos (ni solo espacios) y hasta
120 caracteres, y que origen y destino no sean el mismo lugar comparando por
clave normalizada (no por texto crudo). La unicidad por `clave_normalizada`
no cambia de criterio. `armarRuta()` guarda los tres campos recortados
(`.trim()`).

`NuevoTarifario.js` deja de leer `organizaciones`, `domicilios`,
`organizacion_domicilios` y `productos`: se sacan esas cuatro suscripciones.
`SelectorLugar` (organización → domicilio) y los `<select>` de producto se
reemplazan por `CampoConSugerencias`, un campo de texto con `<datalist>` que
sugiere los valores ya cargados en el registro maestro para ese campo —se
puede escribir uno nuevo igual—, en el modal "Nueva ruta maestra" y en
"Generar derivada". El registro vigente, el historial, las derivadas, los
pendientes, las versiones y el Excel muestran `origen`/`destino`/`producto`
tal como están guardados, sin resolver contra ninguna colección. Los filtros
del registro vigente siguen siendo texto libre sobre esos tres campos más la
categoría.

`firestore.rules.produccion`: el bloque de `rutas` no validaba ninguno de
los tres campos eliminados por su nombre, así que no cambia ninguna
condición — se documenta el ajuste, los permisos (quién crea y edita cada
clase) siguen igual.

`scripts/cargar-registro-maestro.js` pasa a ser una **copia directa** del
Tarifario legacy: `origen = proveedor`, `destino = destino`, `producto =
producto` de cada `portal/rutas.lista[idx]`, recortados, sin resolver contra
ninguna colección. Se eliminan la resolución por similitud, los candidatos,
`--mapa` y la generación de `mapa-rutas-pendientes.json`. Si dos rutas
legacy dan la misma `clave_normalizada`, NINGUNA de las dos se migra hasta
resolverlo con la opción nueva `--omitir <idx>[,<idx>…]`. Si `rutas` ya
tiene documentos con la forma anterior (`origen_domicilio_id`, o sin
`origen`), el script los lista y ABORTA sin tocar nada — Ivan decide qué
hacer con ellos. Se mantiene sin cambios: `--credencial`, la validación de
`project_id`, `--simular` por defecto/`--ejecutar`, la idempotencia por
`legacy.idx`, y que no toca `portal/*`.

**Rediseño de Pedidos.** `Pedidos.js` (lista y detalle) pasa al diseño
aprobado ("Portal Pedidos", Claude Design) -- cambio de presentación, no de
lógica: mismos permisos, mismas acciones, mismo `filtros-listado.js`.

- **Lista** reordenada: badge de estado, cliente, producto, cantidad,
  **barra de progreso** y chip de orden OV/OC -- ya no muestra el número PED
  (sigue siendo buscable por texto). Vista Tabla con las mismas columnas.
- **Progreso** (`src/progreso-pedido.js`, nuevo, con test): cálculo puro,
  ponderado por cantidad, a partir de `entrega.estado` -- esta pantalla no
  carga `despachos` ni `viajes`, así que las 5 etapas del diseño original se
  colapsan a las 3 que se pueden calcular sin leer nada nuevo (ver el
  encabezado del archivo).
- **Avisos** del encabezado ("N entregas vencidas sin cubrir" / "N
  entrega(s) sin cubrir") ahora son **clickeables**: prenden un filtro en
  memoria (no persistido) sobre la lista.
- **`ui/BarraFiltros.js`** (compartida con Programación y Ciclo de vida):
  pasa a ser un panel único (fondo, borde, radio 18, sombra suave) con un
  slot nuevo, `piePastillas`, para que cada pantalla le agregue sus propias
  pastillas de estado sin que el componente conozca colores de dominio. El
  segmentado "Mis pedidos/Todos" + "Tarjetas/Tabla" sigue siendo propio de
  `Pedidos.js`, dibujado con el mismo lenguaje visual justo encima.
- **Modal de detalle** a dos columnas: datos del pedido (con "Destino"
  mostrando "Varía por entrega →" cuando las entregas activas no comparten
  domicilio) y panel "Entregas" con su propia paleta cálida. `ui/Modal.js`
  suma un prop opcional `alto` (default sin cambios) para el 88vh que pide
  este modal.
- **`ui/tokens.js`** suma `paletaPedidos(oscuro)` y `radioPedidos` con los
  colores/radios del diseño, con equivalente en modo oscuro, sin tocar los
  tokens generales del resto del portal.
- Discrepancias con el diseño (frenadas, documentadas en el encabezado de
  `Pedidos.js`): no existe "Reactivar pedido" (`logica-pedidos.js` documenta
  que suspender un pedido es definitivo); el chip "Con/sin camión" se
  mantiene como el chip de estado existente (el campo que pide el diseño
  vive en `despacho`, no en `entrega`, y esta pantalla no lee despachos); se
  mantuvo la tipografía DM Sans del portal en esta tarea puntual (el diseño
  usa Montserrat, y la regla de esa tarea era no agregar fuentes nuevas) --
  **superado por el rediseño de Programación, más abajo**, que sí la agrega
  para todo el portal.

**Rediseño de Programación, y tipografía Montserrat en todo el portal.**
`Programacion.js` (lista y detalle) pasa al diseño aprobado ("Portal
Programación", Claude Design) -- mismo criterio que el rediseño de Pedidos:
cambio de presentación, no de lógica. Mismos permisos, mismas acciones
(crear despacho, asignar/reasignar/cancelar transporte, editar/reprogramar,
cerrar viaje a mano, selector de transportista por producto de RF-08,
bloqueo por calendario de RF-10), mismo `filtros-listado.js`.

- **Tipografía (Paso 0):** DM Sans → **Montserrat** (pesos 400/500/600/700/800)
  para **todo el portal**, no solo esta pantalla -- `ui/tokens.js`
  (`tipografia.familia`), `public/index.html` (Google Fonts), `src/index.css`
  (`body` + `input`/`button`/`select`/`textarea{font-family:inherit}`
  nuevo) y `src/App.css`. La única pantalla con una fuente fija fuera de
  `tipografia.familia` era `src/pages/Chofer.js` (no migrada a `ui/tokens.js`),
  pasada a `inherit`. `Tarifario.js` queda afuera a propósito (regla
  explícita de la tarea) y sigue con las suyas.
- **Lista** reordenada a un único panel blanco (radio 16, filas separadas
  por una línea fina, no tarjetas sueltas): badge de estado, cliente
  (bold), producto (rojo marca), cantidad, chip "N sin cubrir" y OV/OC (rojo
  marca, bold, a la derecha) -- ya no muestra el número PED, las fechas, las
  entregas ni los despachos (sigue siendo buscable por número de texto).
- **`ui/BarraFiltros.js`** suma una **variante compacta** (`variante=
  "compacta"`, sin tocar la variante de Pedidos): buscador a ancho completo
  + un único botón "Filtros y orden · N" que despliega los seis filtros de
  RF-01 y el orden; pastillas de estado + "Solo sin cubrir" + "Viajes
  abiertos vencidos" en rojo sólido cuando están activas, con el contador
  "N de M pedidos" al lado.
- **Modal de detalle**, ancho 960/alto 88vh: título "Pedido `<OV/OC>`" + el
  número PED chico y tenue debajo; grilla de datos con etiquetas en
  mayúsculas chicas y "Destino" a ancho completo ("Varía por entrega →" si
  cambia por entrega); nota del pedido (`obs`) en caja roja, solo si hay
  texto. Panel "Entregas": una tarjeta por entrega activa (borde izquierdo
  rojo 5px; las cumplidas/suspendidas van al final, atenuadas), sin chip de
  prioridad (se ordenan por número); fecha solicitada en formato largo, con
  aviso de calendario operativo si cae en un día marcado (RF-10, no
  bloquea); una línea por despacho vivo, con su propio chip de estado (tres
  estilos nuevos -- ver `paletaProgramacion()`), "carga `<fecha larga>`" en
  verde si está confirmado, transportista en rojo marca, y sus propios
  botones (Asignar/Reasignar, Editar -contorno azul-, Cancelar -contorno
  rojo-, Cerrar viaje a mano); "Asignar transporte" como botón primario para
  la entrega sin cubrir, que abre el mismo formulario de siempre; despachos
  rechazados/cancelados plegados bajo "Ver N anteriores", atenuados, con su
  motivo.
- **`ui/tokens.js`** suma `paletaProgramacion(oscuro)` (tres estilos de
  estado de despacho, la nota del pedido, fecha de carga confirmada,
  transportista) y `radioProgramacion`, con equivalente en modo oscuro.
- **Nuevo:** `pages/programacion/logica-vista.js` (lógica pura: conteo de
  entregas sin cubrir, orden de entregas por número, mapeo de estado de
  despacho a estilo, formato de fecha larga -- con tests),
  `pages/programacion/SelectorTransportista.js` y
  `pages/programacion/ModalDetallePedido.js` (extraídos de `Programacion.js`
  para no superar las ~700 líneas del prompt).
- Discrepancias con el diseño (frenadas, documentadas en el encabezado de
  `Programacion.js`/`ModalDetallePedido.js`): el chip "Con/sin camión" se
  mantiene como el chip de estado existente, mismo caso que Pedidos.js; el
  chip de prioridad del diseño se descarta (el propio prompt lo pide); este
  modelo no tiene cobertura parcial de una entrega, así que la línea "Sin
  cubrir" nunca convive con líneas de despacho reales para la misma entrega.

### Secuencia obligatoria de puesta en producción de NuevoTarifario

1. **Publicar las reglas** (Paso 8 de `Procedimiento.md`), en staging y en
   producción.
2. **En staging**: `--simular` → revisar duplicados en el reporte →
   `--ejecutar`, con `--omitir <idx,...>` si hizo falta resolver algún
   duplicado → probar la pantalla con los tres roles.
3. **Lo mismo en producción**, con la credencial de producción y `--produccion`.
4. **Recién después**, merge y deploy del código.

### Pruebas manuales, después de la carga inicial

- **Tarifario legacy:** funciona exactamente como antes de v1.2.0, incluido
  el modo admin por contraseña — Consulta, Generador, Editor, CATAMP,
  versiones y CATAC.
- **NuevoTarifario, registro y alta:** el registro vigente muestra las rutas
  con las mismas tarifas vigentes que el legacy, con fecha de actualización e
  historial; el admin crea una maestra nueva.
- **NuevoTarifario, indicador:** el admin aplica un CATAMP a una categoría —
  se genera la foto, aparecen los pendientes, aprueba y cambian las tarifas,
  la fecha y el historial con autor y motivo; las derivadas de esas maestras
  cambian solas; restaurar la foto genera pendientes.
- **NuevoTarifario, derivadas:** el coordinador genera una derivada, la ve con
  su tarifa al día, no puede editar la de otro coordinador; una clave
  repetida muestra la existente; el coordinador no ve la pestaña de
  actualización; desactivar una maestra marca sus derivadas "Maestra
  inactiva".
- **NuevoTarifario, comercial:** ve el registro, el historial y las derivadas,
  no puede escribir nada.
- **Reglas:** desde la consola del navegador, un coordinador no puede
  escribir una maestra, `rutas_versiones` ni la subcolección `tarifas`.

**Las reglas de Firestore se publican en producción y en staging ANTES de
mergear esta rama** — Paso 8 de `Procedimiento.md`. Sin eso, el código nuevo
choca con las reglas viejas.

**Rediseño de NuevoTarifario.** `NuevoTarifario.js` pasa al mismo lenguaje
visual que Pedidos y Programación — cambio de presentación, no de lógica:
misma lógica de `logica-tarifario.js`/`calculo-tarifario.js`, mismos
permisos por rol, ninguna acción ni dato se pierde.

- El archivo (1193 líneas) se parte en `pages/nuevo-tarifario/`: el
  orquestador (`NuevoTarifario.js`, suscripciones Firestore, permisos,
  filtros/orden y qué modal está abierto) arma props para
  `RegistroVigente.js`, `RutasDerivadas.js`, `GenerarDerivada.js`,
  `Historial.js`, `Actualizaciones.js`, `ModalDetalleRuta.js` (dos columnas,
  `tipo` `"maestra"`/`"derivada"`), `ModalNuevaMaestra.js` y
  `CampoConSugerencias.js` (mudado tal cual), más un `estilos.js` compartido
  con `crearEstilos(colores, oscuro)` + `useEstilos()`.
- "Nueva ruta maestra" es modal, abierto desde el encabezado (admin,
  primario). "Generar derivada" **queda como pestaña** (admin+coordinador) —
  corrección post-revisión: la primera versión la había vuelto un modal
  (`ModalGenerarDerivada.js`, ya borrado), pero es un flujo exploratorio
  (completar datos y VER la maestra sugerida/tarifa resultante/cálculo antes
  de decidir guardar) que un modal angosto no acompaña bien; al guardar,
  limpia el formulario en vez de cerrarse, igual que la pestaña original. El
  encabezado ya no repite, como botón, una acción que ya es pestaña
  ("Actualizar por indicador" también se sacó del encabezado por la misma
  razón — ya está la pestaña "Actualizaciones", y el aviso ámbar lleva ahí
  igual). Se saca también el botón "← Inicio" del encabezado: `BarraSuperior`
  (`App.js`) ya resuelve la vuelta a Home para todas las pantallas —
  `Pedidos.js` tampoco lo tiene. Avisos clickeables (ámbar, "N tarifas
  pendientes", solo admin → pestaña Actualizaciones; rojo, "N derivadas con
  maestra inactiva" → Rutas derivadas filtrado).
- Registro vigente con `Segmentado` Filas/Tabla (**Tabla por defecto** —
  corrección post-revisión, es la vista preferente acá). En Filas
  (`PanelLista`), el km gana prioridad visual (columna centrada, en negrita)
  y la fecha de actualización se saca de la fila (ya está en el detalle, un
  clic adentro) — los chips de categoría/brecha quedan en columnas de ancho
  fijo centradas, en vez de flotar según el largo del texto previo. Rutas
  derivadas con el
  mismo `PanelLista` y el chip de variación desde que se creó
  (`calcularVariacion`, ya existente); Historial como línea de tiempo
  agrupada por día; Actualizaciones con tres pasos numerados (Indicador →
  Vista previa → Pendientes) más Versiones. El detalle de una ruta (antes
  dos modales separados — historial de la maestra, nada para la derivada)
  pasa a ser un solo `ModalDetalleRuta` de dos columnas con panel cálido,
  mismo patrón que el detalle de Pedidos.
- **`ui/tokens.js`** suma `paletaTarifario(oscuro)` (categoría, brecha,
  pendiente, panel cálido). **Nuevo en `ui/`:** `PastillaGrupo.js`,
  `Segmentado.js`, `AvisoClickeable.js` (+ `FranjaAvisos`/`AvisoNeutro`),
  `PanelLista.js` — extraídos 1:1 de `Pedidos.js`/`Programacion.js`, que
  ahora los importan desde acá en vez de definirlos local (sin cambio de
  aspecto ni comportamiento). **Nuevo:** `src/formatos.js`
  (`formatoMoneda`/`formatoKm`/`formatoPorcentaje`/`formatoFechaLarga`, con
  test) reemplaza los `fmt`/`fp`/`formatoFecha` locales que tenía el archivo
  original.
- **`filtros-listado.js`** suma, de forma aditiva, `km` (rango numérico),
  `brecha` (selección múltiple), `actualizacion` (rango de fecha única) y
  `soloMaestraInactiva` (booleano) a `filtrosVacios()`/`aplicarFiltros()`, y
  los criterios `'origen'`/`'destino'`/`'km'`/`'tarifa'`/`'brecha'`/
  `'actualizacion'` a `comparador()`/`valorDeOrden()` — inertes para
  Pedidos/Programación/Ciclo de vida, que no pasan esos extractores.
  **`ui/BarraFiltros.js`** suma `control.tipo === 'rangoNumero'` (dos
  `<input type="number">` desde/hasta, sin atajos).
- Decisiones de detalle (documentadas en el encabezado de
  `NuevoTarifario.js`): Registro vigente y Rutas derivadas comparten un solo
  estado de filtros/orden persistido (`leerPreferencias`/
  `guardarPreferencias('nuevo_tarifario', ...)`); el enlace "derivadas que
  dependen de esta maestra" filtra por `ruta_maestra_id` con un estado local,
  aparte de `filtros-listado.js`; ordenar por "brecha" ordena por el balde
  (bajo/en rango/sobre), no por el valor numérico, porque filtrar y ordenar
  comparten la misma clave de extractor.

**Rediseño de Organizaciones.** `Organizaciones.js` pasa a ser un re-export
de `pages/organizaciones/Organizaciones.js`, partido en varios archivos:
clic en una fila abre un **modal de edición** (hasta 920px, dos columnas,
panel "RESUMEN" a la derecha) en vez de una vista de formulario a pantalla
completa; "Domicilios", "Usuarios" y "Productos" (este último solo en
transportistas) abren modales propios en vez de reemplazar la pantalla —
nunca hay dos modales abiertos a la vez. La lista usa `BarraFiltros`
(`variante="compacta"`) con pastillas de tipo (Todas/Clientes/Transportes/
Propias, con conteo) y "Mostrar inactivas", persistidas con
`filtros-listado.js` (`grupoActivo`, y el campo nuevo `verInactivas`); suma
la localidad del primer domicilio de cada organización en la fila.
`Domicilios.js` extrae su gestión por organización a
`GestionDomiciliosOrganizacion` (migrada a B1), reusada por el modal y por
la pantalla de siempre — el coordinador sin comercial, que antes veía la
pantalla de Domicilios bloqueada entera, ahora ve la lista en solo lectura
dentro del modal (resuelve una limitación que había dejado RF-07). El modal
de Usuarios amplía el alta de RF-03: el admin puede elegir entre
Transportista y Chofer (antes solo Transportista), mismo criterio de campos
que `Usuarios.js` (DNI para chofer, en vez de correo); el coordinador sigue
fijo en Transportista. El checklist de productos de RF-08 sale del
formulario de edición a su propio modal.

---
## v1.1.3 — 18-09-2026

**Parche de corrección.** Cinco problemas de producción, tres de ellos
invisibles hasta que alguien los buscó: dos consultas que fallaban por
índices no declarados, y un botón que existía en el código pero exigía un
estado inalcanzable.

- **Corregido**: `Notificaciones.gs` + `logica-pedidos.js` — los mails de
  pedido nuevo salían con "undefined" en cinco lugares, incluido el asunto.
  La causa era un desfase de nombres entre el payload que arma el portal y
  los que lee el Apps Script, introducido por el modelo nuevo de v1.1.0: el
  script leía `data.id` y el portal mandaba `pedido_id`; `creado_en`,
  `recipiente` y `fecha_entrega` directamente no se mandaban. Que
  `creado_por` fuera el único campo correcto en el mail real es la prueba:
  es el único cuyo nombre no cambió. Se reescriben los nueve emisores con
  un contrato explícito, asunto uniforme
  (`[OV-2860] - Pedido nuevo - Glicerina - 28 tn - MAPEI`), destinatarios
  resueltos por rol contra `usuarios` en vez de tres direcciones escritas a
  mano en el script, y el cronograma completo de entregas en vez de una
  sola fecha — el pedido del modelo nuevo no tiene fecha propia. Todos los
  campos pasan por una función que cae a "—": un campo que deje de
  mandarse ya no escribe "undefined", pero tampoco avisa.
- **Corregido**: `estados.js`, `logica-viajes.js`, `Programacion.js` — el
  botón "Cerrar viaje a mano" no aparecía nunca. Exigía
  `viaje.estado === EN_VIAJE`, y ese estado solo lo escribe
  `iniciarViaje()`, llamable únicamente desde `MisViajes.js`. Con TrackEx
  en pausa y `Chofer.js` escribiendo en `pedidos_portal` —colección legacy,
  desconectada de `viajes`—, un despacho puede quedar nominado con chofer
  asignado y su viaje se queda en `RECIBIDO` para siempre. Se agrega
  `viajeAbierto()` en `estados.js` (RECIBIDO o EN_VIAJE, en un solo lugar
  para no repetir la comparación en dos archivos, que es lo que causó el
  bug), `finalizarViaje()` acepta RECIBIDO solo cuando el cierre es manual,
  y se agrega el chequeo de rol que faltaba.
- **Corregido**: `firestore.indexes.json` — tres consultas compuestas
  fallaban con `failed-precondition` porque sus índices no estaban
  declarados. La pantalla de historial del pedido no mostraba nada, dar de
  baja un camión fallaba, y la resolución de coordinadores para los mails
  habría fallado igual. Se agregan `historial` (`pedido_id` + `ts`),
  `despachos` (`tractor_id` + `estado` y `acoplado_id` + `estado`) y
  `usuarios` (`roles` + `estado`). Se elimina el índice de `despachos` por
  `camion_id`: ese campo se separó en `tractor_id` y `acoplado_id` y ya no
  existe en ningún documento — el índice quedó vivo apuntando a la nada.
- **Corregido**: `firestore.rules.produccion` —
  `camposDelTransportista()` seguía listando `camion_id`, que ya no se
  escribe, y le faltaban `tractor_id` y `acoplado_id`, que sí. Como la
  regla usa `cambia().hasOnly(...)`, la ausencia de un campo que la acción
  necesita escribir rechaza la nominación entera con `permission-denied`.
  Mismo patrón que el caso de `viaje_id` ya documentado en ese archivo.
- **Nuevo**: `Organizaciones.js` — casilla "Cliente del exterior". Un
  cliente sin CUIT no se podía dar de alta porque la validación exige el
  formato argentino. Con la casilla marcada, el identificador fiscal acepta
  texto libre y la unicidad se mantiene sobre el valor normalizado.
  Deliberadamente mínimo: no se agregan `pais` ni `tipo_identificacion` al
  modelo, que es lo correcto a largo plazo pero implica migrar las
  organizaciones existentes.
- **Nuevo**: `Pedidos.js` — el detalle del pedido muestra quién lo creó y
  quién lo modificó por última vez. El dato ya se guardaba y nunca se
  mostraba. La última modificación sale de `historial`, descartando los
  registros con `derivado: true`: sin ese filtro, la línea mostraría el
  nombre del transportista que aceptó un despacho como si hubiera editado
  el pedido.
- **Nuevo**: `Pedidos.js` — conmutador "Mis pedidos / Todos", que arranca
  en "Mis pedidos" para el comercial que no es además admin ni coordinador.
  Filtro en memoria sobre `creado_por_uid`, sin tocar la consulta ni
  persistir la preferencia.

Las reglas y los índices se publicaron **antes** del merge, como exige el
Paso 8 del procedimiento.

Pendientes conocidos, sin resolver en esta versión: el recordatorio de 12hs
sigue sin dispararse nunca —lo llama `verificarNominacionesPendientes()`,
que lee una hoja "Pedidos Portal" que no existe—; el portal sigue llamando
al Apps Script con `mode: 'no-cors'` en varias rutas, así que muestra que
notificó aunque el mail falle; y un viaje cerrado desde `RECIBIDO` queda
sin timestamp de inicio, algo que la vista de ciclo de vida de v1.2 va a
tener que contemplar.


## v1.1.1 — 04-09-2026

**Parche de estabilización post-v1.1.0.** Cuatro correcciones puntuales
detectadas al probar el rediseño en producción: dos de comportamiento en
el modal de detalle de pedido, una del pie de página, y una de layout en
Seguimiento.

- **Corregido**: `Pedidos.js` — el aviso "Se llegó al volumen total de la
  orden" en `ModalDetallePedido` se mostraba apenas el pedido alcanzaba su
  volumen nominal, sin que el usuario hubiera hecho nada. Ahora solo
  aparece al clickear "+ Agregar entrega", que es el momento en que
  realmente es información accionable. El aviso equivalente dentro del
  formulario de carga (que sí corresponde ahí) no cambió.
- **Corregido**: `Pedidos.js` — el segmento ámbar de `BarraProgreso`
  (entregas programadas, no solo cumplidas) se ajusta para distinguirse
  mejor del fondo de la barra. El cálculo de `cubiertas`/`cumplidas` ya
  era correcto desde v1.1.0; el ajuste es solo de contraste visual.
- **Corregido**: `scripts/preparar-build.js` — el pie de página mostraba
  el hash corto del commit (`6a061a1`) en vez del tag de versión
  (`v1.1.0`) en el deploy de producción. La causa era que Vercel clona el
  repo con historia de Git limitada durante el build, y en ese contexto
  `git describe --tags` no siempre encuentra el tag. Se agrega un intento
  de traer los tags explícitamente antes de leer la versión, con
  fallback silencioso si el repo ya tiene el historial completo.
- **Corregido**: `App.js` — el contenedor de `Pagina` que envuelve todo
  el contenido no tenía `minHeight: 0`, lo que rompía la cadena de
  `flex: 1, minHeight: 0` que usan las pantallas con layout de alto
  completo (como el mapa de `Seguimiento.js`). El mapa quedaba con una
  altura recortada, dependiente de la cantidad de viajes activos en el
  panel lateral, en vez de ocupar el espacio disponible de la ventana.

Sin cambios en el modelo de datos ni en las reglas de Firestore. No
requiere migración ni redeploy de reglas — solo build y deploy del
portal.

## v1.1.0 — 02-09-2026

**El modelo de datos nuevo entra en producción, en convivencia con el viejo.**
Las seis colecciones de `MODELO_DATOS_TOBE.md` (`organizaciones`, `domicilios`,
`organizacion_domicilios`, `usuarios`, `productos`, `camiones`, y el árbol
`pedidos/entregas/despachos/viajes/gps_puntos`) se implementan y conviven con
`pedidos_portal`/`usuarios_portal` hasta que los pedidos viejos terminan su
ciclo. El comportamiento de cada acción sigue `COMPORTAMIENTO.md`.

- **Nuevo**: `sesion.js` — `cargarSesion()` lee los dos modelos de usuario (el
  perfil viejo de `usuarios_portal` y el nuevo de `usuarios`) y decide si
  puede entrar. `App.js` rutea las pantallas legacy por el campo `rol` de
  siempre y las nuevas por `tieneAlgunRol()` contra el array `perfil.roles`,
  con la misma lista de roles que su tile en `Home.js`.
- **Nuevo**: `estados.js`, `logica-pedidos.js`, `logica-despachos.js`,
  `logica-transportista.js`, `logica-viajes.js` — la lógica de negocio del
  modelo nuevo: transacciones, recálculo de estados en cascada
  (despacho → entrega → pedido), historial.
- **Nuevo**: pantallas — `Programacion.js` (reemplazo de `Coordinador.js`),
  `MisDespachos.js` (reemplazo de `Transportista.js`), `MisViajes.js`
  (reemplazo de `Chofer.js`), `Organizaciones.js`, `Usuarios.js`,
  `Productos.js`, `Camiones.js`, `Domicilios.js` (con sus modales
  `ModalOrganizacion.js` / `ModalDomicilio.js`), `HistorialPedido.js`,
  `BuscadorOrganizacion.js`.
- **Nuevo**: `PedidosLegacy.js` — los pedidos que quedaron en `pedidos_portal`,
  en solo lectura. `Coordinador.js`, `Transportista.js`, `Chofer.js` y
  `Admin.js` **no se tocaron**: siguen operativos, transicionalmente, hasta
  que se decida sacarlos del menú.
- **Nuevo**: sistema de diseño (Fase B1) — `ui/BarraSuperior.js` (header
  sticky unificado con logo, toggle de tema, cambio de contraseña migrado
  desde `Home.js`, logout), `ui/tokens.js`, `ui/TemaContext.js`
  (dark/light mode), y los componentes `Boton`, `Tabla`, `Campo`,
  `Buscador`, `Modal`, `Pastilla`, `Tarjeta`, `Pie`, `Vacio`. Color de marca
  único: `#C60000`.
- **Nuevo**: `camiones` separa tractor y acoplado como dos documentos con
  `tipo` (antes era un documento con `patente_tractor` + `patente_semi`).
  Migrado con `scripts/migrar-camiones-a-flota.js` (dry-run por defecto).
- **Nuevo**: la API del Portal (Apps Script de Marcos) **se versiona en el
  repo por primera vez**, en `portal/app-script/plan-produccion/`:
  - `Codigo.gs`: `doPost`/`doGet` unificados contra una sola tabla
    `ACCIONES` — antes tenían copias separadas que podían divergir (el bug
    de la hoja "Pedidos Portal" que nunca se creaba).
  - `BorrarDespacho.gs`: implementa `borrar_despacho`, la acción que
    `REORGANIZACION_REPO.md` marcaba como faltante.
  - `Adjuntos.gs`: subir/borrar adjuntos de Drive (`eliminar_adjunto` ya
    existía con otro nombre del que se pensaba).
  - `Notificaciones.gs`: todos los `enviarEmail*` en un solo archivo, sin
    cambios en la redacción.
  - `PlanDeProduccion.gs`, `MovVehiculos.gs`: escritura de las dos hojas de
    cálculo, separadas.
  - `RecordatorioFirestore.gs`: el recordatorio semanal pasa a leer
    Firestore real en vez de una hoja que nunca se llenaba.
- **Nuevo**: `scripts/verificar-contadores.js` — solo lectura, recuenta
  `entregas_total/cubiertas/cumplidas` de cada pedido contra sus entregas
  reales y lista diferencias.
- **Nuevo**: `scripts/preparar-build.js` + Paso 9 de `Procedimiento.md` — la
  versión del portal (pie de página) sale de `git describe --tags`, ya no
  se escribe a mano. Requiere taggear (`git tag vX.Y.Z && git push origin
  vX.Y.Z`) al cerrar cada versión.
- **Modificado**: `firestore.rules.produccion` y `firestore.indexes.json`
  para las colecciones nuevas.
- **Nueva dependencia**: `firebase-admin` (dev), para los scripts de
  migración y verificación.

Pendiente conocido, sin resolver en esta versión:
- `Coordinador.js`, `Transportista.js`, `Chofer.js` y `Admin.js` quedan
  transicionalmente sin cambios; se retiran cuando termine la migración.
- `portal/src/TemaContext.js` quedó duplicado de `ui/TemaContext.js`, sin
  usarse en ningún lado. Limpieza pendiente.
- Comentarios en el código referencian `PENDIENTES.md`, un documento
  transitorio que no se sube al repo. Falta sacar esas referencias o
  definir un sistema de gestión documental.
- `subirAdjunto()` comparte los archivos de Drive como "cualquiera con el
  link": `visible_transportista` es una bandera de UI, no una protección
  real.

## v1.0.5 — Rediseño del modelo de datos (documentación)

Se descarta el enfoque de dual-write y migración incremental. El modelo nuevo
se construye al lado del actual y los pedidos vivos terminan su ciclo donde
están.

- Nuevos: MODELO_DATOS.md (as-is), RELEVAMIENTO_PEDIDOS_PORTAL.md,
  MODELO_DATOS_TOBE.md, COMPORTAMIENTO.md
- Se retiran MODELO_DATOS_v2.md, PLAN_FASE_1.md y PLAN_MIGRACION.md
- mapa-normalizacion.js: los IDs derivados del nombre se reemplazan por
  clave_normalizada como campo de deduplicación
- Sin cambios en el código que corre.


## v1.0.4 — 21/08/2026

**Entorno de prueba con datos reales.** Se agrega un tercer entorno al que
el portal puede apuntar: un proyecto de Firebase separado
(`entorno-prueba-explora`) con una copia de los datos de producción. Sirve
para probar cambios que tocan la base de datos sin riesgo, en particular la
migración del modelo de datos que viene.

- **Modificado**: `src/firebase.js` — dos configuraciones de proyecto
  (producción y prueba) y una variable de entorno que elige cuál. Nuevo
  export `ENTORNO`. Sin `.env.local`, el portal apunta a producción
  exactamente igual que antes de este cambio.
- **Modificado**: `src/App.js` — franja de aviso arriba de todo cuando el
  portal NO está apuntando a producción. En producción no se renderiza
  nada, así que el portal real queda idéntico.
- **Corregido**: `src/pages/Admin.js` tenía la configuración de Firebase
  hardcodeada apuntando a producción, para la instancia secundaria que usa
  al crear usuarios. Eso significaba que crear un usuario desde el entorno
  de prueba habría creado la cuenta de Auth en la base REAL, mientras el
  perfil se escribía en la de prueba. Ahora importa la configuración
  activa, así que la instancia secundaria siempre apunta al mismo proyecto
  que el resto del portal.
- **Corregido**: `src/pages/Login.js` descartaba el error original del
  login con Google y mostraba siempre el mismo mensaje genérico. Eso hacía
  imposible distinguir "Google rechazó el login" de "Firestore rechazó la
  lectura del perfil", que son problemas completamente distintos. Ahora el
  código de error se registra en la consola y se incluye en el mensaje.
- **Nuevo**: `scripts/copiar-a-staging.js` — copia las colecciones de
  producción al entorno de prueba conservando los IDs de documento
  (imprescindible: el ID de un documento de `usuarios_portal` ES el UID de
  Firebase Auth). Tiene modo simulación, recorre subcolecciones, y verifica
  el `project_id` de cada credencial antes de escribir, para que pasar las
  claves al revés no pueda escribir sobre producción.
- **Nuevo**: `ENTORNO_PRUEBA.md` — guía completa del entorno: cómo
  activarlo, cómo volver a producción, cómo refrescar los datos, y qué se
  copia y qué no.
- **Corregido**: `.gitignore` — la regla de `firestore-debug.log` estaba
  escrita en UTF-16 y Git no la interpretaba (se leía como caracteres
  sueltos separados por espacios). Se reescriben los tres `.gitignore` del
  repo en UTF-8 y se agregan reglas para las claves de cuentas de servicio
  y para la exportación de cuentas de Auth, que contiene hashes de
  contraseñas.

Las cuentas de Firebase Auth se importaron al entorno de prueba con sus
UIDs originales (`firebase auth:export` / `auth:import`), así que las
credenciales de acceso son las mismas que en producción.

Sin impacto en producción: sin `.env.local`, el comportamiento es idéntico
al de la versión anterior. Se verificó arrancando el portal sin el archivo
y confirmando que no aparece ninguna franja.

Pendiente conocido, sin resolver en esta versión: la app TrackEx sigue
apuntando siempre a producción — su configuración está hardcodeada en
`explora-app/src/config/firebase.js`. Y `Login.js` crea su propio
`GoogleAuthProvider` en vez de usar el que exporta `firebase.js`, así que
la restricción de dominio `hd: 'explora.com.ar'` está configurada pero
nunca se aplica.

---

## v1.0.3 — 20/08/2026

**Las reglas de Firestore pasan a versionarse en el repo.** Hasta esta
versión, las reglas de producción se editaban y publicaban a mano desde
la consola web de Firebase, y el repo tenía una copia informativa que
podía divergir sin que nadie se enterara. Además, la configuración del
CLI apuntaba a un proyecto que no existe (`explora-portal-dev`), así que
`firebase deploy` nunca había funcionado en este repo.

- **Renombrado**: `portal/firestore.rules` → `portal/firestore.rules.emulador`
  (queda como referencia histórica, ya no lo usa nadie).
- **Movido**: `firestore.rules.produccion` de la raíz del repo a `portal/`,
  donde vive `firebase.json` y donde el CLI resuelve las rutas.
- **Modificado**: `portal/firebase.json` — la clave `firestore.rules` ahora
  apunta a `firestore.rules.produccion`. Ningún archivo se llama
  `firestore.rules` a secas: si algo apunta mal, el deploy falla en vez de
  publicar reglas equivocadas.
- **Corregido**: `portal/.firebaserc` — el proyecto pasa de
  `explora-portal-dev` (inexistente) a `explora-portal` (el real).
- **Modificado**: encabezado de `firestore.rules.produccion` — documenta el
  procedimiento de publicación y las comprobaciones previas. Las reglas en
  sí no se modificaron.
- **Cambio de comportamiento local**: el emulador ahora usa las reglas de
  producción en vez de las permisivas. Lo que se prueba local es lo que
  corre en la realidad.

Las reglas publicadas no cambiaron: el primer deploy por CLI fue
deliberadamente idéntico a lo que ya estaba en producción, para validar el
mecanismo sin alterar comportamiento.

Pendiente conocido, sin resolver en esta versión: la regla de
`pedidos_portal` sigue permitiendo lectura y escritura a cualquier usuario
autenticado, incluidos los choferes sobre pedidos que no les corresponden.

---

## v1.0.2 — 18/08/2026

**El portal ahora refleja el estado del viaje del chofer.** Hasta esta
versión, `estado_chofer` (que escribe la app TrackEx) y `estado` (el ciclo
administrativo del portal) vivían desincronizados: un viaje entregado por
el chofer seguía figurando como "Nominado" para siempre, sin ninguna
pantalla que mostrara que ya se había completado.

- **Seguimiento**: filtros por transportista y chofer (selección múltiple,
  chofer en cascada según el transportista elegido) y por rango de fecha
  (Hoy / 7 días / Este mes), aplicados a las pestañas "En vivo" e
  "Historial". Corregido: los marcadores de inicio/fin del historial se
  acumulaban en el mapa sin límite; el historial no filtraba por
  transportista porque el campo no se copiaba al armar los registros.
- **Transportista**: insignia con el estado del viaje en cada despacho,
  filtro "Pendientes / En viaje / Entregados / Todos" (arranca en
  Pendientes, así los ya entregados no se acumulan en la lista), y
  horarios de inicio/fin en el detalle. Corregido: el mapa "Mis unidades"
  nunca mostraba nada porque faltaban los campos de posición GPS al armar
  los despachos.
- **Coordinador**: insignia de viaje en la tarjeta del pedido ("En ruta" /
  "Entregado") y en cada despacho individual, con el bloque de
  seguimiento (inicio, fin, motivo de demora si lo hay).
- **Admin**: nueva sección de viajes finalizados (colapsada por defecto),
  con duración del viaje y estado de la traza GPS. Corregido: el cierre
  manual de un viaje escribía `chofer_fin_ts` en formato local en vez de
  ISO 8601, lo que producía "Invalid Date" en el historial de
  Seguimiento — ahora escribe ISO, igual que la app.

Ningún cambio de esta versión modifica el modelo de datos ni ninguna
escritura existente: todo es lectura de campos que ya se guardaban.


## v1.0.1 — 23/07/2026

**Entorno de emulador local de Firestore.** Se agrega la configuración
necesaria para correr el portal contra una base de datos Firestore 100%
local (Firebase Local Emulator Suite), sin tocar producción.

- Nuevo: `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`
- Modificado: `src/firebase.js` — conexión al emulador condicionada a la
  variable `REACT_APP_USE_EMULATOR` (definida en `.env.local`, no se sube
  a git). Sin la variable, el portal se conecta a producción exactamente
  igual que antes de este cambio.
- Sin impacto en producción.

## v1.0.0 — 23/07/2026

Versión base — punto de partida a partir del cual se empieza a versionar
el portal de forma explícita.
