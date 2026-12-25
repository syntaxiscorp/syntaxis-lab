import React, { useEffect, useRef, useState } from 'react'
import { useFocoDentro } from './foco.js'
import { minus, post } from './lib.js'
import { EMERGENCIA, TIPOS, abierto } from './standalone/seguridad.js'
import { useNotaDeVoz, vozDisponible } from './voz.js'

const ESTADOS = {
  nuevo: ['Sin tomar', 'bad'],
  en_control: ['En control', 'warn'],
  por_confirmar: ['Falta confirmar en terreno', 'warn'],
  cerrado: ['Controlado', 'ok'],
}
const verFoto = (url, texto) => window.dispatchEvent(new CustomEvent('verfoto', { detail: { url, texto } }))

// ---------------------------------------------------------------- capataz
const OPCIONES = [
  ['riesgo', 'Veo un peligro', 'Algo puede lesionar a alguien'],
  ['casi', 'Casi pasa algo', 'Se cayó, se soltó o falló algo, sin lesionados'],
  ['accidente', 'Hay alguien lesionado', 'Pide ayuda primero'],
]

// Aviso de seguridad en tres toques. Se puede contar con la voz, y lo ve oficina técnica sin esperar a la IA
export function AvisoSeguridad({ tareas, microLentes, recibe, onMandar, onClose }) {
  const [tipo, setTipo] = useState('')
  const [texto, setTexto] = useState('')
  const [fotos, setFotos] = useState([])
  const [tarea, setTarea] = useState('')
  const [detener, setDetener] = useState(true)
  const [falta, setFalta] = useState('')
  const voz = useNotaDeVoz()
  const primero = useRef(null)
  const hoja = useRef(null)
  useFocoDentro(hoja)
  useEffect(() => {
    const antes = document.activeElement
    const esc = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', esc, true)
    return () => {
      window.removeEventListener('keydown', esc, true)
      antes?.focus?.()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    primero.current?.focus()
    if (hoja.current) hoja.current.scrollTop = 0
  }, [tipo])
  useEffect(() => {
    recibe.current = (archivos, v) => {
      setFotos((f) => [...f, ...archivos])
      setFalta('')
      if (v?.texto) setTexto((t) => [t, v.texto].filter(Boolean).join(' '))
      else if (v) setFalta('No te entendí por los lentes. Cuéntalo de nuevo o escríbelo.')
    }
    return () => { recibe.current = null }
  }, [recibe])
  const hablar = async () => {
    if (!voz.grabando) return voz.grabar()
    const a = await voz.terminar()
    if (a?.texto) setTexto((t) => [t, a.texto].filter(Boolean).join(' '))
    else voz.setError('No te entendí. Habla de nuevo más cerca del teléfono, escribe o manda una foto.')
  }
  const mandar = async () => {
    let dicho = texto
    if (voz.grabando) dicho = [texto, (await voz.terminar())?.texto].filter(Boolean).join(' ')
    if (!dicho.trim() && !fotos.length && tipo !== 'accidente') return setFalta('Cuenta qué viste o manda una foto.')
    onMandar({ tipo, ahora: Boolean(tarea && detener), detener: Boolean(tarea && detener), step_id: tarea }, dicho.trim() || (tipo === 'accidente' ? 'Hay una persona lesionada' : 'Mando foto'), fotos)
  }
  return (
    <div className="modal seg-modal">
      <div className="sheet seg-hoja" ref={hoja} role="dialog" aria-modal="true" aria-labelledby="seg-t">
        <h3 id="seg-t" ref={primero} tabIndex={-1}>
          {tipo ? OPCIONES.find(([k]) => k === tipo)[1] : '¿Qué pasa?'}
        </h3>
        {!tipo && (
          <div className="seg-ops">
            {OPCIONES.map(([k, t, d]) => (
              <button key={k} className={k === 'accidente' ? 'grave' : ''} onClick={() => setTipo(k)}>
                <b>{t}</b>
                <span>{d}</span>
              </button>
            ))}
          </div>
        )}
        {tipo === 'accidente' && (
          <div className="seg-ayuda" role="alert">
            <b>Primero la persona</b>
            <p>Pide ayuda por la radio de emergencia de la faena o llama. No la muevas, salvo que siga en peligro.</p>
            <Llamar />
          </div>
        )}
        {tipo && (
          <>
            <label className="seg-campo">
              {tipo === 'accidente' ? 'Qué pasó y dónde, si alcanzas' : 'Qué pasa y dónde'}
              <textarea rows={3} value={voz.grabando ? [texto, voz.grabando.texto].filter(Boolean).join(' ') : texto} readOnly={Boolean(voz.grabando)} onChange={(e) => { setTexto(e.target.value); setFalta('') }} />
            </label>
            <div className="seg-medios">
              {vozDisponible && !microLentes && (
                <button className={'btn' + (voz.grabando ? ' primary' : '')} aria-pressed={Boolean(voz.grabando)} onClick={hablar}>
                  {voz.grabando ? 'Terminar de hablar' : 'Contarlo hablando'}
                </button>
              )}
              <label className="btn">
                {fotos.length ? 'Agregar otra foto' : 'Sacar foto'}
                <input type="file" className="sr-only" accept="image/*" capture="environment" onChange={(e) => { setFotos([...fotos, ...e.target.files]); setFalta(''); e.target.value = '' }} />
              </label>
            </div>
            {fotos.length > 0 && <p className="seg-listas" role="status">{fotos.length === 1 ? '1 archivo listo para mandar' : `${fotos.length} archivos listos para mandar`} <button className="link" onClick={() => setFotos([])}>Quitar</button></p>}
            {microLentes && <p className="muted">También puedes usar «Foto» o «Contar lo que hice» de los lentes: queda en este aviso.</p>}
            {voz.error && <p className="voz-error" role="alert">{voz.error}</p>}
            <label className="seg-campo">
              ¿En qué tarea?
              <select value={tarea} onChange={(e) => setTarea(e.target.value)}>
                <option value="">Otra parte de la obra</option>
                {tareas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.etapa}, {t.iwp_nombre}
                  </option>
                ))}
              </select>
            </label>
            {tarea && (
              <label className="seg-parar">
                <input type="checkbox" checked={detener} onChange={(e) => setDetener(e.target.checked)} />
                <span>
                  <b>Detener esta tarea</b> Nadie entra hasta que esté controlado. Parar por seguridad es tu derecho.
                </span>
              </label>
            )}
          </>
        )}
        {falta && <p className="voz-error" role="alert">{falta}</p>}
        <div className="row-btns">
          <button className="btn" onClick={() => (tipo ? setTipo('') : onClose())}>{tipo ? 'Atrás' : 'Cancelar'}</button>
          {tipo && <button className="btn primary" onClick={mandar}>Avisar ahora</button>}
        </div>
      </div>
    </div>
  )
}

