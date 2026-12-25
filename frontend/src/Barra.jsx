import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { buscarEn, indice } from './buscar.js'
import { notificaciones, pendientes } from './pendientes.js'
import { abrirArchivo } from './Respaldos.jsx'

const Trazo = ({ d }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const LUPA = 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5'
const CAMPANA = 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0'

// Cierra un panel al tocar afuera, al salir con Tab o con Escape
function useCerrar(caja, abierto, cerrar) {
  const f = useRef(cerrar)
  f.current = cerrar
  useEffect(() => {
    if (!abierto) return
    const fuera = (e) => !caja.current?.contains(e.target) && f.current(false)
    const esc = (e) => e.key === 'Escape' && f.current(true)
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('focusin', fuera)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('focusin', fuera)
      window.removeEventListener('keydown', esc)
    }
  }, [abierto, caja])
}

// Barra de filtros común: buscador y, si hay, opciones con su cantidad
export function Filtros({ etiqueta, q, setQ, opciones = [], valor = '', setValor, visibles, total, nota = '', activo: otro = false, alLimpiar, children }) {
  const id = useId()
  const activo = Boolean(q.trim() || valor || otro)
  return (
    <div className="filtros" role="search" aria-label={etiqueta}>
      <div className="filtros-q">
        <Trazo d={LUPA} />
        <input id={id} type="search" value={q} placeholder={etiqueta} aria-label={etiqueta} onChange={(e) => setQ(e.target.value)} />
      </div>
      {children}
      {opciones.length > 1 && (
        <div className="filtros-op">
          {opciones.map((o) => <button key={o.id} aria-pressed={valor === o.id} onClick={() => setValor(valor === o.id ? '' : o.id)}>{o.texto} <b>{o.n}</b></button>)}
        </div>
      )}
      <small role="status" className="muted">{activo ? (visibles || nota ? [`${visibles} de ${total}`, nota].filter(Boolean).join(', ') : 'Nada coincide') : ''}</small>
      {activo && <button className="link" onClick={() => { setQ(''); setValor?.(''); alLimpiar?.(); document.getElementById(id)?.focus() }}>Limpiar</button>}
    </div>
  )
}

