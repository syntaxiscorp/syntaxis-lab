import React, { useEffect, useRef, useState } from 'react'
import { fecha, pct, post } from './lib.js'
import { DUDA_BIM, fraccion } from './elementos.js'
import { llego } from './Respaldos.jsx'

// Lo que el agente vio en las fotos de un paquete, al lado del modelo. Lo dudoso lo confirma oficina técnica
export function MontajeDe({ m, iwp, enfocar, run }) {
  const [cuenta, setCuenta] = useState(() => m.grupos.map((g) => g.montados))
  const [corrige, setCorrige] = useState(false)
  const pendiente = corrige || m.estado === 'por_confirmar'
  const titulo = useRef(null)
  useEffect(() => {
    if (!enfocar) return
    titulo.current?.focus({ preventScroll: true })
    titulo.current?.closest('.bim-fotos')?.scrollIntoView({ block: 'center' })
  }, [enfocar])
  const malo = m.grupos.find((g, i) => cuenta[i] === '' || !Number.isInteger(Number(cuenta[i])) || Number(cuenta[i]) < 0 || Number(cuenta[i]) > g.total)
  const poner = (i, v) => setCuenta(cuenta.map((x, k) => (k === i ? v : x)))
  const visto = fraccion(m.grupos.map((g, i) => ({ ...g, montados: Math.min(Number(cuenta[i]) || 0, g.total) })))
  return (
    <div className="bim-montaje">
      <h4 ref={titulo} tabIndex={-1}>{pendiente ? 'Confirma lo que está montado' : 'Montado según las fotos'}</h4>
      {!(m.simulado && m.confirmado) && <p>{m.observacion}</p>}
      {m.diferencia && <p><b>Diferencia con el modelo:</b> {m.diferencia}</p>}
      <ul>
        {m.grupos.map((g, i) => (
          <li key={g.nombre}>
            <span>{g.nombre}</span>
            {pendiente ? (
              <label>
                <input type="number" inputMode="numeric" min={0} max={g.total} value={cuenta[i]} aria-label={`${g.nombre} montados`} onChange={(e) => poner(i, e.target.value)} /> de {g.total}
              </label>
            ) : (
              <b>{g.montados} de {g.total}</b>
            )}
          </li>
        ))}
      </ul>
      <p className="muted">
        {pendiente ? 'Con esta cuenta' : 'En las fotos'}: {pct(visto)} de los elementos. El capataz reportó {pct(iwp.reportado ?? iwp.fisico)} de avance
        {(iwp.reportado ?? iwp.fisico) - visto > DUDA_BIM ? ': es más de lo que se ve. Revísalo antes de validar.' : ', que incluye también preparación, torque y protocolos.'}
      </p>
      {pendiente && malo && <p className="voz-error" role="alert">{malo.nombre}: escribe un número entre 0 y {malo.total}.</p>}
      {pendiente ? (
        <button
          className="btn primary"
          disabled={Boolean(malo)}
          onClick={async () => {
            await run(() => post(`/api/bim/confirmar/${m.id}`, { montados: cuenta.map(Number) }))
            setCorrige(false)
            titulo.current?.focus()
          }}
        >
          Marcar en el BIM
        </button>
      ) : (
        <button className="btn" onClick={() => setCorrige(true)}>Corregir</button>
      )}
      <small className="muted">{m.confirmado ? `Contado por oficina técnica a las ${m.confirmado}` : m.simulado ? 'Sin IA activa: es una propuesta según lo reportado, nadie miró la foto' : `Analizado a las ${m.hora}`}. No cambia el avance ni el estado de pago.</small>
    </div>
  )
}

// Foto real al lado de lo que contó el agente. Encima del modelo se pone desde Bim.jsx
export default function BimFotos({ iwp, fotos, elegida, onElegir, enfocar, montaje, onFoto, run }) {
  const f = fotos[elegida]
  const pie = (x) => `${x.step} · ${x.capataz} · ${fecha(x.fecha)} ${x.hora || ''}`
  return (
    <div className="bim-fotos" role="region" aria-label={`Foto y modelo de ${iwp.nombre}`}>
      <div className="bim-real">
        <h4>Foto de terreno: {iwp.nombre}</h4>
        {llego(f.url) ? <button className="bim-grande" onClick={() => onFoto?.(f.url, pie(f))} aria-label="Ampliar la foto"><img src={f.url} alt={`Foto de ${f.capataz}: ${f.step}`} /></button> : <p>Esta foto aún no llega a este equipo.</p>}
        <small className="muted">{pie(f)}{f.texto ? ` · «${f.texto}»` : ''}</small>
        {fotos.length > 1 && (
          <div className="bim-tira">
            {fotos.map((x, k) => (
              <button key={k} className="thumb" aria-pressed={k === elegida} aria-label={`Ver foto ${k + 1} de ${fotos.length}`} onClick={() => onElegir(k)}><img src={x.url} alt="" /></button>
            ))}
          </div>
        )}
      </div>
      {montaje ? <MontajeDe key={`${montaje.id}-${montaje.hora}`} m={montaje} iwp={iwp} enfocar={enfocar} run={run} /> : <p className="muted">El agente todavía no revisa estas fotos.</p>}
    </div>
  )
}

export function AgenteBim({ s, runAgent, onVer }) {
  const nuevas = Object.entries(s.fotos_iwp).filter(([id, fs]) => {
    const m = s.montaje.find((x) => x.id === id)
    return s.rollup.iwp[id] && fs.some((f) => !f.doc && !m?.vistas.includes(f.ev))
  })
  const dudosos = s.montaje.filter((m) => m.estado === 'por_confirmar' && s.rollup.iwp[m.id])
  return (
    <div className="bim-agente">
      <div>
        <b>{nuevas.length ? `${nuevas.length} ${nuevas.length === 1 ? 'paquete tiene' : 'paquetes tienen'} fotos sin revisar` : dudosos.length ? `${dudosos.length} ${dudosos.length === 1 ? 'paquete' : 'paquetes'} por confirmar` : 'Todas las fotos están revisadas'}</b>
        <p className="muted">Un agente compara cada foto con el modelo y marca lo montado. Lo que no se ve claro queda para que lo confirmes.</p>
      </div>
      <button className="btn primary" disabled={!nuevas.length} onClick={() => runAgent('El agente compara las fotos con el BIM', '/api/bim/analizar', {})}>Comparar con el BIM</button>
      {dudosos.length > 0 && (
        <div className="bim-dudas">
          <span>Elige uno para confirmarlo:</span>
          {dudosos.map((m) => <button key={m.id} className="btn sm" onClick={() => onVer(m.id)}>{s.rollup.iwp[m.id].nombre}</button>)}
        </div>
      )}
    </div>
  )
}
