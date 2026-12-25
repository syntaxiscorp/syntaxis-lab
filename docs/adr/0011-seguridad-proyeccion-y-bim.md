# 0011. Seguridad, proyección y fotos contra el BIM

Estado: propuesta

## Contexto

Oficina técnica necesita enterarse de un riesgo cuando ocurre, saber cuándo va a terminar la obra y qué decisión la recupera, y comparar lo construido con el modelo (RF-SEG, RF-PRO, RF-BIM).

## Decisión

- **Seguridad por reglas** (`frontend/src/standalone/seguridad.js`). El aviso con botón no pasa por la IA: se registra y se difunde al momento. En un mensaje normal, la IA puede reconocer un riesgo, y hay palabras clave de respaldo si falla. Una tarea detenida necesita dos confirmaciones para retomarse: oficina técnica dice qué se hizo y el capataz lo revisa en terreno.
- **Proyección por simulación** (`frontend/src/proyeccion.js`). Simula cada día, tarea por tarea, con el rendimiento real de cada cuadrilla en las últimas semanas. El rango sale de repetirla 200 veces con una semilla fija, así que el mismo dato da siempre el mismo resultado. El plan recomendado minimiza el costo esperado (personas, horas, multas y gastos generales), incluidas las semanas malas.
- **El agente del BIM cuenta, no mide** (`/api/bim/analizar`). Recibe la lista de elementos de cada paquete (`frontend/src/elementos.js`) y dice cuántos se ven montados. El código acota los números. Con confianza bajo 0,8, si el conteo baja respecto del anterior o si el capataz reportó bastante más de lo que se ve, queda por confirmar.
- **La carta Gantt marca lo crítico con la misma simulación** (`frontend/src/gantt.js`), no con una ruta crítica por vínculos: el programa de la demo casi no trae predecesoras, y lo que manda es la cuadrilla que comparten las tareas. A cada actividad se le agrega un cuarto del trabajo que le falta; si el término de la obra se corre, es crítica.

## Consecuencias

- Gerencia (antes War room) proyecta con el ritmo de la obra completa y Proyección cuadrilla por cuadrilla, así que las fechas pueden diferir. La pantalla lo explica.
- Los supuestos de costo y rendimiento son ficticios. Para una obra real hay que calibrarlos, y las horas extra dependen de la jornada autorizada.
- La foto dice cuántos elementos hay, no cuáles: el modelo los pinta en orden. Para saber cuáles hace falta un modelo IFC con identificadores y fotos con posición.
- Los avisos de seguridad no reemplazan la radio de emergencia ni los registros legales de prevención. Pueden traer datos de salud de una persona: la política de privacidad tiene que cubrirlos.
