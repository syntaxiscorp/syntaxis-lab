// Versión "sin servidor" del backend para publicar como página: misma lógica que backend/app (engine, agents, main),
// con estado en memoria del navegador. La IA usa la cuenta de Claude de quien abre la página (capacidad sample).
import SEED from './seed.json'
import { describirAdjuntos, prepararAdjuntos } from './adjuntos.js'
import { aplicarParche, crearCanales, desempacar, empacar, instantanea, parche, pesoDe, respuestaParcial } from './vivo.js'
import { FICHA, ORGANIGRAMA, SUPERVISORES, DISCIPLINA, warRoom, dotacion } from './obra.js'
import { bmpEstandar, PBC, actividadesDesdePlan, stepsDesdeActividad, xerExport, xerParse, NUEVAS_REV_C, trisemanal, CONTRATO, addDays as addD } from './plan.js'
import { REPORTES } from './reportes.js'
import { minus } from '../lib.js'

const D = SEED
const UMBRAL_CONFIANZA = 0.8
const CONFIANZA_SIN_FOTO = 0.7 // un reporte sin foto ni documento nunca se valida solo
const UMBRAL_MONTO = 60_000_000
const CORTE_ANTERIOR = '2026-11-25'
const CORTE_ACTUAL = '2026-12-25'

// ---------------------------------------------------------------- fechas
const DAY = 86400000
const toMs = (iso) => Date.parse(iso + 'T00:00:00Z')
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10)
const addDays = (iso, n) => toIso(toMs(iso) + n * DAY)
const diffDays = (a, b) => Math.round((toMs(a) - toMs(b)) / DAY)
const now = () => new Date().toTimeString().slice(0, 5)

// ---------------------------------------------------------------- engine
const PART = Object.fromEntries(D.PARTIDAS.map((p) => [p.codigo, p]))
const IWP = Object.fromEntries(D.IWPS.map((i) => [i[0], { id: i[0], cwp: i[1], nombre: i[2], partida: i[3], cantidad: i[4], cuadrilla: i[5] }]))
// BMP estandarizada: % de avance físico (HH) distinto del % de pago, y sub-etapa SUM/PRE/CON/ENT por step
const BMP = bmpEstandar(D.PARTIDAS)
for (const st of D.steps) { const f = BMP.find((x) => x.raf === st.partida && x.etapa === st.etapa); if (f) { st.peso_hh = f.fisico; st.sub = f.sub } }

function planned(st, d) {
  if (d < st.inicio) return 0
  if (d >= st.fin) return 1
  return diffDays(d, st.inicio) / Math.max(diffDays(st.fin, st.inicio), 1)
}
function avanceEn(st, d) { let a = 0; for (const [f, v] of st.historial) if (f <= d) a = v; return a }
const valorStep = (st) => IWP[st.iwp].cantidad * PART[st.partida].precio * st.credito_pct / 100
const docRequerido = (e) => ['Protocolo', 'Reporte', 'Acta', 'registro'].some((k) => e.includes(k))

function cantidadGanada(steps, cod, d) {
  const p = PART[cod]
  const get = d == null ? (s) => s.avance : (s) => avanceEn(s, d)
  if (p.pago === 'hito') {
    let t = 0
    for (const info of Object.values(IWP)) {
      if (info.partida !== cod) continue
      const ss = steps.filter((s) => s.iwp === info.id)
      if (ss.length && ss.every((s) => get(s) >= 1)) t += info.cantidad
    }
    return t
  }
  return steps.filter((s) => s.partida === cod).reduce((a, s) => a + s.cantidad * get(s), 0)
}

// Avance físico que reportó el capataz y espera validación. La planificación lo muestra en vivo;
// el EDP y la curva S usan solo lo validado (st.avance).
function reportados() {
  const r = {}
  for (const e of S.evidencias) if (e.estado === 'pendiente' && e.step_id && e.avance > (r[e.step_id] ?? 0)) r[e.step_id] = e.avance
  return r
}
const conReportado = (steps, r = reportados()) => steps.map((s) => ({ ...s, reportado: Math.max(s.avance, r[s.id] ?? 0) }))

function rollup(steps) {
  const hoy = D.HOY, iwp = {}
  for (const info of Object.values(IWP)) {
    const ss = steps.filter((s) => s.iwp === info.id)
    const w = ss.reduce((a, s) => a + s.peso_hh, 0)
    iwp[info.id] = {
      ...info,
      fisico: ss.reduce((a, s) => a + s.peso_hh * s.avance, 0) / w,
      reportado: ss.reduce((a, s) => a + s.peso_hh * (s.reportado ?? s.avance), 0) / w,
      programado: ss.reduce((a, s) => a + s.peso_hh * planned(s, hoy), 0) / w,
      peso: w * info.cantidad * PART[info.partida].precio / 1e6,
      steps: ss.map((s) => s.id),
    }
  }
  const agg = (items) => { const w = items.reduce((a, i) => a + i.peso, 0) || 1; return [items.reduce((a, i) => a + i.peso * i.fisico, 0) / w, items.reduce((a, i) => a + i.peso * i.programado, 0) / w, w, items.reduce((a, i) => a + i.peso * i.reportado, 0) / w] }
  const cwp = {}, cwa = {}
  for (const c of D.CWPS) { const it = Object.values(iwp).filter((v) => v.cwp === c.id); const [f, p, w, r] = agg(it); cwp[c.id] = { ...c, fisico: f, programado: p, reportado: r, peso: w, iwps: it.map((i) => i.id) } }
  for (const a of D.CWAS) { const it = Object.values(cwp).filter((v) => v.cwa === a.id); const [f, p, w, r] = agg(it); cwa[a.id] = { ...a, fisico: f, programado: p, reportado: r, peso: w, cwps: it.map((i) => i.id) } }
  const [f, p, , r] = agg(Object.values(cwa))
  return { proyecto: { fisico: f, programado: p, reportado: r }, cwa, cwp, iwp }
}

function curvaS(steps) {
  const total = steps.reduce((a, s) => a + valorStep(s), 0) || 1
  const fin = D.PROYECTO.termino_contractual
  let out = [], d = D.INICIO
  while (d <= addDays(fin, 7)) {
    const pv = steps.reduce((a, s) => a + valorStep(s) * planned(s, d), 0) / total
    const real = d <= D.HOY ? steps.reduce((a, s) => a + valorStep(s) * avanceEn(s, d), 0) / total : null
    if (d !== D.HOY) out.push({ fecha: d, programado: pv, real })
    d = addDays(d, 7)
  }
  out.push({ fecha: D.HOY, hoy: true,
    programado: steps.reduce((a, s) => a + valorStep(s) * planned(s, D.HOY), 0) / total,
    real: steps.reduce((a, s) => a + valorStep(s) * s.avance, 0) / total })
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
}

function kpis(steps) {
  const P = D.PROYECTO
  const total = steps.reduce((a, s) => a + valorStep(s), 0) || 1
  const ev = steps.reduce((a, s) => a + valorStep(s) * s.avance, 0)
  const pv = steps.reduce((a, s) => a + valorStep(s) * planned(s, D.HOY), 0)
  let d = D.INICIO, es = D.INICIO
  while (d <= D.HOY) { if (steps.reduce((a, s) => a + valorStep(s) * planned(s, d), 0) <= ev) es = d; d = addDays(d, 1) }
  const ctr = P.termino_contractual
  const dur = diffDays(ctr, D.INICIO)
  const spiT = Math.max(diffDays(es, D.INICIO), 1) / Math.max(diffDays(D.HOY, D.INICIO), 1)
  const proy = addDays(D.INICIO, Math.round(dur / spiT))
  const atraso = Math.max(diffDays(proy, ctr), 0)
  const edp = calcularEdp(steps, {}, [], S.cumplimiento)
  return {
    avance_real: ev / total, avance_programado: pv / total, spi: pv ? ev / pv : 1, spi_t: spiT,
    dias_desfase_hoy: diffDays(D.HOY, es), termino_proyectado: proy, termino_contractual: ctr, dias_atraso: atraso,
    impacto_multas: atraso * P.multa_diaria, impacto_gg: atraso * P.gg_diarios,
    costo_factoring_mes_edp: edp.totales.neto * P.factoring_mensual,
    valor_contrato: D.PARTIDAS.reduce((a, p) => a + p.cantidad * p.precio, 0),
  }
}

// Lecciones: las sembradas (EDP y proyectos anteriores) más las que Rito aprende de los comentarios del mandante
const lecciones = () => [...D.LECCIONES, ...(S.lecciones || [])]
const ACCION_MANDANTE = { observada: 'aprobada con observación', respaldo: 'devuelta por falta de respaldo', rechazada: 'rechazada' }
function aprender(codigo, accion, comentario) {
  const p = PART[codigo], igual = (x) => x.partida === codigo && x.comentario === comentario
  const mayor = Math.max(D.LECCIONES.length, ...S.lecciones.map((x) => Number(String(x.id).slice(1)) || 0))
  const l = { id: S.lecciones.find(igual)?.id || `L${mayor + 1}`, quien: `${D.PROYECTO.mandante.replace(/\s*\(.*\)$/, '')} (mandante)`, fuente: `EDP ${D.EDP_ANTERIORES.length + 1}, partida ${codigo} ${ACCION_MANDANTE[accion]}`,
    que: `Comentó sobre ${p?.descripcion || codigo}: «${comentario}»`, comentario, partida: codigo, accion,
    impacto: accion === 'observada' ? 'Se pagó, pero queda la observación en el EDP' : 'La partida no se paga hasta resolverlo',
    prevencion: `Antes de enviar ${codigo} en el próximo EDP, resolver lo que pidió el mandante: ${comentario}`, aprendida: now(), nueva: true }
  S.lecciones = [...S.lecciones.filter((x) => !igual(x)), l]
  return l
}
// Lo que el mandante devolvió u observó y oficina técnica aún no gestiona
// (incluye lo que se le pidió al capataz y ya llegó: falta reenviarlo al mandante)
const llegoRespaldo = (r) => r.gestion?.como === 'capataz' && S.pedidos.some((p) => p.step_id === r.gestion.step && p.estado !== 'pedido')
// para: a quién se le pediría (de preferencia, una tarea de la cuadrilla del capataz de la demo, que tiene el teléfono)
function tareaParaPedir(l) {
  const crew = ESCENARIOS[ESCENARIO].capataz.split('-')[0], ts = l ? [...l.faltantes, ...l.respaldos] : []
  const t = ts.find((x) => step(x.step)?.cuadrilla === crew) || ts[0]
  return t && { step: t.step, capataz: capatazDe(`${step(t.step).cuadrilla}-D`) }
}
const porGestionar = (edp = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento)) =>
  Object.entries(S.revision).filter(([, r]) => ['respaldo', 'rechazada', 'observada'].includes(r.estado) && (!r.gestion || llegoRespaldo(r)))
    .map(([codigo, r]) => ({ codigo, ...r, llego: llegoRespaldo(r), para: tareaParaPedir(edp.lineas.find((l) => l.codigo === codigo)) }))
// Fotos de terreno por IWP (para el BIM): lo que mandaron los capataces y no se rechazó
function fotosPorIwp() {
  const out = {}
  for (const ev of S.evidencias) {
    const st = ev.step_id && S.steps.find((x) => x.id === ev.step_id)
    if (!st || !ev.imagenes?.length || ev.estado === 'rechazada') continue
    for (const url of ev.imagenes) (out[st.iwp] ||= []).push({ url, step: st.nombre, fecha: ev.fecha, hora: ev.hora, texto: ev.texto || '', capataz: capatazDe(ev.chat), estado: ev.estado })
  }
  return out
}
function calcularEdp(steps, revision, evidencias, cumplimiento = D.CUMPLIMIENTO) {
  const P = D.PROYECTO
  const lineas = D.PARTIDAS.map((p) => {
    const acum = cantidadGanada(steps, p.codigo, null)
    const ant = cantidadGanada(steps, p.codigo, CORTE_ANTERIOR)
    const per = Math.max(acum - ant, 0)
    const respaldos = [], faltantes = []
    for (const s of steps) {
      if (s.partida !== p.codigo) continue
      const delta = s.avance - avanceEn(s, CORTE_ANTERIOR)
      if (delta <= 0) continue
      const fotos = evidencias.filter((e) => e.step_id === s.id && e.estado === 'validada')
      respaldos.push({ step: s.id, nombre: s.nombre, delta, fotos: fotos.reduce((a, e) => a + (e.imagenes?.length || 0), 0) || (s.historial.length ? 1 : 0), docs: s.docs,
        imagenes: fotos.flatMap((e) => (e.imagenes || []).map((url) => ({ url, fecha: e.fecha || D.HOY, hora: e.hora, texto: e.texto, cuadrilla: e.cuadrilla }))) })
      if (docRequerido(s.evidencia_exigida) && !s.docs.includes(s.evidencia_exigida))
        faltantes.push({ step: s.id, nombre: s.nombre, documento: s.evidencia_exigida, cuadrilla: s.cuadrilla })
    }
    return {
      codigo: p.codigo, descripcion: p.descripcion, unidad: p.unidad, tipo: p.tipo, pago: p.pago, precio: p.precio,
      contratado: p.cantidad, anterior: ant, periodo: per, acumulado: acum, monto: Math.round(per * p.precio),
      pct_acumulado: acum / p.cantidad, respaldos, faltantes,
      revision: revision[p.codigo] || { estado: 'pendiente', comentario: '' },
    }
  })
  const bruto = lineas.reduce((a, l) => a + l.monto, 0)
  const aprobable = lineas.filter((l) => !['rechazada', 'respaldo'].includes(l.revision.estado)).reduce((a, l) => a + l.monto, 0)
  const docsFalta = cumplimiento.filter((d) => d.estado === 'falta')
  const reajuste = bruto * (P.uf_corte / P.uf_base - 1)
  const retencion = bruto * P.retencion_pct, anticipo = bruto * P.anticipo_pct
  const retC = docsFalta.length * D.RETENCION_POR_DOCUMENTO
  return {
    numero: 3, periodo: `${CORTE_ANTERIOR} a ${CORTE_ACTUAL}`, corte: CORTE_ACTUAL, lineas,
    totales: { bruto, reajuste, retencion, anticipo, retencion_cumplimiento: retC, neto: bruto + reajuste - retencion - anticipo - retC, aprobable_hoy: aprobable },
    cumplimiento_faltante: docsFalta, faltantes: lineas.flatMap((l) => l.faltantes),
  }
}

function stepsDeCuadrilla(steps, crew, ventana = 21) {
  const lo = addDays(D.HOY, -ventana * 2), hi = addDays(D.HOY, ventana)
  return steps.filter((s) => {
    const faltaDoc = s.avance > 0 && docRequerido(s.evidencia_exigida) && !s.docs.includes(s.evidencia_exigida)
    if (s.cuadrilla !== crew || (s.avance >= 1 && !faltaDoc)) return false
    return s.fin >= lo && s.inicio <= hi
  })
}

// ---------------------------------------------------------------- tareas, turnos y alternativas
// Etapas que se pueden hacer con lluvia (bajo techo, en taller o en piso)
const BAJO_TECHO = ['Prearmado', 'Prefabricación de spools', 'Apernado y torque', 'Recepción y verificación en terreno', 'Recepción del equipo',
  'Alineamiento motor-bomba', 'Nivelación y grout', 'Alineamiento de accionamiento', 'Punch list y entrega a ITO', 'Soportación', 'Montaje de base y grout']
const bajoTecho = (st) => BAJO_TECHO.includes(st.etapa)
const iwpNombre = (st) => IWP[st.iwp].nombre
function lista(steps, st, umbral = 1) { // la etapa anterior del mismo paquete está terminada (o avanzada, si se puede traslapar)
  const hermanos = steps.filter((s) => s.iwp === st.iwp)
  const i = hermanos.findIndex((s) => s.id === st.id)
  return i <= 0 || hermanos[i - 1].avance >= umbral
}
function tareasHoy(steps, crew) {
  return stepsDeCuadrilla(steps, crew, 14).filter((s) => s.avance < 1 && (s.avance > 0 || lista(steps, s)))
    .slice(0, 8).map((s) => ({ id: s.id, etapa: s.etapa, iwp_nombre: iwpNombre(s), avance: s.avance, evidencia_exigida: s.evidencia_exigida, bajo_techo: bajoTecho(s) }))
}
// Pronóstico sintético de la faena (la demo no consulta un servicio de clima)
const CLIMA = { hoy: 'nublado, rachas de viento de 25 km/h desde las 15:00', manana: 'lluvia de 8 mm durante la mañana' }

