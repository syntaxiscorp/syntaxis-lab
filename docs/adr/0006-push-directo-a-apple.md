# 0006. Notificaciones push directas a Apple

Estado: aceptada

## Contexto

Los avisos al capataz los generaba la propia app (notificaciones locales), así que con la app cerrada no llegaban. En iPhone, avisar con la app cerrada exige que un servidor se lo pida a Apple (APNs).

## Decisión

- La función `api/push.js` registra teléfonos por sala y les manda avisos con APNs, firmando con la clave de Apple. No se usa Firebase Cloud Messaging: el Worker alcanza y evita otro proveedor y otro SDK.
- El aviso sale del navegador de oficina técnica cuando pide documentos, valida o rechaza un avance, o cuando Rito le escribe al capataz.
- Los textos son fijos y viven en el servidor: quien llama elige cuál se manda, no qué dice. Así no puede viajar un monto (RF-ROL-07) ni un texto ajeno.
- Cada aviso lleva el número de pendientes del capataz para el icono de la app. Si el número cambia sin nada que avisar, viaja solo (`numero`), sin texto ni sonido. El servidor solo acepta un entero de 0 a 99.
- Rito y Rito Lentes se registran por separado: al registrarse cada una dice cuál es y el servidor usa su identificador de Apple, elegido de una lista fija.
- Los identificadores de los teléfonos se guardan en Workers KV por 60 días y nunca se devuelven. Hay un límite de 20 llamadas por minuto por IP.

## Consecuencias

- Solo iPhone y solo en Cloudflare. En Vercel o Docker la función no tiene KV y responde 501 o no existe: queda el aviso con la app abierta.
- Android con la app cerrada necesita Firebase Cloud Messaging; queda pendiente.
- Como la sala es compartida y sin login, cualquiera que use la demo hace sonar los teléfonos registrados en ella. En producción hace falta autenticación.
- La obra vive en los navegadores: para ver el pedido al abrir la app, oficina técnica debe seguir abierta en alguno.
