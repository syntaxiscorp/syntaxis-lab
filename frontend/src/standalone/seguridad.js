// Seguridad en terreno (RF-SEG). Un aviso de seguridad no espera a la IA: estas reglas lo reconocen, dicen qué hacer
// altiro y, si hay que parar una tarea, la dejan detenida hasta que oficina técnica lo controle Y el capataz lo
// confirme mirando el lugar.
const norm = (t) => (t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

export const TIPOS = {
  riesgo: 'Peligro',
  casi: 'Casi accidente',
  accidente: 'Persona lesionada',
}
export const EMERGENCIA = '131'

const PERSONA = '(companer[oa]|maestro|ayudante|trabajador[a]?|persona|viejo|colega|operador[a]?|soldador[a]?|rigger|electricista|capataz|cabro)'
const SIN_DANO = /(no hubo|sin|ningun|nadie|no hay|no quedo).{0,20}(lesion|herid|accident|dano)|nadie salio/
const HERIDO = new RegExp(
  [
    'lesionad[oa]', 'herid[oa]s?', 'accidentad[oa]', 'sangr(a|e|ando)', 'inconsciente', 'desmay', 'electrocut', 'fractur', 'no respira',
    'atrapad[oa]', `se (cayo|corto|golpeo|quemo|pego|lesiono|accidento|apreto).{0,12}${PERSONA}`, `${PERSONA}.{0,25}se (cayo|corto|golpeo|quemo|pego|lesiono|apreto)`,
    `me (cai|corte|golpee|queme|lesione|apreto)`, 'hubo un accidente', 'tuvimos un accidente',
  ].join('|'),
)
const CASI = /casi (se|nos|me|le|les|cae|choca|pasa|aplasta|golpea|toca)|cuasi|por poco|se (solto|corto|cayo) (un|una|el|la|parte) ?(eslinga|carga|viga|perno|llave|herramienta|cable de|plancha|tubo|pieza|estrobo|andamio|spool)|cayo (un|una) /
const PELIGRO = /peligro|riesgo|insegur|condicion sub|sin (arnes|linea de vida|baranda|proteccion|barrera|casco|bloqueo|extintor)|falta(n)? (la |las |el )?(baranda|linea de vida|proteccion|senalizacion|extintor)|cable (pelado|expuesto)|fuga de|derrame|andamio (suelto|malo|sin)|tablon (suelto|malo)|vano abierto/

// Qué tipo de aviso es, o '' si no habla de seguridad. Las preguntas ("¿qué riesgos tiene?") no son un aviso.
export function detectar(texto) {
  const t = norm(texto)
  if (HERIDO.test(t) && !SIN_DANO.test(t)) return 'accidente'
  if (t.includes('?')) return ''
  if (CASI.test(t)) return 'casi'
  return PELIGRO.test(t) && !/sin (peligro|riesgo)|riesgo controlado/.test(t) ? 'riesgo' : ''
}

// De qué cuidarse en cada etapa. Es un recordatorio: no reemplaza el análisis de riesgo del turno
const CUIDADOS = [
  [/izaje|montaje del equipo|posicionamiento|base y grout/i, 'Carga suspendida: nadie debajo, área cerrada y señalero.'],
  [/recepci/i, 'Descarga de piezas: aléjate del camión y de la carga en movimiento.'],
  [/soldadura|prefabric|prearmado/i, 'Chispas y esmeril: careta, extintor a mano y permiso de trabajo en caliente.'],
  [/prueba|llenado/i, 'Línea con presión: nadie cerca de uniones ni tapas durante la prueba.'],
  [/cinta|vulcaniz|polines|alineamiento (y prueba|motor|de accion)/i, 'Equipo que puede partir: bloquea la energía y prueba que no arranque.'],
  [/luminaria|bandeja|soporta/i, 'Altura y electricidad: arnés enganchado y energía bloqueada.'],
  [/grating|baranda|apernado|torque|aline|stringer|estructura|spools|punch|fijaci/i, 'Trabajo en altura: arnés enganchado siempre y herramientas amarradas.'],
]
const EN_ALTURA = /izaje|montaje de (spools|bandeja)|grating|baranda|apernado/i
export function cuidado(etapa, clima = '') {
  const c = CUIDADOS.find(([r]) => r.test(etapa))?.[1] || 'Revisa tu análisis de riesgo antes de partir.'
  const viento = /viento/.test(clima) && EN_ALTURA.test(etapa) ? ` ${/desde las (\d+:\d+)/.exec(clima)?.[0] ? `Hay viento ${/desde las \d+:\d+/.exec(clima)[0]}: súbete antes o espera.` : 'Hay viento: revisa antes de subir.'}` : ''
  return c + viento
}

export const abierto = (c) => c.estado !== 'cerrado'
export const detenidas = (casos = []) => new Set(casos.filter((c) => abierto(c) && c.detenida && c.step_id).map((c) => c.step_id))

// Lo primero que dice Rito. Va sin IA para que sea inmediato y siempre igual
// No dice que oficina técnica ya lo sabe: eso lo muestra el chat con lo que pasó de verdad (enviado, visto o sin conexión)
export function primeraRespuesta({ tipo, ahora, tarea, detenida }) {
  if (tipo === 'accidente')
    return `**Primero la persona.** Pide ayuda por la radio de emergencia de la faena o llama al **${EMERGENCIA}**. No la muevas, salvo que siga en peligro.\n\nDespués detén el trabajo, aleja a la gente y deja el lugar como está.`
  const parada = detenida && tarea ? `**${tarea}** queda detenida. Nadie entra hasta que esté controlado.` : ''
  if (tipo === 'casi') return `Gracias por contarlo: así no se repite. ${parada || 'Si puede volver a pasar, detén la tarea aquí abajo.'}`
  return `Bien visto. ${parada || (ahora ? 'Aleja a la gente y detén la tarea aquí abajo.' : 'Si alguien puede salir lesionado, detén la tarea aquí abajo.')}`
}
