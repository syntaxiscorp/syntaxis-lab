# 0005. Avances en vivo con Firebase Realtime Database

Estado: aceptada

## Contexto

Los avances del capataz viajan entre el teléfono y la web como parches del estado (`frontend/src/standalone/vivo.js`). Hasta ahora usaban Supabase Realtime (Broadcast, sin tablas). La demo se publica además en Cloudflare Workers, y el equipo prefiere estandarizar el tiempo real en Firebase, que ya usa en otros proyectos.

## Decisión

- El canal entre dispositivos pasa a Firebase Realtime Database. Cada mensaje se escribe en `salas/<sala>/msgs` con la hora del servidor; los demás dispositivos lo leen con `onChildAdded` desde que se conectan, y su autor lo borra a los 30 segundos (o al desconectarse, con `onDisconnect`). La base no guarda la obra: solo hace de canal.
- El mensaje va como texto JSON, porque Realtime Database borra los arreglos vacíos y los parches los necesitan.
- El servidor solo entrega `FIREBASE_DATABASE_URL`, que es pública. Lo que se puede leer y escribir lo limitan las reglas de `database.rules.json`: nada en la raíz, solo mensajes con `de`, `t` y `m` de tamaño acotado, y nadie puede borrar una sala completa.
- Entre pestañas del mismo navegador sigue BroadcastChannel.

## Consecuencias

- Se reemplaza `@supabase/supabase-js` por `firebase` en el frontend.
- Las versiones anteriores de la APK esperan la configuración de Supabase: hay que instalar la APK nueva para que el teléfono se sincronice.
- Cualquiera con la URL puede escribir mensajes en una sala, igual que antes con la clave publishable. Basta para una demo con datos sintéticos; en producción habría que agregar Firebase Auth y reglas por usuario.
