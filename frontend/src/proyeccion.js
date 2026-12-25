// Proyección de la obra (RF-PRO): simula día a día lo que falta con el ritmo real de cada cuadrilla, y prueba
// decisiones (sumar gente, alargar jornada, adelantar frentes) antes de tomarlas. Todo lo calcula este código:
// ningún monto ni fecha sale del modelo de IA. Supuestos a la vista en SUPUESTOS.
const DIA = 864e5
const ms = (iso) => Date.parse(iso + 'T00:00:00Z')
export const sumarDias = (iso, n) => new Date(ms(iso) + n * DIA).toISOString().slice(0, 10)
export const dias = (a, b) => Math.round((ms(a) - ms(b)) / DIA)

export const SUPUESTOS = {
  horas_turno: 10, // horas efectivas de un turno de 12
  costo_persona_dia: 95000, // ficticio, igual que en "¿Qué pasaría si…?"
  recargo_hora_extra: 1.5,
  dias_contratar: 7, // desde que se decide hasta que la persona entra a faena
  dias_aprender: 14,
  rinde_nuevo: 0.7, // mientras aprende
  rinde_hora_extra: 0.85, // la hora extra rinde menos
  rinde_hora_cansado: 0.6, // y menos todavía después de dos semanas seguidas
  ritmo_maximo: 2, // una tarea no puede ir a más del doble de lo programado: no cabe más gente en el frente
  holgura_normal: 7, // días que una tarea lista parte antes de su fecha sin que nadie lo pida
  lluvia_mes: 2,
  dias_liberar: 3, // días que se supone que siga detenida una tarea parada por seguridad
  tope_multas: 0.1,
  max_personas: 12,
  max_horas: 2,
  adelanto: 21,
}
const HORIZONTE = 420
// Lo que no se puede partir antes, aunque el programa lo permita
export const PREDECESORAS = { 'IWP-225': ['IWP-223'] }