function candidatasAlternativas(steps, crew, clima) {
  const ventana = stepsDeCuadrilla(steps, crew, 35).filter((s) => s.avance < 1 && lista(steps, s, bajoTecho(s) ? 0.5 : 1) && (!clima || bajoTecho(s)))
  const orden = ventana.map((s) => ({ step_id: s.id, nombre: s.nombre, bajo_techo: bajoTecho(s), valor_pendiente: Math.round((1 - s.avance) * valorStep(s)), hito_cobrable: PART[s.partida].pago === 'hito' }))
    .sort((a, b) => b.valor_pendiente - a.valor_pendiente)
  // trabajo de oficina que libera cobros: tareas terminadas a las que les falta el documento exigido
  const docs = stepsDeCuadrilla(steps, crew, 60).filter((s) => s.avance >= 1 && docRequerido(s.evidencia_exigida) && !s.docs.includes(s.evidencia_exigida))
    .map((s) => ({ step_id: s.id, nombre: `Completar ${minus(s.evidencia_exigida)}: ${s.nombre}`, bajo_techo: true, documento: true, valor_pendiente: valorStep(s), hito_cobrable: true }))
  return [...orden.slice(0, 3), ...docs.slice(0, 2), ...orden.slice(3)].slice(0, 6)
}

// ---------------------------------------------------------------- Claude (cuenta de quien abre la página)
const SET = { model: 'claude-opus-5-5', effort: 'medium' }
// Dos modos: en el artifact usa la cuenta de Claude de quien abre la página (sample);
// con Docker usa el backend Python (/api/llm), que guarda la API key y hace streaming.
const MODE = { server: false }
// En la app Android (Capacitor) la web corre desde el teléfono y Claude se pide a la versión publicada en Vercel
const API = import.meta.env.VITE_API_BASE || ''
let ORIG = window.fetch.bind(window)
let samplePromise = null
const getSample = () => {
  if (MODE.server) return Promise.resolve(SET.has ? serverSample : null)
  return (samplePromise ||= (window.claude?.use ? window.claude.use('sample') : Promise.resolve(null)))
}
const blobB64 = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b) })
async function serverSample(input, opts) {
  const last = input[input.length - 1]
  const [system, user] = last.content.split('\n\n---\n\n')
  const images = await Promise.all((opts.images || []).map(blobB64))
  const body = JSON.stringify({ system, user, history: input.slice(0, -1), images, documents: opts.documentos || [], model: SET.model, effort: SET.effort })
  // La versión publicada en Vercel acepta hasta 4,5 MB por pedido
  if (SET.sin_estado && body.length > 4.3e6) throw new Error('Los adjuntos pesan demasiado para mandarlos juntos (máximo cerca de 4 MB). Manda menos fotos o un PDF más liviano.')
  const res = await ORIG(`${API}/api/llm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.detail || `Error ${res.status}`) }
  const reader = res.body.getReader(), dec = new TextDecoder()
  let buf = '', done = null
  for (;;) {
    const { value, done: fin } = await reader.read()
    if (fin) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i).replace(/^data: /, ''); buf = buf.slice(i + 2)
      if (!line.trim()) continue
      const ev = JSON.parse(line)
      if (ev.type === 'delta') opts.onText?.({ text: ev.text })
      else if (ev.type === 'done') done = ev
      else if (ev.type === 'error') throw new Error(ev.message)
    }
  }
  if (!done) throw new Error('La respuesta se cortó')
  SET.lastMeta = done.meta
  return { text: done.text, modelApplied: done.meta?.modelo }
}
const refreshSample = () => getSample().then((s) => { SET.has = SET.has || !!s; if (s) window.dispatchEvent(new Event('edp-refresh')) })

function parseJson(text) {
  const t = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const a = t.indexOf('{'), b = t.lastIndexOf('}')
  return JSON.parse(t.slice(a, b + 1))
}

// Llama a Claude con streaming. emit recibe {type:'delta', text} con el texto acumulado.
async function ask(system, user, { schema, images, documentos, emit, history } = {}) {
  const sample = await getSample()
  if (!sample) return null
  const t0 = performance.now()
  const sys = `${system}${schema ? `\n\nResponde SOLO con un objeto JSON válido, sin texto antes ni después, que cumpla este esquema:\n${JSON.stringify(schema)}` : ''}`
  const input = [...(history || []), { role: 'user', content: `${sys}\n\n---\n\n${user}` }]
  const effort = MODE.server || ['low', 'medium', 'high'].includes(SET.effort) ? SET.effort : 'high'
  let acc = ''
  const opts = { model: SET.model, effort, modelTier: 'complex', cache: false, onText: (ev) => { const t = typeof ev === 'string' ? ev : ev?.text || ev?.delta || ''; acc = t.startsWith(acc) ? t : acc + t; emit?.({ type: 'delta', text: acc }) } }
  if (images?.length) opts.images = images
  // Los PDF solo viajan por el puente (Vercel o backend local); la vista sin servidor no los acepta
  if (documentos?.length && MODE.server) opts.documentos = documentos
  let r
  try { r = await sample(input, opts) } catch (e) {
    if (e?.code === 'not_granted') throw new Error('No diste permiso para usar Claude en esta página. Puedes seguir en modo simulado.')
    if (e?.code === 'rate_limited') throw new Error('Límite de uso alcanzado; espera unos segundos y reintenta.')
    throw new Error(e?.message || 'Error al consultar a Claude')
  }
  const meta = { modelo: r.modelApplied || SET.model, esfuerzo: effort, segundos: Math.round((performance.now() - t0) / 100) / 10 }
  return [schema ? parseJson(r.text) : r.text, meta]
}

const ESTILO = `Tono: cercano, cálido y directo, como un buen jefe de terreno chileno que quiere ayudar; trata de tú. Sé proactivo: no esperes que te pidan ideas, propone el siguiente paso concreto. Sin emojis. Todos los datos son sintéticos de una demo. Nunca inventes montos: las cifras en pesos vienen calculadas por el sistema.`
const norm = (t) => (t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
const fmtSteps = (ss) => ss.map((s) => ({ id: s.id, tarea: s.nombre, criterio_aceptacion: s.criterio, evidencia_exigida: s.evidencia_exigida, avance_actual: s.avance, documentos_cargados: s.docs, programado: `${s.inicio} a ${s.fin}`, bajo_techo: bajoTecho(s) }))

const SCHEMA_EV = { type: 'object', properties: {
  resultado: { type: 'string', enum: ['marcada', 'ambigua', 'insuficiente', 'sin_avance', 'consulta', 'no_planificado'] },
  step_id: { type: 'string' }, avance_reportado: { type: 'number' }, confianza: { type: 'number' },
  candidatos: { type: 'array', items: { type: 'string' } }, es_documento_exigido: { type: 'boolean' }, infringe_restriccion_turno: { type: 'boolean' },
  causa: { type: 'string', enum: ['', 'clima', 'materiales', 'mano de obra', 'equipos', 'falta de información o plano', 'tarea previa no terminada', 'permiso o mandante', 'otra'] },
  imputable_mandante: { type: 'boolean' },
  alternativas: { type: 'array', items: { type: 'object', properties: { step_id: { type: 'string' }, motivo: { type: 'string' } }, required: ['step_id', 'motivo'] } },
  sugerencias: { type: 'array', items: { type: 'string' }, description: '2 o 3 respuestas rápidas que el capataz podría mandar ahora' },
  respuesta: { type: 'string' }, razon: { type: 'string' } },
  required: ['resultado', 'step_id', 'avance_reportado', 'confianza', 'candidatos', 'es_documento_exigido', 'infringe_restriccion_turno', 'causa', 'imputable_mandante', 'alternativas', 'sugerencias', 'respuesta', 'razon'] }

const SYS_EJ = `Eres Rito, el amigo de obra: el asistente de terreno de una obra de montaje industrial que conversa por chat con el capataz de una cuadrilla. Tu trabajo: convertir lo que manda (fotos, videos, notas de voz, PDF, planillas y frases) en avance del plan, y ayudarle a que su turno rinda.
Sobre los adjuntos: los cuadros de video son momentos de un mismo video; una nota de voz llega transcrita en el teléfono y puede traer errores de transcripción; un PDF puede ser el protocolo o certificado exigido (si calza, marca es_documento_exigido); una planilla llega como texto. Aunque un adjunto traiga precios, montos o pesos, nunca los menciones: con el capataz solo hablas de avance, tareas y evidencia.
Clima: avisa en una frase cuando el pronóstico afecte lo que reporta o lo que sigue (izajes con viento, trabajos a la intemperie si mañana llueve) y propone qué adelantar hoy.
Clasifica el mensaje:
- "marcada": la evidencia calza claramente con UNA tarea de su lista. Estima el avance acumulado (0 a 1). Felicita breve y dile qué sigue.
- "ambigua": calza con 2 o 3 tareas; entrega candidatos y pregunta cuál es.
- "insuficiente": no se entiende a qué tarea corresponde ni cuánto avanzó, o la foto contradice lo que dice; pregunta exactamente lo que falta.
- "sin_avance": dice que no pudo avanzar o avanzó menos. Registra la causa (y si es imputable al mandante: falta de información, planos, permisos o cambios), lamenta el problema en una frase y PROPÓN DE INMEDIATO 2 o 3 tareas alternativas de la lista "alternativas_posibles" (si la causa es clima, solo las que se pueden hacer bajo techo), cada una con un motivo corto (por ejemplo, se puede hacer bajo techo o adelanta lo que viene). No esperes que te las pida.
- "consulta": pregunta qué hacer o pide información; responde con sus tareas priorizadas en una lista corta.
- "no_planificado": trabajo que no está en su plan (le pidieron algo adicional o una tarea nueva). Avisa que quedó como tarea nueva propuesta para oficina técnica, que le asigna la partida de la BMP y la aprueba, y que no la ejecute sin la orden.
La foto es SUGERIDA, nunca obligatoria: si el capataz dice (por texto o nota de voz) que trabajó, avanzó o terminó una tarea, anótalo como "marcada" (o "ambigua" si calza con varias) con el avance que indica, aunque no mande foto. Sin foto, la confianza va hasta 0,7: lo valida el supervisor. En ese caso dile que quedó anotado y sugiere en una frase, sin exigir, que mande una foto para que el supervisor lo valide más rápido.
Reglas: solo usa ids de las listas entregadas. Si la imagen es el protocolo, acta o reporte que la tarea exige, marca es_documento_exigido. Las cuadrillas trabajan por turnos: considera la entrega del turno anterior y, si la tarea no está permitida en este turno, marca infringe_restriccion_turno y avisa que queda para el supervisor.
PERMISOS: el capataz NO ve montos, precios, pesos, valores ni el estado de pago (EDP). Nunca los menciones, ni en la respuesta ni en los motivos ni en las sugerencias: habla de avance, tareas, evidencia, seguridad y metas del turno.
respuesta: el mensaje al capataz, máximo 4 líneas, puede usar **negritas** y listas cortas. sugerencias: 2 o 3 respuestas rápidas útiles. razon: una frase para el supervisor. ${ESTILO}`

function ejecucionSimulada(texto, nimg, ctx, turno, alts) {
  const t = norm(texto)
  const base = { step_id: '', avance_reportado: 0, confianza: 0, candidatos: [], es_documento_exigido: false, infringe_restriccion_turno: false, causa: '', imputable_mandante: false, alternativas: [], sugerencias: [], razon: 'Modo simulado: reglas por palabras clave.' }
  if (/no (estaba|esta) en el plan|no planific|adicional|nos pidieron|trabajo extra|tarea nueva/.test(t)) {
    return { ...base, resultado: 'no_planificado', respuesta: 'Anotado. Esto **no está en tu plan**, así que lo dejé como **tarea nueva propuesta** para oficina técnica: ellos le asignan la partida de la BMP y la aprueban. Mientras tanto, no la ejecutes sin la orden.', sugerencias: ['¿Qué hago mientras?', 'Te mando una foto del lugar'] }
  }
  if (texto.includes('?') && /clima|tiempo|pronost|llover|lluvia|viento/.test(t)) {
    const bt = alts.filter((a) => a.bajo_techo).slice(0, 3)
    return { ...base, resultado: 'consulta', respuesta: `Hoy viene **${CLIMA.hoy}** y mañana **${CLIMA.manana}**. Si te toca izar, hazlo antes de las 15:00. Para mañana deja lo que se puede hacer bajo techo${bt.length ? ':\n' + bt.map((a) => `- ${a.nombre}`).join('\n') : '.'}`,
      sugerencias: ['¿Qué tareas me tocan hoy?'] }
  }
  if (/no pud|no avanz|lluvia|llov|no alcanz|sin material|falt(a|o) material|paramos|detuv/.test(t)) {
    const causa = /lluv|llov|viento|clima/.test(t) ? 'clima' : /material/.test(t) ? 'materiales' : /plano|informaci/.test(t) ? 'falta de información o plano' : /permiso|mandante/.test(t) ? 'permiso o mandante' : /equipo|grua|grúa/.test(t) ? 'equipos' : 'otra'
    const a = alts.slice(0, 3)
    return { ...base, resultado: 'sin_avance', causa, imputable_mandante: ['falta de información o plano', 'permiso o mandante'].includes(causa),
      alternativas: a.map((x) => ({ step_id: x.step_id, motivo: x.documento ? 'Papeles que cierran una tarea que ya está hecha' : x.bajo_techo ? 'Se puede hacer bajo techo' : 'Está lista para partir' })),
      respuesta: `Entendido, quedó registrado como causa: **${causa}**. Para no perder el turno, te propongo una de estas tareas que están listas${causa === 'clima' ? ' y se pueden hacer con lluvia' : ''}:`,
      sugerencias: ['¿Qué materiales necesito?', 'Avísale al supervisor'] }
  }
  if (/que (tareas|hago)|me tocan|tareas de hoy/.test(t)) {
    return { ...base, resultado: 'consulta', respuesta: 'Hoy te tocan, en este orden:\n' + ctx.slice(0, 3).map((s, i) => `${i + 1}. **${s.etapa}**, ${iwpNombre(s)} (${Math.round(s.avance * 100)}%)`).join('\n') + '\nCuando termines una, mándame la foto.', sugerencias: ['Terminé la primera', 'No pude avanzar'] }
  }
  const claves = { iza: 'izaje', mont: 'montaje', torque: 'torque', apern: 'torque', alin: 'alineamiento', grating: 'grating', baranda: 'grating', spool: 'spools', soldad: 'soldadura', bomba: 'bombas', correa: 'correa', polin: 'polines', bandeja: 'bandeja', recep: 'recepcion', prearm: 'prearmado', viga: 'vigas', 'eje b': 'eje b', 'eje a': 'eje a', 'eje c': 'eje c', rack: 'rack', chancador: 'chancador', '1 a 3': '1 a 3', '4 a 6': '4 a 6', lumin: 'luminarias', luces: 'luminarias', ilumin: 'luminarias', techo: 'techo' }
  const sc = ctx.map((s) => [Object.entries(claves).filter(([k, v]) => t.includes(k) && norm(s.nombre).includes(v)).length, s]).sort((a, b) => b[0] - a[0])
  const pm = texto.match(/(\d{1,3})\s*%/)
  const listo = /lista|listo|termin|complet/.test(t)
  const doc = /protocolo|reporte|acta/.test(t)
  if (sc.length && sc[0][0] >= 2 && (sc.length < 2 || sc[0][0] > sc[1][0])) {
    const s = sc[0][1]
    const av = pm ? +pm[1] / 100 : listo || doc ? Math.max(1, s.avance) : Math.min(s.avance + 0.25, 1)
    const inf = turno === 'N' && s.etapa.startsWith('Izaje')
    const sig = ctx.find((x) => x.iwp === s.iwp && x.id > s.id)
    const sigue = sig ? ` Lo que sigue es **${sig.etapa.toLowerCase()}**${/Protocolo|Reporte|Acta/.test(sig.evidencia_exigida) ? `; acuérdate de que pide ${minus(sig.evidencia_exigida)}` : ''}.` : ''
    return { ...base, resultado: 'marcada', step_id: s.id, avance_reportado: av, confianza: 0.82, es_documento_exigido: doc, infringe_restriccion_turno: inf,
      respuesta: inf ? `Recibido, pero los izajes van en turno día: queda para revisión del supervisor.`
        : nimg ? `Buena, **${s.etapa}** queda en ${Math.round(av * 100)}%.${sigue}`
        : `Anotado: **${s.etapa}** en ${Math.round(av * 100)}%. Si puedes, mándame una foto y el supervisor lo valida más rápido.${sigue}`,
      sugerencias: sig ? [`Partimos con ${sig.etapa.toLowerCase()}`, '¿Qué hago ahora?'] : ['¿Qué hago ahora?'] }
  }
  if (!texto && !nimg) return { ...base, resultado: 'insuficiente', respuesta: 'No me llegó nada. Cuéntame qué hiciste (por escrito o con una nota de voz) y, si puedes, mándame una foto.' }
  let c = sc.filter(([n]) => n > 0).slice(0, 3).map(([, s]) => s.id)
  if (!c.length) c = sc.slice(0, 2).map(([, s]) => s.id)
  return { ...base, resultado: 'ambigua', avance_reportado: listo || doc ? 1 : 0.5, confianza: 0.5, candidatos: c, es_documento_exigido: doc, respuesta: 'Para anotarlo bien, ¿a cuál de estas tareas corresponde?' }
}

// ---------------------------------------------------------------- estado
// Los ids de la semilla son iguales en todos los dispositivos; los nuevos llevan un prefijo por dispositivo
// para que no choquen al sincronizar en vivo.
let _id = 1, PREFIJO = ''
const nid = () => (PREFIJO ? `${PREFIJO}${_id++}` : _id++)
const mismo = (a, b) => String(a) === String(b)
const clone = (x) => JSON.parse(JSON.stringify(x))
// Escenarios de demo sobre la misma obra: qué le falta al EDP para poder emitirse. Cada uno tiene su capataz
// (turno día): en la app y en la web solo se cargan esos dos, y elegir el capataz es elegir el escenario
const ESCENARIOS = {
  fisico: { nombre: 'Demo 1: falta avance físico', detalle: 'Documentación completa; falta reportar las luminarias del techo', capataz: 'C4-D' },
  documentos: { nombre: 'Demo 2: faltan documentos', detalle: 'Avance físico completo; faltan 2 documentos de terreno', capataz: 'C2-D' },
}
const SIN_DOCS = ['IWP-211-S5', 'IWP-212-S4'] // en la demo 2 estos avances de Pedro Soto llegan sin su documento
let ESCENARIO = (() => {
  const q = new URLSearchParams(globalThis.location?.search || '').get('demo')
  if (ESCENARIOS[q]) return q
  try { const g = localStorage.getItem('rito-escenario'); if (ESCENARIOS[g]) return g } catch { /* sin almacenamiento */ }
  return 'fisico'
})()
function stepsDelEscenario() {
  const st = clone(D.steps)
  if (ESCENARIO === 'documentos') for (const s of st) {
    if (s.id === 'IWP-132-S1') { s.avance = 1; s.historial = [['2026-12-18', 1]] }
    if (SIN_DOCS.includes(s.id)) s.docs = []
  }
  return st
}
function cambiarEscenario(id) {
  if (!ESCENARIOS[id]) throw new Error('Escenario desconocido')
  ESCENARIO = id
  try { localStorage.setItem('rito-escenario', id) } catch { /* sin almacenamiento */ }
  S = sembrar()
  SEMILLA = instantanea(S)
}

function nuevo() {
  const chats = {}
  const steps = stepsDelEscenario()
  for (const c of D.CUADRILLAS) for (const t of c.turnos) {
    const dia = t.id === 'D'
    const primera = tareasHoy(steps, c.id)[0]
    chats[`${c.id}-${t.id}`] = [{ id: nid(), de: 'agente', fecha: D.HOY, hora: dia ? '07:30' : '19:30', resultado: 'saludo',
      texto: `${dia ? 'Buenos días' : 'Buenas noches'} ${t.capataz.split(' ')[0]}. Soy Rito, tu amigo de obra.${primera ? ` Lo más importante de tu ${D.TURNOS[t.id].nombre.toLowerCase()}: **${primera.etapa.toLowerCase()}, ${primera.iwp_nombre}**.` : ''} Cuando termines algo, cuéntamelo por escrito o con una nota de voz (con foto si puedes); yo me encargo del resto.`,
      sugerencias: ['¿Qué tareas me tocan hoy?'] }]
  }
  for (const k of Object.keys(IWP)) if (IWP[k].nuevo) delete IWP[k]
  const evidencias = reportesPrevios(chats)
  return { steps, chats, evidencias, revision: {}, analisis_edp: null, resumen_manana: null, chat_gerencia: [], bitacora: [], entregas: {}, cnc: [],
    propuestas: [], importacion: null, revision_plan: null, rev_pbc: 'B', cumplimiento: clone(D.CUMPLIMIENTO), pedidos: [], documentos: [], iwp_nuevos: {}, lecciones: [] }
}
// Reportes de días anteriores (con foto) para que la demo parta con historia: quedan en el chat del capataz,
// como respaldo fotográfico del EDP y, si estaban dudosos, en la bandeja de oficina técnica.
function reportesPrevios(chats) {
  const evs = [], pasados = {}
  for (const r of REPORTES) {
    const st = D.steps.find((x) => x.id === r.step); if (!st) continue
    if (r.escenario && r.escenario !== ESCENARIO) continue
    const estado = r.sinVincular ? 'info' : r.estado || 'validada', mas1 = r.hora.replace(/\d\d$/, (m) => String(Math.min(+m + 1, 59)).padStart(2, '0'))
    const ev = { id: nid(), cuadrilla: r.chat.split('-')[0], turno: r.chat.split('-')[1], chat: r.chat, fecha: r.fecha, hora: r.hora, texto: r.texto, imagenes: [r.foto],
      resultado: r.sinVincular ? 'info' : 'marcada', step_id: r.sinVincular ? '' : st.id, avance: r.a, confianza: r.confianza || 0.9, doc: false, razon: r.razon || '', estado, infringe_turno: false,
      monto: r.sinVincular ? 0 : Math.round(Math.max(r.a - r.de, 0) * valorStep(st)) }
    evs.push(ev)
    if (r.enChat === false || !chats[r.chat]) continue
    ;(pasados[r.chat] ||= []).push(
      { id: nid(), de: 'capataz', fecha: r.fecha, hora: r.hora, texto: r.texto, imagenes: [r.foto] },
      r.sinVincular ? { id: nid(), de: 'agente', fecha: r.fecha, hora: mas1, texto: r.respuesta, resultado: 'info', ev: ev.id }
        : { id: nid(), de: 'agente', fecha: r.fecha, hora: mas1, texto: r.respuesta, resultado: 'marcada', ev: ev.id, estado: estado === 'validada' ? 'Tarea marcada' : 'Pendiente del supervisor',
          card: { tarea: st.nombre, de: r.de, a: r.a, estado } })
  }
  for (const [k, ms] of Object.entries(pasados)) chats[k].unshift(...ms)
  return evs
}
function sembrar() {
  PREFIJO = ''
  _id = 1
  const s = nuevo()
  PREFIJO = `${Math.random().toString(36).slice(2, 6)}-`
  return s
}
let S = sembrar()
let SEMILLA = instantanea(S)
const step = (id) => { const s = S.steps.find((x) => x.id === id); if (!s) throw new Error('Tarea no existe'); return s }
const log = (agente, texto, meta) => { S.bitacora.unshift({ hora: now(), agente, texto, meta }); S.bitacora.length = Math.min(S.bitacora.length, 40) }
function aplicar(st, av, doc) {
  st.avance = Math.round(Math.max(Math.min(av, 1), st.avance) * 1000) / 1000
  st.historial = st.historial.filter((h) => h[0] !== D.HOY).concat([[D.HOY, st.avance]])
  if (doc && !st.docs.includes(st.evidencia_exigida)) st.docs.push(st.evidencia_exigida)
  if (doc) for (const p of S.pedidos) if (p.step_id === st.id && p.estado === 'pedido') Object.assign(p, { estado: 'recibido', recibido: now() })
}

// ---------------------------------------------------------------- validación del EDP (la corre el código, no el modelo)
function validarEdp(edp) {
  const P = D.PROYECTO, t = edp.totales
  const igual = (a, b) => Math.abs(a - b) <= 1
  const $ = (x) => `$${Math.round(x).toLocaleString('es-CL')}`
  const n = (x) => (Math.round(x * 100) / 100).toLocaleString('es-CL')
  const pend = S.evidencias.filter((e) => e.estado === 'pendiente' && e.step_id)
  const pedidoDe = (id) => S.pedidos.find((p) => p.step_id === id)
  // Hitos que el programa compromete para este corte y que aún no tienen el avance físico completo
  const hitosDelCorte = (cod) => Object.values(IWP).filter((i) => i.partida === cod).map((i) => ({ ...i, ss: S.steps.filter((s) => s.iwp === i.id) }))
    .filter((i) => i.ss.length && i.ss.every((s) => s.fin <= CORTE_ACTUAL))
  const sinAvance = (cod) => PART[cod].pago === 'hito' ? hitosDelCorte(cod).filter((i) => i.ss.some((s) => s.avance < 1)) : []
  const lineas = edp.lineas.filter((l) => l.monto > 0 || l.faltantes.length || l.respaldos.length || sinAvance(l.codigo).length).map((l) => {
    const p = PART[l.codigo], checks = []
    const c = (id, nombre, estado, detalle) => checks.push({ id, nombre, estado, detalle })
    const pxq = Math.round(l.periodo * l.precio)
    c('pxq', 'Precio por cantidad', igual(pxq, l.monto) ? 'ok' : 'bloq', `${n(l.periodo)} ${l.unidad} × ${$(l.precio)} = ${$(pxq)}`)
    if (p.pago === 'hito') {
      const hitos = Object.values(IWP).filter((i) => i.partida === l.codigo)
      const listos = hitos.filter((i) => S.steps.filter((s) => s.iwp === i.id).every((s) => s.avance >= 1)).length
      c('tareas', 'Pago por hito', 'ok', `Se paga solo con el hito completo: ${listos} de ${hitos.length} cerrados`)
      const falta = sinAvance(l.codigo)
      if (falta.length) {
        const avance = (i) => i.ss.reduce((a, s) => a + s.peso_hh * s.avance, 0) / (i.ss.reduce((a, s) => a + s.peso_hh, 0) || 1)
        c('fisico', 'Avance físico del corte', 'bloq', `Falta avance físico: ${falta.map((i) => `${i.nombre} va en ${Math.round(avance(i) * 100)}%`).join('; ')}. El capataz lo reporta con Rito desde terreno.`)
      }
    } else {
      const porTareas = l.respaldos.reduce((a, x) => a + x.delta * valorStep(step(x.step)), 0)
      c('tareas', 'Cuadra con el avance de las tareas', igual(porTareas, l.monto) ? 'ok' : 'obs', `Suma por tarea (avance × valor): ${$(porTareas)}`)
    }
    c('acumulado', 'Acumulado dentro de lo contratado', l.acumulado <= l.contratado + 1e-9 ? 'ok' : 'bloq',
      `${n(l.acumulado)} de ${n(l.contratado)} ${l.unidad} (${Math.round(l.pct_acumulado * 100)}%)${l.acumulado > l.contratado ? ': requiere aumento de obra' : ''}`)
    const sinFoto = l.respaldos.filter((x) => !x.fotos)
    c('respaldo', 'Avance con evidencia validada', sinFoto.length ? 'obs' : 'ok', sinFoto.length ? `${sinFoto.length} tareas sin foto validada` : `${l.respaldos.length} tareas con foto o registro`)
    c('documentos', 'Documentos que exige la BMP', l.faltantes.length ? 'bloq' : 'ok', l.faltantes.length ? `Faltan ${l.faltantes.length}: ${[...new Set(l.faltantes.map((f) => f.documento))].join(', ')}` : 'Completos')
    const pl = pend.filter((e) => step(e.step_id).partida === l.codigo)
    if (pl.length) c('pendientes', 'Avances por validar', 'obs', pl.length === 1 ? '1 reporte espera a oficina técnica y aún no entra al EDP' : `${pl.length} reportes esperan a oficina técnica y aún no entran al EDP`)
    const rv = l.revision.estado
    if (rv !== 'pendiente') c('mandante', 'Revisión del mandante', rv === 'aprobada' ? 'ok' : rv === 'rechazada' ? 'bloq' : 'obs', `${rv}${l.revision.comentario ? `: ${l.revision.comentario}` : ''}`)
    const estado = checks.some((x) => x.estado === 'bloq') ? 'bloqueada' : checks.some((x) => x.estado === 'obs') ? 'observada' : 'lista'
    const documentos = l.faltantes.map((f) => ({ ...f, pedido: pedidoDe(f.step) || null }))
    const avance_faltante = sinAvance(l.codigo).flatMap((i) => i.ss.filter((s) => s.avance < 1).map((s) => ({ step: s.id, nombre: s.nombre, avance: s.avance, cuadrilla: s.cuadrilla })))
    return { codigo: l.codigo, descripcion: l.descripcion, monto: l.monto, estado, checks, documentos, avance_faltante }
  })
  const controles = []
  const g = (id, nombre, estado, detalle) => controles.push({ id, nombre, estado, detalle })
  const suma = edp.lineas.reduce((a, l) => a + l.monto, 0)
  g('bruto', 'Bruto = suma de las partidas', igual(suma, t.bruto) ? 'ok' : 'bloq', `${edp.lineas.filter((l) => l.monto > 0).length} partidas suman ${$(suma)}`)
  const reaj = t.bruto * (P.uf_corte / P.uf_base - 1)
  g('reajuste', 'Reajuste por UF', igual(reaj, t.reajuste) ? 'ok' : 'bloq', `UF del corte ${n(P.uf_corte)} contra UF base ${n(P.uf_base)}: ${$(t.reajuste)}`)
  g('retenciones', 'Retención y anticipo del contrato', igual(t.retencion, t.bruto * P.retencion_pct) && igual(t.anticipo, t.bruto * P.anticipo_pct) ? 'ok' : 'bloq',
    `${Math.round(P.retencion_pct * 100)}% de retención (${$(t.retencion)}) y ${Math.round(P.anticipo_pct * 100)}% de devolución de anticipo (${$(t.anticipo)})`)
  const neto = t.bruto + t.reajuste - t.retencion - t.anticipo - t.retencion_cumplimiento
  g('neto', 'Neto a facturar', igual(neto, t.neto) ? 'ok' : 'bloq', `${$(t.bruto)} + ${$(t.reajuste)} − ${$(t.retencion + t.anticipo)} − ${$(t.retencion_cumplimiento)} = ${$(neto)}`)
  const cf = S.cumplimiento.filter((d) => d.estado === 'falta')
  g('cumplimiento', 'Documentos del mandante', cf.length ? 'obs' : 'ok', cf.length ? `Faltan ${cf.length}: el contrato retiene ${$(t.retencion_cumplimiento)}` : 'Completos, sin retención')
  const fuera = pend.filter((e) => e.infringe_turno)
  g('turnos', 'Reglas de turno', fuera.length ? 'obs' : 'ok', fuera.length ? `${fuera.length} reportes fuera del turno permitido, para revisión` : 'Ningún avance infringe las restricciones de turno')
  const auto = S.evidencias.filter((e) => e.estado === 'validada' && e.fecha === D.HOY).length
  g('umbral', 'Validación automática acotada', 'ok', `Rito valida solo con confianza ≥ ${Math.round(UMBRAL_CONFIANZA * 100)}% y bajo ${$(UMBRAL_MONTO)}; hoy validó ${auto}, el resto va a oficina técnica`)
  const suma2 = (e) => lineas.filter((l) => l.estado === e).reduce((a, l) => a + l.monto, 0)
  const faltan = lineas.flatMap((l) => l.documentos)
  // Se emite cuando ninguna partida ni control está bloqueado. Lo observado (p. ej. un reporte que espera a
  // oficina técnica) no frena el EDP: ese avance simplemente no entra hasta que se valide.
  const motivos = [...lineas.filter((l) => l.estado === 'bloqueada').flatMap((l) => l.checks.filter((x) => x.estado === 'bloq').map((x) => `${l.codigo}: ${x.detalle}`)),
    ...controles.filter((x) => x.estado === 'bloq').map((x) => `${x.nombre}: ${x.detalle}`)]
  return {
    resumen: { emitible: !motivos.length, motivos, avance_faltante: lineas.flatMap((l) => l.avance_faltante.map((a) => ({ ...a, partida: l.codigo }))), listas: lineas.filter((l) => l.estado === 'lista').length, observadas: lineas.filter((l) => l.estado === 'observada').length, bloqueadas: lineas.filter((l) => l.estado === 'bloqueada').length,
      monto_listo: suma2('lista'), monto_observado: suma2('observada'), monto_bloqueado: suma2('bloqueada'), retenido_documentos: t.retencion_cumplimiento,
      documentos_faltantes: faltan.length, documentos_pedidos: faltan.filter((d) => d.pedido).length },
    controles, lineas, cumplimiento: S.cumplimiento, documentos: S.documentos,
  }
}
// Rito le pide al capataz, por su propio chat, los documentos que faltan. Devuelve a quién se los pidió.
function pedirDocumentos(faltantes) {
  const porChat = {}
  for (const f of faltantes) {
    if (S.pedidos.some((p) => p.step_id === f.step && p.estado === 'pedido')) continue
    const crew = D.CUADRILLAS.find((c) => c.id === f.cuadrilla)
    const tur = crew?.turnos.find((x) => x.id === 'D') || crew?.turnos[0] // la demo usa los capataces del turno día
    const chat = tur && `${crew.id}-${tur.id}`
    if (!chat || !S.chats[chat]) continue
    S.pedidos = S.pedidos.filter((p) => p.step_id !== f.step)
    S.pedidos.push({ id: nid(), step_id: f.step, documento: f.documento, cuadrilla: f.cuadrilla, chat, capataz: tur.capataz, turno: tur.id, estado: 'pedido', hora: now(), ts: Date.now(), recordatorios: 0 })
    ;(porChat[chat] ||= []).push(f)
  }
  const a = []
  for (const [k, fs] of Object.entries(porChat)) {
    const capataz = capatazDe(k), nombre = capataz.split(' ')[0]
    const lista = fs.map((f) => `- ${minus(f.documento)} de **${f.nombre}**`).join('\n')
    S.chats[k].push({ id: nid(), de: 'agente', tipo: 'pedido', hora: now(), pose: 'foto',
      pedidos: fs.map((f) => ({ step_id: f.step, documento: f.documento, nombre: f.nombre })),
      texto: fs.length === 1
        ? `Hola ${nombre}, una ayuda: para cerrar **${fs[0].nombre}** falta el ${minus(fs[0].documento)}. Toca el botón y mándame una foto o el PDF del documento firmado.`
        : `Hola ${nombre}, oficina técnica necesita estos documentos para cerrar tus tareas:\n${lista}\nToca el botón de cada uno y mándame una foto o el PDF.`,
      sugerencias: ['Te lo mando hoy', 'No lo tengo, ¿quién lo firma?'] })
    a.push({ chat: k, capataz, n: fs.length })
  }
  return a
}
// ---------------------------------------------------------------- agente de documentos
// Palabras con que la gente de terreno nombra cada documento (el capataz no siempre dice "protocolo")
const CLAVES_DOC = [[/torque/, /torque|apriete|apern/], [/topogr/, /topogr|nivelaci|aplom/], [/\bend\b/, /\bend\b|ensayo|radiograf|ultrason/],
  [/alineamiento/, /alinea/], [/vulcaniz/, /vulcaniz/], [/acta/, /\bacta\b/], [/entrega/, /entrega|punch/]]
// Antes de molestar a terreno, Rito busca el documento en lo que ya llegó: fotos y adjuntos de los chats
function candidatoCargado(f) {
  const st = step(f.step), clave = CLAVES_DOC.find(([d]) => d.test(norm(f.documento)))?.[1]
  if (!clave) return null
  // solo lo que quedó sin asociar a una tarea (una foto de avance no es un documento)
  const libres = S.evidencias.filter((e) => e.cuadrilla === st.cuadrilla && e.imagenes?.length && !e.doc_usado && !e.step_id && e.resultado !== 'sin_avance' && clave.test(norm(e.texto)))
  const tokens = (IWP[st.iwp].nombre.match(/\d+ a \d+|eje [a-z]|[a-z]{2}-\d+/gi) || []).map(norm)
  return libres.sort((a, b) => tokens.filter((x) => norm(b.texto).includes(x)).length - tokens.filter((x) => norm(a.texto).includes(x)).length)[0] || null
}
const SCHEMA_DOC = { type: 'object', properties: { corresponde: { type: 'boolean' }, firmado: { type: 'boolean' }, observacion: { type: 'string' } }, required: ['corresponde', 'firmado', 'observacion'] }
const SYS_DOC = `Eres el asistente de oficina técnica de una obra de montaje industrial. Revisas un documento que respalda el estado de pago. Di si corresponde al documento esperado (tipo de documento, tarea o período), si se ve firmado, y en observacion explica en una o dos frases qué viste y qué falta si no sirve. Los datos son sintéticos de una demo. ${ESTILO}`
// Revisa con Claude que la foto o el PDF sea el documento esperado y esté firmado (en modo simulado lo acepta)
async function revisarDocumento(esperado, { imagenes = [], documentos = [], texto = '' }, emit) {
  if (!SET.has) return [{ corresponde: true, firmado: true, observacion: 'Modo simulado: lo acepté sin revisar el contenido. Con Claude activo reviso que sea el documento correcto y que esté firmado.' }, null]
  return ask(SYS_DOC, `Documento esperado: ${esperado}.${texto ? `\nLo que escribió quien lo mandó: "${texto}"` : ''}`, { schema: SCHEMA_DOC, images: imagenes, documentos, emit })
}
const blobDe = async (url) => (await fetch(url)).blob()
const fechaCorta = (iso) => iso.slice(8, 10) + '-' + iso.slice(5, 7)
// Rito recuerda al capataz y, si sigue sin llegar, deja el caso en la bandeja de oficina técnica
function seguimiento(forzar) {
  const ahora = Date.now(), hechos = []
  for (const p of S.pedidos.filter((x) => x.estado === 'pedido')) {
    const min = (ahora - (p.ts || ahora)) / 60000, st = step(p.step_id), nombre = (p.capataz || capatazDe(p.chat)).split(' ')[0]
    const item = [{ step_id: p.step_id, documento: p.documento, nombre: st.nombre }]
    if (!p.recordatorios && (forzar || min >= 2)) {
      Object.assign(p, { recordatorios: 1, recordado: now() })
      S.chats[p.chat]?.push({ id: nid(), de: 'agente', tipo: 'pedido', hora: now(), pose: 'foto', pedidos: item, sugerencias: ['Te lo mando hoy', 'No lo tengo, ¿quién lo firma?'],
        texto: `${nombre}, te recuerdo el **${minus(p.documento)}** de **${st.nombre}**. Oficina técnica lo necesita antes del ${fechaCorta(CORTE_ACTUAL)} para cerrar la tarea. Si ya está firmado, sácale una foto con el botón.` })
      hechos.push(`Le recordé a ${p.capataz} el ${minus(p.documento)}`)
    } else if (p.recordatorios === 1 && !p.escalado && (forzar || min >= 4)) {
      Object.assign(p, { escalado: true, escalado_hora: now() })
      S.chats[p.chat]?.push({ id: nid(), de: 'agente', tipo: 'pedido', hora: now(), pose: 'foto', pedidos: item, sugerencias: ['Te lo mando hoy'],
        texto: `${nombre}, sigo sin el **${minus(p.documento)}** de **${st.nombre}**. Le avisé a oficina técnica para que el supervisor te ayude a conseguirlo. Cuando lo tengas, sácale una foto con el botón.` })
      hechos.push(`Escalé el ${minus(p.documento)}: queda en la bandeja de oficina técnica`)
    }
  }
  if (hechos.length) log('Rito, documentos', hechos.join('. '))
  return hechos
}
function decidir(ev, msg) {
  const st = step(ev.step_id)
  const de = st.avance
  const inc = Math.max(ev.avance - st.avance, 0) * valorStep(st)
  ev.monto = Math.round(inc)
  if (ev.confianza >= UMBRAL_CONFIANZA && inc <= UMBRAL_MONTO && !ev.infringe_turno) { ev.estado = 'validada'; aplicar(st, ev.avance, ev.doc); msg.estado = 'Tarea marcada' }
  else { ev.estado = 'pendiente'; msg.estado = 'Pendiente del supervisor'; if (ev.infringe_turno) ev.razon = 'Reportado fuera del turno permitido. ' + (ev.razon || ''); else if (inc > UMBRAL_MONTO) ev.razon = `Vale ${Math.round(inc / 1e6)} millones, sobre el umbral de validación automática. ` + (ev.razon || '') }
  msg.card = { tarea: st.nombre, de, a: Math.max(ev.avance, de), estado: ev.estado }
}
function produccion() {
  return D.CUADRILLAS.flatMap((c) => c.turnos.map((t) => {
    const k = `${c.id}-${t.id}`, evs = S.evidencias.filter((e) => e.chat === k && e.step_id), val = evs.filter((e) => e.estado === 'validada')
    return { id: k, cuadrilla: c.nombre, turno: D.TURNOS[t.id].nombre, capataz: t.capataz, personas: t.personas, reportes: evs.length, validadas: val.length, monto: val.reduce((a, e) => a + (e.monto || 0), 0) }
  }))
}
function contextoGestion() {
  const k = kpis(S.steps), r = rollup(S.steps)
  const tareas = {}
  for (const c of D.CUADRILLAS) tareas[c.id] = tareasHoy(S.steps, c.id).slice(0, 5)
  return { kpis: k, cwps: Object.values(r.cwp).map((c) => ({ cwp: c.id, nombre: c.nombre, real: +c.fisico.toFixed(3), programado: +c.programado.toFixed(3) })), tareas_por_cuadrilla: tareas,
    turnos: D.CUADRILLAS.flatMap((c) => c.turnos.map((t) => ({ id: `${c.id}-${t.id}`, cuadrilla: c.nombre, turno: D.TURNOS[t.id].nombre, capataz: t.capataz }))),
    causas_no_cumplimiento_hoy: S.cnc.map(({ cuadrilla, turno, causa, alternativa }) => ({ cuadrilla, turno, causa, alternativa })),
    restricciones_turno: D.RESTRICCIONES_TURNO, clima: `Pronóstico sintético: hoy ${CLIMA.hoy}; mañana ${CLIMA.manana}`, lecciones: D.LECCIONES }
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
// Nota de voz grabada en el chat: llega transcrita desde el teléfono (Claude no recibe audio)
function notaDeVoz(fd) {
  const texto = (fd.get('audio_texto') || '').trim(), segundos = Number(fd.get('audio_segundos')) || 0
  if (!segundos && !texto) return null
  return { texto, segundos, url: fd.get('audio_url') || '' }
}
function resumenAdjuntos(a) {
  const n = (k, uno, varios) => (k ? `${k} ${k === 1 ? uno : varios}` : '')
  const tipo = (t) => a.chips.filter((c) => c.tipo === t).length
  const partes = [n(a.imagenes.filter((i) => i.origen === 'foto').length, 'foto', 'fotos'), n(tipo('video'), 'video', 'videos'), n(tipo('pdf'), 'PDF', 'PDF'),
    n(tipo('planilla') + tipo('texto'), 'planilla', 'planillas'), n(a.audios.length, 'nota de voz', 'notas de voz')].filter(Boolean)
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0] || 'el mensaje'
}

// ---------------------------------------------------------------- rutas

// ---------------------------------------------------------------- planificación (P6 <-> BMP <-> ejecución)
const iwpExtra = () => Object.fromEntries(Object.values(IWP).filter((i) => i.nuevo).map((i) => [i.id, i]))
const actividades = () => actividadesDesdePlan(IWP, D.CWPS, S.steps, iwpExtra())
function nuevoIwpId(cwp, codigo) {
  const m = (codigo || '').match(/-(\d{3})$/)
  if (m && !IWP[`IWP-${m[1]}`]) return `IWP-${m[1]}`
  const base = Number(cwp.replace('CWP-', '')); let n = base + 1
  while (IWP[`IWP-${n}`]) n++
  return `IWP-${n}`
}
// Crea el IWP y sus steps desde una actividad (importada de P6 o creada en el sistema)
function crearIwp(a, origen, fuera_pbc) {
  const p = PART[a.raf]; if (!p) throw new Error(`La partida ${a.raf || '(vacía)'} no existe en la BMP`)
  if (!D.CWPS.find((c) => c.id === a.cwp)) throw new Error(`El paquete ${a.cwp} no existe`)
  const id = nuevoIwpId(a.cwp, a.codigo)
  IWP[id] = { id, cwp: a.cwp, nombre: a.nombre, partida: a.raf, cantidad: Number(a.cantidad) || 1, cuadrilla: a.cuadrilla || 'C1', nuevo: true, origen, fuera_pbc, aprobada_mandante: !fuera_pbc }
  const ss = stepsDesdeActividad({ ...a, iwp: id, cantidad: IWP[id].cantidad, cuadrilla: IWP[id].cuadrilla }, p, D.CRITERIOS || {}, BMP)
  S.steps.push(...ss)
  return { id, steps: ss }
}
const listaPara = (s) => lista(S.steps, s)
function planState() {
  const tri = trisemanal(S.steps, D.HOY, IWP, listaPara), rep = reportados()
  for (const w of tri.semanas) w.items = w.items.map((i) => ({ ...i, reportado: Math.max(i.avance, rep[i.id] ?? 0) }))
  return { pbc: { ...PBC, revision: S.rev_pbc }, actividades: actividades(), bmp: BMP, trisemanal: tri,
    propuestas: S.propuestas, importacion: S.importacion, contrato: CONTRATO, revision_plan: S.revision_plan, cwps: D.CWPS, cwas: D.CWAS }
}
function muestraXer() {
  const acts = actividades().filter((a) => !a.fuera_pbc).map((a) => ({ ...a, estado_p6: S.steps.filter((x) => x.iwp === a.iwp).every((x) => x.avance >= 1) ? 'TK_Complete' : S.steps.some((x) => x.iwp === a.iwp && x.avance > 0) ? 'TK_Active' : 'TK_NotStart' }))
  // la revisión C mueve una actividad y agrega tres nuevas
  const mov = acts.find((a) => a.iwp === 'IWP-123'); if (mov) { mov.inicio = addD(mov.inicio, 7); mov.fin = addD(mov.fin, 7) }
  return xerExport([...acts, ...NUEVAS_REV_C], D.PROYECTO, D.CWAS, D.CWPS, 'PBC rev. C')
}

// ---------------------------------------------------------------- ficha, organigrama y war room
const PRESUPUESTO = D.PARTIDAS.reduce((a, p) => a + p.cantidad * p.precio, 0)
function organigrama() {
  const sup = {}
  for (const c of D.CUADRILLAS) (sup[SUPERVISORES[c.id]] ||= { cargo: `Supervisor de ${DISCIPLINA[c.id].toLowerCase()}`, nombre: SUPERVISORES[c.id], hijos: [] }).hijos.push(
    ...c.turnos.map((t) => ({ cargo: `Capataz ${c.nombre}, turno ${t.id === 'D' ? 'día' : 'noche'}`, nombre: t.capataz, detalle: `${t.personas} personas · ${t.telefono}` })))
  const o = clone(ORGANIGRAMA)
  o.hijos[0].hijos = Object.values(sup)
  return o
}
function warroomState(edp, plan) {
  const valorGanado = S.steps.reduce((a, st) => a + valorStep(st) * st.avance, 0)
  return warRoom({ dotTotal: dotacion(D.CUADRILLAS).total, kpis: kpis(S.steps), edp, presupuesto: PRESUPUESTO, steps: S.steps, plan, propuestas: S.propuestas, cumplimiento: S.cumplimiento,
    proyecto: { ...D.PROYECTO, facturado_previo: Math.max(valorGanado - edp.totales.bruto, 0) } })
}

let PLAN_CACHE = null
const routes = {
  'GET /api/state': () => {
    const pend = S.evidencias.filter((e) => e.estado === 'pendiente')
    const steps = conReportado(S.steps)
    const tareas_hoy = Object.fromEntries(D.CUADRILLAS.map((c) => [c.id, tareasHoy(S.steps, c.id)]))
    const edp = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento), mpg = porGestionar(edp)
    return {
      validacion: validarEdp(edp), pedidos: S.pedidos, documentos: S.documentos, escenario: ESCENARIO, escenarios: Object.fromEntries(Object.entries(ESCENARIOS).map(([k, e]) => [k, { ...e, capataz_nombre: capatazDe(e.capataz) }])),
      proyecto: D.PROYECTO, partidas: D.PARTIDAS, cuadrillas: D.CUADRILLAS, lecciones: lecciones(), edp_anteriores: D.EDP_ANTERIORES, cumplimiento: S.cumplimiento,
      rollup: rollup(steps), curva_s: curvaS(S.steps), kpis: kpis(S.steps), steps, tareas_hoy,
      chats: S.chats, clima: CLIMA, fotos_iwp: fotosPorIwp(), mandante_por_gestionar: mpg, vivo: VIVO && { conectado: VIVO.estado.conectado, via: VIVO.estado.via }, pendientes: pend, cnc: S.cnc, turnos: D.TURNOS, restricciones_turno: D.RESTRICCIONES_TURNO,
      produccion_turnos: produccion(), entregas: S.entregas, evidencias: S.evidencias.slice(-30),
      edp, analisis_edp: S.analisis_edp, resumen_manana: S.resumen_manana,
      bandeja_total: pend.length + S.cnc.filter((x) => !x.visto).length + (S.analisis_edp?.alertas.length || 0) + S.propuestas.filter((x) => x.estado === 'pendiente').length + S.pedidos.filter((x) => x.escalado && x.estado === 'pedido').length + mpg.length,
      plan: (PLAN_CACHE = planState()),
      ficha: { ...FICHA, presupuesto: PRESUPUESTO, organigrama: organigrama(), dotacion: dotacion(D.CUADRILLAS) },
      warroom: warroomState(edp, PLAN_CACHE),
      chat_gerencia: S.chat_gerencia, bitacora: S.bitacora, umbral: { confianza: UMBRAL_CONFIANZA, monto: UMBRAL_MONTO },
      settings: { standalone: !MODE.server, sin_estado: !!SET.sin_estado, model: SET.model, effort: SET.effort, has_key: !!SET.has, key_source: SET.key_source,
        esfuerzos: MODE.server ? ['low', 'medium', 'high', 'xhigh', 'max'] : ['low', 'medium', 'high'],
        modelos: [{ id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5' }, { id: 'claude-sonnet-5-5', nombre: 'Claude Sonnet 5.5' }, { id: 'claude-haiku-5-5', nombre: 'Claude Haiku 5.5' }] },
    }
  },

  // ---------- planificación
  'GET /api/plan/xer': () => ({ nombre: `${D.PROYECTO.codigo}-PBC-rev-${S.rev_pbc}.xer`, texto: xerExport(actividades(), D.PROYECTO, D.CWAS, D.CWPS, `PBC rev. ${S.rev_pbc} + cambios del sistema`) }),
  'GET /api/plan/xer-ejemplo': () => ({ nombre: `${D.PROYECTO.codigo}-PBC-rev-C-ejemplo.xer`, texto: muestraXer() }),
  'POST /api/plan/importar': async (b, _, __, emit = () => {}) => {
    emit({ type: 'step', text: 'Leyendo tablas TASK, PROJWBS y UDFVALUE del .xer' })
    const acts = xerParse(b.texto || muestraXer())
    emit({ type: 'step', text: `${acts.length} actividades encontradas; cruzando con IWP y BMP` })
    const mapa = Object.fromEntries(actividades().map((a) => [a.codigo, a]))
    const filas = acts.map((a) => {
      const ya = mapa[a.codigo]
      const raf = a.raf && PART[a.raf] ? a.raf : ''
      let estado = 'nueva', detalle = ''
      if (ya) {
        if (ya.inicio !== a.inicio || ya.fin !== a.fin) { estado = 'cambio'; detalle = `Fechas ${ya.inicio} → ${a.inicio}; ${ya.fin} → ${a.fin}` }
        else estado = 'igual'
      } else if (!raf) { estado = 'sin_raf'; detalle = 'No trae partida BMP: asígnala para generar los steps' }
      else if (!D.CWPS.find((c) => c.id === a.cwp)) { estado = 'sin_cwp'; detalle = `El paquete ${a.cwp || '(vacío)'} no existe en el sistema` }
      const n = raf ? PART[raf].etapas.length : 0
      return { ...a, raf, iwp: ya?.iwp || '', estado, detalle, steps_a_generar: estado === 'nueva' || estado === 'sin_raf' ? n : 0 }
    })
    S.importacion = { archivo: b.nombre || 'PBC rev. C (ejemplo).xer', fecha: D.HOY, filas,
      resumen: { total: filas.length, iguales: filas.filter((f) => f.estado === 'igual').length, cambios: filas.filter((f) => f.estado === 'cambio').length, nuevas: filas.filter((f) => ['nueva', 'sin_raf'].includes(f.estado)).length } }
    emit({ type: 'step', text: `${S.importacion.resumen.nuevas} nuevas y ${S.importacion.resumen.cambios} con fechas distintas` })
    return S.importacion
  },
  'POST /api/plan/aplicar': (b) => {
    const imp = S.importacion; if (!imp) throw new Error('Primero importa un .xer')
    const rafs = b.rafs || {}; let nuevos = 0, movidos = 0
    for (const f of imp.filas) {
      if (f.estado === 'cambio') {
        const ss = S.steps.filter((x) => x.iwp === f.iwp), n = ss.length, total = Math.max((Date.parse(f.fin) - Date.parse(f.inicio)) / 864e5 + 1, n)
        ss.forEach((x, k) => { if (x.avance > 0) return; x.inicio = addD(f.inicio, Math.round((total * k) / n)); x.fin = addD(f.inicio, Math.round((total * (k + 1)) / n) - 1) })
        f.estado = 'aplicada'; movidos++
      } else if (f.estado === 'nueva' || (f.estado === 'sin_raf' && rafs[f.codigo])) {
        const r = crearIwp({ ...f, raf: f.raf || rafs[f.codigo] }, `P6 ${imp.archivo}`, false)
        f.iwp = r.id; f.estado = 'aplicada'; nuevos++
      }
    }
    S.rev_pbc = 'C'
    log('Planificación', `Importó ${imp.archivo}: ${nuevos} actividades nuevas, ${movidos} reprogramadas`)
    return { ok: true, nuevos, movidos }
  },
  'POST /api/plan/proponer': (b) => {
    if (!b.nombre || !b.raf || !b.cwp) throw new Error('Faltan nombre, partida o paquete')
    const p = { id: nid(), estado: 'pendiente', origen: b.origen || 'Oficina técnica', fecha: D.HOY, nombre: b.nombre, raf: b.raf, cwp: b.cwp, cantidad: Number(b.cantidad) || 1,
      cuadrilla: b.cuadrilla || 'C1', inicio: b.inicio || addD(D.HOY, 2), fin: b.fin || addD(D.HOY, 16), motivo: b.motivo || '', texto: b.texto || '' }
    p.steps = PART[p.raf].etapas.map(([e, pct]) => ({ etapa: e, pago: pct, fisico: BMP.find((x) => x.raf === p.raf && x.etapa === e)?.fisico }))
    p.valor = p.cantidad * PART[p.raf].precio
    S.propuestas.unshift(p); return p
  },
  'POST /api/plan/propuesta/:id': (b, _, id) => {
    const p = S.propuestas.find((x) => mismo(x.id, id)); if (!p) throw new Error('No existe')
    if (b.accion === 'rechazar') { p.estado = 'rechazada'; p.motivo_rechazo = b.motivo || ''; return { ok: true } }
    const extra = b.extra || {}; Object.assign(p, extra)
    const r = crearIwp(p, `Creada en el sistema (${p.origen})`, true)
    p.estado = 'aprobada'; p.iwp = r.id
    const chat = S.chats[`${p.cuadrilla}-D`]
    chat?.push({ id: nid(), de: 'agente', hora: now(), texto: `Oficina técnica aprobó una tarea nueva para tu cuadrilla: **${p.nombre}** (${r.steps.length} pasos, parte ${r.steps[0].inicio}). Queda fuera del programa base hasta que el mandante la apruebe.`, sugerencias: ['¿Qué evidencia pide?'] })
    log('Oficina técnica', `Aprobó ${r.id} ${p.nombre} fuera del PBC (${r.steps.length} steps)`)
    return { ok: true, iwp: r.id }
  },
  'POST /api/plan/mandante/:iwp': (_, __, id) => { if (IWP[id]) IWP[id].aprobada_mandante = true; return { ok: true } },
  'POST /api/plan/revisar': async (_, __, ___, emit = () => {}) => {
    const tri = trisemanal(S.steps, D.HOY, IWP, listaPara)
    emit({ type: 'step', text: `Trisemanal: ${tri.semanas.reduce((a, w) => a + w.items.length, 0)} tareas en 3 semanas; PPC últimas 2 semanas ${Math.round(tri.ppc.valor * 100)}%` })
    const restr = tri.semanas.flatMap((w, k) => w.items.filter((i) => i.restricciones.length).map((i) => ({ semana: k + 1, tarea: i.nombre, cuadrilla: i.cuadrilla, restricciones: i.restricciones })))
    const ctx = { hoy: D.HOY, ppc: tri.ppc, semanas: tri.semanas.map((w, k) => ({ semana: k + 1, desde: w.desde, hasta: w.hasta, tareas: w.items.length, con_restriccion: w.items.filter((i) => i.restricciones.length).length })), restricciones: restr.slice(0, 25), kpis: kpis(S.steps), pronostico: 'Lluvia probable el martes 22-12' }
    let txt, meta
    try {
      const r = await ask(`Eres el agente de planificación de una obra de montaje industrial. Revisas el programa trisemanal (lookahead de 3 semanas) contra las restricciones. Responde en Markdown breve: una frase de diagnóstico en negrita, luego "Qué liberar esta semana" (viñetas con responsable y fecha), "Qué mover" (tareas a adelantar o atrasar, sobre todo si llueve) y una recomendación final. Usa solo los datos entregados. ${ESTILO}`, JSON.stringify(ctx), { emit })
      if (r) [txt, meta] = r
    } catch (e) { emit({ type: 'step', text: e.message }) }
    if (!txt) {
      emit({ type: 'step', text: 'Modo simulado: reglas fijas' }); await pausa(400)
      txt = `**PPC de las últimas 2 semanas: ${Math.round(tri.ppc.valor * 100)}%. Hay ${restr.length} tareas con restricciones en las próximas 3 semanas.**\n\n**Qué liberar esta semana**\n${restr.slice(0, 4).map((r) => `- ${r.tarea}: ${r.restricciones[0]}`).join('\n') || '- Nada bloqueado'}\n\n**Qué mover**\n- Si llueve el martes, adelanta prearmado y recepción bajo techo.\n\nRecomendación: cierra hoy las restricciones de material y permisos para no perder la semana.`
      meta = null
    }
    S.revision_plan = { texto: txt, meta }
    log('Agente de planificación', 'Revisó el trisemanal', meta)
    return S.revision_plan
  },
  'POST /api/whatif': async (b, _, __, emit = () => {}) => {
    emit({ type: 'step', text: 'Comparando el escenario con la proyección actual' })
    const fmt = (n) => `$${(n / 1e6).toFixed(1).replace('.', ',')} MM`
    const r = b.resultado, base = b.base
    let txt = null
    try {
      const out = await ask(`Eres el agente de control de gestión. Analizas un escenario "qué pasaría si" de una obra de montaje industrial frente a la proyección actual. Responde en Markdown breve: una frase en negrita con el efecto neto, luego 3 viñetas (plazo, plata, riesgo principal) y una recomendación concreta para la gerencia. No recalcules: usa las cifras entregadas (en pesos chilenos). ${ESTILO}`, JSON.stringify({ variables: b.variables, escenario: r, base, kpis: kpis(S.steps) }), { emit })
      if (out) txt = out[0]
    } catch (e) { emit({ type: 'step', text: e.message }) }
    if (!txt) {
      const d = r.total - base.total
      txt = `**${d > 0 ? 'Este escenario cuesta' : d < 0 ? 'Este escenario ahorra' : 'Este escenario no cambia el resultado:'} ${d ? fmt(Math.abs(d)) : ''} frente a hoy.**\n\n- Plazo: término ${r.termino.split('-').reverse().join('-')}, ${r.atraso} días sobre contrato (hoy ${base.atraso}).\n- Plata: multas ${fmt(r.multas)}, gastos generales ${fmt(r.gg)}, dotación extra ${fmt(r.extra)}, costo financiero ${fmt(r.financiero)}.\n- Riesgo: ${r.atraso > base.atraso ? 'el atraso crece y se acerca al tope de multas.' : 'cuidar que la productividad supuesta se cumpla.'}\n\nRecomendación: ${r.extra > 0 && r.total < base.total ? 'la dotación extra se paga sola con las multas evitadas; conviene aprobarla.' : 'atacar primero la productividad y el suministro de mecánica, que son las variables que más mueven la plata.'}\n\nModo simulado: análisis con reglas fijas.`
      for (let i = 30; i < txt.length; i += 30) { emit({ type: 'delta', text: txt.slice(0, i) }); await pausa(20) }
      emit({ type: 'delta', text: txt })
    }
    log('Agente de control de gestión', 'Analizó un escenario qué pasaría si')
    return { texto: txt }
  },
  'POST /api/settings': async (b) => {
    if (MODE.server) {
      const r = await ORIG(`${API}/api/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
      const j = await r.json(); if (!r.ok) throw new Error(j.detail || 'Error')
      Object.assign(SET, { model: j.model, effort: j.effort, has: j.has_key, key_source: j.key_source, sin_estado: !!j.sin_estado })
      if (SET.sin_estado) try { localStorage.setItem('rito-ia', JSON.stringify({ model: SET.model, effort: SET.effort })) } catch { /* modo privado */ }
      return { ok: true, ...j }
    }
    if (b.model) SET.model = b.model; if (b.effort) SET.effort = b.effort; return { ok: true, has_key: !!SET.has }
  },
  'POST /api/settings/test': async () => { const r = await ask('Responde solo: ok', 'ping'); if (!r) throw new Error('Esta vista no puede usar Claude.'); return { ok: true, meta: r[1] } },
  'POST /api/reset': () => { S = sembrar(); return { ok: true } },
  'POST /api/escenario': (b) => { cambiarEscenario(b.id); VIVO?.enviar({ tipo: 'escenario', id: ESCENARIO }); log('Demo', `Escenario: ${ESCENARIOS[ESCENARIO].nombre}`); return { ok: true } },

  'POST /api/evidencia': async (_, fd, __, emit) => {
    const crew = D.CUADRILLAS.find((c) => c.id === fd.get('cuadrilla')), turno = fd.get('turno') || 'D', texto = fd.get('texto') || ''
    const tur = crew?.turnos.find((t) => t.id === turno)
    if (!tur) throw new Error('Número no registrado en la nómina')
    const key = `${crew.id}-${turno}`, T = D.TURNOS[turno]
    emit({ type: 'step', text: `Identifiqué a ${tur.capataz}: ${crew.nombre}, ${T.nombre.toLowerCase()}` })
    const audio = notaDeVoz(fd)
    const adj = await prepararAdjuntos([...fd.getAll('fotos'), ...fd.getAll('adjuntos')], { audios: audio ? [audio] : [], sinMontos: true })
    if (adj.chips.length || audio) emit({ type: 'step', text: `Abrí ${resumenAdjuntos(adj)}` })
    const imgs = adj.imagenes.filter((i) => i.origen === 'foto')
    const dicho = [texto, audio?.texto].filter(Boolean).join(' ')
    const chat = S.chats[key]
    chat.push({ id: nid(), de: 'capataz', hora: now(), texto, imagenes: imgs.map((i) => i.url), adjuntos: adj.chips, audio })
    if (adj.avisos.length) chat.push({ id: nid(), de: 'agente', hora: now(), texto: adj.avisos.join('\n\n'), aviso: true })
    emit({ type: 'vivo', chat: key }) // la web ve el mensaje ya, sin esperar la respuesta de Rito
    const ctx = stepsDeCuadrilla(S.steps, crew.id)
    const alts = candidatasAlternativas(S.steps, crew.id, /lluv|llov|clima|viento/.test(norm(dicho)))
    emit({ type: 'step', text: `Cargué ${ctx.length} tareas abiertas de su cuadrilla y ${alts.length} alternativas listas` })
    let out, meta = null
    const pedido = fd.get('pedido') && S.pedidos.find((p) => p.step_id === fd.get('pedido'))
    if (pedido && adj.imagenes.length + adj.documentos.length) {
      // Respuesta a un pedido de oficina técnica: ya se sabe a qué tarea y documento corresponde; Rito revisa que sirva
      const st = step(pedido.step_id)
      emit({ type: 'step', text: `Reviso que sea el ${minus(pedido.documento)} de ${st.nombre} y que esté firmado` })
      let r
      try { [r, meta] = await revisarDocumento(`${pedido.documento} de la tarea «${st.nombre}»`, { imagenes: adj.imagenes.map((i) => i.blob), documentos: adj.documentos, texto: dicho }, emit) }
      catch (e) { chat.push({ id: nid(), de: 'agente', hora: now(), texto: 'No pude revisar el documento ahora. Inténtalo de nuevo en un momento.', error: true }); throw e }
      const base = { step_id: '', avance_reportado: 0, confianza: 0, candidatos: [], es_documento_exigido: false, infringe_restriccion_turno: false, causa: '', imputable_mandante: false, alternativas: [] }
      out = r.corresponde && r.firmado
        ? { ...base, resultado: 'marcada', step_id: st.id, avance_reportado: st.avance, confianza: 0.9, es_documento_exigido: true, razon: `Documento pedido por oficina técnica. ${r.observacion}`,
          respuesta: `Recibido y revisado: **${minus(pedido.documento)}** de ${st.nombre}. Se lo pasé a oficina técnica y el pedido queda cerrado. ¡Gracias!`,
          sugerencias: ['¿Qué hago ahora?', '¿Me falta algún otro documento?'] }
        : { ...base, resultado: 'insuficiente', razon: r.observacion,
          respuesta: `Revisé la foto y todavía no me sirve: ${r.observacion} ¿Me mandas otra${r.corresponde && !r.firmado ? ' con la firma' : ''}? Toca de nuevo el botón del pedido.`,
          sugerencias: ['No lo tengo, ¿quién lo firma?'] }
    } else if (SET.has) {
      const nVer = adj.imagenes.length + adj.documentos.length
      emit({ type: 'step', text: nVer ? `Rito está revisando ${nVer === 1 ? 'el adjunto' : `${nVer} adjuntos`} contra los criterios de aceptación` : 'Rito está leyendo el mensaje' })
      const hist = chat.slice(0, -1).slice(-6).filter((m) => m.texto).map((m) => `${m.de}: ${m.texto}`).join('\n')
      try {
        ;[out, meta] = await ask(SYS_EJ, `Cuadrilla: ${crew.nombre} (${crew.especialidad}). ${T.nombre} (${T.horario}), capataz ${tur.capataz}, ${tur.personas} personas. Hoy es ${D.HOY}.
Restricciones por turno: ${D.RESTRICCIONES_TURNO.join(' ')}
Clima en faena (pronóstico): hoy ${CLIMA.hoy}; mañana ${CLIMA.manana}.
Entrega del turno anterior: ${S.entregas[key] || '(no hay)'}
Tareas abiertas de la cuadrilla:
${JSON.stringify(fmtSteps(ctx))}
Alternativas posibles (listas para partir, ordenadas por prioridad):
${JSON.stringify(alts.map(({ valor_pendiente, hito_cobrable, ...a }, i) => ({ ...a, prioridad: i + 1 })))}

Conversación reciente de este turno:
${hist || '(sin mensajes)'}

Documentos que oficina técnica le pidió y aún no llegan: ${JSON.stringify(S.pedidos.filter((p) => p.estado === 'pedido' && p.cuadrilla === crew.id).map((p) => ({ step_id: p.step_id, documento: p.documento, tarea: step(p.step_id).nombre })))}

Mensaje nuevo del capataz: ${texto || (audio ? '(mandó una nota de voz)' : '(solo adjuntos, sin texto)')}
${describirAdjuntos(adj) || 'Sin adjuntos.'}`, { schema: SCHEMA_EV, images: adj.imagenes.map((i) => i.blob), documentos: adj.documentos, emit })
      } catch (e) { chat.push({ id: nid(), de: 'agente', hora: now(), texto: 'No pude procesar tu mensaje ahora. Inténtalo de nuevo en un momento.', error: true }); throw e }
      const ids = new Set(ctx.map((s) => s.id)), altIds = new Set(alts.map((a) => a.step_id))
      out.candidatos = (out.candidatos || []).filter((c) => ids.has(c))
      out.alternativas = (out.alternativas || []).filter((a) => altIds.has(a.step_id) || ids.has(a.step_id))
      if (out.step_id && !ids.has(out.step_id)) { out.step_id = ''; if (out.resultado === 'marcada') out.resultado = out.candidatos.length ? 'ambigua' : 'insuficiente' }
    } else {
      emit({ type: 'step', text: 'Modo simulado: aplicando reglas por palabras clave' }); await pausa(500)
      out = ejecucionSimulada(dicho, adj.imagenes.length + adj.documentos.length, ctx, turno, alts)
      const pend = S.pedidos.filter((p) => p.estado === 'pedido' && p.cuadrilla === crew.id)
      if (/falta.*document|document.*(pendiente|falta)/.test(norm(dicho)) && !adj.imagenes.length && !adj.documentos.length)
        out = { ...out, resultado: 'consulta', step_id: '', respuesta: pend.length ? `Te faltan ${pend.length === 1 ? 'este documento' : `estos ${pend.length} documentos`}:\n${pend.map((p) => `- ${minus(p.documento)} de **${step(p.step_id).nombre}**`).join('\n')}\nMándame una foto o el PDF y yo lo anoto.` : 'No te falta ningún documento. ¡Todo al día!', sugerencias: ['¿Qué hago ahora?'] }
    }
    emit({ type: 'step', text: 'Actualizando el avance de la obra' })
    // La foto es sugerida, no obligatoria: sin respaldo el avance se anota igual y lo valida oficina técnica
    const conRespaldo = adj.imagenes.length + adj.documentos.length > 0
    if (!conRespaldo) { out.confianza = Math.min(out.confianza || 0, CONFIANZA_SIN_FOTO); if (out.resultado === 'marcada') out.razon = `Reportado sin foto. ${out.razon || ''}`.trim() }
    const ev = { id: nid(), cuadrilla: crew.id, con_respaldo: conRespaldo, turno, chat: key, fecha: D.HOY, hora: now(), infringe_turno: !!out.infringe_restriccion_turno, texto: dicho, imagenes: imgs.map((i) => i.url),
      resultado: out.resultado, step_id: out.step_id, avance: out.avance_reportado, confianza: out.confianza, doc: !!out.es_documento_exigido, razon: out.razon, estado: 'info' }
    const msg = { id: nid(), de: 'agente', hora: now(), texto: out.respuesta, meta, resultado: out.resultado, ev: ev.id, sugerencias: (out.sugerencias || []).slice(0, 3) }
    if (out.resultado === 'marcada' && out.step_id) decidir(ev, msg)
    else if (out.resultado === 'ambigua' && out.candidatos.length) { ev.estado = 'esperando_capataz'; msg.botones = out.candidatos.map((id) => ({ step_id: id, texto: step(id).nombre })) }
    else if (out.resultado === 'sin_avance') {
      ev.estado = 'cnc'
      msg.cnc = { causa: out.causa || 'otra' }
      msg.alternativas = out.alternativas.map((a) => ({ step_id: a.step_id, nombre: alts.find((x) => x.step_id === a.step_id)?.nombre || step(a.step_id).nombre, motivo: a.motivo }))
      S.cnc.push({ id: ev.id, cuadrilla: crew.nombre, turno: T.nombre, capataz: tur.capataz, causa: out.causa || 'otra', texto, imputable_mandante: !!out.imputable_mandante, n_alternativas: msg.alternativas.length, alternativa: null })
    }
    else if (out.resultado === 'no_planificado') {
      ev.estado = 'propuesta'
      const t = norm(texto)
      const raf = /barand|grating/.test(t) ? 'E-02' : /lumin|ilumin/.test(t) ? 'EL-02' : /bandeja/.test(t) ? 'EL-01' : /cañer|caner|piping|linea/.test(t) ? 'P-01' : /bomba/.test(t) ? 'M-03' : /soporte|escalera|estructura|perfil/.test(t) ? 'E-01' : ''
      const iwpRef = stepsDeCuadrilla(S.steps, crew.id)[0]
      S.propuestas.unshift({ id: nid(), estado: 'pendiente', origen: `Capataz ${tur.capataz}`, fecha: D.HOY, nombre: texto.length > 70 ? texto.slice(0, texto.lastIndexOf(' ', 70)) + '…' : texto, texto, raf, cwp: iwpRef ? IWP[iwpRef.iwp].cwp : '', cantidad: 1, cuadrilla: crew.id, inicio: addD(D.HOY, 1), fin: addD(D.HOY, 10), motivo: 'Trabajo no planificado reportado desde terreno', steps: raf ? PART[raf].etapas.map(([e, pct]) => ({ etapa: e, pago: pct })) : [], valor: raf ? PART[raf].precio : 0 })
      msg.estado = 'Propuesta enviada a oficina técnica'
    }
    S.evidencias.push(ev); chat.push(msg)
    log('Agente 1, ejecución', `${crew.nombre} (${T.nombre.toLowerCase()}): ${out.resultado} ${out.step_id}`, meta)
    return { ok: true }
  },
  'POST /api/evidencia/elegir': (b) => {
    const ev = S.evidencias.find((e) => mismo(e.id, b.ev)); const st = step(b.step_id); const chat = S.chats[ev.chat]
    chat.forEach((m) => { if (m.ev === ev.id) delete m.botones })
    chat.push({ id: nid(), de: 'capataz', hora: now(), texto: st.nombre })
    ev.step_id = st.id; ev.confianza = ev.con_respaldo === false ? CONFIANZA_SIN_FOTO : Math.max(ev.confianza, 0.9); if (ev.avance <= st.avance) ev.avance = 1
    const msg = { id: nid(), de: 'agente', hora: now(), texto: `Listo, anotado.` }
    decidir(ev, msg)
    if (ev.estado === 'pendiente') msg.texto = ev.con_respaldo === false ? 'Anotado. Queda para que el supervisor lo valide; si puedes, mándame una foto y lo valida más rápido.' : 'Recibido. Queda pendiente de validación del supervisor; te aviso apenas lo confirme.'
    chat.push(msg); return { ok: true }
  },
  'POST /api/cnc/alternativa': (b) => {
    const ev = S.evidencias.find((e) => mismo(e.id, b.ev)); const st = step(b.step_id); const chat = S.chats[ev.chat]
    chat.forEach((m) => { if (m.ev === ev.id) delete m.alternativas })
    const esDoc = st.avance >= 1 && docRequerido(st.evidencia_exigida) && !st.docs.includes(st.evidencia_exigida)
    const nombre = esDoc ? `Completar ${minus(st.evidencia_exigida)}: ${st.nombre}` : st.nombre
    chat.push({ id: nid(), de: 'capataz', hora: now(), texto: `Vamos con: ${nombre}` })
    const c = S.cnc.find((x) => x.id === ev.id); if (c) c.alternativa = nombre
    if (esDoc) chat.push({ id: nid(), de: 'agente', hora: now(), pose: 'foto', texto: `Buena elección: la tarea ya está hecha y solo falta **${minus(st.evidencia_exigida)}** para cerrarla. Mándame una foto del documento firmado y yo lo dejo como respaldo.`, sugerencias: ['¿Quién tiene que firmarlo?', 'Avísale al supervisor'] })
    else chat.push({ id: nid(), de: 'agente', hora: now(), texto: `Perfecto. Dejé **${st.etapa.toLowerCase()}** como tu tarea de hoy y le avisé al supervisor del cambio. La evidencia que pide es: ${minus(st.evidencia_exigida)}.`, sugerencias: ['¿Qué materiales necesito?', 'Terminé'] })
    log('Agente 1, ejecución', `Reprogramó a ${st.id} por ${c?.causa}`); return { ok: true }
  },
  'POST /api/validacion/:id': (b, _, id) => {
    const ev = S.evidencias.find((e) => mismo(e.id, id)); const st = step(ev.step_id); const chat = S.chats[ev.chat]
    if (b.accion === 'confirmar') { ev.estado = 'validada'; aplicar(st, ev.avance, ev.doc); chat.push({ id: nid(), de: 'agente', hora: now(), pose: 'celebra', texto: `¡Meta cumplida! El supervisor validó **${st.nombre}** en ${Math.round(ev.avance * 100)}%. Buen trabajo de la cuadrilla.` }) }
    else { ev.estado = 'rechazada'; chat.push({ id: nid(), de: 'agente', hora: now(), texto: `El supervisor no validó **${st.nombre}**. Motivo: ${b.motivo || 'sin detalle'}. Si me mandas otra foto lo vuelvo a revisar.` }) }
    log('Supervisor', `${b.accion} ${st.id}`); return { ok: true }
  },
  'POST /api/turno/entrega': async (b, _, __, emit) => {
    const crew = D.CUADRILLAS.find((c) => c.id === b.cuadrilla)
    const sale = crew.turnos.find((t) => t.id === b.turno), entra = crew.turnos.find((t) => t.id !== b.turno)
    const ks = `${crew.id}-${sale.id}`, ke = `${crew.id}-${entra.id}`
    emit({ type: 'step', text: `Juntando lo reportado por ${sale.capataz}` })
    const abiertas = tareasHoy(S.steps, crew.id)
    const hechas = S.evidencias.filter((e) => e.chat === ks && e.step_id).map((e) => ({ tarea: step(e.step_id).nombre, avance: e.avance, estado: e.estado }))
    const cnc = S.cnc.filter((x) => x.capataz === sale.capataz)
    let txt, meta = null
    if (SET.has) {
      emit({ type: 'step', text: 'Rito está redactando la entrega' })
      ;[txt, meta] = await ask(`Eres el asistente de terreno. Al cambio de turno escribes la entrega para el capataz que entra: qué avanzó el turno que sale, qué quedó a medias o pendiente de evidencia o validación, causas de no avance, y qué le conviene hacer primero respetando las restricciones del turno. Máximo 5 líneas con viñetas cortas, saluda por su nombre. ${ESTILO}`,
        JSON.stringify({ cuadrilla: crew.nombre, sale: { ...sale, ...D.TURNOS[sale.id] }, entra: { ...entra, ...D.TURNOS[entra.id] }, reportes_del_turno: hechas, causas_no_avance: cnc, tareas_abiertas: abiertas, restricciones_turno: D.RESTRICCIONES_TURNO }), { emit })
    } else {
      await pausa(400)
      txt = `Hola ${entra.capataz.split(' ')[0]}, te entrego el turno de ${sale.capataz.split(' ')[0]}:\n- Reportado: ${hechas.map((h) => `${h.tarea} (${Math.round(h.avance * 100)}%, ${h.estado})`).join('; ') || 'sin reportes'}\n${cnc.length ? `- Sin avance por ${cnc.map((x) => x.causa).join(', ')}\n` : ''}- Te conviene partir con: **${abiertas[0]?.etapa.toLowerCase() || 'lo pendiente'}**, ${abiertas[0]?.iwp_nombre || ''}`
    }
    S.entregas[ke] = txt
    S.chats[ke].push({ id: nid(), de: 'agente', hora: entra.id === 'N' ? '20:00' : '08:00', texto: txt, meta, resultado: 'entrega', estado: 'Entrega de turno' })
    S.chats[ks].push({ id: nid(), de: 'agente', hora: now(), texto: `Le entregué tu turno a ${entra.capataz}. Buen descanso.` })
    log('Agente 1, ejecución', `Entrega de turno ${crew.nombre}: ${sale.capataz} → ${entra.capataz}`, meta); return { ok: true }
  },
  'POST /api/edp/generar': async (_, __, ___, emit) => {
    emit({ type: 'step', text: 'Calculé el EDP con la BMP: p × q, retención, anticipo y reajuste' })
    const edp = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento)
    emit({ type: 'step', text: `Revisé respaldos: faltan ${edp.faltantes.length} documentos de terreno y ${edp.cumplimiento_faltante.length} de cumplimiento` })
    emit({ type: 'step', text: `Busqué lecciones del mandante: ${lecciones().filter((l) => l.quien.includes('mandante')).length} encontradas` })
    const hitos = Object.values(IWP).filter((i) => PART[i.partida].pago === 'hito').map((i) => { const ss = S.steps.filter((s) => s.iwp === i.id); return { iwp: i.id, partida: i.partida, avance_steps: ss.map((s) => s.avance), fin_programado: ss.at(-1).fin } })
    const res = { numero: edp.numero, periodo: edp.periodo, totales: edp.totales, lineas: edp.lineas.filter((l) => l.monto > 0).map(({ codigo, descripcion, unidad, periodo, acumulado, monto, pago }) => ({ codigo, descripcion, unidad, periodo, acumulado, monto, pago })),
      respaldos_faltantes: edp.faltantes, cumplimiento_faltante: edp.cumplimiento_faltante, retencion_por_documento_faltante: D.RETENCION_POR_DOCUMENTO,
      validacion_por_codigo: (({ resumen, controles }) => ({ resumen, controles: controles.map(({ nombre, estado, detalle }) => ({ nombre, estado, detalle })) }))(validarEdp(edp)) }
    const schema = { type: 'object', properties: { resumen: { type: 'string' }, alertas: { type: 'array', items: { type: 'object', properties: { partida: { type: 'string' }, severidad: { type: 'string', enum: ['alta', 'media', 'baja'] }, mensaje: { type: 'string' }, accion: { type: 'string' }, leccion: { type: 'string' } }, required: ['partida', 'severidad', 'mensaje', 'accion', 'leccion'] } }, carta_conductora: { type: 'string' } }, required: ['resumen', 'alertas', 'carta_conductora'] }
    let out, meta = null
    if (SET.has) {
      emit({ type: 'step', text: 'Rito está revisando qué observaría el mandante' })
      ;[out, meta] = await ask(`Eres el agente financiero de una constructora de montaje industrial. El sistema ya calculó el estado de pago (EDP) con código; tú lo revisas antes de que el administrador de contrato lo firme.
- Detecta qué partidas probablemente observará el mandante, usando sus lecciones y los EDP anteriores. Cita la lección (id en leccion).
- Señala respaldos y documentos de cumplimiento faltantes y qué hacer antes del corte para no perder plata. En partida usa el código de partida o el IWP del respaldo.
- Propón ideas para cobrar más este mes (hitos cerca de cerrarse, partidas que conviene priorizar).
- resumen: 2 o 3 frases para el administrador de contrato, en tono cercano, con el monto clave en **negrita**. carta_conductora: texto breve de envío al mandante.
- No recalcules montos ni inventes cifras. ${ESTILO}`,
        `EDP calculado:\n${JSON.stringify(res)}\n\nPartidas pagadas por hito:\n${JSON.stringify(hitos)}\n\nLecciones aprendidas:\n${JSON.stringify(lecciones())}\n\nEDP anteriores:\n${JSON.stringify(D.EDP_ANTERIORES)}\n\nMandante: ${D.PROYECTO.mandante}. Hoy ${D.HOY}, corte ${edp.corte}.`, { schema, emit })
    } else {
      await pausa(500)
      out = {
        resumen: `El EDP está listo por **$${Math.round(edp.totales.neto / 1e6)} millones netos**. Antes de firmar, conviene cerrar ${edp.faltantes.length} respaldos que el mandante ya observó en EDP anteriores. (Modo simulado: reglas fijas.)`,
        alertas: [...edp.faltantes.map((f) => { const lec = /torque/i.test(f.documento) ? 'L1' : /END/.test(f.documento) ? 'L5' : ''; return { partida: f.step.split('-S')[0], severidad: lec ? 'alta' : 'media', mensaje: `Se cobra «${f.nombre}» sin ${minus(f.documento)}.`, accion: `Pedir ${minus(f.documento)} a la cuadrilla antes del corte.`, leccion: lec } }),
          ...edp.cumplimiento_faltante.map((d) => ({ partida: 'Cumplimiento', severidad: 'media', mensaje: `Falta ${d.documento}; el contrato permite retener $${D.RETENCION_POR_DOCUMENTO.toLocaleString('es-CL')}.`, accion: 'Cargar el documento antes del corte.', leccion: '' })),
          ...(S.lecciones || []).map((l) => ({ partida: l.partida, severidad: 'media', mensaje: `El mandante ya lo comentó en ${l.partida}: «${l.comentario}»`, accion: l.prevencion, leccion: l.id }))],
        carta_conductora: `Adjuntamos el EDP N° ${edp.numero} del período ${edp.periodo} con sus respaldos por partida.`,
      }
    }
    S.analisis_edp = { ...out, meta, hora: now() }
    log('Agente 2, financiero', `EDP 3 revisado: ${out.alertas.length} alertas`, meta); return S.analisis_edp
  },
  'GET /api/edp/validacion': () => validarEdp(calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento)),
  // Rito consigue los documentos que faltan: busca en lo cargado, pide el resto al capataz del turno con un borrador y hace seguimiento
  'POST /api/edp/conseguir-documentos': async (_, __, ___, emit = () => {}) => {
    const edp = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento)
    const faltan = edp.faltantes.filter((f) => !S.pedidos.some((p) => p.step_id === f.step && p.estado === 'pedido'))
    emit({ type: 'step', text: faltan.length ? `Faltan ${faltan.length} ${faltan.length === 1 ? 'documento' : 'documentos'} de terreno para emitir el EDP` : 'No faltan documentos de terreno' })
    const encontrados = [], porPedir = []
    for (const f of faltan) {
      emit({ type: 'step', text: `Busco el ${minus(f.documento)} de ${f.nombre} en las fotos y adjuntos que ya llegaron` })
      const ev = candidatoCargado(f)
      if (!ev) { porPedir.push(f); continue }
      emit({ type: 'step', text: `${capatazDe(ev.chat)} mandó algo parecido el ${fechaCorta(ev.fecha)}: "${ev.texto}". Reviso si sirve` })
      let r = null
      try { [r] = await revisarDocumento(`${f.documento} de la tarea «${f.nombre}»`, { imagenes: SET.has ? await Promise.all(ev.imagenes.map(blobDe)) : [], texto: ev.texto }, emit) } catch { r = null }
      if (r?.corresponde && r.firmado) {
        const st = step(f.step)
        aplicar(st, st.avance, true); ev.doc_usado = st.id
        S.pedidos = S.pedidos.filter((p) => p.step_id !== st.id)
        S.pedidos.push({ id: nid(), step_id: st.id, documento: f.documento, cuadrilla: st.cuadrilla, chat: ev.chat, capataz: capatazDe(ev.chat), estado: 'encontrado', hora: now(), recibido: now(),
          fuente: `foto del chat de ${capatazDe(ev.chat)} del ${fechaCorta(ev.fecha)}`, observacion: r.observacion })
        S.chats[ev.chat]?.push({ id: nid(), de: 'agente', hora: now(), texto: `${capatazDe(ev.chat).split(' ')[0]}, la foto que me mandaste el ${fechaCorta(ev.fecha)} era el **${minus(f.documento)}** de **${f.nombre}**. Ya lo dejé anotado, gracias.` })
        encontrados.push(f)
        emit({ type: 'step', text: `Sirve: lo vinculé a ${f.nombre}` })
      } else {
        emit({ type: 'step', text: `No sirve${r?.observacion ? `: ${r.observacion}` : ''}` })
        porPedir.push(f)
      }
    }
    let a = []
    if (porPedir.length) {
      emit({ type: 'step', text: `Armé un borrador prellenado de ${porPedir.length === 1 ? 'el documento' : `los ${porPedir.length} documentos`} con los datos de cada tarea, para que solo lo firmen` })
      a = pedirDocumentos(porPedir)
      for (const x of a) emit({ type: 'step', text: `Se ${x.n === 1 ? 'lo' : 'los'} pedí a ${x.capataz} (${D.TURNOS[x.chat.split('-')[1]].nombre.toLowerCase()}) por su chat, con notificación al teléfono` })
      emit({ type: 'step', text: 'Si no llega, le recuerdo y después se lo pido al otro turno y te aviso aquí' })
    }
    const texto = [encontrados.length && `Encontré ${encontrados.length} en lo ya cargado`, a.length && `pedí ${porPedir.length} a ${a.map((x) => x.capataz).join(' y ')}`].filter(Boolean).join(' y ') || 'No faltaban documentos'
    log('Rito, documentos', texto)
    return { ok: true, encontrados: encontrados.length, pedidos: porPedir.length, a, texto }
  },
  'POST /api/edp/seguimiento': (b) => ({ ok: true, hechos: seguimiento(!!b.forzar) }),
  'POST /api/edp/pedir-todos': () => {
    const edp = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento)
    const a = pedirDocumentos(edp.faltantes), n = a.reduce((x, y) => x + y.n, 0)
    log('Agente 2, financiero', `Pidió ${n} documentos a ${a.map((x) => x.capataz).join(', ') || 'nadie'}`); return { ok: true, pedidos: n, a }
  },
  // Oficina técnica carga un documento (de una tarea o del mandante); Rito revisa que sea el que corresponde
  'POST /api/edp/documento': async (_, fd, __, emit = () => {}) => {
    const stepId = fd.get('step_id'), cumpId = fd.get('cumplimiento_id')
    const st = stepId ? step(stepId) : null, cd = cumpId ? S.cumplimiento.find((d) => d.id === cumpId) : null
    if (!st && !cd) throw new Error('Falta indicar a qué corresponde el documento')
    const esperado = st ? `${st.evidencia_exigida} de la tarea «${st.nombre}»` : cd.documento
    const adj = await prepararAdjuntos(fd.getAll('archivo'))
    if (!adj.imagenes.length && !adj.documentos.length && !adj.textos.length) throw new Error(adj.avisos[0] || 'Adjunta una foto o un PDF del documento')
    emit({ type: 'step', text: `Recibí ${resumenAdjuntos(adj)}` })
    let out, meta = null
    if (SET.has) {
      emit({ type: 'step', text: 'Rito está revisando que el documento sea el que corresponde' })
      const schema = { type: 'object', properties: { corresponde: { type: 'boolean' }, firmado: { type: 'boolean' }, observacion: { type: 'string' } }, required: ['corresponde', 'firmado', 'observacion'] }
      ;[out, meta] = await ask(`Eres el asistente de oficina técnica de una obra de montaje industrial. Revisas un documento que respalda el estado de pago. Di si corresponde al documento esperado (tipo de documento, tarea o período), si se ve firmado, y en observacion explica en una o dos frases qué viste y qué falta si no sirve. Los datos son sintéticos de una demo. ${ESTILO}`,
        `Documento esperado: ${esperado}.\n${describirAdjuntos(adj)}`, { schema, images: adj.imagenes.map((i) => i.blob), documentos: adj.documentos, emit })
    } else {
      await pausa(400)
      out = { corresponde: true, firmado: true, observacion: 'Modo simulado: lo acepté sin revisar el contenido. Con Claude activo reviso que sea el documento correcto y que esté firmado.' }
    }
    const ok = out.corresponde && out.firmado
    if (ok && st) { aplicar(st, st.avance, true); if (!S.pedidos.some((p) => p.step_id === st.id)) S.pedidos.push({ id: nid(), step_id: st.id, documento: st.evidencia_exigida, cuadrilla: st.cuadrilla, estado: 'recibido', hora: now(), recibido: now() }) }
    if (ok && cd) cd.estado = 'ok'
    S.documentos.unshift({ id: nid(), para: esperado, archivo: fd.getAll('archivo').map((f) => f.name).join(', '), aceptado: ok, observacion: out.observacion, hora: now(), meta,
      miniatura: adj.imagenes[0]?.url || '' })
    log('Oficina técnica', `${ok ? 'Aceptó' : 'Observó'} ${esperado}`, meta)
    return { ok, observacion: out.observacion }
  },
  'POST /api/edp/pedir-respaldo': (b) => {
    const st = step(b.step_id)
    const a = pedirDocumentos([{ step: st.id, nombre: st.nombre, documento: st.evidencia_exigida, cuadrilla: st.cuadrilla }])
    if (S.analisis_edp) S.analisis_edp.alertas = S.analisis_edp.alertas.filter((x) => !(b.step_id.startsWith(x.partida) || x.mensaje.includes(st.nombre)))
    log('Agente 2, financiero', `Pidió ${st.evidencia_exigida} a ${a[0]?.capataz || st.cuadrilla}`); return { ok: true, a }
  },
  'POST /api/edp/linea/:codigo': (b, _, codigo) => {
    const antes = S.revision[codigo]
    S.revision[codigo] = { estado: b.accion, comentario: b.comentario || '', hora: now(), ...(antes?.respuesta_ot ? { anterior: { respuesta_ot: antes.respuesta_ot } } : {}) }
    const leccion = b.accion !== 'aprobada' && b.comentario ? aprender(codigo, b.accion, b.comentario) : null
    log('Mandante', `${codigo}: ${b.accion}`); return { ok: true, leccion }
  },
  // Oficina técnica gestiona lo que devolvió u observó el mandante: se lo pide al capataz, lo resuelve y lo reenvía, o
  // da por vista la observación
  'POST /api/edp/gestion/:codigo': (b, _, codigo) => {
    const r = S.revision[codigo]
    if (!r || r.estado === 'pendiente' || r.estado === 'aprobada') throw new Error('Esa partida no tiene nada que gestionar')
    const l = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento).lineas.find((x) => x.codigo === codigo)
    if (b.como === 'capataz') {
      const o = tareaParaPedir(l)
      if (!o) throw new Error('La partida no tiene tareas de terreno a quién pedirle')
      const x = routes['POST /api/edp/pedir-respaldo']({ step_id: o.step })
      r.gestion = { como: 'capataz', capataz: x.a[0]?.capataz || '', step: o.step, hora: now() }
      log('Oficina técnica', `${codigo}: pidió respaldo al capataz por lo que dijo el mandante`)
      return { ok: true, a: x.a }
    }
    if (b.como === 'reenviar') {
      S.revision[codigo] = { estado: 'pendiente', comentario: '', hora: now(), respuesta_ot: b.respuesta || 'Se agregó el respaldo pedido.', anterior: { estado: r.estado, comentario: r.comentario } }
      log('Oficina técnica', `${codigo}: respondió y reenvió la partida al mandante`)
      return { ok: true }
    }
    r.gestion = { como: 'visto', hora: now() }
    return { ok: true }
  },
  'POST /api/manana': async (_, __, ___, emit) => {
    emit({ type: 'step', text: 'Calculé avance real contra programado y el costo del atraso' })
    const ctx = contextoGestion()
    emit({ type: 'step', text: 'Revisé el pronóstico: lluvia mañana' })
    const schema = { type: 'object', properties: { gerencia: { type: 'string' }, jefe_terreno: { type: 'string' }, capataces: { type: 'array', items: { type: 'object', properties: { cuadrilla: { type: 'string' }, mensaje: { type: 'string' } }, required: ['cuadrilla', 'mensaje'] } } }, required: ['gerencia', 'jefe_terreno', 'capataces'] }
    let out, meta = null
    if (SET.has) {
      emit({ type: 'step', text: 'Rito está escribiendo un mensaje para cada nivel' })
      ;[out, meta] = await ask(`Eres el agente de notificaciones de una obra. Cada mañana a las 7:30 mandas a cada nivel su resumen: gerencia (proyecto completo, impacto en pesos si el atraso se mantiene y una recomendación), jefe de terreno (avance por área y qué hacer hoy), y a cada capataz de cada turno (cuadrilla = id del turno, como "C1-D" o "C1-N") sus tareas y lo pendiente, respetando las restricciones por turno. A los capataces nunca les menciones montos, pesos ni el estado de pago: solo avance, tareas, evidencia y metas. Usa solo las cifras entregadas. Con lluvia en el pronóstico, propone adelantar tareas bajo techo. Cada mensaje se lee de un vistazo en el teléfono (máximo 4 líneas), puede usar **negritas**. ${ESTILO}`, JSON.stringify(ctx), { schema, emit })
    } else {
      await pausa(500)
      const k = ctx.kpis
      out = { gerencia: `Avance real **${(k.avance_real * 100).toFixed(1)}%** vs programado ${(k.avance_programado * 100).toFixed(1)}%. Si el ritmo se mantiene, terminamos el ${k.termino_proyectado}, **${k.dias_atraso} días tarde**. Recomiendo reforzar mecánica esta semana.`,
        jefe_terreno: 'Mecánica es lo más atrasado (CWP-120). Mañana llueve: adelanta prearmado y torque bajo techo.',
        capataces: ctx.turnos.map((t) => ({ cuadrilla: t.id, mensaje: 'Tareas: ' + (ctx.tareas_por_cuadrilla[t.id.slice(0, 2)].slice(0, 3).map((x) => x.etapa.toLowerCase()).join('; ') || 'sin tareas') })) }
    }
    S.resumen_manana = { ...out, meta, hora: '07:30' }
    for (const c of out.capataces) if (S.chats[c.cuadrilla]) S.chats[c.cuadrilla].push({ id: nid(), de: 'agente', hora: c.cuadrilla.endsWith('-N') ? '19:30' : '07:30', texto: c.mensaje })
    log('Agente 4, notificaciones', 'Resumen de las 7:30 enviado', meta); return S.resumen_manana
  },
  'POST /api/gerencia': async (b, _, __, emit) => {
    const rol = b.rol === 'ot' ? 'oficina técnica' : 'gerencia'
    const audio = b.audio?.segundos || b.audio?.texto ? b.audio : null
    const adj = await prepararAdjuntos(b.adjuntos || [], { audios: audio ? [audio] : [] })
    const pregunta = b.pregunta || audio?.texto || 'Revisa los adjuntos y dime qué ves.'
    if (adj.chips.length || adj.imagenes.length || audio) emit({ type: 'step', text: `Abrí ${resumenAdjuntos(adj)}` })
    emit({ type: 'step', text: 'Consultando avance, EDP, war room, programa y lecciones' })
    const edp = calcularEdp(S.steps, S.revision, S.evidencias, S.cumplimiento)
    const plan = planState(), wr = warroomState(edp, plan)
    const extra = { war_room: wr.tiles.map(({ grupo, nombre, valor, detalle, estado }) => ({ grupo, nombre, valor, detalle, estado })), series_semanales: wr.series,
      ficha: { ...FICHA, presupuesto: PRESUPUESTO, dotacion_total: dotacion(D.CUADRILLAS).total },
      programa: { pbc: plan.pbc, ppc: plan.trisemanal.ppc, restricciones: plan.trisemanal.semanas.flatMap((w, k) => w.items.filter((i) => i.restricciones.length).map((i) => ({ semana: k + 1, tarea: i.nombre, restricciones: i.restricciones }))).slice(0, 15), propuestas: S.propuestas.map(({ nombre, estado, raf }) => ({ nombre, estado, raf })) },
      bandeja_oficina_tecnica: { por_validar: S.evidencias.filter((e) => e.estado === 'pendiente').length, alertas_edp: S.analisis_edp?.alertas || [], documentos: S.cumplimiento } }
    let txt, meta = null, sugerencias = []
    if (SET.has) {
      const ctx = { ...contextoGestion(), lecciones: lecciones(), ...extra, edp_actual: { totales: edp.totales, lineas: edp.lineas.map(({ codigo, descripcion, monto, periodo, unidad }) => ({ codigo, descripcion, monto, periodo, unidad })) }, edp_anteriores: D.EDP_ANTERIORES, proyecto: D.PROYECTO,
        nota_factoring: 'Ahorro estimado por sacar el EDP el día de corte en vez de 15 días después = neto × tasa mensual × 15/30.' }
      const history = S.chat_gerencia.slice(-8).map((m) => ({ role: m.role, content: m.texto || m.audio?.texto || '(mensaje con adjuntos)' }))
      emit({ type: 'step', text: 'Rito está pensando la respuesta' })
      let shown = ''
      ;[txt, meta] = await ask(`Eres Rito, el agente de control de gestión de la oficina de proyecto, y conversas con ${rol === 'gerencia' ? 'la gerencia: prioriza plazo, costo, caja y riesgos' : 'oficina técnica: prioriza lo que hay que validar, documentos, restricciones del programa y el EDP'}. Responde usando solo los datos entregados y di de dónde sale cada cifra. Formato: Markdown breve (una frase de conclusión en negrita, luego viñetas o una tabla pequeña si ayuda). Sé proactivo: termina con una recomendación concreta. Al final agrega una línea que empiece con "SIGUIENTES:" y 3 preguntas de seguimiento separadas por " | ". ${ESTILO}\n\nDatos del proyecto:\n${JSON.stringify(ctx)}`,
        [pregunta, describirAdjuntos(adj)].filter(Boolean).join('\n\n'), { history, images: adj.imagenes.map((i) => i.blob), documentos: adj.documentos, emit: (ev) => { shown = ev.text.split('SIGUIENTES:')[0]; emit({ type: 'delta', text: shown }) } })
      const [cuerpo, sig] = txt.split('SIGUIENTES:')
      txt = cuerpo.trim(); sugerencias = (sig || '').split('|').map((x) => x.trim()).filter(Boolean).slice(0, 3)
    } else {
      const k = kpis(S.steps), q = norm(pregunta), T = (n) => wr.tiles.find((t) => t.nombre === n)
      const li = (n) => { const t = T(n); return `- ${t.nombre}: **${t.valor}** (${t.detalle})` }
      let cuerpo
      if (/segur|accident|frecuen|graved/.test(q)) cuerpo = `**La seguridad está bajo control, pero hay que cuidar el turno noche.**\n\n${['Días sin accidentes CTP', 'Índice de frecuencia', 'Índice de gravedad'].map(li).join('\n')}\n\nRecomendación: reforzar charla de izaje antes del cambio de turno.`
      else if (/cost|cpi|eac|presup|margen|rendim/.test(q)) cuerpo = `**Gastamos más de lo que ganamos: CPI ${T('CPI').valor}.**\n\n${['CPI', 'EAC', 'Factor de rendimiento'].map(li).join('\n')}\n\nRecomendación: revisar el rendimiento de mecánica, que tiene el mayor desfase.`
      else if (/dotac|trabajador|gente|personal/.test(q)) cuerpo = `**Faltan personas respecto del plan.**\n\n${li('Dotación hoy')}\n\nRecomendación: completar la cuadrilla de mecánica del turno noche.`
      else if (/restric|trisemanal|ppc|program|p6/.test(q)) cuerpo = `**El programa tiene restricciones que liberar esta semana.**\n\n${['PPC semanal', 'Restricciones en 3 semanas', 'RFI abiertos'].map(li).join('\n')}\n\nRecomendación: revisar el trisemanal en Planificación y cerrar las de material y permisos.`
      else if (/document|protocol|valid|bandeja|retenc/.test(q)) cuerpo = `**Lo que retiene plata hoy son documentos.**\n\n${['Protocolos pendientes', 'Documentos del EDP', 'No conformidades abiertas'].map(li).join('\n')}\n\nRecomendación: pedir hoy los protocolos a las cuadrillas desde la bandeja.`
      else cuerpo = `**Vamos ${k.dias_desfase_hoy} días detrás y el EDP N° 3 sale el día de corte.**\n\n${['Avance físico', 'SPI', 'CPI', 'EDP del mes'].map(li).join('\n')}\n- Ahorro en factoring si sale el día de corte: **$${Math.round(edp.totales.neto * D.PROYECTO.factoring_mensual * 0.5).toLocaleString('es-CL')}**`
      const recibi = adj.chips.length || adj.imagenes.length || audio ? ` Recibí ${resumenAdjuntos(adj)}, pero en modo simulado no los analizo.` : ''
      const full = `${cuerpo}\n\nModo simulado: respuesta con reglas fijas.${recibi} Con Claude activo, la respuesta usa todos los datos del proyecto.`
      for (let i = 20; i < full.length; i += 20) { emit({ type: 'delta', text: full.slice(0, i) }); await pausa(25) }
      txt = full; sugerencias = rol === 'gerencia' ? ['¿Cómo vamos en costo?', '¿Cómo está la seguridad?', '¿Qué restricciones tiene el programa?'] : ['¿Qué documentos retienen el EDP?', '¿Qué restricciones tiene el programa?', '¿Cuánta gente tenemos hoy?']
    }
    if (adj.avisos.length) txt = `_${adj.avisos.join(' ')}_\n\n${txt}`
    const fotos = adj.imagenes.filter((i) => i.origen === 'foto').map((i) => i.url)
    S.chat_gerencia.push({ role: 'user', texto: b.pregunta || '', rol: b.rol, adjuntos: adj.chips, imagenes: fotos, audio }, { role: 'assistant', texto: txt, meta, sugerencias, rol: b.rol }); return { ok: true }
  },
}

