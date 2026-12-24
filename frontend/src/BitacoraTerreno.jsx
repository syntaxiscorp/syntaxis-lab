import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { filtrar, porDia, tipoDeArchivo } from './bitacora.js'

// Todo lo que mandaron los capataces, en una línea de tiempo por día: textos, notas de voz, fotos, videos y
// documentos, con la tarea a la que quedó anotado. Se guarda en cloudflare/bitacora.js
const TIPOS = [
  ['', 'Todo'],
  ['foto', 'Fotos'],
  ['video', 'Videos'],
  ['audio', 'Audios'],
  ['texto', 'Textos'],
  ['documento', 'Documentos'],
]
const ESTADOS = {
  pendiente: ['Por validar', 'warn'],
  validada: ['Validado', 'ok'],
  auto: ['Validado', 'ok'],
  rechazada: ['No validado', 'warn'],
  esperando_capataz: ['Falta elegir la tarea', 'warn'],
  cnc: ['Sin avance', 'warn'],
  propuesta: ['Tarea nueva propuesta', ''],
  seguridad: ['Aviso de seguridad', 'warn'],
}
const quien = (cuadrillas, capataz) => {
  const [c, t] = capataz.split('-')
  const x = cuadrillas.find((y) => y.id === c)
  const turno = x?.turnos.find((y) => y.id === t)
  return turno
    ? { nombre: turno.capataz, detalle: `${x.nombre}, turno ${t === 'D' ? 'día' : 'noche'}` }
    : { nombre: capataz, detalle: '' }
}
const hora = (t) => new Date(t).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })
const verFoto = (url, texto) => window.dispatchEvent(new CustomEvent('verfoto', { detail: { url, texto } }))

function Archivos({ r, nombre }) {
  const url = (a) => window.__ritoBitacora.archivo(r.id, a.n)
  const de = (tipo) => r.archivos.filter((a) => tipoDeArchivo(a) === tipo)
  const fotos = de('foto')
  const pie = `${nombre}, ${hora(r.t)}${r.resultado?.tarea ? `: ${r.resultado.tarea}` : ''}`
  const faltan = r.total - r.archivos.length
  return (
    <>
      {fotos.length + de('video').length > 0 && (
        <div className="bit-medios">
          {fotos.map((a, i) => (
            <button key={a.n} onClick={() => verFoto(url(a), pie)} aria-label={`Ampliar foto ${i + 1} de ${pie}`}>
              <img src={url(a)} alt="" loading="lazy" />
            </button>
          ))}
          {de('video').map((a) => (
            <video key={a.n} src={url(a)} controls playsInline preload="metadata" aria-label={`Video de ${pie}`} />
          ))}
        </div>
      )}
      {de('documento').map((a) => (
        <a key={a.n} href={url(a)} download={a.nombre}>
          Descargar {a.nombre}
        </a>
      ))}
      {faltan > 0 && (
        <small className="muted">
          {faltan === 1
            ? 'Falta 1 archivo: viene en camino o no se pudo guardar.'
            : `Faltan ${faltan} archivos: vienen en camino o no se pudieron guardar.`}
        </small>
      )}
    </>
  )
}

function Reporte({ r, cuadrillas }) {
  const { nombre, detalle } = quien(cuadrillas, r.capataz)
  const audios = r.archivos.filter((a) => tipoDeArchivo(a) === 'audio')
  const x = r.resultado
  const [estado, clase] = ESTADOS[x?.estado] || []
  return (
    <li>
      <div className="bit-quien">
        <time dateTime={new Date(r.t).toISOString()}>{hora(r.t)}</time>
        <b>{nombre}</b>
        <small className="muted">{detalle}</small>
      </div>
      {(x?.tarea || estado) && (
        <div className="chips">
          {x.tarea && (
            <span>
              {x.tarea}
              {Number.isFinite(x.avance) && `, ${Math.round(x.avance * 100)}%`}
            </span>
          )}
          {estado && <span className={clase}>{estado}</span>}
        </div>
      )}
      {r.texto && <p>{r.texto}</p>}
      {(audios.length > 0 || r.voz || r.segundos > 0) && (
        <div className="bit-voz">
          {audios.map((audio) => (
            <audio
              key={audio.n}
              controls
              preload="none"
              src={window.__ritoBitacora.archivo(r.id, audio.n)}
              aria-label={`Nota de voz de ${nombre}, ${hora(r.t)}`}
            />
          ))}
          <p>{r.voz ? `“${r.voz}”` : <span className="muted">Nota de voz sin transcripción</span>}</p>
        </div>
      )}
      <Archivos r={r} nombre={nombre} />
      {x?.respuesta && (
        <details>
          <summary>Última respuesta al capataz</summary>
          <p>{x.respuesta.replace(/\*\*/g, '')}</p>
        </details>
      )}
    </li>
  )
}

function Clave({ alEntrar }) {
  const [clave, setClave] = useState('')
  const [falla, setFalla] = useState('')
  const enviar = async (e) => {
    e.preventDefault()
    setFalla('')
    const ok = await window.__ritoBitacora.entrar(clave).catch(() => null)
    if (ok) return alEntrar()
    return setFalla(ok === null ? 'No hay conexión. Inténtalo de nuevo.' : 'La clave no es correcta.')
  }
  return (
    <form className="bit-clave" onSubmit={enviar}>
      <label>
        Clave de oficina técnica
        <input
          type="password"
          autoComplete="current-password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
        />
      </label>
      <button className="btn primary" disabled={!clave}>
        Ver bitácora
      </button>
      {falla && <p role="alert">{falla}</p>}
    </form>
  )
}

