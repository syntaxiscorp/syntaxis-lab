// A dónde lleva cada pendiente y a quién se le puede pedir. Lo usan la bandeja, el semáforo y los indicadores
import { fecha, mm, minus, num, pct } from './lib.js'
import { abierto } from './standalone/seguridad.js'

export const pendientes = (n) => `${n} ${n === 1 ? 'pendiente' : 'pendientes'}`

const chatDe = (s, cuadrilla) => {
  const c = s.cuadrillas.find((x) => x.id === cuadrilla)
  const t = c?.turnos.find((x) => x.id === 'D') || c?.turnos[0]
  return t ? `${c.id}-${t.id}` : ''
}
// La tarea de un paquete en que está la cuadrilla: la primera sin terminar, o la última
const tareaActual = (s, iwp) => {
  const suyas = s.steps.filter((x) => x.iwp === iwp)
  return suyas.find((x) => x.avance < 1) || suyas.at(-1)
}

// El documento que le falta a un aviso: el de una tarea (lo manda la cuadrilla) o uno del contrato (lo carga oficina)
export function documentoDeAviso(al, faltantes, contratoFalta) {
  const falta = faltantes.find((f) => f.step.startsWith(`${al.partida}-`) || f.step === al.partida || al.mensaje.includes(f.nombre))
  return { falta, contrato: falta ? undefined : contratoFalta.find((d) => `${al.mensaje} ${al.accion}`.includes(d.documento)) }
}

// Un aviso de Rito nombra una tarea, un paquete o una partida. ir: dónde se ve; falta: el documento que se pide a la
// cuadrilla; contrato: el documento que carga oficina técnica
export function destinoDeAviso(s, al) {
  const texto = `${al.partida} ${al.mensaje} ${al.accion}`
  const { falta, contrato } = documentoDeAviso(al, s.edp.faltantes, s.validacion.cumplimiento.filter((d) => d.estado !== 'ok'))
  if (falta) return { falta, step: falta.step, chat: chatDe(s, falta.cuadrilla), ir: { rol: 'ot', tab: 'edp', foco: `doc-${falta.step}` } }
  if (contrato || /cumplimiento/i.test(al.partida)) return { contrato, ir: { rol: 'ot', tab: 'edp', foco: contrato ? `doc-${contrato.id}` : 'val-mandante' } }
  const codigo = [al.partida, ...s.partidas.map((p) => p.codigo).filter((c) => texto.includes(c))].find((c) => s.edp.lineas.some((l) => l.codigo === c))
  const directa = (texto.match(/IWP-\d+-S\d+/g) || []).map((id) => s.steps.find((x) => x.id === id)).find(Boolean)
  const iwp = (texto.match(/IWP-\d+/g) || []).find((id) => s.steps.some((x) => x.iwp === id))
  const linea = s.edp.lineas.find((l) => l.codigo === codigo)
  const step = directa || (iwp && tareaActual(s, iwp)) || s.steps.find((x) => x.id === linea?.respaldos[0]?.step) || s.steps.find((x) => x.partida === codigo)
  const ir = al.partida === codigo || !step ? { rol: 'ot', tab: 'edp', foco: codigo ? `linea-${codigo}` : 'val-edp-h' } : irATarea(step)
  return { step: step?.id, chat: step ? chatDe(s, step.cuadrilla) : '', ir }
}
export const irATarea = (step) => ({ rol: 'plan', tab: 'cadena', iwp: step.iwp || step.id.replace(/-S\d+$/, ''), foco: `step-${step.id}` })

// Lo que lee el capataz no puede hablar de plata ni del estado de pago (RF-ROL-07)
// MM y UF solo en mayúsculas (20 mm es una medida), y el cobre no es un cobro
const PLATA = [/\$|\bMM\b|\bUF\b/, /\bEDP\b|estados? de pago|\bcobr(?!es?\b|iz)|factur|\bmontos?\b|millones|\d\s*(mil )?pesos\b|en pesos\b|\bprecios?\b/i]
export const hablaDePlata = (texto) => PLATA.some((r) => r.test(texto))
export function borradorPedido(s, { step, chat, texto = '' }) {
  const [c, t] = chat.split('-')
  const nombre = (s.cuadrillas.find((x) => x.id === c)?.turnos.find((x) => x.id === t)?.capataz || '').split(' ')[0]
  const tarea = s.steps.find((x) => x.id === step)
  const hola = `Hola${nombre ? ` ${nombre}` : ''}. `
  if (texto && !hablaDePlata(texto)) return hola + texto
  if (!tarea) return `${hola}Oficina técnica necesita tu ayuda: `
  return `${hola}Oficina técnica está revisando «${tarea.nombre}». ¿Nos cuentas cómo va y nos mandas lo que la respalda? Es: ${minus(tarea.evidencia_exigida)}.`
}

