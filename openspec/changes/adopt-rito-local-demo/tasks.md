# Tasks

## 1. Base

- [x] 1.1 Respaldar `develop` en la rama `archivo/sistema-supabase` antes del cambio; verificar con `git ls-remote origin archivo/sistema-supabase`
- [x] 1.2 Reemplazar la aplicación por la demo Rito (`frontend/`, `backend/`, `samples/`, Docker); verificar con `docker compose up --build` y abrir http://localhost:8000

## 2. Diseño y Rito

- [x] 2.1 Tema desde `design/tokens.json` (RF-UI-01): `node scripts/tokens.mjs` genera `design/build/theme.css` y `frontend/src/index.css` lo importa; CI falla si el tema generado no está al día
- [x] 2.2 Avatar Rito con poses en el chat del capataz y en su panel; verificar en la vista Capataz

## 3. Regla del capataz

- [x] 3.1 El capataz no ve montos ni el estado de pago en su chat, tarjetas ni sugerencias, y a Rito no se le pasa `valor_pendiente` (RF-ROL-07, RF-MOV-11); verificar con `npm test` en `frontend/`

## 4. Puente a Claude

- [x] 4.1 Pruebas del puente: `/api/settings` nunca devuelve la clave, esfuerzo inválido da 400, `/api/llm` sin clave da 400 y el servidor no expone archivos fuera de la app; verificar con `pytest` en `backend/`

## 5. Adjuntos, voz y app del capataz

- [x] 5.1 Adjuntar fotos, videos, PDF y planillas (.xlsx, .csv) en el chat del capataz y en "Pregúntale a la obra" (RF-MOV-03, RF-AGT-02): el video viaja como cuadros, el PDF como documento y la planilla como texto; verificar con `npm test` en `frontend/` y en la raíz
- [x] 5.2 Notas de voz transcritas en el teléfono (Web Speech API en el navegador, reconocedor del sistema en Android) (RF-MOV-03, RF-AGT-02); verificar grabando una nota en la vista Capataz
- [x] 5.3 La APK muestra solo el chat de Rito y las tareas del día del capataz (RF-ROL-07, RF-MOV-11); verificar en la web con `?capataz`
- [x] 5.4 La foto es sugerida, no obligatoria (RF-MOV-03, RF-MOV-04): si el capataz cuenta por texto o voz qué hizo, Rito lo anota y queda para que el supervisor lo valide (sin foto ni documento nunca se valida solo); verificar con `npm test` en `frontend/` (`reporte-sin-foto.test.js`)
- [x] 5.5 Las notas de voz se envían en la APK (RF-MOV-03): el `stop()` del plugin de voz no responde en Android, así que no se espera; cada tramo de habla se suma sin repetirse y, si algo no responde, se manda lo transcrito; verificar grabando una nota en la APK
- [x] 5.6 Versión visible (RF-UI-01): la web y la APK muestran `v<versión de frontend/package.json>` y la APK su número de compilación, que también es su versionCode y va en el título del release `apk`

## 6. Validación del EDP y avances en vivo

