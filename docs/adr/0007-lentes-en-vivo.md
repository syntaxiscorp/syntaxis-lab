# 0007. Lentes Meta: evidencia y video en vivo

Estado: propuesta

## Contexto

El capataz trabaja con las manos ocupadas. Con lentes Ray-Ban Meta puede sacar la foto o el video que cierra una tarea sin tomar el teléfono, y oficina técnica puede ver lo que él ve sin ir a terreno.

## Decisión

- Una app aparte, **Rito Lentes** (`movil/lentes.mjs`), usa el kit de Meta. La app Rito no lo incluye mientras el kit no se pueda publicar a cualquier persona.
- Las fotos y los videos (hasta 30 segundos y 4 por mensaje) pasan al chat como un adjunto más: siguen el mismo camino que una foto del teléfono, con la misma revisión de Rito y de oficina técnica.
- El video en vivo viaja como imágenes JPEG por WebSocket hasta un Durable Object de Cloudflare (`cloudflare/en-vivo.js`), que las reparte a quienes miran. No se usa WebRTC: para mirar una faena bastan cerca de 6 imágenes por segundo y así no se suma otro servicio ni otra librería.
- Oficina técnica ve en «Terreno en vivo» a los capataces con lentes, por nombre. El servidor guarda solo la cuadrilla y el turno; el nombre lo pone la web. Un teléfono sin uso sale de la lista a los 60 días.
- Transmitir lo decide siempre el capataz, que ve en su pantalla que está transmitiendo y cuántas personas miran. Se corta al apagar la cámara, al salir de la pantalla o al bloquear el teléfono. El video no se guarda. El sonido y la conversación están en el ADR 0009.
- Si quien mira tiene mala conexión se saltan imágenes, para mostrar siempre lo último. Sin nadie mirando no se manda nada.

## Consecuencias

- La demo no tiene ingreso con usuario: cualquiera que abra la web puede ver la lista y mirar mientras un capataz transmite. Antes de usarlo en una obra real hace falta autenticación (RF-AUT, RF-ROL).
- Solo funciona en la versión de Cloudflare. En Vercel o Docker la lista no aparece.
- El video de los lentes llega al iPhone por una red Wi-Fi propia. En la primera prueba con lentes reales el iPhone mantuvo internet al mismo tiempo; falta medirlo en terreno, con mala señal. Las fotos y los videos no dependen de eso (ADR 0008).
- La imagen de trabajadores es un dato personal: hay que sumarla a la política de privacidad y avisar en la obra.