// ---------------------------------------------------------------- semáforo de la obra
export const NIVEL = { bien: 'Bien', atencion: 'Atención', critico: 'Crítico' }
const DIA = 86400000
export function semaforo(s) {
  const r = s.validacion.resumen
  const faltaDoc = s.validacion.cumplimiento.find((d) => d.estado !== 'ok')
  const p = s.rollup.proyecto
  const faltaContrato = s.validacion.cumplimiento.filter((d) => d.estado !== 'ok').length
  const docs = r.documentos_faltantes + faltaContrato
  const corte = Math.round((Date.parse(s.edp.corte) - Date.parse(s.proyecto.hoy)) / DIA)
  const plazo = corte > 0 ? `Quedan ${corte} ${corte === 1 ? 'día' : 'días'} para el corte.` : 'Hoy es el corte o ya pasó.'
  const bloqueada = s.validacion.lineas.find((l) => l.estado === 'bloqueada')
  const primerDoc = s.validacion.lineas.flatMap((l) => l.documentos)[0]
  const devueltas = s.mandante_por_gestionar.filter((m) => m.estado !== 'observada').length
  const pago = { id: 'pago', titulo: 'Estado de pago', ir: { rol: 'ot', tab: 'edp', foco: 'val-edp-h' } }
  if (devueltas) Object.assign(pago, { nivel: 'critico', frase: `El mandante devolvió ${devueltas} ${devueltas === 1 ? 'partida' : 'partidas'}`, ir: { rol: 'ot', tab: 'mandante', foco: 'ot-p-mandante' } })
  else if (r.bloqueadas && r.monto_bloqueado > 0) Object.assign(pago, { nivel: 'critico',
    frase: `${r.bloqueadas} ${r.bloqueadas === 1 ? 'partida bloqueada' : 'partidas bloqueadas'}: ${mm(r.monto_bloqueado)} sin poder cobrarse`,
    ir: { ...pago.ir, foco: primerDoc ? `doc-${primerDoc.step}` : `linea-${bloqueada.codigo}` } })
  else if (r.avance_faltante.length) Object.assign(pago, { nivel: 'atencion', frase: `Falta terminar ${minus(r.avance_faltante[0].nombre.split(', ')[0])} para emitirlo`, ir: { ...pago.ir, foco: `linea-${r.avance_faltante[0].partida}` } })
  else if (docs) Object.assign(pago, { nivel: 'atencion', frase: `${docs === 1 ? 'Falta 1 documento' : `Faltan ${docs} documentos`}`, ir: { ...pago.ir, foco: primerDoc ? `doc-${primerDoc.step}` : `doc-${faltaDoc.id}` } })
  else if (!r.emitible) Object.assign(pago, { nivel: 'atencion', frase: r.motivos[0] || 'Aún no se puede emitir' })
  else Object.assign(pago, { nivel: 'bien', frase: `Listo para emitir: ${mm(s.edp.totales.neto)} netos` })
  pago.detalle = `${docs && pago.nivel === 'critico' ? `${docs === 1 ? 'Falta 1 documento' : `Faltan ${docs} documentos`}. ` : ''}${plazo}`

  const razon = p.programado ? p.fisico / p.programado : 1
  const peor = Object.values(s.rollup.cwp).reduce((a, c) => (!a || c.programado - c.fisico > a.programado - a.fisico ? c : a), null)
  const avance = { id: 'avance', titulo: 'Avance de la obra', nivel: razon >= 0.95 ? 'bien' : razon >= 0.85 ? 'atencion' : 'critico',
    frase: `Va en ${pct(p.fisico)} y debería ir en ${pct(p.programado)}`,
    detalle: peor && peor.programado - peor.fisico > 0.05 ? `Lo más atrasado: ${peor.nombre}, ${num(Math.round((peor.programado - peor.fisico) * 100))} puntos abajo.` : 'Ningún paquete está muy atrasado.',
    ir: { rol: 'ot', tab: 'avance', foco: 'avance-areas' } }

  const casos = s.seguridad.filter(abierto)
  const graves = casos.filter((c) => c.grave && c.estado === 'nuevo').length
  const seguridad = { id: 'seguridad', titulo: 'Seguridad', nivel: graves ? 'critico' : casos.length ? 'atencion' : 'bien',
    frase: graves ? `${graves} ${graves === 1 ? 'aviso grave sin tomar' : 'avisos graves sin tomar'}` : casos.length ? `${casos.length} ${casos.length === 1 ? 'aviso abierto' : 'avisos abiertos'}` : 'Sin avisos abiertos',
    detalle: casos.length ? `Último: ${casos.at(-1).capataz}, ${casos.at(-1).hora}.` : 'Nadie ha avisado un peligro.', ir: { rol: 'ot', tab: 'seguridad', foco: 'ot-p-seguridad' } }
  return [pago, avance, seguridad]
}

