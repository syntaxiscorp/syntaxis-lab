import React from 'react'
import { fecha, pct } from './lib.js'

// Lo que respalda cada partida del estado de pago, tarea por tarea, para que el mandante lo abra antes de aprobar,
// observar o rechazar: fotos de terreno y documentos (PDF o fotos de protocolos)
export const llego = (url) => Boolean(url) && !url.startsWith('falta:')
const abrir = (lista, i) => window.dispatchEvent(new CustomEvent('verfoto', { detail: { ...lista[i], lista, i } }))
const cuando = (f) => [f.fecha && fecha(f.fecha), f.hora].filter(Boolean).join(' ')

export default function Respaldos({ linea }) {
  const tareas = linea.respaldos.map((r) => ({ ...r, archivos: r.archivos || [], imagenes: r.imagenes || [] }))
  const con = tareas.filter((r) => r.imagenes.length || r.archivos.length || r.docs.length)
  const sin = tareas.filter((r) => !con.includes(r))
  const lista = con.flatMap((r) => [
    ...r.imagenes.map((f) => ({ ...f, texto: [r.nombre, cuando(f), f.texto].filter(Boolean).join(' · ') })),
    ...r.archivos.map((a) => ({ ...a, texto: `${r.nombre} · ${a.nombre}` })),
  ]).filter((x) => llego(x.url))
  const ver = (url) => abrir(lista, lista.findIndex((x) => x.url === url))
  return (
    <div className="resp">
      {con.map((r) => (
        <section key={r.step} aria-label={`Respaldos de ${r.nombre}`}>
          <h4>
            {r.nombre} <small className="muted">avanzó {pct(r.delta)} en el período</small>
          </h4>
          {r.imagenes.length > 0 && (
            <ul className="resp-fotos">
              {r.imagenes.map((f, i) => (
                <li key={i}>
                  {llego(f.url) ? (
                    <button onClick={() => ver(f.url)} aria-label={`Ampliar foto ${i + 1} de ${r.nombre}`}>
                      <img src={f.url} alt="" loading="lazy" />
                    </button>
                  ) : (
                    <span className="resp-falta">Esta foto aún no llega a este equipo</span>
                  )}
                  <small className="muted">{cuando(f)}</small>
                </li>
              ))}
            </ul>
          )}
          <ul className="resp-docs">
            {r.archivos.map((a, i) => (
              <li key={i}>
                {llego(a.url) ? (
                  <button className="btn sm" onClick={() => ver(a.url)}>
                    Abrir {a.nombre}
                  </button>
                ) : (
                  <span>
                    {a.nombre}: {a.url ? 'aún no llega a este equipo' : 'pesa mucho para verlo acá, pídelo a oficina técnica'}
                  </span>
                )}
              </li>
            ))}
            {r.archivos.length === 0 &&
              r.docs.map((d) => <li key={d}>{d}: registrado por oficina técnica, sin archivo para abrir</li>)}
          </ul>
        </section>
      ))}
      {sin.length > 0 && (
        <details>
          <summary>{sin.length === 1 ? '1 tarea sin fotos ni documentos' : `${sin.length} tareas sin fotos ni documentos`} para abrir</summary>
          <ul>{sin.map((r) => <li key={r.nombre}>{r.nombre}</li>)}</ul>
          <p className="muted">Si los necesitas, usa «Pedir más respaldo».</p>
        </details>
      )}
    </div>
  )
}
