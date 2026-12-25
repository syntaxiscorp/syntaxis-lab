import React from 'react'
import { fecha, pct } from './lib.js'

// Lo que respalda cada partida del estado de pago, tarea por tarea, para que el mandante lo abra antes de aprobar,
// observar o rechazar: fotos de terreno y documentos (PDF o fotos de protocolos)
export const llego = (url) => Boolean(url) && !url.startsWith('falta:')
const abrir = (lista, i) => window.dispatchEvent(new CustomEvent('verfoto', { detail: { ...lista[i], lista, i } }))
// Los documentos que la demo trae cargados se arman al abrirlos, iguales a los de la carpeta del estado de pago
const deEjemplo = (s, cual, nombre) => ({
  clave: `${cual.id || cual.step}|${nombre}`, nombre: `${nombre}.pdf`, tipo: 'pdf',
  crear: async () => (await import('./edpZip.js')).ejemploPdf(s, cual),
})
const cuando = (f) => [f.fecha && fecha(f.fecha), f.hora].filter(Boolean).join(' ')

// Lo que exige el contrato en cada estado de pago, no por partida
export function DocumentosContrato({ s }) {
  const docs = s.cumplimiento.map((c) => ({ ...c, abrir: c.archivos.filter((a) => llego(a.url)).map((a) => ({ ...a, texto: `${c.documento} · ${a.nombre}` })) }))
  for (const c of docs) if (!c.abrir.length && c.ejemplo) c.abrir = [{ ...deEjemplo(s, { id: c.id }, c.documento), texto: `${c.documento} · documento de ejemplo` }]
  const lista = docs.flatMap((c) => c.abrir)
  for (const a of lista) a.grupo = 'del contrato'
  return (
    <section className="card resp" aria-labelledby="docs-contrato">
      <h3 id="docs-contrato">Documentos del contrato</h3>
      <ul className="resp-docs">
        {docs.map((c) => (
          <li key={c.id}>
            {c.abrir.map((a, i) => (
              <button key={i} className="btn sm" onClick={() => abrir(lista, lista.indexOf(a))}>
                Abrir {c.documento}{c.abrir.length > 1 && ` (${i + 1})`}
              </button>
            ))}
            {!c.abrir.length && <span>{c.documento}: {c.estado === 'ok' ? 'cargado, el archivo no se puede abrir en este equipo' : 'falta, aún no lo cargan'}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Respaldos({ linea, s }) {
  const tareas = linea.respaldos.map((r) => ({
    ...r, archivos: r.archivos || [], imagenes: r.imagenes || [],
    ejemplos: r.archivos?.length ? [] : (r.ejemplos || []).map((d) => ({ ...deEjemplo(s, { step: r.step, documento: d }, d), documento: d })),
  }))
  const con = tareas.filter((r) => r.imagenes.length || r.archivos.length || r.docs.length)
  const sin = tareas.filter((r) => !con.includes(r))
  const lista = con.flatMap((r) => [
    ...r.imagenes.map((f) => ({ ...f, texto: [r.nombre, cuando(f), f.texto].filter(Boolean).join(' · ') })),
    ...r.archivos.map((a) => ({ ...a, texto: `${r.nombre} · ${a.nombre}` })),
    ...r.ejemplos.map((a) => ({ ...a, texto: `${r.nombre} · ${a.documento} · documento de ejemplo` })),
  ]).filter((x) => x.crear || llego(x.url))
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
            {r.ejemplos.map((a) => (
              <li key={a.clave}>
                <button className="btn sm" onClick={() => abrir(lista, lista.findIndex((x) => x.clave === a.clave))}>
                  Abrir {a.documento}
                </button>
              </li>
            ))}
            {r.archivos.length === 0 &&
              r.docs.filter((d) => !r.ejemplos.some((a) => a.documento === d)).map((d) => (
                <li key={d}>{d}: {r.imagenes.length ? 'no llegó como PDF, revisa las fotos de arriba' : 'registrado por oficina técnica, sin archivo para abrir'}</li>
              ))}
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
