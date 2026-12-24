# 0008. Reportar sin internet

Estado: propuesta

## Contexto

En obra la señal falla. Un reporte que no salía se perdía, y al abrir la app sin señal Rito respondía en modo simulado como si nada (RF-MOV-08).

## Decisión

- Todo reporte del capataz se guarda primero en el teléfono (IndexedDB, con sus fotos y videos) y después se manda, también cuando hay internet. Así hay un solo camino (`frontend/src/standalone/cola.js`).
- Sin internet queda en el chat como «Guardado». Sale solo, en orden y con su hora original, cuando vuelve la señal, aunque la app se haya cerrado entremedio. El capataz puede descartarlo antes.
- Hay internet si el servidor contesta. No basta con lo que dice el sistema: un teléfono puede estar en una red Wi-Fi sin salida, como la de los lentes.
- Un corte a medio envío deja el reporte en la cola. Otro error (por ejemplo, el límite de uso de la IA) también lo conserva, marcado como «No se pudo mandar» y con un botón para reintentar. Un reporte que ya entró no se repite, tampoco con dos pestañas abiertas.
- El teléfono guarda la obra y abre con ella. Al conectarse se pone al día con los demás dispositivos y les manda lo que hizo sin conexión; recién ahí salen los pendientes. Si la demo se reinició entremedio, manda el reinicio.

## Consecuencias

- La respuesta de Rito necesita internet: el reporte espera, no se responde con reglas.
- Los pendientes se mandan con la app abierta. iOS no deja hacerlo de forma confiable con la app cerrada; al abrirla salen solos.
- La transcripción de notas de voz depende del teléfono y puede necesitar internet.
- Si el capataz borra la app, pierde lo que no alcanzó a mandar.
