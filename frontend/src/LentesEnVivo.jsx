import React, { useEffect, useRef, useState } from 'react'
import { abrirMicrofono, crearParlante, esAudio } from './sonido.js'

// Los capataces que tienen lentes enrolados y lo que ve su cámara, en vivo y con sonido.
// Oficina técnica puede hablarle; lo escucha en los lentes. Nada se guarda.
// El servidor está en cloudflare/en-vivo.js
const MOTIVOS = {
  4404: 'Ya no está transmitiendo.',
  4410: 'Terminó la transmisión.',
  4429: 'Ya hay 5 personas mirando esta cámara.',
}
const sala = () => new URLSearchParams(window.location.search).get('sala') || 'obra-demo'
function abrir(datos) {
  const u = new URL('/api/lentes', import.meta.env.VITE_API_BASE || window.location.origin)
  u.protocol = u.protocol === 'http:' ? 'ws:' : 'wss:'
  u.search = new URLSearchParams({ sala: sala(), ...datos })
  return new WebSocket(u.href)
}

// Quién tiene lentes y quién transmite ahora; null mientras no se sabe
export function useLentesEnrolados() {
  const [lentes, setLentes] = useState(null)
  const [sinServicio, setSinServicio] = useState(false)
  useEffect(() => {
    let w,
      t,
      espera = 2000,
      fallas = 0,
      vive = true
    const conectar = () => {
      w = abrir({ rol: 'lista' })
      w.onmessage = (m) => {
        espera = 2000
        fallas = 0
        setSinServicio(false)
        setLentes(JSON.parse(m.data).lentes)
      }
      w.onclose = () => {
        if (!vive) return
        if (++fallas > 1) setSinServicio(true)
        t = setTimeout(conectar, espera)
        espera = Math.min(espera * 2, 60000)
      }
    }
    conectar()
    return () => {
      vive = false
      clearTimeout(t)
      w.close()
    }
  }, [])
  return { lentes, sinServicio }
}

const quien = (cuadrillas, capataz) => {
  const [c, t] = capataz.split('-')
  const cuadrilla = cuadrillas.find((x) => x.id === c)
  const turno = cuadrilla?.turnos.find((x) => x.id === t)
  return turno && { nombre: turno.capataz, detalle: `${cuadrilla.nombre}, turno ${t === 'D' ? 'día' : 'noche'}` }
}

