import React, { useDeferredValue, useMemo, useRef, useState } from 'react'
import { clp, mm, pct, post } from './lib.js'
import { PLAN_BASE, SUPUESTOS, adelantos, desglosar, dias, evaluar, prepararObra, pronosticar, recomendar } from './proyeccion.js'
import { abierto, detenidas } from './standalone/seguridad.js'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
const corta = (iso) => `${Number(iso.slice(8))} ${MESES[Number(iso.slice(5, 7)) - 1]}`
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const atrasoTxt = (n) => (n ? `${cuantos(n, 'día', 'días')} tarde` : 'a tiempo')
const deCada10 = (x) => (x < 0.05 ? 'casi nunca' : x > 0.95 ? 'casi siempre' : `${Math.max(Math.round(x * 10), 1)} de cada 10 veces`)

function Paso({ valor, max, etiqueta, unidad, onCambiar, bloqueado }) {
  return (
    <div className="pro-paso" role="group" aria-label={etiqueta}>
      <button className="btn" disabled={bloqueado || valor <= 0} onClick={() => onCambiar(valor - 1)} aria-label={`Quitar 1 ${unidad}, ${etiqueta}`}>−</button>
      <output aria-live="polite">{valor ? `+${valor}` : '0'}</output>
      <button className="btn" disabled={bloqueado || valor >= max} onClick={() => onCambiar(valor + 1)} aria-label={`Sumar 1 ${unidad}, ${etiqueta}`}>+</button>
    </div>
  )
}