// ---------------------------------------------------------------- número en el icono de la app del capataz
// Lo que espera respuesta del capataz de ese chat. Son cosas por hacer, no mensajes sin leer: baja cuando las resuelve
export function pendientesCapataz(s, chat) {
  const mensajes = s.chats[chat] || []
  const contesto = mensajes.findLastIndex((m) => m.de === 'capataz')
  const suyas = s.evidencias.filter((x) => x.chat === chat)
  return [
    ...s.pedidos.filter((p) => p.chat === chat && p.estado === 'pedido'),
    ...s.seguridad.filter((c) => c.chat === chat && c.estado === 'por_confirmar'),
    ...mensajes.filter((m, i) => i > contesto && m.tipo === 'pedido' && !m.pedidos?.length),
    // Rito le preguntó cuál tarea era y no ha dicho nada más, o el supervisor no validó y no ha vuelto a mandarla
    ...suyas.filter((x, i) => x.estado === 'esperando_capataz' && i === suyas.length - 1),
    ...suyas.filter((x, i) => x.estado === 'rechazada' && !suyas.slice(i + 1).some((y) => y.step_id === x.step_id)),
  ].length
}

// ---------------------------------------------------------------- bandeja y campana
export const TIPOS_PENDIENTE = { avance: 'Avances', mandante: 'Mandante', documento: 'Documentos', cnc: 'Sin avance', nueva: 'Tareas nuevas', aviso: 'Antes del corte' }
export const idAviso = (al) => `aviso-${[...al.mensaje].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`
const QUE_DIJO = { respaldo: 'El mandante pide más respaldo', rechazada: 'El mandante rechazó la partida', observada: 'El mandante aprobó con observación' }

// Todo lo que espera a oficina técnica, en el orden de la bandeja. id es el del elemento en pantalla. Con espera ya se
// pidió y no cuenta: lo que cuenta calza con bandeja_total
export function listaPendientes(s) {
  const tarea = (id) => s.steps.find((x) => x.id === id)?.nombre || ''
  const linea = (c) => s.edp.lineas.find((l) => l.codigo === c)?.descripcion || ''
  const crew = (id) => s.cuadrillas.find((c) => c.id === id)
  const capataz = (x) => crew(x.cuadrilla)?.turnos.find((t) => t.id === x.turno)?.capataz || ''
  const lista = [
    ...s.pendientes.map((x) => ({ id: `avance-${x.id}`, tipo: 'avance', titulo: `Validar avance: ${tarea(x.step_id)}`, detalle: [capataz(x), x.texto].filter(Boolean).join(': '), mas: `${crew(x.cuadrilla)?.nombre} ${x.step_id}`, hora: x.hora })),
    ...s.mandante_por_gestionar.map((x) => ({ id: `mandante-${x.codigo}`, tipo: 'mandante', grave: x.estado === 'rechazada', titulo: x.llego ? 'Llegó el respaldo que pidió el mandante' : QUE_DIJO[x.estado], detalle: `${x.codigo} · ${linea(x.codigo)}${x.comentario ? `: ${x.comentario}` : ''}`, hora: x.hora })),
    ...s.pedidos.filter((x) => x.escalado && x.estado === 'pedido').map((x) => ({ id: `documento-${x.id}`, tipo: 'documento', grave: true, titulo: `Nadie respondió: ${minus(x.documento)}`, detalle: `${x.capataz} · ${tarea(x.step_id)}`, hora: x.hora })),
    ...s.cnc.filter((x) => !x.visto).map((x) => ({ id: `cnc-${x.id}`, tipo: 'cnc', titulo: `Sin avance: ${x.causa}`, detalle: `${x.cuadrilla}, ${x.capataz}: ${x.texto}`, espera: Boolean(x.pedido) })),
    ...s.plan.propuestas.filter((x) => x.estado === 'pendiente').map((x) => ({ id: `nueva-${x.id}`, tipo: 'nueva', titulo: `Tarea nueva: ${x.nombre}`, detalle: `${x.origen} · ${x.motivo || 'sin motivo'}` })),
    ...(s.analisis_edp?.alertas || []).filter((x) => !x.lista).map((x) => ({ id: idAviso(x), tipo: 'aviso', grave: x.severidad === 'alta', titulo: x.mensaje, detalle: x.accion, mas: x.partida, espera: Boolean(x.pedido) })),
  ]
  return lista.map((x) => ({ ...x, ir: { rol: 'ot', tab: 'revisar', foco: x.id } }))
}