export default function BitacoraTerreno({ cuadrillas }) {
  const [reportes, setReportes] = useState(null)
  const [sigue, setSigue] = useState(null)
  const [conClave, setConClave] = useState(false)
  const [falla, setFalla] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [capataz, setCapataz] = useState('')
  const [tipo, setTipo] = useState('')
  const [buscar, setBuscar] = useState('')
  const [sinServicio, setSinServicio] = useState(false)
  const paginas = useRef(1)
  const vuelta = useRef(0)

  // Vuelve a pedir todo lo que está a la vista: un reporte sin internet puede entrar con hora antigua, y uno viejo
  // puede cambiar de estado
  const refrescar = useCallback(async () => {
    const mia = ++vuelta.current
    try {
      if (!window.__ritoBitacora) return setSinServicio(true)
      const todos = []
      let cursor = null
      for (let i = 0; i < paginas.current; i++) {
        const r = await window.__ritoBitacora.listar(cursor)
        if (mia !== vuelta.current) return undefined // partió otra más nueva
        setConClave(!!r.conClave)
        setSinServicio(!!r.sinServicio)
        if (!r.reportes) return setFalla(false)
        todos.push(...r.reportes)
        cursor = r.sigue
        if (!cursor) break
      }
      setFalla(false)
      setReportes(todos)
      return setSigue(cursor)
    } catch {
      return mia === vuelta.current && setFalla(true)
    }
  }, [])
  useEffect(() => {
    refrescar()
    const f = () => !document.hidden && refrescar()
    const id = setInterval(f, 15000)
    const eventos = [
      [window, 'rito-bitacora'],
      [window, 'edp-vivo'],
      [document, 'visibilitychange'],
    ]
    eventos.forEach(([o, e]) => o.addEventListener(e, f))
    return () => {
      clearInterval(id)
      eventos.forEach(([o, e]) => o.removeEventListener(e, f))
    }
  }, [refrescar])

  const anteriores = async () => {
    setCargando(true)
    paginas.current += 1
    await refrescar()
    setCargando(false)
  }

  const capataces = useMemo(
    () => cuadrillas.flatMap((c) => c.turnos.map((t) => ({ id: `${c.id}-${t.id}`, nombre: t.capataz }))),
    [cuadrillas],
  )
  const vistos = filtrar(reportes || [], { capataz, tipo, buscar }, (id) => quien(cuadrillas, id).nombre)
  const conFiltro = !!(capataz || tipo || buscar.trim())
  return (
    <div className="card">
      <div className="card-h">
        <h3>Bitácora de terreno</h3>
      </div>
      <p className="muted">
        Todo lo que mandan los capataces, con su hora y su tarea. Se guarda 90 días. Lo reportado sin internet aparece
        cuando vuelve la señal, con la hora en que se hizo.
      </p>
      {conClave && <Clave alEntrar={refrescar} />}
      {falla && (
        <p role="status">
          {reportes ? 'Sin conexión: puede faltar lo último.' : 'No se pudo abrir la bitácora. Reintentando…'}
        </p>
      )}
      {sinServicio && <p>Esta versión no guarda bitácora. Está disponible en la versión publicada.</p>}
      {!conClave && !sinServicio && reportes === null && !falla && <p role="status">Abriendo la bitácora…</p>}
      {!conClave && reportes?.length === 0 && (
        <p>Todavía no hay reportes. Aparecen acá apenas un capataz manda un texto, un audio, una foto o un video.</p>
      )}
      {!conClave && reportes?.length > 0 && (
        <>
          <div className="bit-filtros">
            <label>
              Capataz
              <select value={capataz} onChange={(e) => setCapataz(e.target.value)}>
                <option value="">Todos</option>
                {capataces.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Buscar
              <input
                type="search"
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                placeholder="Tarea o algo que se dijo"
              />
            </label>
            <fieldset className="bit-tipos">
              <legend>Mostrar</legend>
              {TIPOS.map(([id, texto]) => (
                <button key={id} className="btn" aria-pressed={tipo === id} onClick={() => setTipo(id)}>
                  {texto}
                </button>
              ))}
            </fieldset>
          </div>
          {porDia(vistos).map(({ dia, titulo, reportes: rs }) => (
            <section key={dia} aria-label={titulo}>
              <h4 className="bit-dia">
                {titulo} <small className="muted">{rs.length === 1 ? '1 reporte' : `${rs.length} reportes`}</small>
              </h4>
              <ol className="bit-lista">
                {rs.map((r) => (
                  <Reporte key={r.id} r={r} cuadrillas={cuadrillas} />
                ))}
              </ol>
            </section>
          ))}
          {!vistos.length && (
            <p role="status">Nada coincide con ese filtro{sigue ? ' en los reportes cargados' : ''}.</p>
          )}
          {sigue && (
            <button className="btn" onClick={anteriores} disabled={cargando}>
              {cargando ? 'Cargando…' : conFiltro ? 'Buscar en reportes anteriores' : 'Ver reportes anteriores'}
            </button>
          )}
        </>
      )}
    </div>
  )
}