- [x] 6.1 Validación del EDP hecha por el código (RF-EDP-01, RF-EDP-07): por partida cuadra precio × cantidad, suma por tarea, acumulado dentro de lo contratado, respaldo validado y documentos de la BMP; en el total, bruto, reajuste, retenciones, anticipo, neto, documentos del mandante y umbral de revisión. Cada partida queda lista, observada o bloqueada; verificar con `npm test` en `frontend/` (`validacion-edp.test.js`)
- [x] 6.2 Pedir y cargar documentos (RF-EDP-03, RF-MOV-07): oficina técnica pide los documentos faltantes a cada cuadrilla con un mensaje de Rito sin montos, o los carga ella; Rito revisa que el documento corresponda y esté firmado y la partida se libera; verificar con `npm test` en `frontend/` y en la vista Oficina técnica
- [x] 6.3 Avances del capataz en vivo en la web (RF-MOV-03, RF-EDP-02): cada cambio viaja como parche del estado por BroadcastChannel (pestañas del mismo equipo) y por Supabase Realtime Broadcast entre equipos (solo con `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`; la clave secreta nunca sale del servidor); verificar con `npm test` en `frontend/` y en la raíz, y abriendo `?capataz` y Oficina técnica a la vez
- [x] 6.4 Planificación en vivo (RF-PRG-01, RF-MOV-03): el porcentaje de cada actividad, step y del proyecto incluye lo que reportó el capataz (en ámbar lo que espera validación del supervisor) y la actividad que cambió se resalta; el EDP y la curva S siguen usando solo lo validado; verificar con `npm test` en `frontend/` y abriendo `?capataz` y Planificación a la vez
- [x] 6.5 Chat del capataz sin fotos de prueba (RF-MOV-03): se quita el apartado de fotos de muestra del chat; el capataz saca o adjunta sus propias fotos, o reporta por texto o voz; verificar con `npm test` en `frontend/` y abriendo `?capataz`
- [x] 6.6 "Pregúntale a Rito" (RF-UI-03, RF-UI-01): el chat de oficina técnica, planificación, war room y gerencia lleva la cara de Rito en el botón y en el título, y el agente se presenta como Rito; verificar abriendo Planificación y el chat flotante
- [x] 6.7 Rito flotante (RF-UI-03): el botón flotante de Oficina técnica, Planificación y War room es solo la cara de Rito (con nombre accesible "Pregúntale a Rito"); al abrir, el foco va a la pregunta, Escape cierra el chat y el foco vuelve al botón; verificar abriendo Planificación con teclado
- [x] 6.8 Chat enfocado del capataz (RF-MOV-03, RF-UI-02): en la vista web del capataz, el botón "Enfocar chat" oculta el detalle (Rito, tareas de hoy, cómo funciona), centra y agranda el chat; "Ver detalle" lo vuelve a mostrar. La preferencia se recuerda en el navegador; verificar abriendo Capataz
- [x] 6.9 Carpeta del EDP para el mandante (RF-EDP-04, RF-EDP-05, RF-EDP-07): el EDP se descarga como .zip con el PDF (que trae el índice de la carpeta), los documentos que exige la BMP para cada avance del período, los documentos de cumplimiento y las fotos de terreno; los documentos de la demo son PDF sintéticos marcados como tales. La descarga solo se habilita cuando la validación no tiene bloqueos. La semilla trae toda la documentación completa y una tarea simple sin avance físico (luminarias de techo, partida EL-02 pagada por hito) que bloquea el EDP hasta que el capataz la reporta con Rito; verificar con `npm test` en `frontend/` (`validacion-edp.test.js`) y en Oficina técnica tras reportar las luminarias desde Capataz
- [x] 6.10 Rito consigue los documentos que faltan (RF-AGT-04, RF-BMP-03, RF-EDP-03, RF-MOV-07, RF-MOV-10): busca primero en lo ya cargado (fotos y adjuntos sin vincular de la cuadrilla, revisados por Claude), pide el resto al capataz del turno en curso con aviso al teléfono y un borrador prellenado para firmar, recuerda y luego escala al otro turno y a la bandeja de oficina técnica, y al llegar el documento revisa que corresponda y esté firmado antes de cerrar el pedido. Se agrega un segundo escenario de demo seleccionable ("faltan documentos": avance físico completo y tres documentos pendientes, `?demo=documentos`); verificar con `npm test` en `frontend/` (`documentos-agente.test.js`)
- [x] 6.11 Arreglos tras validar la demo (RF-MOV-07, RF-MOV-10, RF-UI-02): en la APK el borrador del documento se guarda o abre con el menú de Android; el rechazo de un avance le llega al capataz como mensaje y notificación; "Activar avisos" hace sonar y notificar al supervisor cuando entra algo a su bandeja; verificar con `npm test` en `frontend/` (`documentos-agente.test.js`)
- [x] 6.12 Mensaje del capataz al tiro en la web (RF-MOV-03, RF-EDP-02, RF-AGT-05): el mensaje se difunde apenas se guarda, sin esperar la respuesta de Claude; mientras Rito responde viajan sus pasos y el texto parcial ("escribiendo…") y al final el cambio completo; verificar con `npm test` en `frontend/` (`vivo-instantaneo.test.js`) y abriendo `?capataz` y Capataz a la vez
- [x] 6.13 Oficina técnica en pestañas y gestión del mandante (RF-UI-02, RF-EDP-02, RF-EDP-03, RF-EDP-06): pestañas Por revisar (avances por validar primero), Validación del EDP, Mandante y Avance y BIM; lo que el mandante devuelve o rechaza queda en la bandeja y oficina técnica se lo pide al capataz o lo resuelve y reenvía con respuesta; cada comentario del mandante queda como lección que usa el agente financiero y nunca va al contexto de los mensajes a capataces; verificar con `npm test` en `frontend/` (`mandante-ot.test.js`)
- [x] 6.14 Fotos del capataz en el BIM (RF-MOV-03, RF-EDP-02, RF-EDP-04): cada foto queda en el IWP de su tarea; el árbol AWP marca con una cámara los IWP con fotos, el modelo muestra un alfiler y al elegir el IWP se ven sus fotos; verificar con `npm test` en `frontend/` (`mandante-ot.test.js`) y en Oficina técnica, pestaña Avance y BIM

