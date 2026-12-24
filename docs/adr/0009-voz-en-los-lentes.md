# 0009. Voz en los lentes: reporte hablado y conversación con oficina técnica

Estado: propuesta

## Contexto

Con los lentes puestos, el capataz quiere cerrar una tarea sin tocar el teléfono: contar lo que hizo y sumar la foto o el video. Oficina técnica quiere hablarle y oír lo que pasa en terreno.

## Decisión

- **Botón de los lentes** (capacidad Inputs del kit de Meta): un toque saca una foto, dos toques empiezan y terminan el reporte hablado, mantenerlo graba un video hablado que se manda al terminar. Dos toques en la patilla leen las tareas del día, sin montos (RF-ROL-07). Un toque en la patilla lo usa Meta para pausar y no llega a la app. Lo mismo se puede hacer con los botones de la pantalla.
- **Micrófono:** el sonido llega dentro del video (PCM de 16 kHz). Así no se usa el modo llamada de Bluetooth y los parlantes de los lentes siguen libres. Si no llega sonido, la app se vuelve a abrir solo con video.
- **Reporte hablado:** el iPhone pasa la voz a texto y el mensaje sale al chat con el audio, el texto y lo que se sacó, por la misma cola que funciona sin internet (ADR 0008). Si el dictado en vivo falla, se intenta de nuevo con el audio grabado. Si se corta o se apaga la cámara a la mitad, se manda lo que ya se dijo y se sacó. Las fotos y los videos se borran del teléfono recién cuando el chat confirma que los recibió. Mientras dura un reporte, oficina técnica no se oye en los lentes, para que su voz no quede grabada.
- **Conversación:** el sonido va por el mismo WebSocket del video (ADR 0007), en trozos de 0,1 segundos. Le habla una persona de oficina a la vez. Mientras oficina habla, no se manda lo que oyen los lentes, para que no escuche su propio eco: se conversa por turnos, como con una radio.
- El micrófono de oficina se abre con un clic y se cierra al dejar de mirar o al ocultar la pestaña. El capataz oye un aviso cuando alguien entra a mirarlo, y puede silenciar su micrófono.
- La conversación no se graba. El audio de un reporte sí queda en el chat y en la bitácora (ADR 0010), como cualquier nota de voz.

## Consecuencias

- El botón y el sonido del video son funciones de prueba de Meta: sirven para desarrollo, pero todavía no para publicar la app, y hay que activarlas en Wearables Developer Center si no se usa el modo desarrollador.
- La pantalla de los lentes tiene que quedar abierta: con el teléfono bloqueado se corta la cámara y el botón deja de responder.
- Sin internet, el reporte hablado depende de que el iPhone tenga descargado el dictado en español. Las fotos y los videos se guardan igual.
- El video enviado no lleva sonido: la voz va aparte, en la nota de voz.
- Como la demo no tiene ingreso con usuario, cualquiera que abra la web puede escuchar y hablarle al capataz mientras transmite. Antes de usarlo en una obra real hace falta autenticación (RF-AUT, RF-ROL), y sumar el sonido de terreno a la política de privacidad y al aviso a los trabajadores.