export const Llamar = () => (
  <a className="btn seg-llamar" href={`tel:${EMERGENCIA}`}>
    Llamar al {EMERGENCIA}
  </a>
)

// Si oficina técnica ya sabe del aviso. Nunca dice que llegó sin saberlo: «visto» lo marca la pantalla de ellos
function Llego({ caso, conectado }) {
  if (caso.visto) return <p className="seg-visto">Oficina técnica lo vio a las {caso.visto}.</p>
  if (!conectado) return <p className="seg-sinsenal" role="alert"><b>Todavía no le llega a oficina técnica.</b> Avisa por radio ahora.</p>
  return <p className="seg-visto">Enviado. Oficina técnica aún no lo ve: si es urgente, avisa por radio.</p>
}

// Lo que el capataz puede hacer con su aviso, dentro del chat
export function CasoEnChat({ caso, tareas, ultimo, conectado, run }) {
  const [elige, setElige] = useState(null)
  if (!caso || !ultimo || !abierto(caso)) return null
  const hacer = (b) => run(() => post(`/api/seguridad/terreno/${caso.id}`, b))
  if (caso.estado === 'por_confirmar')
    return (
      <div className="opts seg-elige">
        <button onClick={() => hacer({ accion: 'confirmar' })}><b>Lo revisé: está controlado</b></button>
        <button className="grave" onClick={() => hacer({ accion: 'sigue' })}><b>Sigue el peligro</b></button>
      </div>
    )
  return (
    <>
      {caso.tipo === 'accidente' && <Llamar />}
      <Llego caso={caso} conectado={conectado} />
      {!caso.detenida && elige && (
        <div className="opts seg-elige" role="group" aria-label={`¿Detener ${elige.nombre}?`}>
          <p>¿Detener <b>{minus(elige.etapa)}</b>, {elige.iwp_nombre}?</p>
          <button autoFocus onClick={() => hacer({ accion: 'detener', step_id: elige.id })}><b>Sí, detenerla</b></button>
          <button onClick={() => setElige(null)}>No, es otra</button>
        </div>
      )}
      {!caso.detenida && !elige && (
        <div className="opts seg-elige">
          {tareas.filter((t) => !t.detenida).slice(0, 4).map((t) => (
            <button key={t.id} onClick={() => setElige(t)}>
              <b>Detener {minus(t.etapa)}</b>
              <small>{t.iwp_nombre}</small>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

// ---------------------------------------------------------------- oficina técnica
function Caso({ c, cuadrillas, run }) {
  const [paso, setPaso] = useState('')
  const [v, setV] = useState('')
  const [estado, clase] = c.sigue ? ['El capataz dice que sigue el peligro', 'bad'] : ESTADOS[c.estado]
  const titulo = useRef(null)
  const cuadrilla = cuadrillas.find((x) => x.id === c.cuadrilla)?.nombre
  const guardar = async (e) => {
    e.preventDefault()
    if (!v.trim()) return
    await run(() => post(`/api/seguridad/oficina/${c.id}`, paso === 'tomar' ? { accion: 'tomar', responsable: v } : { accion: 'controlado', medida: v }))
    setPaso('')
    setV('')
    titulo.current?.focus()
  }
  return (
    <li id={`caso-${c.id}`} className={'seg-caso' + (c.grave && abierto(c) ? ' grave' : '')}>
      <div className="seg-cab">
        <h4 ref={titulo} tabIndex={-1}>{TIPOS[c.tipo]}{c.tarea && `: ${c.tarea}`}</h4>
        {c.detenida && abierto(c) && <span className="tag bad">Tarea detenida</span>}
        <span className={`tag ${clase}`}>{estado}</span>
      </div>
      <p className="seg-dicho">{c.texto}</p>
      <small className="muted">{c.capataz}, {cuadrilla}, a las {c.hora}</small>
      {(c.responsable || c.medida) && (
        <p className="seg-dicho">
          {c.responsable && <><b>A cargo:</b> {c.responsable}. </>}
          {c.medida && <><b>Medida:</b> {c.medida}</>}
        </p>
      )}
      {c.imagenes.length > 0 && (
        <div className="bit-medios">
          {c.imagenes.map((u, i) => (
            <button key={i} onClick={() => verFoto(u, c.texto)} aria-label={`Ampliar foto ${i + 1} del aviso`}><img src={u} alt="" /></button>
          ))}
        </div>
      )}
      {c.tipo === 'accidente' && abierto(c) && (
        <div className="seg-legal">
          <b>Revisa altiro con prevención</b>
          <ul>
            <li>La persona está siendo atendida y se avisó a la mutualidad.</li>
            <li>Se hizo la denuncia del accidente (DIAT) dentro de 24 horas.</li>
            <li>Si es grave o fatal: la faena afectada está detenida y se avisó a la Inspección del Trabajo y a la Seremi de Salud.</li>
          </ul>
        </div>
      )}
      {abierto(c) && !paso && (
        <div className="row-btns">
          <button className="btn" onClick={() => setPaso('tomar')}>{c.responsable ? 'Cambiar responsable' : 'Poner responsable'}</button>
          {c.estado !== 'por_confirmar' && <button className="btn primary" onClick={() => setPaso('controlado')}>Ya está controlado</button>}
          {c.estado === 'por_confirmar' && <span className="muted">Rito le pidió a {c.capataz} que lo mire en terreno. Hasta que confirme, no se cierra.</span>}
        </div>
      )}
      {paso && (
        <form className="seg-form" onSubmit={guardar}>
          <label className="seg-campo">
            {paso === 'tomar' ? '¿Quién se hace cargo?' : '¿Qué se hizo para controlarlo?'}
            <input autoFocus value={v} onChange={(e) => setV(e.target.value)} />
          </label>
          <div className="row-btns">
            <button type="button" className="btn" onClick={() => setPaso('')}>Cancelar</button>
            <button className="btn primary" disabled={!v.trim()}>{paso === 'tomar' ? 'Guardar' : 'Pedir confirmación en terreno'}</button>
          </div>
        </form>
      )}
      <details>
        <summary>Historial</summary>
        <ol>{c.historial.map((h, i) => <li key={i}>{h.hora} · <b>{h.quien}</b>: {h.que}</li>)}</ol>
      </details>
    </li>
  )
}

export function SeguridadOficina({ casos, cuadrillas, cwps, run }) {
  const vivos = casos.filter(abierto).sort((a, b) => Number(b.grave) - Number(a.grave))
  const cerrados = casos.filter((c) => !abierto(c))
  // Varios avisos en el mismo paquete dicen algo del frente completo, no de una tarea
  const repetidos = cwps.map((p) => ({ ...p, n: casos.filter((c) => c.cwp === p.id).length })).filter((p) => p.n > 1)
  return (
    <section className="card segu">
      <h3>Seguridad en terreno</h3>
      <p className="muted">Lo que avisan los capataces, con el botón, por voz o con los lentes. Una tarea detenida solo se retoma cuando tú dices qué se hizo y el capataz lo confirma mirando el lugar.</p>
      {repetidos.map((p) => <p key={p.id} className="seg-repite"><b>{p.n} avisos en {p.nombre}.</b> Conviene revisar el frente completo, no solo cada tarea.</p>)}
      {vivos.length ? <ul className="seg-lista">{vivos.map((c) => <Caso key={c.id} c={c} cuadrillas={cuadrillas} run={run} />)}</ul> : <p>No hay avisos abiertos.</p>}
      {cerrados.length > 0 && (
        <details>
          <summary>Controlados ({cerrados.length})</summary>
          <ul className="seg-lista">{cerrados.map((c) => <Caso key={c.id} c={c} cuadrillas={cuadrillas} run={run} />)}</ul>
        </details>
      )}
    </section>
  )
}