// ---------------------------------------------------------------- en vivo entre dispositivos
const SALA = new URLSearchParams(window.location?.search || '').get('sala') || 'obra-demo'
const NO_DIFUNDIR = /^\/api\/(settings|state|escenario)/
const MAX_REALTIME = 2000000 // las reglas de Firebase aceptan mensajes de hasta 3 MB; más pesado va sin fotos
let VIVO = null, respondiendo = null, alDia = false
const capatazDe = (chat) => { const [c, t] = String(chat).split('-'); return D.CUADRILLAS.find((x) => x.id === c)?.turnos.find((x) => x.id === t)?.capataz || 'Un capataz' }
// Texto del aviso en vivo. chats: a qué teléfonos les toca verlo (sin chats lo ven todos);
// texto_capataz: lo mismo dicho al capataz en su propio teléfono. Nunca lleva montos.
// push: qué notificación les llega a los teléfonos con la app cerrada (los textos están en api/push.js).
// base: el estado antes del cambio
function describirCambio(ops, base = S) {
  const enChats = ops.filter((o) => o.k === 'chats').map((o) => {
    const viejos = new Set((base.chats[o.sub] || []).map((m) => String(m.id)))
    return { chat: o.sub, nuevos: o.up.filter((x) => !viejos.has(String(x.id))) }
  })
  for (const { chat, nuevos } of enChats) {
    const m = nuevos.find((x) => x.de === 'capataz')
    if (m) return { texto: `${capatazDe(chat)} reportó: ${m.texto || m.audio?.texto || 'mandó adjuntos'}`, chats: [chat] }
  }
  const pedidos = enChats.filter((c) => c.nuevos.some((x) => x.tipo === 'pedido')).map((c) => c.chat)
  if (pedidos.length) {
    const a = pedidos.length === 1 ? capatazDe(pedidos[0]) : `${pedidos.length} capataces`
    // Detalle por chat para la notificación del teléfono (solo nombres de documentos y tareas, sin montos)
    const detalle = enChats.filter((c) => pedidos.includes(c.chat)).map((c) => ({ chat: c.chat, capataz: capatazDe(c.chat),
      documentos: c.nuevos.filter((x) => x.tipo === 'pedido').flatMap((x) => (x.pedidos || []).map((d) => d.documento)) }))
    return { texto: `Oficina técnica pidió documentos a ${a}`, texto_capataz: 'Oficina técnica te pidió documentos', chats: pedidos, pedido: detalle, push: 'pedido' }
  }
  // Oficina técnica validó o rechazó un avance que estaba por revisar: se le avisa al capataz en su teléfono
  const evs = ops.find((o) => o.k === 'evidencias')?.up || []
  const revisada = evs.find((x) => ['validada', 'rechazada'].includes(x.estado) && base.evidencias.find((y) => y.id === x.id)?.estado === 'pendiente')
  if (revisada) {
    const ok = revisada.estado === 'validada'
    return { texto: ok ? 'Oficina técnica validó un avance' : 'Oficina técnica rechazó un avance',
      texto_capataz: ok ? 'El supervisor validó tu avance' : 'El supervisor no validó tu avance: el motivo está en el chat', chats: revisada.chat ? [revisada.chat] : undefined, push: revisada.estado }
  }
  const st = ops.find((o) => o.k === 'steps')?.up.find((x) => { const a = base.steps.find((y) => y.id === x.id); return a && a.avance !== x.avance })
  if (st) return { texto: `Avance al ${Math.round(st.avance * 100)}%: ${st.nombre}` }
  // Rito le contestó al capataz (su mensaje ya había llegado antes, al tiro)
  const respondio = enChats.find((c) => c.nuevos.some((x) => x.de === 'agente') && base.chats[c.chat]?.at(-1)?.de === 'capataz')
  const ev = evs[0]
  if (respondio) return { texto: ev?.estado === 'pendiente' ? `Rito anotó el reporte de ${capatazDe(respondio.chat)}: queda por validar` : `Rito le respondió a ${capatazDe(respondio.chat)}`, chats: [respondio.chat] }
  if (ev) return { texto: 'Llegó una evidencia nueva', chats: ev.chat ? [ev.chat] : undefined }
  const escritos = enChats.filter((c) => c.nuevos.length).map((c) => c.chat)
  if (escritos.length) return { texto: `Rito le escribió a ${escritos.length === 1 ? capatazDe(escritos[0]) : `${escritos.length} capataces`}`, texto_capataz: 'Rito te escribió', chats: escritos, push: 'mensaje' }
  return { texto: 'Se actualizó la obra' }
}
function avisar(aviso) {
  const a = typeof aviso === 'string' ? { texto: aviso } : aviso
  window.dispatchEvent(new CustomEvent('edp-vivo', { detail: { ...a, hora: now() } }))
  window.dispatchEvent(new Event('edp-refresh'))
}
function paquete(ops) {
  const p = empacar(ops)
  return pesoDe(p) > MAX_REALTIME ? { ...p, imgs: p.imgs.map(() => '') } : p // muy pesado: va sin fotos
}
// Los IWP creados en este dispositivo (P6 importado o tarea nueva aprobada) viven en IWP, fuera de S:
// se copian a S para que viajen con el parche, y al recibir se restauran
const copiarIwp = () => { S.iwp_nuevos = clone(iwpExtra()) }
function restaurarIwp() {
  for (const k of Object.keys(IWP)) if (IWP[k].nuevo && !S.iwp_nuevos?.[k]) delete IWP[k]
  Object.assign(IWP, clone(S.iwp_nuevos || {}))
}
function difundir(antes, ruta) {
  if (!VIVO || NO_DIFUNDIR.test(ruta)) return
  if (ruta === '/api/reset') return VIVO.enviar({ tipo: 'reset', escenario: ESCENARIO })
  copiarIwp()
  const ops = parche(antes, S)
  if (!ops.length) return
  VIVO.enviar({ tipo: 'parche', p: paquete(ops) })
  if (ES_CAPATAZ) return
  const de = (k) => (antes[k] === undefined ? undefined : JSON.parse(antes[k]))
  const a = describirCambio(ops, { chats: de('chats') || {}, evidencias: de('evidencias') || [], steps: de('steps') || [] })
  if (a.push) window.__ritoPush?.({ aviso: a.push, chat: a.chats?.[0] })
}
// El teléfono del capataz no se avisa a sí mismo: el push sale de lo que hace oficina técnica
const ES_CAPATAZ = Boolean(window.Capacitor?.isNativePlatform?.()) || new URLSearchParams(window.location?.search || '').has('capataz')
// Lo que hace una ruta mientras corre. Sin esto, los otros dispositivos se enteraban recién cuando Claude terminaba
// de responder: ahora el mensaje del capataz sale al tiro ({type:'vivo', chat}) y, mientras Rito piensa, viajan
// sus pasos y el texto de su respuesta a medida que se escribe; el cambio completo sale al final, como antes.
const CADA_ESCRIBIENDO_MS = 400
function enVivo(cambia, ruta) {
  let antes = cambia && VIVO ? instantanea(S) : null, chat = null, ultimo = 0, paso = '', parcial = ''
  const escribiendo = (forzar) => {
    if (!VIVO || !chat || (!forzar && Date.now() - ultimo < CADA_ESCRIBIENDO_MS)) return
    ultimo = Date.now()
    VIVO.enviar({ tipo: 'escribiendo', chat, paso, parcial })
  }
  return {
    evento: (onEvent) => (ev) => {
      if (ev?.type === 'vivo') {
        if (antes) { difundir(antes, ruta); antes = instantanea(S) }
        window.dispatchEvent(new Event('edp-refresh')) // este mismo teléfono también ve su mensaje al tiro
        if (ev.chat) { chat = ev.chat; paso = ev.texto || 'Rito está leyendo el mensaje'; escribiendo(true) }
        return
      }
      if (ev?.type === 'step') { paso = ev.text; escribiendo(true) }
      if (ev?.type === 'delta') { const r = respuestaParcial(ev.text); if (r) { parcial = r; escribiendo() } }
      onEvent?.(ev)
    },
    cerrar: () => {
      if (antes) difundir(antes, ruta)
      if (VIVO && chat) VIVO.enviar({ tipo: 'escribiendo', chat, fin: true })
    },
  }
}
function recibir(m) {
  if (m.tipo === 'reset') { if (ESCENARIOS[m.escenario]) cambiarEscenario(m.escenario); else S = sembrar(); avisar('Se reinició la demo en otro dispositivo') }
  else if (m.tipo === 'escenario') { if (ESCENARIOS[m.id] && m.id !== ESCENARIO) { cambiarEscenario(m.id); avisar(`La demo cambió a «${ESCENARIOS[m.id].nombre}»`) } }
  else if (m.tipo === 'escribiendo') window.dispatchEvent(new CustomEvent('edp-escribiendo', { detail: { chat: m.chat, paso: m.paso, parcial: m.parcial, fin: !!m.fin } }))
  else if (m.tipo === 'parche') { const ops = desempacar(m.p); const txt = describirCambio(ops); aplicarParche(S, ops); restaurarIwp(); avisar(txt) }
  else if (m.tipo === 'hola') {
    // Llegó otro dispositivo: le mando lo que cambió desde la semilla (si otro ya respondió, no repito)
    clearTimeout(respondiendo)
    respondiendo = setTimeout(() => { copiarIwp(); const ops = parche(SEMILLA, S); VIVO.enviar({ tipo: 'estado', para: m.de, escenario: ESCENARIO, p: paquete(ops) }) }, 150 + Math.random() * 600)
  } else if (m.tipo === 'estado') {
    if (m.para !== VIVO.estado.yo) return clearTimeout(respondiendo)
    if (alDia) return
    alDia = true
    if (ESCENARIOS[m.escenario] && m.escenario !== ESCENARIO) cambiarEscenario(m.escenario)
    aplicarParche(S, desempacar(m.p))
    restaurarIwp()
    avisar('Al día con lo que pasó en los otros dispositivos')
  }
}