export default function LentesEnVivo({ lentes, sinServicio, cuadrillas }) {
  const [viendo, setViendo] = useState('') // capataz
  const [estado, setEstado] = useState('entrando') // entrando, vivo, quieto
  const [aviso, setAviso] = useState('')
  const [cuadro, setCuadro] = useState('')
  const ws = useRef(null)
  const ultimo = useRef(0)
  const parlante = useRef(null)
  const microfono = useRef(null) // función que lo cierra
  const [sinSonido, setSinSonido] = useState(false)
  const [oye, setOye] = useState(false) // ya llegó sonido del terreno
  const [mic, setMic] = useState('') // '', pidiendo, abierto
  const [hablando, setHablando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [falla, setFalla] = useState('')
  const [reporta, setReporta] = useState(false) // el capataz está contando algo a Rito
  const pedido = useRef(0)

  const callar = () => {
    pedido.current++
    microfono.current?.()
    microfono.current = null
    setMic('')
    setHablando(false)
    setOcupado(false)
  }
  const cortarSonido = () => {
    callar()
    parlante.current?.cerrar()
    parlante.current = null
  }
  // El micrófono se abre solo con un clic, y se cierra al dejar de mirar o al ocultar la pestaña
  const hablar = async () => {
    if (mic) return callar()
    const n = ++pedido.current
    setFalla('')
    setMic('pidiendo')
    try {
      const cerrar = await abrirMicrofono({
        alTrozo: (b) => ws.current?.readyState === WebSocket.OPEN && ws.current.send(b),
        alHablar: (si) => {
          setHablando(si)
          if (!si) setOcupado(false)
        },
        alCortarse: () => {
          callar()
          setFalla('Se desconectó el micrófono. Conéctalo y vuelve a apretar Hablar.')
        },
      })
      if (n !== pedido.current) return cerrar()
      microfono.current = cerrar
      setMic('abierto')
    } catch (e) {
      if (n !== pedido.current) return undefined
      setMic('')
      setFalla(
        e.name === 'NotAllowedError'
          ? 'El navegador no tiene permiso para usar el micrófono. Autorízalo en el candado junto a la dirección.'
          : 'No se pudo abrir el micrófono. Revisa que esté conectado y vuelve a intentarlo.',
      )
    }
    return undefined
  }

  const salir = () => {
    const w = ws.current
    ws.current = null
    w?.close()
    cortarSonido()
    setViendo('')
    setCuadro('')
  }
  useEffect(
    () => () => {
      const w = ws.current
      ws.current = null
      w?.close()
      pedido.current++
      microfono.current?.()
      parlante.current?.cerrar()
    },
    [],
  )
  useEffect(
    () => () => {
      if (cuadro) URL.revokeObjectURL(cuadro)
    },
    [cuadro],
  )
  useEffect(() => {
    if (!viendo) return undefined
    const t = setInterval(() => {
      if (Date.now() - ultimo.current > 4000) setEstado('quieto')
    }, 1000)
    return () => clearInterval(t)
  }, [viendo])

  const ver = (capataz, nombre) => {
    salir()
    setAviso('')
    setFalla('')
    setOye(false)
    setReporta(false)
    setEstado('entrando')
    parlante.current = crearParlante()
    parlante.current.silenciar(sinSonido)
    setViendo(capataz)
    ultimo.current = Date.now()
    const w = abrir({ rol: 've', capataz })
    w.binaryType = 'arraybuffer'
    ws.current = w
    w.onmessage = (m) => {
      if (ws.current !== w) return
      if (m.data === 'ocupado') return setOcupado(true)
      if (typeof m.data === 'string') return setReporta(m.data === 'reporte:1')
      if (esAudio(m.data)) {
        setOye(true)
        return parlante.current?.tocar(m.data)
      }
      ultimo.current = Date.now()
      setEstado('vivo')
      setCuadro(URL.createObjectURL(new Blob([m.data], { type: 'image/jpeg' })))
    }
    w.onclose = (c) => {
      if (ws.current !== w) return
      setAviso(`${nombre}: ${MOTIVOS[c.code] || 'se cortó la conexión. Espera un momento y vuelve a entrar.'}`)
      salir()
    }
  }
  // Con la pestaña oculta nadie mira: se corta para no gastar los datos del teléfono y sigue sola al volver
  const cerrarMic = useRef(null)
  cerrarMic.current = callar
  const verRef = useRef(null)
  verRef.current = ver
  const nombreViendo = viendo && quien(cuadrillas, viendo)?.nombre
  useEffect(() => {
    if (!viendo) return undefined
    let t
    const f = () => {
      clearTimeout(t)
      if (document.hidden) {
        cerrarMic.current() // el micrófono no espera: nadie debe seguir oyendo una oficina que cree haber cerrado
        t = setTimeout(() => {
          const w = ws.current
          ws.current = null
          w?.close()
          cortarSonido()
        }, 5000)
      } else if (!ws.current) verRef.current(viendo, nombreViendo)
    }
    document.addEventListener('visibilitychange', f)
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', f)
    }
  }, [viendo, nombreViendo])
  // Pide el siguiente cuadro recién cuando este ya se dibujó: con mala conexión se saltan cuadros en vez de atrasarse
  const seguir = () => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send('ok')
  }

  const lista = (lentes || []).map((l) => ({ ...l, ...quien(cuadrillas, l.capataz) })).filter((l) => l.nombre)
  const actual = viendo && quien(cuadrillas, viendo)
  return (
    <div className="card lentes-vivo">
      <div className="card-h">
        <h3>Capataces con lentes</h3>
      </div>
      <p className="muted">
        Mira y escucha lo que pasa donde está el capataz, y háblale: te oye en los lentes. Él decide cuándo transmitir
        desde su teléfono. Ni el video ni el sonido se guardan.
      </p>
      {sinServicio ? (
        <p role="status">No se pudo conectar con el video en vivo. Reintentando…</p>
      ) : (
        lentes === null && <p role="status">Buscando lentes conectados…</p>
      )}
      {lentes && !lista.length && (
        <p role="status">
          Ningún capataz tiene lentes todavía. Aparecen acá cuando los conecta en la app, en «Usar lentes».
        </p>
      )}
      {lista.length > 0 && (
        <ul className="lentes-lista">
          {lista.map((l) => (
            <li key={l.capataz}>
              <span>
                <b>{l.nombre}</b>
                <small className="muted">{l.detalle}</small>
              </span>
              {l.transmite ? (
                <span className="chip-vivo">
                  <span className="punto" aria-hidden="true" />
                  Transmitiendo
                </span>
              ) : (
                <small className="muted">No está transmitiendo</small>
              )}
              {viendo === l.capataz ? (
                <b>Mirando</b>
              ) : (
                <button
                  className="btn primary"
                  disabled={!l.transmite}
                  onClick={() => ver(l.capataz, l.nombre)}
                  aria-label={`Ver a ${l.nombre} en vivo`}
                >
                  Ver en vivo
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {aviso && (
        <p className="lentes-aviso" role="status">
          {aviso}
        </p>
      )}
      {actual && (
        <div className="lentes-controles">
          <button className="btn primary" onClick={hablar} disabled={mic === 'pidiendo'}>
            {mic === 'abierto' ? 'Dejar de hablar' : mic ? 'Abriendo micrófono…' : 'Hablar'}
          </button>
          <button
            className="btn"
            onClick={() => {
              parlante.current?.silenciar(!sinSonido)
              setSinSonido(!sinSonido)
            }}
          >
            {sinSonido ? 'Escuchar terreno' : 'Silenciar terreno'}
          </button>
          <button className="btn" onClick={salir}>
            Dejar de ver a {actual.nombre}
          </button>
        </div>
      )}
      {actual && (
        <p className="lentes-voz" role="status">
          {falla ||
            (estado !== 'vivo' && cuadro
              ? 'Sin señal del teléfono: puede que no te escuche.'
              : reporta
                ? `${actual.nombre} está haciendo un reporte. Te escucha cuando termine.`
                : ocupado
                  ? 'Otra persona de oficina le está hablando. Espera a que termine.'
                  : mic === 'abierto'
                    ? 'Micrófono abierto: habla cuando quieras.'
                    : sinSonido
                      ? 'Silenciaste el sonido del terreno.'
                      : oye
                        ? 'Escuchas lo que pasa en terreno.'
                        : 'Todavía no llega sonido desde los lentes.')}
          {/* Cambia con cada palabra: no se lee en voz alta */}
          {mic === 'abierto' && hablando && !reporta && !ocupado && (
            <span aria-hidden="true"> Se está mandando tu voz.</span>
          )}
        </p>
      )}
      {actual && (
        <div className="lentes-pantalla">
          {cuadro && (
            <img
              src={cuadro}
              alt={`Lo que ve ${actual.nombre} ahora`}
              className={estado === 'quieto' ? 'quieta' : ''}
              onLoad={seguir}
              onError={seguir}
            />
          )}
          {estado !== 'vivo' && (
            <p role="status">
              {cuadro ? 'La imagen se detuvo. Esperando señal del teléfono…' : 'Esperando la imagen…'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
