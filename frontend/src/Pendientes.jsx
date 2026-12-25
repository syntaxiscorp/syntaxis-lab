import React, { useEffect, useRef, useState } from 'react'
import { post } from './lib.js'
import { useFocoDentro } from './foco.js'
import { NIVEL, borradorPedido, hablaDePlata, semaforo } from './pendientes.js'

const MARCA = { bien: '✓', atencion: '!', critico: '✕' }

// Estado de la obra de un vistazo. Cada luz lleva a lo que hay que resolver
export function Semaforo({ s, ir }) {
  return (
    <section className="semaforo" aria-label="Semáforo de la obra">
      {semaforo(s).map((l) => (
        <button key={l.id} className={'luz ' + l.nivel} onClick={() => ir(l.ir)}>
          <i aria-hidden="true">{MARCA[l.nivel]}</i>
          <span className="luz-t">{l.titulo} <em>{NIVEL[l.nivel]}</em></span>
          <b>{l.frase}</b>
          <small>{l.detalle}</small>
        </button>
      ))}
    </section>
  )
}

// Escribirle a una cuadrilla por un pendiente: el mensaje viene escrito y se puede cambiar antes de mandarlo.
// pedido: { titulo, step, chat, texto, aviso | cnc }
export function PedirCuadrilla({ s, pedido, run, onClose, onListo }) {
  const chats = s.cuadrillas.flatMap((c) => c.turnos.filter((t) => s.chats[`${c.id}-${t.id}`]).map((t) => ({ id: `${c.id}-${t.id}`, nombre: `${t.capataz}, ${c.nombre}` })))
  const [chat, setChat] = useState(pedido.chat || chats[0].id)
  const [texto, setTexto] = useState(() => borradorPedido(s, { ...pedido, chat: pedido.chat || chats[0].id }))
  const [error, setError] = useState('')
  const [mandando, setMandando] = useState(false)
  const tocado = useRef(false)
  const caja = useRef(null)
  const cerrar = useRef(onClose)
  cerrar.current = onClose
  useFocoDentro(caja)
  useEffect(() => {
    const antes = document.activeElement
    caja.current.querySelector('textarea').focus()
    const esc = (e) => e.key === 'Escape' && cerrar.current()
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', esc)
      antes?.focus?.()
    }
  }, [])
  const elegir = (id) => {
    setChat(id)
    if (!tocado.current) setTexto(borradorPedido(s, { ...pedido, chat: id }))
  }
  const mandar = async (e) => {
    e.preventDefault()
    if (mandando) return
    if (!texto.trim()) return setError('Escribe qué necesitas de la cuadrilla.')
    if (hablaDePlata(texto)) return setError('El capataz no ve montos ni el estado de pago. Quita esa parte del mensaje.')
    setMandando(true)
    const r = await run(() => post('/api/pendiente/pedir', { chat, texto, aviso: pedido.aviso, cnc: pedido.cnc }))
    setMandando(false)
    if (!r?.ok) return setError('No se pudo mandar. Prueba de nuevo.')
    onListo(`Rito le escribió a ${r.a} por su chat.`)
    onClose()
  }
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form ref={caja} className="sheet pedir" role="dialog" aria-modal="true" aria-labelledby="pedir-t" onSubmit={mandar}>
        <h3 id="pedir-t">Pedir a la cuadrilla</h3>
        <p className="muted">{pedido.titulo}</p>
        <label htmlFor="pedir-a">Para</label>
        <select id="pedir-a" value={chat} onChange={(e) => elegir(e.target.value)}>
          {chats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <label htmlFor="pedir-texto">Mensaje</label>
        <textarea id="pedir-texto" rows={5} maxLength={600} value={texto} aria-describedby="pedir-ayuda" aria-invalid={Boolean(error)}
          onChange={(e) => { tocado.current = true; setError(''); setTexto(e.target.value) }} />
        <small id="pedir-ayuda" className="muted">Le llega a su chat y suena en su teléfono.</small>
        {error && <p className="voz-error" role="alert">{error}</p>}
        <div className="row-btns">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" disabled={mandando}>{mandando ? 'Mandando…' : 'Mandar'}</button>
        </div>
      </form>
    </div>
  )
}