const POR_GRUPO = 5
function Buscador({ s, rol, ir }) {
  const [q, setQ] = useState('')
  const [abierto, setAbierto] = useState(false)
  const caja = useRef(null)
  const campo = useRef(null)
  useCerrar(caja, abierto, (conFoco) => { setAbierto(false); if (conFoco) campo.current?.focus() })
  const buscando = abierto && q.trim().length > 1
  const lista = useMemo(() => (buscando ? indice(s, rol) : []), [s, rol, buscando])
  const halladas = buscando ? buscarEn(lista, q) : []
  const grupos = [...new Set(halladas.map((x) => x.grupo))].map((g) => ({ g, xs: halladas.filter((x) => x.grupo === g) }))
  const elegir = (x) => {
    setAbierto(false)
    if (x.archivo) { campo.current?.focus(); abrirArchivo([x.archivo], 0) } else ir(x.ir)
  }
  // Flechas para bajar y subir por los resultados
  const mover = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    const bs = [...caja.current.querySelectorAll('.pop button')]
    if (!bs.length) return setAbierto(true)
    e.preventDefault()
    const i = bs.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)
    if (i < 0) campo.current.focus()
    else bs[Math.min(i, bs.length - 1)].focus()
  }
  const texto = rol === 'mandante' ? 'Buscar partida o documento' : 'Buscar tarea, partida, cuadrilla o documento'
  return (
    <div ref={caja} className="buscador" role="search" aria-label="Buscar en la obra" onKeyDown={mover}>
      <Trazo d={LUPA} />
      <input ref={campo} type="search" value={q} placeholder={texto} aria-label={texto} onClick={() => setAbierto(true)}
        onChange={(e) => { setQ(e.target.value); setAbierto(true) }}
        onKeyDown={(e) => { if (e.key === 'Enter' && halladas.length) elegir(grupos[0].xs[0]) }} />
      {buscando && (
        <div className="pop">
          <p className="muted" role="status">{halladas.length ? `${halladas.length} ${halladas.length === 1 ? 'resultado' : 'resultados'}` : `Nada coincide con «${q.trim()}».`}</p>
          {grupos.map(({ g, xs }) => (
            <section key={g} aria-label={g}>
              <h3>{g}</h3>
              <ul>{xs.slice(0, POR_GRUPO).map((x) => <li key={x.clave}><button onClick={() => elegir(x)}><b>{x.titulo}</b><small>{x.detalle}</small></button></li>)}</ul>
              {xs.length > POR_GRUPO && <small className="muted">Hay {xs.length - POR_GRUPO} más. Escribe otra palabra para acotar.</small>}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

const SALA = new URLSearchParams(window.location.search).get('sala') || 'obra-demo'
const huella = (x) => `${x.id}|${x.hora || ''}`
function Campana({ s, rol, ir }) {
  const quien = rol === 'mandante' ? 'mandante' : 'obra'
  const clave = `rito-vistas-${quien}-${SALA}`
  const lista = notificaciones(s, rol)
  // La primera vez, las novedades antiguas ya cuentan como vistas; lo que falta resolver no
  const [vistas, setVistas] = useState(() => {
    try { const g = JSON.parse(localStorage.getItem(clave)); if (Array.isArray(g)) return g } catch { /* se parte de cero */ }
    return lista.filter((x) => !x.porResolver).map(huella)
  })
  const [abierto, setAbierto] = useState(false)
  const caja = useRef(null)
  const boton = useRef(null)
  const nuevas = lista.filter((x) => !vistas.includes(huella(x)))
  const cerrar = (conFoco) => {
    setAbierto(false)
    const todas = lista.map(huella)
    setVistas(todas)
    try { localStorage.setItem(clave, JSON.stringify(todas)) } catch { /* sin almacenamiento */ }
    if (conFoco) boton.current?.focus()
  }
  useCerrar(caja, abierto, cerrar)
  const grupos = [['Por resolver', lista.filter((x) => x.porResolver)], ['Novedades', lista.filter((x) => !x.porResolver)]].filter(([, xs]) => xs.length)
  return (
    <div ref={caja} className="campana">
      <button ref={boton} className="btn icon" aria-expanded={abierto} aria-label={`Notificaciones${nuevas.length ? `, ${nuevas.length} ${nuevas.length === 1 ? 'nueva' : 'nuevas'}` : ''}`} onClick={() => (abierto ? cerrar(true) : setAbierto(true))}>
        <Trazo d={CAMPANA} />{nuevas.length > 0 && <em aria-hidden="true">{nuevas.length > 99 ? '99+' : nuevas.length}</em>}
      </button>
      {abierto && (
        <div className="pop" role="region" aria-label="Notificaciones">
          <p className="muted">{lista.some((x) => x.porResolver) ? `${pendientes(lista.filter((x) => x.porResolver).length)} por resolver` : 'No tienes nada por resolver.'}</p>
          {grupos.map(([g, xs]) => (
            <section key={g} aria-label={g}>
              <h3>{g}</h3>
              <ul>{xs.map((x) => (
                <li key={x.id}>
                  <button className={x.grave ? 'grave' : ''} onClick={() => { cerrar(false); ir(x.ir) }}>
                    <span className="pop-t">{nuevas.includes(x) && <span className="tag ok">Nueva</span>}{x.grave && <span className="tag bad">Urgente</span>}{x.hora && <small>{x.hora}</small>}</span>
                    <b>{x.titulo}</b>{x.detalle && <small>{x.detalle}</small>}
                  </button>
                </li>))}</ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Barra({ s, rol, ir }) {
  return (
    <div className="barra">
      <Buscador key={`b${rol === 'mandante'}`} s={s} rol={rol} ir={ir} />
      <Campana key={`c${rol === 'mandante'}`} s={s} rol={rol} ir={ir} />
    </div>
  )
}