function match(method, path) {
  for (const [k, fn] of Object.entries(routes)) {
    const [m, p] = k.split(' ')
    if (m !== method) continue
    if (p === path) return [fn]
    if (p.includes('/:')) { const base = p.slice(0, p.indexOf('/:') + 1); if (path.startsWith(base) && !path.slice(base.length).includes('/')) return [fn, decodeURIComponent(path.slice(base.length))] }
  }
  return []
}

// Intercepta fetch('/api/...') y ofrece window.__edpStream para las llamadas con progreso
let VIVO_CFG = null
export async function install({ server = false } = {}) {
  const orig = (ORIG = window.fetch.bind(window))
  MODE.server = server
  if (server) {
    try { const j = await (await orig(`${API}/api/settings`)).json(); Object.assign(SET, { model: j.model, effort: j.effort, has: j.has_key, key_source: j.key_source, sin_estado: !!j.sin_estado, voz: !!j.voz }); VIVO_CFG = j.vivo || null } catch { /* sin backend */ }
    // Versión publicada: el servidor no guarda estado, así que modelo y esfuerzo quedan en este navegador
    if (SET.sin_estado) try { Object.assign(SET, JSON.parse(localStorage.getItem('rito-ia') || '{}')) } catch { /* sin preferencias */ }
  } else refreshSample()
  // En vivo: entre pestañas siempre; entre dispositivos si la versión publicada entrega Firebase
  if (typeof document !== 'undefined') {
    VIVO = crearCanales({ sala: SALA, alRecibir: recibir, alCambiarEstado: () => window.dispatchEvent(new Event('edp-refresh')) })
    if (VIVO_CFG?.databaseURL) VIVO.firebase({ ...VIVO_CFG, sala: SALA }).catch(() => { /* sin Firebase: sigue local */ })
    VIVO.enviar({ tipo: 'hola' })
  }
  window.fetch = async (input, opts = {}) => {
    const url = typeof input === 'string' ? input : input.url
    if (!url.startsWith('/api/')) return orig(input, opts)
    const metodo = (opts.method || 'GET').toUpperCase(), ruta = url.split('?')[0]
    const [handler, param] = match(metodo, ruta)
    const reply = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } })
    if (!handler) return reply(404, { detail: 'No existe' })
    const vivo = enVivo(metodo !== 'GET', ruta)
    try {
      const isForm = opts.body instanceof FormData
      return reply(200, await handler(!isForm && opts.body ? JSON.parse(opts.body) : {}, isForm ? opts.body : null, param, vivo.evento()))
    } catch (e) { return reply(400, { detail: e.message }) } finally { vivo.cerrar() }
  }
  // Voz de Rito: el servidor convierte el texto en audio (Google Cloud TTS). Sin servidor o sin clave, null
  window.__ritoVoz = async (texto) => {
    if (!MODE.server || !SET.voz) return null
    const r = await orig(`${API}/api/voz`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }) })
    return r.ok ? r.blob() : null
  }
  // Notificaciones push: registrar este teléfono ({ token }) o avisar a los de la sala ({ aviso, chat })
  window.__ritoPush = async (datos) => {
    if (!MODE.server) return false
    const opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...datos, sala: SALA }) }
    return orig(`${API}/api/push`, opts).then((r) => r.ok, () => false)
  }
  window.__edpStream = async (path, body, onEvent) => {
    const [handler, param] = match('POST', path)
    if (!handler) throw new Error('No existe')
    const isForm = body instanceof FormData
    const vivo = enVivo(true, path)
    try {
      const data = await handler(isForm ? {} : body || {}, isForm ? body : null, param, vivo.evento(onEvent))
      onEvent?.({ type: 'done', data })
      return data
    } finally { vivo.cerrar() }
  }
}
