# 0010. Bitácora de terreno

Estado: propuesta

## Contexto

Oficina técnica necesita ver y oír lo que llega de terreno: fotos, videos, notas de voz y textos (RF-EDP-02, RF-EDP-07). Hasta ahora el video original y el audio quedaban solo en el teléfono del capataz: a los demás dispositivos viajaban cuadros del video y la transcripción, por un canal que borra los mensajes a los 30 segundos (ADR 0005).

## Decisión

- Cada reporte del capataz queda en una bitácora con su hora, capataz, texto, transcripción, archivos, tarea, estado y respuesta de Rito. La app no le agrega montos, pero lo que el capataz escribe, dice o adjunta se guarda tal cual: una planilla con precios queda completa.
- Se guarda en un Durable Object por sala, con SQLite (`cloudflare/bitacora.js`). No hace falta contratar otro servicio. Los archivos van en trozos de 1 MB y se entregan por partes, como exige Safari para reproducir un video.
- El teléfono manda el reporte y después cada archivo, por una cola propia (`frontend/src/standalone/bitacora.js`) separada de la de reportes (ADR 0008). Se anota cuando el reporte ya llegó a Rito, así que lo que el capataz descarta no queda. Si la bitácora falla, se reintenta por una semana sin frenar los reportes, y sin repetir los archivos que ya subieron.
- Varios equipos informan el estado de un reporte y pueden llegar desordenados: manda el cambio más nuevo.
- Oficina técnica la ve en la pestaña «Bitácora de terreno»: una línea de tiempo por día, con filtros por capataz y tipo, y búsqueda en lo que se dijo. Todo se abre ahí mismo.
- Límites: 25 MB por archivo, 40 archivos por reporte y 1 GB por sala. Solo existen las salas de `BITACORA_SALAS`. Lo que tiene más de 90 días se borra solo. «Reiniciar demo» no la borra.
- Con el secret `BITACORA_CLAVE`, el servidor pide una clave para verla. Sin él, queda abierta.

## Consecuencias

- La demo no tiene ingreso con usuario. Sin `BITACORA_CLAVE`, cualquiera que abra la web ve las fotos, los videos y los audios. Es una clave compartida: no dice quién miró. Para una obra real hace falta autenticación (RF-AUT, RF-ROL).
- El envío no pide clave, porque la app del capataz no tiene ingreso: alguien podría mandar reportes falsos o, si conoce el identificador de uno real, cambiarle el estado en la bitácora (no en el EDP). Con la clave puesta, esos identificadores no se ven en la lista. Hay un límite de envíos por minuto y de espacio.
- Guarda imágenes y voces de personas por 90 días. La política de privacidad y el aviso a los trabajadores tienen que decirlo.
- No están ni el video en vivo ni la conversación de los lentes, que no se graban (ADR 0007 y 0009).
- Solo funciona en Cloudflare. En Docker y Vercel la pestaña lo avisa.