## 7. Seguridad, proyección y BIM

- [x] 7.1 Cámara de los lentes como panel sobre el chat y las tareas (RF-MOV-03): el capataz no pierde el contexto; verificar en el simulador con "Usar lentes"
- [x] 7.2 Respaldos a la vista del mandante (RF-EDP-04, RF-EDP-06): fotos y PDF por tarea dentro de cada partida; lo pesado viaja en mensajes aparte; verificar con `npm test` en `frontend/` (`respaldos.test.js`)
- [x] 7.3 Seguridad en terreno (RF-SEG-01 a RF-SEG-07): verificar con `npm test` en `frontend/` (`seguridad.test.js`, `cola.test.js`)
- [x] 7.4 Proyección y plan de recuperación (RF-PRO-01 a RF-PRO-05): verificar con `npm test` en `frontend/` (`proyeccion.test.js`)
- [x] 7.5 Agente que compara fotos con el BIM (RF-BIM-01 a RF-BIM-04): verificar con `npm test` en `frontend/` (`bim-fotos.test.js`) y en Avance y BIM con IA activa

## 8. Carta Gantt y documentos del mandante

- [x] 8.1 Carta Gantt en Planificación (RF-PRG-01, RF-PRG-06, RF-PRG-07, RF-PRG-10): paquetes, actividades y steps con su avance, filtros combinables, escala mes, semana y día, atraso proyectado y actividades que atrasan la obra. Es de solo lectura; verificar con `npm test` en `frontend/` (`gantt.test.js`)
- [x] 8.2 El mandante abre los PDF (RF-EDP-04, RF-EDP-06): los de cada tarea y los que exige el contrato; lo que carga una persona nunca se reemplaza por un ejemplo; verificar con `npm test` en `frontend/` (`respaldos.test.js`)

## 9. Pendientes que llevan a su lugar, semáforo e informes

- [x] 9.1 Cada pendiente lleva a su lugar (RF-UI-02, RF-EDP-02): contador, tarjetas de la validación, avisos antes del corte, notificación y trisemanal abren la tarea, la partida o el documento, con el foco puesto; verificar con `npm test` en `frontend/` (`pendientes.test.js`)
- [x] 9.2 Pedir a la cuadrilla cualquier pendiente (RF-EDP-03, RF-ROL-07): el mensaje se edita antes de mandarlo y no puede llevar montos ni el estado de pago; verificar con `pendientes.test.js`
- [x] 9.3 Semáforo de estado de pago, avance y seguridad en Oficina técnica (RF-UI-02, RF-EDP-02): lo calcula el código; verificar con `pendientes.test.js`
- [x] 9.4 War room dentro de Gerencia, con informes en PDF (RF-UI-02): Resumen, Indicadores, ¿Qué pasaría si…? e Informes; verificar con `pendientes.test.js`
- [x] 9.5 PDF a la vista del mandante (RF-EDP-04, RF-EDP-06): el estado de pago se lee siempre, como borrador mientras no se pueda emitir, y los documentos del contrato van arriba; verificar en Mandante con la Demo 2
- [x] 9.6 Campana de notificaciones (RF-UI-02, RF-EDP-02): lo que falta resolver y las novedades de terreno, cada una con su destino; el mandante solo recibe las suyas y el capataz no la ve; verificar con `npm test` en `frontend/` (`buscar.test.js`)
- [x] 9.7 Buscador general y filtros en Por revisar, Validación, Mandante, Programa, Trisemanal y BMP (RF-UI-02): sin importar tildes ni mayúsculas; verificar con `buscar.test.js`
- [x] 9.8 Se quita la guía de pasos de la demo y la app del capataz usa un solo margen lateral (RF-UI-01, RF-MOV-03): verificar en `?capataz` a 375 y 440 px de ancho
- [x] 9.9 Número de pendientes en el icono de la app del capataz (RF-MOV-07, RF-UI-02): lo que espera su respuesta, y baja cuando lo resuelve; en iPhone también con la app cerrada. Verificar con `npm test` en `frontend/` (`push-oficina.test.js`) y en la raíz (`funciones.test.js`)
- [x] 9.10 Rito Lentes recibe los avisos y el número con la app cerrada (RF-MOV-07): verificar con `npm test` en la raíz (`funciones.test.js`) y en `frontend/` (`avisos.test.js`)