// steps: con su valor en pesos y si se pueden hacer con lluvia. detenidas: ids parados por seguridad
export function prepararObra({ steps, cuadrillas, partidas, proyecto, corte_anterior, corte, detenidas = [] }) {
  const hoy = proyecto.hoy
  const pagoHito = new Set(partidas.filter((p) => p.pago === 'hito').map((p) => p.codigo))
  const crews = cuadrillas.map((c) => {
    const de = (id) => c.turnos.find((t) => t.id === id)?.personas || 0
    return { id: c.id, nombre: c.nombre, D: de('D'), N: de('N'), personas: de('D') + de('N') }
  })
  const hh = Object.fromEntries(steps.map((s) => [s.id, 0]))
  // HH de cada tarea: la gente de la cuadrilla repartida entre lo que el programa pone en paralelo cada día
  for (const c of crews) {
    const suyos = steps.filter((s) => s.cuadrilla === c.id)
    if (!suyos.length) continue
    const ini = suyos.reduce((a, s) => (s.inicio < a ? s.inicio : a), suyos[0].inicio)
    const fin = suyos.reduce((a, s) => (s.fin > a ? s.fin : a), suyos[0].fin)
    for (let d = ini; d <= fin; d = sumarDias(d, 1)) {
      const activos = suyos.filter((s) => s.inicio <= d && d <= s.fin)
      for (const s of activos) hh[s.id] += (c.personas * SUPUESTOS.horas_turno) / activos.length
    }
  }
  const avanceEn = (s, d) => s.historial.reduce((a, [f, v]) => (f <= d ? v : a), 0)
  for (const c of crews) {
    // Ritmo real: HH que valía lo avanzado en las últimas 6 semanas sobre las HH que se pusieron
    const semanas = []
    for (let k = 6; k > 0; k--) {
      const a = sumarDias(hoy, -7 * k)
      const b = sumarDias(hoy, -7 * (k - 1))
      const ganadas = steps
        .filter((s) => s.cuadrilla === c.id)
        .reduce((t, s) => t + hh[s.id] * ((k === 1 ? s.avance : avanceEn(s, b)) - avanceEn(s, a)), 0)
      semanas.push(ganadas / (c.personas * SUPUESTOS.horas_turno * 7))
    }
    const media = semanas.reduce((a, x) => a + x, 0) / semanas.length
    c.semanas = semanas
    c.ritmo = Math.min(Math.max(media, 0.35), 1.15)
    const desv = Math.sqrt(semanas.reduce((a, x) => a + (x - media) ** 2, 0) / semanas.length)
    c.variacion = Math.min(Math.max(media ? desv / media : 0.3, 0.15), 0.5)
  }
  const cortes = [corte]
  while (cortes.length < 14) {
    const [y, m] = cortes.at(-1).split('-').map(Number)
    cortes.push(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-${corte.slice(8)}`)
  }
  const parada = new Set(detenidas)
  const orden = {}
  const tareas = steps.map((s) => {
    const previo = orden[s.iwp]
    orden[s.iwp] = s.id
    return {
      id: s.id, nombre: s.nombre, etapa: s.etapa, iwp: s.iwp, partida: s.partida, cuadrilla: s.cuadrilla,
      inicio: dias(s.inicio, hoy), fin: s.fin, hh: hh[s.id], avance: s.avance, previo, valor: s.valor,
      dur: Math.max(dias(s.fin, s.inicio) + 1, 1), bajo_techo: s.bajo_techo, izaje: s.etapa.startsWith('Izaje'),
      parada: parada.has(s.id), anterior: avanceEn(s, corte_anterior),
    }
  })
  return { hoy, tareas, crews, partidas, pagoHito, cortes, proyecto, contrato: partidas.reduce((a, p) => a + p.cantidad * p.precio, 0) }
}

// cobrar: las cuadrillas parten por lo que se cobra antes, aunque su fecha en el programa sea más adelante
export const PLAN_BASE = { personas: {}, horas: {}, cobrar: false }

// Un azar repetible: la misma obra y el mismo plan dan siempre el mismo pronóstico
function azar(semilla) {
  let a = semilla
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// suerte: sin ella corre el caso esperado; con ella, una obra posible (semanas buenas y malas, días de lluvia)
export function simular(obra, plan = PLAN_BASE, suerte = null) {
  const S = SUPUESTOS
  const p = { ...PLAN_BASE, ...plan }
  const ts = obra.tareas.map((t) => ({ ...t, hasta: t.avance >= 1 ? 0 : null }))
  const porId = Object.fromEntries(ts.map((t) => [t.id, t]))
  const porIwp = ts.reduce((a, t) => ({ ...a, [t.iwp]: [...(a[t.iwp] || []), t] }), {})
  const lluvia = S.lluvia_mes / 30
  const holgura = p.cobrar ? S.adelanto : S.holgura_normal
  const corte0 = dias(obra.cortes[0], obra.hoy)
  const hitos = obra.cortes.map((c) => dias(c, obra.hoy))
  const ganado = []
  const alCorte = []
  const finCrew = {}
  const abierta = Object.fromEntries(obra.crews.map((c) => [c.id, ts.filter((t) => t.cuadrilla === c.id && t.avance < 1)]))
  const factor = {}
  const cobrado = () => ts.reduce((a, t) => {
    if (!obra.pagoHito.has(t.partida)) return a + t.valor * t.avance
    return a + (porIwp[t.iwp].every((x) => x.avance >= 1) ? t.valor : 0)
  }, 0)
  let d = 0
  for (; d <= HORIZONTE; d++) {
    if (d > 0) {
      const llueve = suerte ? suerte() < lluvia : false
      for (const c of obra.crews) {
        if ((d - 1) % 7 === 0) {
          // Semana buena o mala, con la misma variación que muestran las semanas ya trabajadas
          const u = suerte ? Math.sqrt(-2 * Math.log(suerte() || 1e-9)) * Math.cos(2 * Math.PI * suerte()) : 0
          factor[c.id] = suerte ? Math.max(1 + u * c.variacion, 0.2) : 1
        }
        if (!abierta[c.id].length) continue
        const n = p.personas[c.id] || 0
        const h = p.horas[c.id] || 0
        const nuevos = d <= S.dias_contratar ? 0 : n * (d <= S.dias_contratar + S.dias_aprender ? S.rinde_nuevo : 1)
        const jornada = S.horas_turno + h * (d <= 14 ? S.rinde_hora_extra : S.rinde_hora_cansado)
        const k = jornada * c.ritmo * factor[c.id]
        let N = c.N * k
        let D = (c.D + nuevos) * k
        const listas = abierta[c.id].filter((t) => {
          if (t.inicio - d > holgura || (t.parada && d <= S.dias_liberar)) return false
          if (t.previo && porId[t.previo].avance < 1) return false
          return !PREDECESORAS[t.iwp]?.some((i) => porIwp[i]?.some((x) => x.avance < 1))
        })
        const porCobrar = (t) => (d <= corte0 + 31 ? t.valor / t.hh : 0)
        listas.sort((a, b) => (p.cobrar ? porCobrar(b) - porCobrar(a) : 0) || a.inicio - b.inicio)
        for (const t of listas) {
          const clima = t.bajo_techo ? 1 : suerte ? (llueve ? 0 : 1) : 1 - lluvia
          let cabe = Math.min((t.hh * S.ritmo_maximo) / t.dur, t.hh * (1 - t.avance)) * clima
          if (!t.izaje) { const x = Math.min(N, cabe); N -= x; cabe -= x; t.avance += x / t.hh }
          const y = Math.min(D, cabe)
          D -= y
          t.avance += y / t.hh
          if (t.avance > 1 - 1e-6) { t.avance = 1; t.hasta = d; finCrew[c.id] = d }
        }
        abierta[c.id] = abierta[c.id].filter((t) => t.avance < 1)
      }
    }
    if (hitos.includes(d)) {
      ganado.push(cobrado())
      if (alCorte.length < 2) alCorte.push(Object.fromEntries(ts.map((t) => [t.id, t.avance])))
    }
    if (d >= corte0 && obra.crews.every((c) => !abierta[c.id].length)) break
  }
  const fin = Math.max(...ts.map((t) => t.hasta ?? HORIZONTE))
  return { dias: fin, tareas: ts, ganado, final: cobrado(), finCrew, alCorte }
}

// Lo ya cobrado al corte anterior, con la misma regla del estado de pago
function cobradoAntes(obra) {
  const iwps = obra.tareas.reduce((a, t) => ({ ...a, [t.iwp]: [...(a[t.iwp] || []), t] }), {})
  return obra.tareas.reduce((a, t) => {
    if (!obra.pagoHito.has(t.partida)) return a + t.valor * t.anterior
    return a + (iwps[t.iwp].every((x) => x.anterior >= 1) ? t.valor : 0)
  }, 0)
}

export function evaluar(obra, plan = PLAN_BASE) {
  const S = SUPUESTOS
  const P = obra.proyecto
  const r = simular(obra, plan)
  const termino = sumarDias(obra.hoy, r.dias)
  const atraso = Math.max(dias(termino, P.termino_contractual), 0)
  const multas = Math.min(atraso * P.multa_diaria, obra.contrato * S.tope_multas)
  const gastos = atraso * P.gg_diarios
  const costos = obra.crews.map((c) => {
    const n = plan.personas?.[c.id] || 0
    const h = plan.horas?.[c.id] || 0
    const f = r.finCrew[c.id] || 0
    const gente = n * S.costo_persona_dia * Math.max(f - S.dias_contratar, 0)
    const extra = (c.personas + n) * (h / S.horas_turno) * S.recargo_hora_extra * S.costo_persona_dia * f
    return { id: c.id, gente, extra }
  })
  const costo = costos.reduce((a, c) => a + c.gente + c.extra, 0)
  let previo = cobradoAntes(obra)
  const pagos = r.ganado.map((g, i) => { const x = { corte: obra.cortes[i], bruto: Math.round(g - previo) }; previo = g; return x })
  if (r.final - previo > 1) pagos.push({ corte: obra.cortes[pagos.length], bruto: Math.round(r.final - previo) })
  const porPartida = obra.partidas.map((p) => {
    const suyas = r.tareas.filter((t) => t.partida === p.codigo)
    const prog = suyas.reduce((a, t) => (t.fin > a ? t.fin : a), '')
    return { codigo: p.codigo, descripcion: p.descripcion, programado: prog,
      termino: suyas.some((t) => t.hasta) ? sumarDias(obra.hoy, Math.max(...suyas.map((t) => t.hasta || 0))) : null }
  })
  return { plan, dias: r.dias, termino, atraso, multas, gastos, costo, costos, total: multas + gastos + costo, pagos, partidas: porPartida, tareas: r.tareas, finCrew: r.finCrew, alCorte: r.alCorte }
}

// Rango probable: repite la obra muchas veces con semanas buenas y malas como las que ya tuvo
export function pronosticar(obra, plan = PLAN_BASE, veces = 200) {
  const fines = []
  const partidas = {}
  for (let i = 0; i < veces; i++) {
    const r = simular(obra, plan, azar(1000 + i))
    fines.push(r.dias)
    const m = {}
    for (const t of r.tareas) m[t.partida] = Math.max(m[t.partida] || 0, t.hasta ?? HORIZONTE)
    for (const [k, v] of Object.entries(m)) (partidas[k] ||= []).push(v)
  }
  const rango = (xs) => {
    const o = [...xs].sort((a, b) => a - b)
    const q = (f) => sumarDias(obra.hoy, o[Math.min(Math.floor(f * o.length), o.length - 1)])
    return { temprano: q(0.1), medio: q(0.5), tarde: q(0.9) }
  }
  const limite = dias(obra.proyecto.termino_contractual, obra.hoy)
  return { ...rango(fines), a_tiempo: fines.filter((x) => x <= limite).length / veces,
    partidas: Object.fromEntries(Object.entries(partidas).map(([k, v]) => [k, rango(v)])) }
}

// Lo que costaría la obra en promedio, contando que puede salir peor de lo esperado
function costoEsperado(obra, plan, veces = 40) {
  const P = obra.proyecto
  const limite = dias(P.termino_contractual, obra.hoy)
  let suma = 0
  for (let i = 0; i < veces; i++) {
    const atraso = Math.max(simular(obra, plan, azar(1000 + i)).dias - limite, 0)
    suma += Math.min(atraso * P.multa_diaria, obra.contrato * SUPUESTOS.tope_multas) + atraso * P.gg_diarios
  }
  return suma / veces + evaluar(obra, plan).costo
}

// Busca el plan que deja la obra más barata: prueba una decisión a la vez y se queda con la que más ahorra. Primero
// con el caso esperado (rápido) y después contando las semanas malas, para no llegar justo a la fecha.
// A una cuadrilla con un riesgo grave abierto no le propone más horas: primero se controla el riesgo.
export function recomendar(obra, { sinHoras = [] } = {}) {
  const S = SUPUESTOS
  const con = (p, clave, id, n) => ({ ...p, [clave]: { ...p[clave], [id]: (p[clave][id] || 0) + n } })
  const opciones = (p, grupos) => obra.crews.flatMap((c) => [
    ...grupos.filter((n) => (p.personas[c.id] || 0) + n <= S.max_personas).map((n) => con(p, 'personas', c.id, n)),
    ...(!sinHoras.includes(c.id) && (p.horas[c.id] || 0) < S.max_horas ? [con(p, 'horas', c.id, 1)] : []),
  ])
  const subir = (plan, costo, grupos) => {
    let mejor = { plan, costo: costo(plan) }
    for (let i = 0; i < 30; i++) {
      const r = opciones(mejor.plan, grupos).map((x) => ({ plan: x, costo: costo(x) })).sort((a, b) => a.costo - b.costo)[0]
      if (!r || r.costo >= mejor.costo - 1) break
      mejor = r
    }
    return mejor.plan
  }
  let plan = subir(PLAN_BASE, (p) => evaluar(obra, p).total, [1, 2, 4])
  plan = subir(plan, (p) => costoEsperado(obra, p), [1, 2])
  // Cobrar antes no cuesta nada: se suma si no atrasa el término
  if (evaluar(obra, { ...plan, cobrar: true }).dias <= evaluar(obra, plan).dias) plan = { ...plan, cobrar: true }
  return plan
}

// Cuántos días aporta cada decisión del plan, sumándolas una por una
export function desglosar(obra, plan) {
  let p = PLAN_BASE
  let antes = simular(obra, p).dias
  const pasos = []
  for (const clave of ['personas', 'horas']) {
    for (const c of obra.crews) {
      const n = plan[clave][c.id] || 0
      if (!n) continue
      p = { ...p, [clave]: { ...p[clave], [c.id]: n } }
      const d = simular(obra, p).dias
      pasos.push({ tipo: clave, id: c.id, nombre: c.nombre, n, dias: antes - d })
      antes = d
    }
  }
  return pasos
}

// Qué tareas avanzan más (o menos) de aquí a los próximos dos cortes gracias al plan, en pesos cobrables
export function adelantos(obra, base, r) {
  const m = r.alCorte.at(-1) || {}
  const b = base.alCorte.at(-1) || {}
  const listos = (x) => (t) => obra.tareas.filter((y) => y.iwp === t.iwp).every((y) => x[y.id] >= 1)
  const vale = (x, t) => t.valor * (obra.pagoHito.has(t.partida) ? Number(listos(x)(t)) : x[t.id])
  return obra.tareas
    .map((t) => ({ id: t.id, nombre: t.nombre, cuadrilla: t.cuadrilla, valor: Math.round(vale(m, t) - vale(b, t)) }))
    .filter((t) => Math.abs(t.valor) >= 1e5)
    .sort((x, y) => y.valor - x.valor)
}

// La misma tarea con un cuarto más de lo que le falta por hacer
const masTrabajo = (t) => { const f = t.avance + (1 - t.avance) * 1.25; return { ...t, hh: t.hh * f, avance: t.avance / f } }

// Actividades que atrasan la obra si se atrasan: se prueba cada una con más trabajo pendiente y se mira si el
// término se corre. Toma en cuenta que la cuadrilla es la misma, cosa que una ruta crítica solo por vínculos no ve.
export function criticas(obra) {
  const base = simular(obra).dias
  const van = [...new Set(obra.tareas.filter((t) => t.avance < 1).map((t) => t.iwp))]
  const peor = (iwp) => ({ ...obra, tareas: obra.tareas.map((t) => (t.iwp === iwp && t.avance < 1 ? masTrabajo(t) : t)) })
  return new Set(van.filter((iwp) => simular(peor(iwp)).dias > base))
}