// Lo que muestra la campana: lo que hay que resolver y las novedades de terreno. Cada una lleva a su lugar
export function notificaciones(s, rol) {
  if (rol === 'mandante') {
    const r = s.validacion.resumen
    const lineas = s.edp.lineas.filter((l) => l.monto > 0 && l.revision.estado === 'pendiente')
    return [
      ...lineas.filter((l) => l.revision.respuesta_ot).map((l) => ({ id: `resp-${l.codigo}`, porResolver: true, titulo: `Oficina técnica respondió por ${l.codigo}`, detalle: l.revision.respuesta_ot, hora: l.revision.hora, ir: { rol, foco: `mand-${l.codigo}` } })),
      ...lineas.filter((l) => !l.revision.respuesta_ot).map((l) => ({ id: `rev-${l.codigo}`, porResolver: true, titulo: `Por revisar: ${l.codigo} · ${l.descripcion}`, detalle: mm(l.monto), ir: { rol, foco: `mand-${l.codigo}` } })),
      ...(r.emitible ? [{ id: 'emitible', titulo: `El estado de pago N° ${s.edp.numero} está completo`, detalle: 'Ya puedes descargar la carpeta con su documentación', ir: { rol, foco: 'mand-carpeta' } }] : []),
    ]
  }
  const tarea = (id) => s.steps.find((x) => x.id === id)
  const quien = (x) => s.cuadrillas.find((c) => c.id === x.cuadrilla)?.turnos.find((t) => t.id === x.turno)?.capataz || 'Terreno'
  return [
    ...s.seguridad.filter(abierto).map((c) => ({ id: `caso-${c.id}`, porResolver: true, grave: c.grave, titulo: `Seguridad: ${c.texto || 'aviso de terreno'}`, detalle: c.capataz, hora: c.hora, ir: { rol: 'ot', tab: 'seguridad', foco: `caso-${c.id}` } })),
    ...listaPendientes(s).filter((x) => !x.espera).map((x) => ({ ...x, porResolver: true })),
    ...s.pedidos.filter((x) => ['recibido', 'encontrado'].includes(x.estado) && tarea(x.step_id)).map((x) => ({ id: `llego-${x.id}`, titulo: `Llegó: ${minus(x.documento)}`, detalle: tarea(x.step_id).nombre, hora: x.recibido, ir: { rol: 'ot', tab: 'edp', foco: `linea-${tarea(x.step_id).partida}` } })),
    ...s.evidencias.filter((x) => x.estado === 'validada' && tarea(x.step_id)).slice(-8).reverse().map((x) => ({ id: `nov-${x.id}`, titulo: `${quien(x)} avanzó: ${tarea(x.step_id).nombre}`, detalle: x.texto, hora: x.fecha && x.fecha !== s.proyecto.hoy ? `${fecha(x.fecha)} ${x.hora}` : x.hora, ir: irATarea(tarea(x.step_id)) })),
  ]
}
