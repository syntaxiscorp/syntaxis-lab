import React, { useEffect, useMemo, useRef } from 'react'
import { fecha, pct } from './lib.js'
import { ESTADOS, armarGantt, mesesDe, rangoGantt } from './gantt.js'
import { PREDECESORAS, criticas, dias, simular, sumarDias } from './proyeccion.js'
import { obraDe } from './Proyeccion.jsx'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
const corta = (iso) => `${Number(iso.slice(8))} ${MESES[Number(iso.slice(5, 7)) - 1]}`
const ESCALAS = { mes: ['Mes', 3], semana: ['Semana', 10], dia: ['Día', 28] }
const tarde = (x) => (x.proyectado ? Math.max(dias(x.proyectado, x.fin), 0) : 0)
const porValidar = (x) => x.reportado - x.fisico >= 0.005
const enDias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`

const Marcas = ({ x }) => (
  <>
    {x.estado === 'atrasado' && <> · <b className="g-tarde">Atrasada</b></>}
    {porValidar(x) && ' · Falta validar'}
  </>
)

function Barra({ x, desde, px, proyeccion, fina }) {
  const izq = dias(x.inicio, desde) * px
  const ancho = Math.max((dias(x.fin, x.inicio) + 1) * px, 6)
  const extra = proyeccion ? tarde(x) : 0
  return (
    <>
      <span className={`g-barra ${x.estado}${x.critica ? ' critica' : ''}${fina ? ' fina' : ''}`} style={{ left: izq, width: ancho }}>
        {x.reportado > x.fisico && <i className="rep" style={{ width: pct(x.reportado, 1).replace(',', '.') }} />}
        <i style={{ width: pct(x.fisico, 1).replace(',', '.') }} />
      </span>
      {extra > 0 && <span className={'g-extra' + (fina ? ' fina' : '')} style={{ left: izq + ancho, width: extra * px }} />}
      {extra > 0 && !fina && <span className="g-mas" style={{ left: izq + ancho + extra * px }}>+{extra} d</span>}
    </>
  )
}

// Vive en Planificación para que la carta siga igual al volver de otra pestaña
export const VISTA_GANTT = { escala: 'mes', cuadrilla: '', estado: '', soloCriticas: false, proyeccion: true, abiertas: [] }

export default function Gantt({ s, recientes = [], onVer, vista, setVista }) {
  const hoy = s.proyecto.hoy
  const termino = s.proyecto.termino_contractual
  const { escala, cuadrilla, estado, soloCriticas, proyeccion, abiertas } = vista
  const poner = (x) => setVista((v) => ({ ...v, ...x }))
  const setAbiertas = (x) => poner({ abiertas: x })
  const primerFiltro = useRef(null)
  const caja = useRef(null)
  const px = ESCALAS[escala][1]

  const obra = useMemo(() => obraDe(s), [s])
  const hasta = useMemo(() => Object.fromEntries(simular(obra).tareas.filter((t) => t.hasta != null).map((t) => [t.id, sumarDias(hoy, t.hasta)])), [obra, hoy])
  const mueven = useMemo(() => criticas(obra), [obra])
  const rango = useMemo(() => rangoGantt({ actividades: s.plan.actividades, termino, hasta }), [s.plan.actividades, termino, hasta])
  const meses = useMemo(() => mesesDe(rango), [rango])
  const grupos = armarGantt({ plan: s.plan, steps: s.steps, rollup: s.rollup, hoy, hasta, criticas: mueven, cuadrilla, estado, soloCriticas })
  const visibles = grupos.flatMap((g) => g.actividades)
  const todas = visibles.length > 0 && visibles.every((a) => abiertas.includes(a.id))
  const crew = (id) => s.cuadrillas.find((c) => c.id === id)?.nombre || 'Sin cuadrilla'

  const irAHoy = () => {
    const c = caja.current
    if (!c) return
    const x = dias(hoy, rango.desde) * px
    const visible = c.clientWidth - c.querySelector('th').offsetWidth
    c.scrollLeft = x < visible * 0.8 ? 0 : x - Math.min(14 * px, visible / 2)
  }
  const hayFilas = visibles.length > 0
  useEffect(irAHoy, [escala, hayFilas]) // eslint-disable-line react-hooks/exhaustive-deps

  const ancho = rango.dias * px
  const pista = { width: ancho, '--hoy': `${(dias(hoy, rango.desde) + 0.5) * px}px`, '--fin': `${(dias(termino, rango.desde) + 1) * px}px`, '--semana': `${7 * px}px` }
  const dicho = (x) => `${corta(x.inicio)} a ${corta(x.fin)}, ${ESTADOS[x.estado].toLowerCase()}, ${pct(x.reportado)} de avance${porValidar(x) ? `, falta validar ${pct(x.reportado - x.fisico)}` : ''}${tarde(x) ? `, al ritmo de hoy termina el ${corta(x.proyectado)}, ${enDias(tarde(x))} después` : ''}`

  return (
    <div className="card gantt">
      <div className="g-filtros">
        <label>Cuadrilla
          <select ref={primerFiltro} value={cuadrilla} onChange={(e) => poner({ cuadrilla: e.target.value })}>
            <option value="">Todas</option>
            {s.cuadrillas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        <label>Estado
          <select value={estado} onChange={(e) => poner({ estado: e.target.value })}>
            <option value="">Todos</option>
            {Object.entries(ESTADOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
        <div className="g-escala" role="group" aria-label="Escala">
          {Object.entries(ESCALAS).map(([k, [t]]) => <button key={k} className="btn" aria-pressed={escala === k} onClick={() => poner({ escala: k })}>{t}</button>)}
        </div>
        <button className="btn" onClick={irAHoy}>Ir a hoy</button>
        <button className="btn" disabled={!visibles.length} onClick={() => setAbiertas(todas ? [] : visibles.map((a) => a.id))}>{todas ? 'Cerrar steps' : 'Abrir steps'}</button>
      </div>
      <div className="g-checks">
        <label><input type="checkbox" checked={proyeccion} onChange={(e) => poner({ proyeccion: e.target.checked })} /> Ver cómo termina al ritmo de hoy</label>
        <label><input type="checkbox" checked={soloCriticas} onChange={(e) => poner({ soloCriticas: e.target.checked })} /> Solo las que atrasan la obra si se atrasan</label>
      </div>
      <p className="g-ley">
        <span><i className="avance" /> Avance</span>
        <span><i className="hecho" /> Terminada</span>
        <span><i className="rep" /> Falta validar</span>
        <span><i className="resta" /> Por hacer</span>
        {proyeccion && <span><i className="extra" /> Atraso proyectado</span>}
        <span><i className="critica" /> Si se atrasa, atrasa la obra</span>
        <span><i className="hoy" /> Hoy, {corta(hoy)}</span>
        <span><i className="fin" /> Plazo del contrato, {corta(termino)}</span>
      </p>
      {!visibles.length ? (
        <p>Ninguna actividad cumple esos filtros. <button className="link" onClick={() => { poner({ cuadrilla: '', estado: '', soloCriticas: false }); primerFiltro.current?.focus() }}>Quitar filtros</button></p>
      ) : (
        <div className="g-caja" ref={caja} tabIndex={0} role="region" aria-label="Carta Gantt, se desplaza hacia los lados">
          <table>
            <caption className="sr-only">Programa de la obra: actividad, cuadrilla, fechas, avance y barras en el tiempo</caption>
            <thead>
              <tr>
                <th scope="col">Actividad</th>
                <th scope="col">
                  <div className="g-pista g-tiempo" style={pista}>
                    <span className="sr-only">Calendario</span>
                    {meses.map((m) => <b key={m.clave} aria-hidden="true" style={{ left: m.desde * px, width: m.dias * px }}>{m.dias * px > 40 && <span>{MESES[m.mes - 1]}{(m.mes === 1 || m === meses[0]) && ` ${m.anio}`}</span>}</b>)}
                    {escala !== 'mes' && Array.from({ length: rango.dias / (escala === 'dia' ? 1 : 7) }, (_, i) => {
                      const d = escala === 'dia' ? i : i * 7
                      return <small key={d} aria-hidden="true" style={{ left: d * px, width: (escala === 'dia' ? 1 : 7) * px }}>{Number(sumarDias(rango.desde, d).slice(8))}</small>
                    })}
                  </div>
                </th>
              </tr>
            </thead>
            {grupos.map((g) => (
              <tbody key={g.id}>
                <tr className="g-grupo">
                  <th scope="rowgroup"><b>{g.nombre}</b><small>{g.id} · {corta(g.inicio)} a {corta(g.fin)}</small></th>
                  <td><div className="g-pista" style={pista}><span className="g-resumen" style={{ left: dias(g.inicio, rango.desde) * px, width: (dias(g.fin, g.inicio) + 1) * px }} /></div></td>
                </tr>
                {g.actividades.map((a) => {
                  const abierta = abiertas.includes(a.id)
                  const antes = PREDECESORAS[a.id]
                  return (
                    <React.Fragment key={a.id}>
                      <tr className={recientes.includes(a.id) ? 'vivo' : undefined}>
                        <th scope="row">
                          <button className="g-act" aria-expanded={abierta} onClick={() => setAbiertas(abierta ? abiertas.filter((x) => x !== a.id) : [...abiertas, a.id])}>
                            <span className="g-nombre"><b>{a.nombre}</b><b>{pct(a.reportado)}</b></span>
                            <small>{crew(a.cuadrilla)} · {corta(a.inicio)} a {corta(a.fin)}<Marcas x={a} /></small>
                            {antes && <small>Parte después de {antes.map((i) => s.rollup.iwp[i]?.nombre || i).join(' y ')}</small>}
                          </button>
                        </th>
                        <td title={`${a.nombre}: ${dicho(a)}`}><div className="g-pista" style={pista}><Barra x={a} desde={rango.desde} px={px} proyeccion={proyeccion} /><span className="sr-only">{dicho(a)}{a.critica && '. Si se atrasa, atrasa la obra'}</span></div></td>
                      </tr>
                      {abierta && a.steps.map((x) => (
                        <tr key={x.id} className="g-step">
                          <th scope="row"><span className="g-nombre"><span>{x.nombre}</span><span>{pct(x.reportado)}</span></span><small>{corta(x.inicio)} a {corta(x.fin)}<Marcas x={x} /></small></th>
                          <td title={`${x.nombre}: ${dicho(x)}`}><div className="g-pista" style={pista}><Barra x={x} desde={rango.desde} px={px} proyeccion={proyeccion} fina /><span className="sr-only">{dicho(x)}</span></div></td>
                        </tr>
                      ))}
                      {abierta && (
                        <tr className="g-step">
                          <th scope="row"><button className="link" onClick={() => onVer(a.id)}>Ver evidencia y pagos</button></th>
                          <td><div className="g-pista" style={pista} /></td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <p className="muted">Programa revisión {s.plan.pbc.revision}, al {fecha(hoy)}. El atraso proyectado sale del rendimiento real de cada cuadrilla, igual que en Proyección. Los steps de una actividad van uno después del otro.</p>
    </div>
  )
}
