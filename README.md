# Rito: el estado de pago se arma solo

| | |
|---|---|
| **Proyecto** | Rito |
| **Equipo** | Syntaxis Lab |
| **Hackathon** | Hack CChC 2026 |
| **Track** | 3: Cadena de valor |
| **Demo** | https://rito.syntaxis.cl |
| **App del capataz** | [rito.apk](https://github.com/syntaxiscorp/syntaxis-lab/releases/download/apk/rito.apk) (Android). En la web: https://rito.syntaxis.cl/?capataz |

> Confeccionar un estado de pago (EDP) cuesta 0 horas hombre: las personas solo revisan.

## De qué se trata

Rito es un agente de IA para obras de construcción que arma el estado de pago a partir de la evidencia de terreno.

El capataz le escribe a Rito desde el teléfono, como a un compañero de obra. Puede mandar una foto, una nota de voz o una frase, por ejemplo "terminamos la instalación de luminarias del techo". Rito reconoce a qué tarea del programa corresponde, estima el avance y lo anota.

Con ese avance, el sistema calcula el EDP según la base de medición y pago (BMP) del contrato y revisa que cada partida tenga su respaldo. Cuando no falta nada, entrega la carpeta para el mandante: un .zip con el PDF del EDP y toda la documentación.

Oficina técnica revisa solo lo que el agente no pudo resolver. El mandante aprueba, observa o rechaza partida por partida, y cada comentario suyo queda como lección para el próximo EDP.

## El problema

Cifras del "Estudio de la industria de la construcción en Chile" preparado para el hackathon (las fuentes están citadas en ese estudio):

- El plazo promedio de pago en Chile es de 44 días, 14 más que el máximo legal de 30. La construcción concentra el 20% del monto moroso del país, siendo el 9% de las empresas.
- Los contratos pierden en promedio un 8,6% de su valor por mala gestión a lo largo de su ciclo de vida.
- La productividad en edificación es de 0,24 m² por persona-día en Chile, contra 0,37 m² en referentes OCDE, y faltan unos 188 mil trabajadores.
- 9 de cada 10 profesionales usan IA, pero 9 de cada 10 empresas no la tienen en procesos relevantes.

En obra, el EDP se arma a mano a fin de mes. Oficina técnica persigue planillas, fotos y protocolos por WhatsApp y correo, digita cantidades y concilia con el mandante. Cada día de atraso en el EDP es un día más financiando la obra con capital propio o con factoring.

## Cómo lo resuelve

- **Rito, agente de terreno.** Conversa con el capataz y convierte fotos, videos, notas de voz, PDF y planillas en avance del programa. La foto es sugerida, no obligatoria. Si no se pudo avanzar (lluvia, materiales, planos), registra la causa y propone de inmediato tareas alternativas. También avisa cuando el clima afecta el trabajo. Nunca le muestra montos al capataz.
- **Rito, documentos.** Cuando falta un documento que exige la BMP, primero lo busca en lo que ya llegó. Si no está, se lo pide al capataz con un borrador listo para firmar. Si nadie responde, le recuerda y después lo deja en la bandeja de oficina técnica.
- **Validación del EDP, hecha por el código.**
  - Revisa cada partida: precio por cantidad, acumulado contra lo contratado, respaldo de terreno y documentos.
  - Cada partida queda lista, observada o bloqueada.
  - La carpeta del EDP solo se puede descargar cuando no hay bloqueos.
- **Agente financiero.** Revisa el EDP calculado y anticipa qué observaría el mandante, usando las lecciones de EDP anteriores. Avisa antes del corte qué falta para no perder plata.
- **Planificación y control.**
  - Programa de Primavera P6 (.xer) bajado a steps con la BMP, programa trisemanal con PPC.
  - Modelo BIM por AWP con las fotos de terreno de cada IWP.
  - Gerencia con indicadores, supuestos, informes en PDF y resumen diario para cada nivel.
- **Cada pendiente lleva a su lugar.** El contador, las tarjetas, los avisos, el semáforo y el trisemanal abren la tarea, la partida o el documento que hay que resolver.
- **Campana y buscador en todas las vistas de oficina.** La campana junta lo que falta resolver y las novedades de terreno; el buscador encuentra tareas, partidas, cuadrillas y documentos. Los pendientes, el trisemanal, el programa, la BMP y las partidas tienen su propio filtro. El mandante solo ve y encuentra lo suyo.
- **En vivo.** Lo que el capataz reporta desde el teléfono aparece al tiro en la web. Oficina técnica recibe un aviso con sonido cuando tiene algo por revisar.

Principios del diseño:

- **El LLM interpreta; el código calcula.** Ningún monto sale del modelo.
- **Rito valida solo cuando se cumplen tres condiciones:** confianza de 80% o más, monto de $60 MM o menos, y ninguna restricción de turno rota. Todo lo demás lo revisa una persona.
- **El capataz no ve montos ni el estado de pago**, ni en su pantalla ni en lo que se le pasa al modelo.
- **Todos los datos son sintéticos:** una obra ficticia de montaje industrial.

## Stack

| Capa | Tecnología |
|---|---|
| Web | React 18, Vite 5 y Tailwind CSS 4 (JavaScript); three.js para el BIM; jsPDF y fflate para el PDF y la carpeta .zip del EDP |
| App del capataz | Android y iOS con Capacitor 9: notificaciones locales, reconocimiento de voz, archivos y compartir |
| IA | Claude Opus 5.5 de Anthropic: pensamiento adaptativo, esfuerzo configurable, lectura de fotos y PDF, respuestas en streaming |
| Backend publicado | Worker de Cloudflare (Node con el SDK de Anthropic) como puente de streaming a Claude; las mismas funciones de `api/` corren también en Vercel. La API key vive solo en el entorno del despliegue |
| Tiempo real | Firebase Realtime Database (mensajes de vida corta) entre el teléfono y la web |
| Versión local | FastAPI (Python) y Docker Compose, con el mismo puente a Claude |
| Calidad | Vitest, `node --test`, pytest y GitHub Actions (CI y compilación de la APK) |
| Método | Desarrollo guiado por especificaciones con OpenSpec. PRD y SRS en `docs/`, decisiones de arquitectura en `docs/adr/` |

## Probar la demo

1. Abre https://rito.syntaxis.cl. La barra lateral tiene los roles (Capataz, Oficina técnica, Planificación, Mandante, Gerencia) y el escenario de la demo.
2. En el teléfono, instala la [APK](https://github.com/syntaxiscorp/syntaxis-lab/releases/download/apk/rito.apk) y elige un capataz:
   - Ana Muñoz: Demo 1, falta avance físico.
   - Pedro Soto: Demo 2, faltan documentos.

   El teléfono y la web quedan sincronizados.
3. Sigue el guion de más abajo. El botón "Reiniciar demo" vuelve todo al inicio.

## Qué muestra (una vista por rol)

| Rol | Qué hace |
|---|---|
| Capataz | Chat con Rito en la app del capataz (APK Android o la vista web `?capataz`), por cuadrilla y turno, con "Tareas de hoy", respuestas rápidas, fotos, adjuntos y notas de voz. Foto + frase: Rito marca la tarea y sube el avance (sin mostrar montos). Si dice que no pudo avanzar (lluvia, materiales, planos), registra la causa y **propone de inmediato 2 o 3 tareas alternativas** (bajo techo si es clima, o documentos pendientes que liberan cobros). Entrega de turno automática. |
| Oficina técnica | Semáforo de estado de pago, avance y seguridad al entrar; cada luz lleva a lo que hay que resolver. Cualquier pendiente se le puede pedir a una cuadrilla, sin montos. Modelo BIM de ejemplo (three.js) enlazado al árbol AWP: al pasar por un CWA, CWP o IWP se aísla en 3D, coloreado por avance. Bandeja con lo único que necesita una persona: validar o rechazar avances, causas de no avance, alertas del agente financiero. EDP calculado (p × q con BMP, retención, anticipo, reajuste UF, retenciones por documentos), "Revisar con IA" y **carpeta del EDP en .zip** (PDF del EDP con su índice, documentos que exige la BMP, documentos de cumplimiento y fotos de terreno), que se habilita solo cuando la validación no tiene bloqueos. |
| Mandante | El EDP como documento, partida por partida: aprobar, observar, pedir respaldo o rechazar. Abre el PDF del EDP (borrador mientras no se pueda emitir), los documentos del contrato y los respaldos de cada tarea. Descarga la carpeta del EDP (.zip) cuando no hay bloqueos. |
| Planificación | Programa Primavera P6 (PBC) a nivel 4, una actividad por IWP, bajado a steps con las sub-etapas de la BMP (SUM/PRE/CON/ENT, % físico y % pago). Importa un `.xer` (trae uno de ejemplo), muestra nuevas actividades y cambios de fecha y los aplica; exporta el `.xer` con los cambios. Programa trisemanal con restricciones y PPC, revisado por IA. Tareas nuevas desde el sistema o desde el chat del capataz, con aprobación de oficina técnica; quedan fuera del PBC hasta que el mandante las autorice. BMP estándar y contrato ficticio. |
| Ficha del proyecto (clic en el nombre arriba) | Datos del contrato, dirección y ubicación, plano esquemático de la faena, dotación por cuadrilla y turno e indirectos, organigrama de terreno. |
| Gerencia | Cuatro pestañas. Resumen: KPI, curva S, impacto en pesos del atraso, resumen de las 7:30 y chat con Rito en **streaming**. Indicadores (antes War room): plazo, costo, recursos, seguridad, calidad, ingeniería y comercial, con filtro por estado y tendencia semanal. ¿Qué pasaría si…?: supuestos y su efecto. Informes: ejecutivo, indicadores, avance y estado de pago, para ver o descargar en PDF. |

Mientras la IA trabaja, un panel muestra cada paso ("Identifiqué al capataz", "Cargué 10 tareas", "Rito está escribiendo… 300 caracteres") y el texto aparece de a poco.

Regla de diseño: **el LLM interpreta, el código calcula.** Ningún monto sale del modelo.

## Guion de la demo

La misma guía aparece arriba en la web.

### Demo 1: falta avance físico

La semilla trae toda la documentación completa; lo único que frena el EDP es el avance físico de una tarea simple: la instalación de luminarias de techo de la sala eléctrica (partida EL-02, se paga como hito).

1. Capataz: elige a Ana Muñoz (piping y eléctrico), saca una foto de las luminarias y escribe "terminamos la instalación de luminarias del techo". Rito la marca al 100%.
2. Escribe "No pudimos avanzar hoy por lluvia": el agente registra la causa y propone tareas; elige una.
3. Oficina técnica: la validación del EDP pasa de "Falta avance físico" a "EDP listo para emitir"; descarga la carpeta (.zip) con el PDF y la documentación.
4. Mandante: aprueba, observa una partida y descarga la carpeta del EDP.
5. Gerencia: "¿Cuánto facturamos este mes y cuánto ahorramos en factoring?".

El botón "Reiniciar demo" de la barra lateral vuelve todo al inicio.

Avisos al supervisor: en la web, el botón **Activar avisos** de la barra lateral hace que suene, vibre y llegue una notificación cada vez que entra algo a la bandeja de oficina técnica (el navegador pide permiso la primera vez). La pestaña también muestra cuántas cosas hay por revisar. Tras recargar la página hay que volver a tocarlo para que suene.

Oficina técnica en pestañas: **Por revisar** (primero los avances por validar, luego lo que devolvió u observó el mandante, documentos sin respuesta, tareas sin avance, tareas nuevas y alertas), **Validación del EDP**, **Mandante** y **Avance y BIM**.

Lo que dice el mandante: cuando pide más respaldo o rechaza una partida, queda en la bandeja de oficina técnica, que decide: se lo pide al capataz (Rito le escribe y hace seguimiento) o lo resuelve y reenvía la partida con su respuesta. Cada comentario del mandante, también una aprobación con observación, queda como lección en la pestaña **Mandante**; el agente financiero la usa al revisar el EDP y avisa antes del corte.

Fotos en el BIM: cada foto que manda un capataz queda en el IWP de su tarea. En **Avance y BIM** los IWP con fotos llevan un ícono de cámara en el árbol y un alfiler en el modelo; al hacer clic en uno se ven sus fotos.

### Demo 2: faltan documentos

En la barra lateral, **Escenario de la demo** cambia a "Demo 2: faltan documentos" (o abre la web con `?demo=documentos`; en el teléfono, elige a Pedro Soto). Ahí todo el avance físico está completo y faltan dos documentos de Pedro Soto que exige la BMP. Rito trata de conseguirlos solo:

1. Oficina técnica: "Conseguir con Rito". Rito busca primero en lo que ya llegó (encuentra el protocolo de torque en una foto que Pedro ya había mandado y lo deja anotado) y le pide el protocolo topográfico a Pedro, a cualquier hora, con un borrador prellenado para firmar.
2. Capataz: le llega un aviso al teléfono (en la APK pide permiso de notificaciones la primera vez). En el mensaje de Rito toca "Mandar foto o PDF"; Rito revisa que sea el documento pedido y que esté firmado, y cierra el pedido.
3. Si nadie responde, Rito recuerda a los 2 minutos y a los 4 escala: lo deja en la bandeja de oficina técnica ("Hacer seguimiento ahora" lo adelanta).
4. Con el último documento, la validación pasa a "EDP listo para emitir" y se descarga la carpeta .zip.

## Cómo correrlo (todo local, con Docker)

```bash
docker compose up --build
```

Abre http://localhost:8000. Funciona sin internet una vez construida la imagen (las tipografías van incluidas).
Abajo a la izquierda, el botón de la IA (dice "IA simulada" mientras no hay key): eliges modelo (Opus 5.5 por defecto, Sonnet 5.5, Haiku 5.5 u otro id), esfuerzo (low a max) y pegas la API key de Anthropic.

Sobre la API key:
- Se ingresa en el panel y queda **solo en la memoria del servidor** mientras corre. No se escribe en disco ni vuelve al navegador.
- Alternativa: copia `.env.example` como `.env` y pon ahí la key. `.env` está en `.gitignore` y `.dockerignore`, así que no se versiona ni entra a la imagen.
- Sin key, todo funciona en **modo simulado** (reglas fijas), útil para ensayar sin gastar.

Sin Docker: `pip install -r backend/requirements.txt`, luego `cd frontend && npm install && npm run build`, y desde `backend/`: `uvicorn app.main:app --port 8000`.
Para desarrollar el frontend con recarga: `npm run dev` en `frontend/` (puerto 5173, usa el backend en 8000).

## Rito y los permisos del capataz

- Rito aparece en el chat del capataz con una pose según el momento: saluda (inicio de turno), piensa (mientras la IA revisa), celebra (tarea cerrada), lluvia (no se avanzó por clima) y pide foto (falta evidencia). Imágenes en `frontend/src/assets/rito/`, lógica en `frontend/src/rito.js`.
- **El capataz nunca ve montos ni el estado de pago.** Su vista y las respuestas del agente hablan solo de avance, tareas, evidencia y metas del turno. El prompt del agente de terreno lo prohíbe y a la IA no se le pasan los valores de las tareas en esa conversación. Los montos los ven oficina técnica, mandante y gerencia.

## Diseño: dirección A "Plano técnico" con Tailwind

- **Tokens editables en un solo archivo: `design/tokens.json`** (colores, tipografías IBM Plex Sans y Plex Sans Condensed, tamaños y radios). Después de editarlo corre `node scripts/tokens.mjs`: genera `design/build/theme.css`, el tema de Tailwind 4. Cada token queda como clase (`bg-primary`, `text-ink-2`, `font-condensed`, `rounded-md`) y como variable CSS que usa `frontend/src/styles.css`.
- `frontend/src/index.css` ordena las capas: tema y utilidades de Tailwind, tipografías locales (@fontsource), el tema generado y los estilos de la app.
- Barra lateral oscura con los roles, encabezados con grilla de plano, botones casi rectos, azul `primary` para acciones y amarillo casco `accent` para destacados. Detalle en `docs/adr/0002-direccion-a-tailwind.md`.

## Publicar en Vercel (alternativa, web instalable)

El repositorio trae `vercel.json`: compila `frontend/` y publica `api/llm.js` y `api/settings.js` como funciones (el mismo puente a Claude del backend Python, sin estado).

1. En Vercel, **Add New → Project** e importa este repositorio. No hay que cambiar nada de build: lo toma de `vercel.json`.
2. En **Settings → Environment Variables** agrega `ANTHROPIC_API_KEY` y vuelve a desplegar. Sin la clave, la demo corre en modo simulado.
3. Abre la URL en el teléfono y usa **Agregar a la pantalla de inicio**: queda instalada como app (PWA).

La clave vive solo en Vercel; el panel de IA de la versión publicada no acepta claves. Cualquiera con el enlace usa esa clave, así que conviene ponerle un límite de gasto en la consola de Anthropic.

## Publicar en Cloudflare Workers

`wrangler.jsonc` publica la misma web y las mismas funciones de `api/` como un Worker (`cloudflare/worker.js`): los assets salen de `frontend/dist` y `/api/*` pasa por el Worker. Con `nodejs_compat`, las variables y secrets del Worker llegan a `process.env`.

1. Compila: `npm ci && npm ci --prefix frontend && npm run build --prefix frontend`.
2. Publica: `npx wrangler deploy` (la primera vez, `npx wrangler login`). Si tu usuario tiene varias cuentas de Cloudflare, define `CLOUDFLARE_ACCOUNT_ID` en `.env` (no se versiona) o en el entorno.
3. Secrets: `npx wrangler secret put ANTHROPIC_API_KEY`, `FIREBASE_DATABASE_URL` y, para la voz de Rito, `GOOGLE_TTS_KEY`.

## Adjuntos y notas de voz

En el chat del capataz y en "Pregúntale a Rito" se pueden adjuntar fotos, videos, PDF y planillas (.xlsx o .csv), y grabar notas de voz. Claude lee fotos y PDF, pero no escucha audio ni ve video: el video se manda como 4 cuadros, la planilla se convierte a texto en el navegador y la nota de voz se transcribe en el teléfono (dictado de Chrome en la web; reconocedor de voz del sistema en la APK). La versión publicada en Vercel acepta hasta 4,5 MB por mensaje.

## Rito responde con voz

Si el capataz le manda una nota de voz, Rito le responde con texto y además lo lee en voz alta (lo mismo que muestra su chat, sin montos). El audio lo arma `/api/voz` con Google Cloud Text-to-Speech (voz `es-US-Chirp3-HD-Charon`, se cambia con `TTS_VOZ`); la clave va en `GOOGLE_TTS_KEY`, restringida a esa API, y nunca llega al teléfono. Sin clave o sin red habla la voz del teléfono: el motor de voz de Android en la APK y la Web Speech API en el navegador. Mientras habla aparece el botón **Callar**.

## Validación del EDP y avances en vivo

En Oficina técnica, el panel **Validación del EDP** lo arma el código, no el modelo: revisa por partida precio × cantidad, que cuadre con el avance de las tareas, el acumulado contra lo contratado, la evidencia y los documentos que exige la BMP, y en el total el reajuste, las retenciones, el anticipo y los documentos del mandante. Cada partida queda lista, observada o bloqueada. Los documentos que faltan se piden a las cuadrillas (Rito les escribe sin montos) o se cargan ahí mismo; Rito revisa que correspondan y estén firmados.

Lo que reporta el capataz aparece en vivo en la web. Entre pestañas del mismo equipo funciona siempre; entre el teléfono y otro computador usa Firebase Realtime Database: cada cambio se escribe como mensaje en `salas/<sala>/msgs`, los demás lo leen al tiro y su autor lo borra a los 30 segundos. Para activarlo, define `FIREBASE_DATABASE_URL` (por ejemplo `https://<proyecto>-default-rtdb.firebaseio.com`) en el entorno del despliegue (Vercel, Cloudflare o `.env`) y vuelve a desplegar. La URL es pública; lo que se puede leer y escribir lo limitan las reglas de `database.rules.json` (`firebase deploy --only database`). Todos los que abren la misma sala comparten la obra; la sala por defecto es `obra-demo` y se cambia con `?sala=otra`. Cuando está conectado, el encabezado muestra **En vivo**. El mensaje del capataz sale apenas lo manda, sin esperar la respuesta de Rito; mientras Rito piensa, la web muestra "escribiendo…" con lo que está haciendo y el texto de su respuesta a medida que se escribe.

## App Android (APK)

`movil/` empaqueta la misma web con Capacitor, pero muestra solo a Rito para el capataz: el chat para marcar avances (fotos, videos, PDF, planillas y notas de voz) y sus tareas del día. La app y la web cargan solo dos capataces, uno por escenario: Ana Muñoz (Demo 1: falta avance físico) y Pedro Soto (Demo 2: faltan documentos). Elegir el capataz cambia el escenario en el teléfono y en la web; arriba se ve el escenario y si la app está sincronizada con la web. Esa misma vista se ve en la web con `?capataz` (por ejemplo https://rito.syntaxis.cl/?capataz). El workflow **APK Android** de GitHub Actions la compila; en develop y main la publica en el release `apk`, así que se baja directo desde el teléfono en `https://github.com/syntaxiscorp/syntaxis-lab/releases/download/apk/rito.apk`. La app pide Claude a https://rito.syntaxis.cl; para otra URL, define la variable del repositorio `RITO_API_URL` (Settings → Secrets and variables → Actions → Variables) o pásala al lanzar el workflow a mano. En el teléfono, permite instalar apps de origen desconocido para abrir el APK. La versión se ve arriba a la derecha del chat, por ejemplo `v1.2.0 (42)`: el primer número sale de `frontend/package.json` (súbelo con cada entrega) y el de paréntesis es la compilación del workflow; el release `apk` muestra la misma versión en su título. Hay una sola APK y una sola web: cada entrega se mezcla en main, que compila la APK con la misma versión; la web se publica en Cloudflare con `npx wrangler deploy`.

Para compilarla en local (Node 24, JDK 21 y Android SDK): `cd frontend && npm ci && npm run build`, luego `cd ../movil && npm ci && npm run android && cd android && ./gradlew assembleDebug`.

## App iOS (iPhone)

Es la misma app del capataz, con el proyecto iOS generado por Capacitor (`movil/ios/`, no se versiona). `movil/ios.mjs` le pone los permisos (micrófono, dictado, cámara y fotos), el manifiesto de privacidad y la versión. Necesita un Mac con Xcode y Node 24:

```bash
cd frontend && npm ci && VITE_API_BASE=https://rito.syntaxis.cl VITE_SOLO_CAPATAZ=1 npm run build
cd ../movil && npm ci && npm run ios && npx cap open ios
```

En Xcode, elige un simulador o un iPhone conectado y presiona Run. Para un iPhone o TestFlight hay que firmar: agrega la cuenta de Apple Developer en Xcode → Settings → Accounts y genera el proyecto con `APPLE_TEAM_ID=<equipo>`. `RITO_BUILD=<n>` fija el número de compilación, que debe subir en cada envío a TestFlight. Si `movil/ios/` ya existe, bórrala antes de `npm run ios`; si solo cambió la web, basta con `npx cap sync ios`.

Con la app cerrada, el iPhone recibe un aviso cuando oficina técnica pide documentos, valida o rechaza un avance, o cuando Rito le escribe al capataz (`api/push.js`, ver `docs/adr/0006-push-directo-a-apple.md`). El icono de la app muestra cuántas cosas esperan al capataz (documentos pedidos, mensajes sin contestar, avances no validados, peligros por confirmar) y baja cuando las resuelve; en Android depende del inicio del teléfono (Samsung lo muestra, Pixel solo pone un punto) y se actualiza con la app abierta. Rito Lentes también los recibe: con las dos apps en el mismo teléfono, cada aviso llega dos veces. Para activar los avisos en Cloudflare, crea una clave de Apple Push Notifications service en developer.apple.com y cárgala con `npx wrangler secret put APNS_KEY < AuthKey_<id>.p8`, más `APNS_KEY_ID` y `APNS_TEAM_ID`; el almacén de teléfonos (KV) se crea solo al desplegar.

### Prueba con lentes Meta

"Rito Lentes" es una app aparte (`movil/lentes/`) para reportar con los lentes: el capataz saca fotos y videos que pasan al chat para cerrar una tarea, y puede transmitir en vivo a oficina técnica, que lo ve por su nombre en la pestaña «Terreno en vivo» (`cloudflare/en-vivo.js`, solo en Cloudflare; ver `docs/adr/0007-lentes-en-vivo.md`). Oficina técnica también lo escucha y le habla. Con el botón de los lentes reporta sin tocar el teléfono: un toque saca una foto, dos empiezan y terminan un reporte hablado, y mantenerlo graba un video hablado (`docs/adr/0009-voz-en-los-lentes.md`). Ni el video en vivo ni la conversación se guardan. La app del capataz no incluye el kit de Meta. Usa el [Device Access Toolkit](https://wearables.developer.meta.com/docs/develop/) 1.2.0 y necesita iOS 17.2 y Xcode 26.4. Con la web ya compilada para el teléfono y `movil/ios/` sin generar:

```bash
npm ci && npm run lentes && npx cap open ios
```

En el simulador usa lentes simulados; las variables `LENTES_VIDEO` y `LENTES_FOTO` del esquema apuntan a un video HEVC y una foto del Mac que hacen de cámara, y `LENTES_VOZ` a un audio que hace de micrófono. El botón se aprieta con `xcrun simctl spawn booted notifyutil -p rito.boton.foto` (o `.reporte`, `.video`, `.tareas`). Con lentes reales hacen falta la app Meta AI V302, los lentes en la versión V130 y el modo desarrollador, que Meta solo activa a una [cuenta verificada](https://wearables.developer.meta.com/docs/develop/verification/). El video llega por una red Wi-Fi de los lentes: la pantalla mide si el iPhone conserva internet, condición para transmitirlo. El proyecto generado queda convertido en la app de prueba; para volver a Rito, borra `movil/ios/` y corre `npm run ios`.

### Seguridad, proyección y fotos contra el BIM

- **Avisar un peligro** (Capataz): registra un riesgo, un casi accidente o una persona lesionada, y puede detener la tarea. Oficina técnica lo ve en «Seguridad».
- **Proyección** (Oficina técnica): cuándo termina la obra al ritmo de hoy y qué pasa con más gente, más horas o partiendo por lo que se cobra antes. Lo calcula el código.
- **Carta Gantt** (Planificación): el programa completo con el avance de terreno, el atraso proyectado y las actividades que atrasan la obra si se atrasan. Todavía no se edita desde ahí.
- **PDF para el mandante**: abre los protocolos de cada tarea y los documentos del contrato antes de decidir. Los que trae la demo son de ejemplo y lo dicen.
- **Comparar con el BIM** (Avance y BIM): un agente cuenta en las fotos qué elementos del modelo están montados. Necesita la IA activa; sin ella propone según lo reportado y pide confirmar.

Las decisiones están en `docs/adr/0011-seguridad-proyeccion-y-bim.md`.

### Bitácora de terreno

Todo lo que manda el capataz (textos, notas de voz, fotos, videos y documentos) queda en la pestaña «Bitácora de terreno» de oficina técnica, ordenado por día, durante 90 días (`cloudflare/bitacora.js`, solo en Cloudflare; ver `docs/adr/0010-bitacora-de-terreno.md`). Sin clave, la puede ver cualquiera que abra la web. Para pedir una:

```bash
npx wrangler secret put BITACORA_CLAVE
```

### Sin internet

Lo que manda el capataz se guarda primero en el teléfono y sale solo cuando hay señal, en orden y con su hora, aunque se haya cerrado la app (RF-MOV-08, `docs/adr/0008-sin-internet.md`). La respuesta de Rito y la transmisión en vivo sí necesitan internet.

## Pruebas

- `cd frontend && npm test`: recorre el flujo del capataz en modo simulado y falla si a su chat llega un monto, el EDP o la palabra cobro (RF-ROL-07, RF-MOV-11).
- `cd backend && pip install -r requirements-dev.txt && pytest`: la API key nunca vuelve al navegador y el servidor no entrega archivos fuera de la app.
- `npm ci && npm test` en la raíz: las funciones de Vercel contra una API de Anthropic simulada (streaming, reintento sin fallback, CORS y que la clave nunca vuelve).
- La CI (`.github/workflows/ci.yml`) corre las tres, revisa que `design/build/theme.css` esté al día, compila la web y construye la imagen Docker.

## Estructura

- `frontend/src/standalone/api.js`: lógica de la demo (agentes, prompts, motor AWP, curva S, EDP) que corre en el navegador.
- `frontend/src/App.jsx`, `styles.css`, `lib.js` (PDF con jsPDF, streaming), `edpZip.js` (carpeta del EDP en .zip con documentos sintéticos), `Md.jsx`: interfaz React.
- `design/tokens.json` → `design/build/theme.css` (con `node scripts/tokens.mjs`) y `frontend/src/index.css`: tokens de diseño y Tailwind.
- `design/avatar/`: fuentes del avatar Rito (poses en alta resolución e ícono Android).
- `docs/`: PRD, SRS y decisiones de arquitectura (`docs/adr/`). `openspec/`: changes de la metodología SDD.
- `backend/app/main.py`: `/api/llm` (puente de streaming a Claude, SSE) y `/api/settings` (modelo, esfuerzo, API key solo en memoria).
- `backend/app/llm.py`: cliente de Claude (modelo y esfuerzo configurables, pensamiento adaptativo, fallback del servidor ante rechazos).
- `backend/app/data.py`, `engine.py`, `agents.py`: versión Python original del motor y los agentes (de referencia; `seed.json` se genera desde `data.py`).
- `samples/`: fotos sintéticas de prueba.
- `api/` y `vercel.json`: funciones de Vercel (puente a Claude) para la versión publicada. `frontend/public/manifest.webmanifest` y `sw.js`: web instalable.
- `movil/`: app Android y iOS con Capacitor (los proyectos `android/` e `ios/` se generan, no se versionan).

Estado en memoria del navegador: recargar la página vuelve al inicio. Para producción: Postgres y almacenamiento de fotos. El sistema anterior con Supabase, login y app Expo quedó en la rama `archivo/sistema-supabase` (ver `docs/adr/0004-demo-rito-local.md`).

## Versión web sin instalar nada

`npm run build -- --mode standalone` (en `frontend/`) genera `dist-standalone/index.html`, un solo archivo donde la lógica del backend corre en el navegador (`src/standalone/api.js`, con los datos de `seed.json`). Si cambias `backend/app/data.py`, regenera `seed.json`.