function Pagos({ base, r, hayPlan }) {
  const filas = Array.from({ length: Math.max(base.pagos.length, r.pagos.length) }, (_, i) => ({
    corte: (base.pagos[i] || r.pagos[i]).corte, hoy: base.pagos[i]?.bruto || 0, plan: r.pagos[i]?.bruto || 0,
  }))
  const max = Math.max(...filas.flatMap((f) => [f.hoy, f.plan]), 1)
  return (
    <table className="pro-pagos">
      <caption>Estado de pago de cada mes, antes de retenciones</caption>
      <thead><tr><th scope="col">Corte</th><th scope="col"><i className="hoy" /> Como vamos</th>{hayPlan && <th scope="col"><i className="plan" /> Con el plan</th>}</tr></thead>
      <tbody>
        {filas.map((f) => (
          <tr key={f.corte}>
            <th scope="row">{corta(f.corte)}</th>
            <td>{f.hoy > 0 && <span className="barra hoy" style={{ '--v': f.hoy / max }} />}<span>{mm(f.hoy)}</span></td>
            {hayPlan && <td>{f.plan > 0 && <span className="barra plan" style={{ '--v': f.plan / max }} />}<span>{mm(f.plan)}</span></td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Partidas({ obra, pb, pp, hayPlan }) {
  const filas = obra.partidas.map((p) => {
    const suyas = obra.tareas.filter((t) => t.partida === p.codigo)
    return { ...p, programado: suyas.reduce((a, t) => (t.fin > a ? t.fin : a), ''), hoy: pb.partidas[p.codigo], plan: pp.partidas[p.codigo], lista: suyas.every((t) => t.avance >= 1) }
  }).filter((f) => f.hoy && !f.lista)
  const contrato = obra.proyecto.termino_contractual
  const max = Math.max(dias(contrato, obra.hoy), ...filas.map((f) => dias(f.hoy.tarde, obra.hoy))) + 5
  const x = (iso) => `${Math.min(Math.max((dias(iso, obra.hoy) / max) * 100, 0), 100)}%`
  const tramo = (r, clase) => <span className={'rango ' + clase} style={{ left: x(r.temprano), right: `calc(100% - ${x(r.tarde)})` }}><i style={{ left: `${((dias(r.medio, r.temprano) || 0) / (dias(r.tarde, r.temprano) || 1)) * 100}%` }} /></span>
  return (
    <div className="pro-partidas">
      <h4>Cuándo termina cada partida</h4>
      <p className="pro-ley"><span><i className="hoy" /> Como vamos</span>{hayPlan && <span><i className="plan" /> Con el plan</span>}<span><i className="prog" /> Según programa</span><span><i className="limite" /> Plazo del contrato, {corta(contrato)}</span></p>
      <ul>
        {filas.map((f) => {
          const r = hayPlan ? f.plan : f.hoy
          const tarde = Math.max(dias(r.medio, f.programado), 0)
          return (
            <li key={f.codigo}>
              <b>{f.descripcion}</b>
              <div className="pista" aria-hidden="true">
                <span className="limite" style={{ left: x(contrato) }} />
                <span className="prog" style={{ left: x(f.programado) }} />
                {tramo(f.hoy, 'hoy')}
                {hayPlan && tramo(f.plan, 'plan')}
              </div>
              <span><b>{corta(r.medio)}</b>{hayPlan && f.hoy.medio !== r.medio && ` (antes ${corta(f.hoy.medio)})`}, entre {corta(r.temprano)} y {corta(r.tarde)}. {tarde ? `${cuantos(tarde, 'día', 'días')} después del programa` : 'Dentro del programa'}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// La obra como la necesita la simulación. La usan Proyección y la carta Gantt
export const obraDe = (s) => prepararObra({
  steps: s.steps.map((x) => ({ ...x, ...s.valores[x.id] })), cuadrillas: s.cuadrillas, partidas: s.partidas, proyecto: s.proyecto,
  corte_anterior: s.corte_anterior, corte: s.edp.corte, detenidas: [...detenidas(s.seguridad)],
})

export default function Proyeccion({ s, run }) {
  const obra = useMemo(() => obraDe(s), [s])
  const [plan, setPlan] = useState(() => s.plan_obra?.plan || PLAN_BASE)
  const titulo = useRef(null)
  const [buscando, setBuscando] = useState(false)
  const p = useDeferredValue(plan)
  const hayPlan = plan.cobrar || [plan.personas, plan.horas].some((x) => Object.values(x).some(Boolean))
  const base = useMemo(() => evaluar(obra), [obra])
  const pb = useMemo(() => pronosticar(obra), [obra])
  const r = useMemo(() => evaluar(obra, p), [obra, p])
  const pp = useMemo(() => pronosticar(obra, p), [obra, p])
  const pasos = useMemo(() => desglosar(obra, p), [obra, p])
  const mueve = useMemo(() => adelantos(obra, base, r), [obra, base, r])
  const graves = new Set(s.seguridad.filter((c) => abierto(c) && c.grave).map((c) => c.cuadrilla))
  const paradas = detenidas(s.seguridad).size
  const ultima = Object.entries(base.finCrew).sort((a, b) => b[1] - a[1])[0]?.[0]
  const poner = (clave, id, n) => setPlan({ ...plan, [clave]: { ...plan[clave], [id]: n } })
  const buscar = () => {
    setBuscando(true)
    // Primero se dibuja "Buscando", después se calcula
    setTimeout(() => {
      setPlan(recomendar(obra, { sinHoras: [...graves] }))
      setBuscando(false)
    }, 50)
  }
  const evita = base.multas + base.gastos - r.multas - r.gastos
  const antes = r.pagos.slice(0, 2).reduce((a, x) => a + x.bruto, 0) - base.pagos.slice(0, 2).reduce((a, x) => a + x.bruto, 0)
  const suben = mueve.filter((t) => t.valor > 0)
  const guardar = () => run(() => post('/api/proyeccion/plan', { plan, termino: r.termino, atraso: r.atraso, prioridades: plan.cobrar ? suben.map((t) => t.id) : [] }))
  const avisaria = plan.cobrar && suben.length > 0
  const retirar = async () => {
    await run(() => post('/api/proyeccion/plan', { plan: null }))
    setPlan(PLAN_BASE)
    titulo.current?.focus()
  }
  const peor = obra.partidas.map((x) => ({ ...x, d: pb.partidas[x.codigo] && pp.partidas[x.codigo] ? dias(pp.partidas[x.codigo].medio, pb.partidas[x.codigo].medio) : 0 })).filter((x) => x.d > 1)
  const guardado = s.plan_obra && JSON.stringify(s.plan_obra.plan) === JSON.stringify(plan)
  return (
    <section className="card pro">
      <div className="pro-titular" aria-live="polite">
        <h3 ref={titulo} tabIndex={-1}>{hayPlan ? `Con este plan la obra termina cerca del ${corta(r.termino)} y cumple el plazo ${deCada10(pp.a_tiempo)}` : `Al ritmo de hoy la obra termina cerca del ${corta(base.termino)}, ${atrasoTxt(base.atraso)}`}</h3>
        <p>
          Lo más probable es que termine entre el {corta(pp.temprano)} y el {corta(pp.tarde)}. {hayPlan ? 'Como vamos hoy, cumple' : 'Cumple'} el plazo del contrato {deCada10(pb.a_tiempo)}.
        </p>
      </div>
      {paradas > 0 && <p className="pro-aviso">{paradas === 1 ? 'Hay 1 tarea detenida' : `Hay ${paradas} tareas detenidas`} por seguridad. La proyección supone que {paradas === 1 ? 'se retoma' : 'se retoman'} en {SUPUESTOS.dias_liberar} días.</p>}

      <div className="pro-acc">
        <button className="btn primary" onClick={buscar} disabled={buscando}>{buscando ? 'Buscando el mejor plan…' : 'Buscar el mejor plan'}</button>
        {hayPlan && <button className="btn" onClick={() => setPlan(PLAN_BASE)}>Volver a como vamos</button>}
        {s.plan_obra && <button className="btn" onClick={retirar}>Quitar el plan guardado{s.plan_obra.avisados.length > 0 && ' y avisar a las cuadrillas'}</button>}
      </div>

      <h4>Prueba decisiones</h4>
      <ul className="pro-crews">
        {obra.crews.map((c) => (
          <li key={c.id}>
            <div>
              <b>{c.nombre}</b>
              <small className="muted">{c.personas} personas, rinde {pct(c.ritmo)} de lo programado. Termina el {corta(new Date(Date.parse(obra.hoy) + (r.finCrew[c.id] || 0) * 864e5).toISOString().slice(0, 10))}</small>
              {c.id === ultima && <small className="pro-clave">Es la que marca el término de la obra</small>}
              {plan.personas[c.id] === SUPUESTOS.max_personas && <small className="pro-clave">{SUPUESTOS.max_personas} personas es el máximo que prueba este cálculo</small>}
              {graves.has(c.id) && <small className="pro-clave">Tiene un peligro grave abierto: primero contrólalo, después piensa en más horas</small>}
            </div>
            <div className="pro-mando"><span>Personas</span><Paso valor={plan.personas[c.id] || 0} max={SUPUESTOS.max_personas} unidad="persona" etiqueta={c.nombre} onCambiar={(n) => poner('personas', c.id, n)} /></div>
            <div className="pro-mando"><span>Horas extra al día</span><Paso valor={plan.horas[c.id] || 0} max={SUPUESTOS.max_horas} unidad="hora extra" etiqueta={c.nombre} bloqueado={graves.has(c.id) && !plan.horas[c.id]} onCambiar={(n) => poner('horas', c.id, n)} /></div>
          </li>
        ))}
      </ul>
      <label className="pro-cobrar">
        <input type="checkbox" checked={plan.cobrar} onChange={(e) => setPlan({ ...plan, cobrar: e.target.checked })} />
        <span><b>Partir por lo que se cobra antes</b> Las cuadrillas adelantan las tareas listas que más suman a los próximos dos estados de pago.</span>
      </label>
      {Object.values(plan.horas).some(Boolean) && <p className="pro-aviso">Los turnos ya son de 12 horas. Antes de alargarlos, confirma con prevención y administración que la jornada autorizada lo permite.</p>}

      {hayPlan && (
        <div className="pro-cambia">
          <h4>Qué cambia</h4>
          <ul>
            {pasos.map((x) => (
              <li key={x.tipo + x.id}>
                {x.tipo === 'personas' ? `Sumar ${cuantos(x.n, 'persona', 'personas')} a ${x.nombre}` : `${cuantos(x.n, 'hora extra', 'horas extra')} al día en ${x.nombre}`}: <b>{x.dias > 0 ? `recupera ${cuantos(x.dias, 'día', 'días')}` : 'no adelanta el término, solo da holgura'}</b>
              </li>
            ))}
            {r.costo > 0 && <li>Cuesta {mm(r.costo)} y evita {mm(Math.max(evita, 0))} en multas y gastos generales: <b>{evita >= r.costo ? `ahorra ${mm(evita - r.costo)}` : `cuesta ${mm(r.costo - evita)} más que no hacer nada`}</b></li>}
            <li>Los próximos dos estados de pago: <b>{Math.abs(antes) < 1e5 ? 'quedan igual' : `${antes > 0 ? 'suben' : 'bajan'} ${mm(Math.abs(antes))}`}</b></li>
            {peor.length > 0 && <li>Se atrasan: <b>{peor.map((x) => `${x.descripcion}, ${cuantos(x.d, 'día', 'días')}`).join('; ')}</b></li>}
          </ul>
          {plan.cobrar && suben.length > 0 && (
            <details>
              <summary>Tareas que cambian de orden ({mueve.length})</summary>
              <ul>{mueve.map((t) => <li key={t.id}>{t.nombre}: {t.valor > 0 ? '+' : '−'}{clp(Math.abs(t.valor))}</li>)}</ul>
            </details>
          )}
          <button className="btn primary" onClick={guardar} disabled={guardado}>{guardado ? `Plan guardado a las ${s.plan_obra.hora}` : avisaria ? 'Guardar este plan y avisar a las cuadrillas' : 'Guardar este plan'}</button>
          <small className="muted">{guardado && s.plan_obra.avisados.length ? `Rito les escribió a ${s.plan_obra.avisados.join(', ')}. ` : ''}Guardar no contrata a nadie.{avisaria && ' Rito les dice a los capataces por dónde partir, sin montos.'}</small>
        </div>
      )}

      <Pagos base={base} r={r} hayPlan={hayPlan} />
      <Partidas obra={obra} pb={pb} pp={pp} hayPlan={hayPlan} />

      <details>
        <summary>Cómo se calcula</summary>
        <ul>
          <li>Se simula cada día que falta, tarea por tarea, con la gente de cada cuadrilla y lo que rindió de verdad en las últimas 6 semanas. No lo estima la IA.</li>
          <li>El rango sale de repetir la obra 200 veces, con semanas buenas y malas como las que ya hubo y {SUPUESTOS.lluvia_mes} días de lluvia al mes.</li>
          <li>Una persona nueva entra en {SUPUESTOS.dias_contratar} días, rinde {pct(SUPUESTOS.rinde_nuevo)} las primeras 2 semanas y cuesta {clp(SUPUESTOS.costo_persona_dia)} al día (dato ficticio).</li>
          <li>La hora extra rinde {pct(SUPUESTOS.rinde_hora_extra)}, y {pct(SUPUESTOS.rinde_hora_cansado)} después de 2 semanas por cansancio. Se paga con {pct(SUPUESTOS.recargo_hora_extra - 1)} de recargo.</li>
          <li>Los izajes van solo de día y una tarea no va a más del doble de lo programado.</li>
          <li>El War room proyecta con el ritmo de toda la obra junta. Aquí se mira cuadrilla por cuadrilla, por eso la fecha puede ser distinta.</li>
        </ul>
      </details>
    </section>
  )
}
