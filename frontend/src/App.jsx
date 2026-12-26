import React, { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { registerPlugin } from '@capacitor/core'
import Md from './Md.jsx'
import Bim from './Bim.jsx'
import { AgenteBim } from './BimFotos.jsx'
import OrgBalkan from './OrgBalkan.jsx'
import BitacoraTerreno from './BitacoraTerreno.jsx'
import Respaldos, { DocumentosContrato, abrirArchivo } from './Respaldos.jsx'
import { documentosDelContrato, respaldosDe } from './archivos.js'
import { coincide } from './buscar.js'
import Barra, { Filtros } from './Barra.jsx'
import Proyeccion from './Proyeccion.jsx'
import Gantt, { VISTA_GANTT } from './Gantt.jsx'
import { llevarA, pasarFocoAlSiguiente, useFocoDentro } from './foco.js'
import { PedirCuadrilla, Semaforo } from './Pendientes.jsx'
import { TIPOS_PENDIENTE, destinoDeAviso, idAviso, irATarea, listaPendientes, pendientes, pendientesCapataz } from './pendientes.js'
import { INFORMES } from './informes.js'
import { AvisoSeguridad, CasoEnChat, Llamar, SeguridadOficina } from './Seguridad.jsx'
import { abierto } from './standalone/seguridad.js'
import LentesEnVivo, { useLentesEnrolados } from './LentesEnVivo.jsx'
import { avatar, CASCOS } from './avatar.js'
import { POSES, RITO_LOGO, poseDe } from './rito.js'
import { VARIABLES, PRESETS, escenario, tornado } from './whatif.js'
import { api, clp, css, descargar, edpPdf, enTelefono, fecha, minus, mm, nombreEdp, num, pct, post, shortModel, stream } from './lib.js'
import { ACEPTA, tipoDe } from './standalone/adjuntos.js'
import { respuestaParcial } from './standalone/vivo.js'
import { alHablar, callar, hablar, prepararVoz } from './hablar.js'
import { reloj, useNotaDeVoz, vozDisponible, vozTranscribe } from './voz.js'
import { activarAvisosSupervisor, avisarCapataz, avisarSupervisor, avisosSupervisorActivos, ponerNumero, prepararAvisos } from './avisos.js'

// La app Android (Capacitor) es solo Rito para el capataz: una IA para marcar avances.
// En la web se puede ver igual con ?capataz o compilando con VITE_SOLO_CAPATAZ=1.
const NATIVA = Boolean(window.Capacitor?.isNativePlatform?.())
const SOLO_CAPATAZ = NATIVA || import.meta.env.VITE_SOLO_CAPATAZ === '1' || new URLSearchParams(window.location.search).has('capataz')
if (SOLO_CAPATAZ) document.title = 'Rito' // el de la web habla del estado de pago

// Prueba de los lentes Meta: solo existe en la app "Rito Lentes" (movil/lentes.mjs)
const Lentes = NATIVA && window.Capacitor.isPluginAvailable?.('Lentes') ? registerPlugin('Lentes') : null

const Ctx = createContext(null)
const useApp = () => useContext(Ctx)

/* ------------------------------------------------------------ íconos (SVG simples) */
const I = {
  hard: 'M3 18h18M5 18v-3a7 7 0 0 1 14 0v3M12 8V5M9 11V8.5M15 11V8.5',
  office: 'M4 20V6l8-3 8 3v14M9 20v-5h6v5M8 9h2M14 9h2M8 12h2M14 12h2',
  client: 'M7 3h7l4 4v14H7zM14 3v4h4M9.5 12h6M9.5 15.5h6M9.5 9h2',
  chart: 'M4 20V4M4 20h16M8 16l4-5 3 3 5-6',
  cog: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 7.5 4 7 3 10l2 1v2l-2 1 1 3 2-.5 1.5 1.5-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  send: 'M4 12l16-8-6 16-2-7z',
  rain: 'M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 18 9a3 3 0 0 1 0 6zM8 18l-1 2M12 18l-1 2M16 18l-1 2',
  down: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  play: 'M8 5v14l11-7z',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
  x: 'M6 6l12 12M18 6L6 18',
  gauge: 'M4 16a8 8 0 1 1 16 0M12 16l4-5M7 16h.01M17 16h.01',
  pin: 'M12 21s-6-5.5-6-11a6 6 0 1 1 12 0c0 5.5-6 11-6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3M8 17h3',
  clip: 'M20 11.5l-8.5 8.5a5 5 0 0 1-7-7L13 4.5a3.5 3.5 0 0 1 5 5L9.5 18a2 2 0 0 1-3-3L14 7.5',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M9 21h6',
  silencio: 'M11 5 6 9H3v6h3l5 4V5zM22 9l-6 6M16 9l6 6',
  pdf: 'M7 3h7l4 4v14H7zM14 3v4h4M9.5 13h5M9.5 16.5h5',
  video: 'M3 7h12v10H3zM15 10.5l6-3.5v10l-6-3.5',
  sheet: 'M4 4h16v16H4zM4 9.5h16M4 14.5h16M10 4v16',
  alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  chev: 'M9 6l6 6-6 6',
  expand: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  collapse: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
}
const ICONO_ADJ = { foto: 'camera', video: 'video', pdf: 'pdf', planilla: 'sheet', texto: 'sheet', audio: 'mic' }

/* ------------------------------------------------------------ adjuntos y notas de voz en los chats */
function Adjuntos({ m }) {
  return <>
    {m.audio && <div className="nota-voz"><Icon n="mic" s={16} />{m.audio.url ? <audio controls preload="metadata" src={m.audio.url} aria-label="Nota de voz" /> : <b>Nota de voz · {reloj(m.audio.segundos)}</b>}
      {m.audio.texto ? <small>“{m.audio.texto}”</small> : <small>No se pudo transcribir</small>}</div>}
    {m.adjuntos?.length > 0 && <div className="adj">{m.adjuntos.map((a, i) => <span key={i} title={a.detalle}><Icon n={ICONO_ADJ[a.tipo] || 'clip'} s={14} />{a.nombre}</span>)}</div>}
  </>
}
function PorEnviar({ files, setFiles }) {
  if (!files.length) return null
  return <div className="files">{files.map((f, i) => <span key={i}><Icon n={ICONO_ADJ[tipoDe(f)] || 'clip'} s={14} />{f.name}<button aria-label={`Quitar ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><Icon n="x" s={12} /></button></span>)}</div>
}
// Aviso de lo que llegó en vivo desde otro dispositivo (el capataz en la APK, oficina técnica en la web)
function AvisoVivo({ chat }) {
  const [aviso, setAviso] = useState(null)
  useEffect(() => {
    let t
    setAviso(null) // al cambiar de capataz no queda el aviso del anterior
    // En la app del capataz solo se avisa lo de su propio chat
    const f = (e) => {
      const { chats } = e.detail
      if (chat && chats && !chats.includes(chat)) return
      setAviso(e.detail)
      clearTimeout(t)
      t = setTimeout(() => setAviso(null), 6000)
    }
    window.addEventListener('edp-vivo', f)
    return () => { window.removeEventListener('edp-vivo', f); clearTimeout(t) }
  }, [chat])
  return <div className="aviso-vivo" role="status" aria-live="polite">{aviso && <><span className="punto" aria-hidden="true" /><b>En vivo</b><span>{(chat && aviso.texto_capataz) || aviso.texto}</span></>}</div>
}
// Versión de la app (package.json) y, en la APK, su número de compilación
const ENV = import.meta.env
const VERSION = `v${ENV.VITE_VERSION}${ENV.VITE_BUILD ? ` (${ENV.VITE_BUILD})` : ''}`
const Version = ({ corta }) => <small className="version" title={ENV.VITE_COMMIT ? `Commit ${ENV.VITE_COMMIT}` : undefined}>{corta ? VERSION : `Rito ${VERSION}`}</small>
// Botón para activar los avisos del supervisor: el navegador pide un toque para sonar y para mostrar notificaciones
function AvisosSupervisor() {
  const [on, setOn] = useState(avisosSupervisorActivos)
  return (
    <button className={'btn chip' + (on ? ' on' : '')} aria-pressed={on} onClick={async () => setOn(await activarAvisosSupervisor())}
      title={on ? 'Suena y llega una notificación cuando entra algo a la bandeja de oficina técnica' : 'Activa el sonido y las notificaciones cuando haya algo por revisar'}>
      <Icon n="bell" s={16} /><span className="lbl">{on ? 'Avisos activos' : 'Activar avisos'}</span>
    </button>
  )
}
const EnVivo = ({ v }) => v?.conectado ? <span className="chip-vivo" title="Los avances se sincronizan entre el teléfono y la web"><span className="punto" aria-hidden="true" />En vivo</span> : null

function Grabando({ voz }) {
  return <div className="grabando"><span className="sr-only" role="status">Grabando nota de voz</span><span className="rec" aria-hidden="true" /><b aria-hidden="true">{reloj(voz.segundos)}</b><span className="parcial">{voz.parcial || (vozTranscribe ? 'Te escucho…' : 'Grabando…')}</span></div>
}
const Icon = ({ n, s = 20 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[n]} /></svg>
)

/* ------------------------------------------------------------ diálogo de texto propio (la página publicada no permite prompt) */
let openDialog = null
const askText = (titulo, ayuda) => new Promise((resolve) => (openDialog ? openDialog({ titulo, ayuda, resolve }) : resolve('')))
function TextDialog() {
  const [d, setD] = useState(null)
  const [v, setV] = useState('')
  useEffect(() => { openDialog = (x) => { setV(''); setD(x) }; return () => { openDialog = null } }, [])
  if (!d) return null
  const close = (val) => { d.resolve(val); setD(null) }
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && close(null)}>
      <form className="sheet" onSubmit={(e) => { e.preventDefault(); close(v) }}>
        <h3>{d.titulo}</h3>
        {d.ayuda && <p className="muted">{d.ayuda}</p>}
        <input id="dlg-text" autoFocus value={v} onChange={(e) => setV(e.target.value)} />
        <div className="row-btns"><button type="button" className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn primary" type="submit">Aceptar</button></div>
      </form>
    </div>
  )
}

const ROLES = [
  ['capataz', 'Capataz', 'hard', 'Reporta desde el chat'],
  ['ot', 'Oficina técnica', 'office', 'Revisa y firma'],
  ['plan', 'Planificación', 'cal', 'Programa y BMP'],
  ['mandante', 'Mandante', 'client', 'Aprueba el EDP'],
  ['gerencia', 'Gerencia', 'chart', 'Indicadores e informes'],
]

export default function App() {
  const [s, setS] = useState(null)
  const [rol, setRol] = useState('capataz')
  const [err, setErr] = useState('')
  const [act, setAct] = useState(null)
  const [showCfg, setShowCfg] = useState(false)
  // Llevar a un pendiente: cambia de rol y de pestaña y, cuando se dibuja, deja el foco en él. Cada pantalla mira
  // destino para abrir su pestaña; se borra al llegar para no volver a saltar en la próxima recarga
  const [destino, setDestino] = useState(null)
  const ir = (d) => { setRol(d.rol); setDestino({ ...d }) }
  useEffect(() => destino?.foco ? llevarA(destino.foco, () => setDestino(null)) : undefined, [destino])
  useEffect(() => {
    const f = (e) => e.data === 'ver-pendientes' && ir({ rol: 'ot', tab: 'revisar', foco: '#ot-p-revisar .item:not(.quieto)' })
    navigator.serviceWorker?.addEventListener('message', f)
    return () => navigator.serviceWorker?.removeEventListener('message', f)
  }, [])

  const load = () => api('/api/state').then(setS).catch((e) => setErr(e.message))
  useEffect(() => { load(); window.addEventListener('edp-refresh', load); return () => window.removeEventListener('edp-refresh', load) }, [])

  const run = async (fn) => { setErr(''); try { return await fn() } catch (e) { setErr(e.message) } finally { load() } }
  // Ejecuta un agente mostrando lo que va haciendo: pasos y texto en vivo
  const runAgent = async (titulo, path, body, onDelta, alFallar) => {
    setErr(''); setAct({ titulo, path, pasos: [], chars: 0 })
    try {
      return await stream(path, body, (ev) => {
        if (ev.type === 'step') setAct((a) => a && { ...a, pasos: [...a.pasos, ev.text] })
        if (ev.type === 'delta') { setAct((a) => a && { ...a, chars: ev.text.length, parcial: respuestaParcial(ev.text) }); onDelta?.(ev.text) }
      })
    } catch (e) { if (alFallar) alFallar(e); else setErr(e.message) } finally { setAct(null); load() }
  }

  // Los reportes del capataz salen por la cola (standalone/cola.js): sin internet esperan ahí y se mandan al volver
  const mandarDeCola = useRef(null)
  mandarDeCola.current = async (fd) => {
    let falla = null
    await runAgent('El agente de terreno está revisando tu reporte', '/api/evidencia', fd, null, (e) => { falla = e })
    if (falla) throw falla
  }
  useEffect(() => {
    window.__ritoMandar = (fd) => mandarDeCola.current(fd)
    const revisar = () => window.__ritoCola.revisar()
    const alVolver = () => { if (!document.hidden) revisar() }
    window.addEventListener('online', revisar); window.addEventListener('offline', revisar)
    document.addEventListener('visibilitychange', alVolver)
    revisar()
    // Con algo pendiente o sin señal se prueba seguido: hay redes Wi-Fi sin internet que no avisan cuando vuelve
    const id = setInterval(() => { const e = window.__ritoCola.estado(); if (!document.hidden && (e.sinSenal || e.pendientes.some((p) => !p.fallo))) revisar() }, 10000)
    return () => { clearInterval(id); window.removeEventListener('online', revisar); window.removeEventListener('offline', revisar); document.removeEventListener('visibilitychange', alVolver) }
  }, [])

  // Mientras haya pedidos sin respuesta, Rito hace seguimiento solo (recuerda y después escala), en cualquier rol.
  // Lo hace la web; la APK no, para que el recordatorio no salga dos veces
  const enEspera = !SOLO_CAPATAZ && !!s?.pedidos?.some((p) => p.estado === 'pedido' && !p.escalado)
  useEffect(() => {
    if (!enEspera) return
    const id = setInterval(() => post('/api/edp/seguimiento').then(load).catch(() => {}), 30000)
    return () => clearInterval(id)
  }, [enEspera]) // eslint-disable-line react-hooks/exhaustive-deps

  // Avisos al supervisor (solo la web): cuando sube lo pendiente de su bandeja suena, vibra y llega una notificación
  const bandeja = SOLO_CAPATAZ ? 0 : s?.bandeja_total || 0
  const bandejaAntes = useRef(null)
  const ultimoVivo = useRef('')
  useEffect(() => {
    const f = (e) => { ultimoVivo.current = e.detail?.texto || '' }
    window.addEventListener('edp-vivo', f)
    return () => window.removeEventListener('edp-vivo', f)
  }, [])
  const escenarioAntes = useRef(null)
  useEffect(() => {
    if (SOLO_CAPATAZ || !s) return
    // al cambiar de escenario la bandeja se rearma: no es algo nuevo que avisar
    const mismoEscenario = escenarioAntes.current === s.escenario
    escenarioAntes.current = s.escenario
    if (mismoEscenario && bandejaAntes.current !== null && bandeja > bandejaAntes.current)
      avisarSupervisor({ titulo: `Rito: tienes ${pendientes(bandeja)} por revisar`, cuerpo: ultimoVivo.current || 'Entró algo nuevo a la bandeja de oficina técnica' })
    bandejaAntes.current = bandeja
    document.title = bandeja ? `(${bandeja}) Rito` : 'Rito'
  }, [bandeja, !s, s?.escenario]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!s) return <div className="loading">{err || 'Cargando la obra…'}</div>
  const cfg = s.settings
  const ctx = { s, run, runAgent, act, load, setRol, ir, destino }

  if (SOLO_CAPATAZ) return (
    <Ctx.Provider value={ctx}>
      <AppCapataz err={err} setErr={setErr} />
      <Lightbox />
    </Ctx.Provider>
  )

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <aside className="side" aria-label="Menú principal">
          <div className="rbrand"><img src={RITO_LOGO} alt="" /><div><b>Rito</b><small>el estado de pago se arma solo</small></div></div>
          <button className={'proj' + (rol === 'proyecto' ? ' on' : '')} onClick={() => setRol('proyecto')} title="Ver ficha del proyecto">
            <small><Icon n="pin" s={12} /> Proyecto · datos sintéticos</small><b>{s.proyecto.nombre.split(',')[0]}</b>
          </button>
          {s.escenarios && <label className="demo-esc"><small>Escenario de la demo</small>
            <select value={s.escenario} onChange={(e) => run(() => post('/api/escenario', { id: e.target.value }))}>
              {Object.entries(s.escenarios).map(([id, x]) => <option key={id} value={id}>{x.nombre} · {x.capataz_nombre}</option>)}
            </select>
            <small>{s.escenarios[s.escenario].detalle}</small>
          </label>}
          <nav className="roles" aria-label="Rol">
            {ROLES.map(([id, l, ic, sub]) => (
              <button key={id} className={rol === id ? 'on' : ''} aria-current={rol === id ? 'page' : undefined} onClick={() => setRol(id)}>
                <Icon n={ic} /><span><b>{l}</b><small>{sub}</small></span>
                {id === 'ot' && s.bandeja_total + s.seguridad.filter(abierto).length > 0 && <em>{s.bandeja_total + s.seguridad.filter(abierto).length}</em>}
              </button>
            ))}
          </nav>
          <div className="tools">
            <EnVivo v={s.vivo} />
            <AvisosSupervisor />
            <Version />
            <button className="btn chip" onClick={() => setShowCfg(true)} title="Modelo y esfuerzo de la IA">
              <i className={cfg.has_key ? 'dot on' : 'dot'} />{cfg.has_key ? `${shortModel(cfg.model)} · ${cfg.effort}` : 'IA simulada'}<Icon n="cog" s={16} />
            </button>
            <button className="btn chip" title="Reiniciar demo" onClick={() => run(() => post('/api/reset'))}><Icon n="reset" s={16} /><span className="lbl">Reiniciar demo</span></button>
          </div>
        </aside>

        <div className="content">
        {rol !== 'capataz' && <Barra s={s} rol={rol} ir={ir} />}
        {err && <div className="banner err" role="alert">{err}<button className="link" onClick={() => setErr('')}>Cerrar</button></div>}

        <main className="main">
          {rol === 'capataz' && <Capataz />}
          {rol === 'ot' && <Oficina />}
          {rol === 'plan' && <Planificacion />}
          {rol === 'mandante' && <Mandante />}
          {rol === 'gerencia' && <Gerencia />}
          {rol === 'proyecto' && <Ficha />}
        </main>
        <footer className="foot">Rito, prototipo para Hack CChC 2026. Empresas, personas, teléfonos, precios, UF y fotos son sintéticos. El LLM interpreta; los montos los calcula el código.</footer>
        </div>

        {['ot', 'plan'].includes(rol) && <ChatFlotante key={rol} rol="ot" />}
        {act && act.path !== '/api/gerencia' && <Activity a={act} />}
        {showCfg && <Config cfg={cfg} onClose={() => { setShowCfg(false); load() }} />}
        <TextDialog />
      </div>
      <AvisoVivo />
      <Lightbox />
    </Ctx.Provider>
  )
}

function Activity({ a }) {
  return (
    <div className="activity" role="status" aria-live="polite">
      <div className="act-h"><span className="pulse" /><b>{a.titulo}</b></div>
      <ul>{a.pasos.map((p, i) => <li key={i} className={i === a.pasos.length - 1 ? 'now' : 'done'}>{i === a.pasos.length - 1 ? <span className="spin" /> : <Icon n="check" s={14} />}<span>{p}</span></li>)}</ul>
      {a.chars > 0 && <small className="muted">Rito está escribiendo… {a.chars} caracteres</small>}
    </div>
  )
}

function Meta({ meta }) {
  if (!meta) return <span className="meta">regla fija, sin IA</span>
  return <span className="meta"><Icon n="spark" s={12} /> {shortModel(meta.modelo)} · {meta.esfuerzo} · {meta.segundos} s</span>
}

// ¿Lo reportado por el capataz se ve distinto de lo validado? (comparando lo que se muestra, ya redondeado)
const porValidar = (rep, val) => rep != null && pct(rep) !== pct(val)
// rep: avance reportado por el capataz que espera validación (se dibuja detrás, en ámbar)
function Bar({ v, prog, big, rep }) {
  return <div className={'bar' + (big ? ' big' : '')}>{rep > v && <div className="fill rep" style={{ width: css(rep) }} />}<div className="fill" style={{ width: css(v) }} />{prog > 0 && <div className="mark" style={{ left: css(prog) }} title={`programado ${pct(prog)}`} />}</div>
}

/* ============================================================ CAPATAZ */
const RAPIDAS = [
  ['Terminé una tarea', 'Terminé: '],
  ['Avancé parcial', 'Avancé un 50% en '],
  ['No pude avanzar', 'No pudimos avanzar hoy por '],
  ['Mando un protocolo', 'Mando el protocolo firmado de '],
  ['¿Qué hago hoy?', '¿Qué tareas me tocan hoy?'],
  ['¿Cómo viene el clima?', '¿Cómo viene el clima hoy y mañana?'],
]

// Chat enfocado: oculta el detalle (Rito, tareas, cómo funciona) y deja solo el chat; se recuerda entre visitas
const CLAVE_ENFOCADO = 'rito-chat-enfocado'
function Capataz() {
  const { s } = useApp()
  const [key, setKey] = useCapatazElegido(s)
  const [draft, setDraft] = useState('')
  const [enfocado, setEnfocado] = useState(() => { try { return localStorage.getItem(CLAVE_ENFOCADO) === '1' } catch { return false } })
  useEffect(() => { try { localStorage.setItem(CLAVE_ENFOCADO, enfocado ? '1' : '0') } catch { /* modo privado o sin almacenamiento */ } }, [enfocado])
  const vista = useRef(null)
  // Al enfocar, la pantalla baja hasta el chat
  const alternar = () => { if (!enfocado) requestAnimationFrame(() => vista.current?.scrollIntoView({ block: 'start' })); setEnfocado(!enfocado) }
  const [crew, turno] = key.split('-')
  const c = s.cuadrillas.find((x) => x.id === crew)
  const tu = c.turnos.find((t) => t.id === turno) || c.turnos[0]
  const tareas = s.tareas_hoy[c.id] || []
  return (
    <div ref={vista} className={'cap' + (enfocado ? ' enfocado' : '')}>
      <div className="cap-left">
        <div className="who">
          <span className="avatar">{tu.capataz.split(' ').map((x) => x[0]).join('')}</span>
          <div><small className="muted">Estás reportando como</small>
            <select id="sel-capataz" value={key} onChange={(e) => setKey(e.target.value)}>
              {opcionesCapataz(s)}
            </select>
          </div>
          <button className="btn sm" aria-pressed={enfocado} aria-controls="cap-detalle" onClick={alternar}
            title={enfocado ? 'Volver a mostrar a Rito, las tareas y cómo funciona' : 'Ocultar el detalle y dejar solo el chat'}>
            <Icon n={enfocado ? 'collapse' : 'expand'} s={16} /> {enfocado ? 'Ver detalle' : 'Enfocar chat'}
          </button>
        </div>
        <PedidosAbiertos chat={`${c.id}-${tu.id}`} onVer={setKey} />
        <Phone c={c} tu={tu} chat={s.chats[`${c.id}-${tu.id}`]} draft={draft} setDraft={setDraft} />
      </div>
      <div className="cap-right" id="cap-detalle" hidden={enfocado}>
        <RitoCard chat={s.chats[`${c.id}-${tu.id}`]} tu={tu} />
        <div className="card">
          <div className="card-h"><h3>Tareas de hoy de {c.nombre}</h3>{c.turnos.length > 1 && <EntregaTurno c={c} tu={tu} />}</div>
          <p className="muted">{s.turnos[tu.id].nombre}, {s.turnos[tu.id].horario}. Toca una tarea para reportarla.</p>
          <ListaTareas tareas={tareas} onElegir={(t) => setDraft(reporteDe(t))} />
        </div>
        <div className="card soft">
          <h3>Cómo funciona</h3>
          <ol className="how">
            <li>El capataz le cuenta a Rito qué hizo (texto, nota de voz o foto) desde la app Rito en su teléfono.</li>
            <li>Rito la compara con el criterio de aceptación de la tarea y la marca, o pregunta lo que falta.</li>
            <li>Si no hubo avance, registra la causa y propone otra tarea lista para hoy.</li>
            <li>Lo validado sube el avance de la obra. El capataz solo ve avance y tareas, nunca montos.</li>
          </ol>
        </div>
      </div>
    </div>
  )
}

// Lo que Rito le lee al oído: solo qué hacer, sin montos (RF-ROL-07)
const tareasHabladas = (ts) => ts.length ? `Tienes ${ts.length === 1 ? 'una tarea' : `${ts.length} tareas`}. ${ts.slice(0, 3).map((t, i) => `${['Primero', 'Después', 'Y luego'][i]}, ${t.etapa.toLowerCase()} en ${t.iwp_nombre}`).join('. ')}.` : ''
const reporteDe = (t) => `Terminé: ${t.etapa.toLowerCase()}, ${t.iwp_nombre}`
function ListaTareas({ tareas, onElegir }) {
  return <>
    <ul className="tasks">{tareas.map((t) => (
      <li key={t.id}><button aria-disabled={t.detenida || undefined} onClick={() => !t.detenida && onElegir(t)}>
        <div className="t-top"><b>{t.etapa}</b><span>{pct(t.avance)}</span></div>
        <small>{t.iwp_nombre}</small>
        <Bar v={t.avance} />
        {t.detenida ? <small className="seg-detenida"><Icon n="alert" s={18} /> <b>Detenida por seguridad.</b> No entres hasta que esté controlada.</small> : <small className="seg-cuidado">{t.cuidado}</small>}
        <small className="muted">Evidencia: {minus(t.evidencia_exigida)}{t.bajo_techo ? ' · se puede hacer con lluvia' : ''}</small>
      </button></li>))}</ul>
    {tareas.length === 0 && <p className="muted">Sin tareas abiertas cerca de hoy.</p>}
  </>
}

// App del capataz (APK): solo el chat con Rito y sus tareas del día, sin montos ni otras vistas
function AppCapataz({ err, setErr }) {
  const { s, act } = useApp()
  const [key, setKey] = useCapatazElegido(s)
  useAvisosCapataz(key, setKey)
  useNumeroIcono(pendientesCapataz(s, key))
  const [draft, setDraft] = useState('')
  const [verTareas, setVerTareas] = useState(false)
  const [crew, turno] = key.split('-')
  const c = s.cuadrillas.find((x) => x.id === crew)
  const tu = c.turnos.find((t) => t.id === turno) || c.turnos[0]
  const tareas = s.tareas_hoy[c.id] || []
  // Los lentes son un panel arriba del chat: mientras está abierto, lo secundario se guarda para dejar espacio
  const [panel, setPanel] = useState({ abierto: false, microfono: false })
  useEffect(() => {
    const o = Lentes?.addListener('panel', setPanel)
    return () => { o?.then((x) => x.remove()) }
  }, [])
  const habladas = tareasHabladas(tareas)
  useEffect(() => { if (panel.abierto) Lentes.actualizar({ tareas: habladas }) }, [panel.abierto, habladas])
  return (
    <div className="solo">
      <header className="solo-h">
        <label className="solo-quien"><small>Reportas como</small>
          <select id="sel-capataz" value={key} disabled={panel.abierto} title={panel.abierto ? 'Cierra los lentes para cambiar de capataz' : undefined} onChange={(e) => setKey(e.target.value)}>
            {opcionesCapataz(s)}
          </select>
        </label>
        <button className={'btn' + (verTareas ? ' primary' : '')} aria-expanded={verTareas} aria-controls="solo-tareas" onClick={() => setVerTareas(!verTareas)}>
          <Icon n="check" s={16} /> Tareas ({tareas.length})
        </button>
      </header>
      {/* Si no está conectada, ni el escenario ni los pedidos de oficina técnica llegan al teléfono */}
      {!panel.abierto && <div className="solo-demo">
        <div className="solo-estado">
          {s.escenarios && <b>{s.escenarios[s.escenario].nombre}</b>}
          <span className={'solo-con' + (s.vivo?.conectado ? ' on' : '')} role="status">
            <span className="punto" aria-hidden="true" />{s.vivo?.conectado ? 'Sincronizada con la web' : 'Sin conexión con la web'}
          </span>
        </div>
        {Lentes && <button className="btn solo-lentes" onClick={() => Lentes.abrir({ base: import.meta.env.VITE_API_BASE || '', sala: new URLSearchParams(window.location.search).get('sala') || 'obra-demo', capataz: `${c.id}-${tu.id}`, nombre: tu.capataz, tareas: habladas })}>Usar lentes</button>}
      </div>}
      {!panel.abierto && s.clima && <p className="solo-clima"><Icon n="rain" s={20} /><span><b>Hoy</b> {s.clima.hoy}. <b>Mañana</b> {s.clima.manana}.</span></p>}
      <AvisoVivo chat={`${c.id}-${tu.id}`} />
      <PedidosAbiertos chat={`${c.id}-${tu.id}`} onVer={setKey} />
      {err && <div className="banner err" role="alert">{err}<button className="link" onClick={() => setErr('')}>Cerrar</button></div>}
      {verTareas && (
        <section id="solo-tareas" className="solo-tareas" aria-label="Tareas de hoy">
          <div className="card-h"><h3>Tareas de hoy de {c.nombre}</h3>{c.turnos.length > 1 && <EntregaTurno c={c} tu={tu} />}</div>
          <p className="muted">{s.turnos[tu.id].nombre}, {s.turnos[tu.id].horario}. Toca una tarea para reportarla.</p>
          <ListaTareas tareas={tareas} onElegir={(t) => { setDraft(reporteDe(t)); setVerTareas(false) }} />
        </section>
      )}
      <Phone c={c} tu={tu} chat={s.chats[`${c.id}-${tu.id}`]} draft={draft} setDraft={setDraft} microLentes={panel.microfono} />
      {act && act.path !== '/api/evidencia' && <Activity a={act} />}
    </div>
  )
}

// Borrador del documento que pidió oficina técnica, prellenado por Rito con los datos de la tarea
function BorradorDoc({ d, onClose }) {
  const { s } = useApp()
  const [b, setB] = useState(null)
  const [m, setM] = useState('')
  const cerrar = useRef(null)
  useEffect(() => { import('./edpZip.js').then((x) => setB(x.borrador(s, d.step_id))) }, [d.step_id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const antes = document.activeElement
    cerrar.current?.focus()
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('keydown', esc, true); antes?.focus?.() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const pdf = async () => {
    try { const x = await import('./edpZip.js'); await descargar(await x.borradorPdf(s, d.step_id), `borrador-${d.step_id}.pdf`); setM(enTelefono() ? 'Listo: elige dónde guardarlo o con qué abrirlo.' : 'Borrador descargado.') }
    catch (e) { setM(/cancel/i.test(e?.message || '') ? '' : 'No se pudo descargar en esta vista.') }
  }
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet borrador" role="dialog" aria-modal="true" aria-labelledby="borr-t">
        <small className="muted">Borrador para firmar, prellenado por Rito</small>
        <h3 id="borr-t">{d.documento}</h3>
        {!b ? <p className="muted">Armando el borrador…</p> : <>
          <dl className="borr-info"><dt>Tarea</dt><dd>{b.tarea}</dd><dt>Paquete</dt><dd>{b.iwp}</dd><dt>Cuadrilla</dt><dd>{b.cuadrilla}</dd><dt>Fecha</dt><dd>{fecha(s.proyecto.hoy)}</dd></dl>
          <div className="borr-tabla"><table className="tbl"><thead><tr>{b.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{b.body.map((f, i) => <tr key={i}>{f.map((v, j) => <td key={j} className={v === '' ? 'vacio' : ''}>{v}</td>)}</tr>)}</tbody></table></div>
          <p className="muted small">Lo que está en blanco se completa en terreno. Complétalo a mano, que lo firme el supervisor y mándame la foto.</p>
        </>}
        {m && <small className="muted" role="status">{m}</small>}
        <div className="row-btns"><button className="btn" onClick={pdf} disabled={!b}><Icon n="down" s={16} /> Descargar PDF</button><button ref={cerrar} className="btn primary" onClick={onClose}>Cerrar</button></div>
      </div>
    </div>
  )
}

// Pedidos de documentos abiertos: los del capataz que mira la pantalla y, si hay, los de otros capataces
function PedidosAbiertos({ chat, onVer }) {
  const { s } = useApp()
  const abiertos = (s.pedidos || []).filter((p) => p.estado === 'pedido')
  if (!abiertos.length) return null
  const mios = abiertos.filter((p) => p.chat === chat)
  const otros = Object.entries(abiertos.filter((p) => p.chat !== chat).reduce((a, p) => ({ ...a, [p.chat]: [...(a[p.chat] || []), p] }), {}))
  return (
    <div className="pedidos-abiertos" role="status">
      {mios.length > 0 && <p><Icon n="alert" s={20} /><span><b>Oficina técnica te pidió {mios.length === 1 ? 'un documento' : `${mios.length} documentos`}:</b> {mios.map((p) => minus(p.documento)).join(', ')}. Responde con el botón en el mensaje de Rito.</span></p>}
      {otros.map(([k, ps]) => <p key={k}><span>Rito le pidió {ps.length === 1 ? 'un documento' : `${ps.length} documentos`} a <b>{ps[0].capataz}</b>.</span><button className="link" onClick={() => onVer(k)}>Ver su chat</button></p>)}
    </div>
  )
}

// La demo carga un capataz por escenario: el capataz sale del escenario y elegir al otro cambia el escenario
// (en el teléfono y en la web, por el canal en vivo)
function useCapatazElegido(s) {
  const { run } = useApp()
  const key = s.escenarios?.[s.escenario]?.capataz || 'C4-D'
  const elegir = (k) => {
    const id = Object.keys(s.escenarios || {}).find((e) => s.escenarios[e].capataz === k)
    if (id && id !== s.escenario) run(() => post('/api/escenario', { id }))
  }
  return [key, elegir]
}
// Opciones del selector de capataz: uno por escenario, con el escenario al lado del nombre
const opcionesCapataz = (s) =>
  Object.values(s.escenarios || {}).map((e) => <option key={e.capataz} value={e.capataz}>{e.capataz_nombre} · {e.nombre}</option>)
// Al volver a la app se repite: con la app dormida pudo cambiarlo una notificación
function useNumeroIcono(n) {
  useEffect(() => {
    ponerNumero(n)
    const alVolver = () => { if (!document.hidden) ponerNumero(n) }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [n])
}
function useAvisosCapataz(key, setKey) {
  const actual = useRef(key)
  actual.current = key
  // Se registra una vez: usa el capataz y el escenario de ahora, y si la notificación es del mismo capataz no cambia
  // nada (cambiar de escenario resiembra la demo y borraría el pedido)
  const elegir = useRef(setKey)
  elegir.current = setKey
  useEffect(() => { prepararAvisos((chat) => chat && chat !== actual.current && elegir.current(chat)) }, [])
  useEffect(() => {
    const f = (e) => {
      const d = e.detail || {}
      for (const p of d.pedido || []) {
        const mio = p.chat === actual.current
        avisarCapataz({ chat: p.chat, titulo: p.documentos.length ? (mio ? 'Rito: oficina técnica te pidió documentos' : `Rito: pedido de documentos para ${p.capataz}`) : (mio ? 'Rito: oficina técnica te escribió' : `Rito: mensaje para ${p.capataz}`),
          cuerpo: p.documentos.length ? p.documentos.join(', ') : 'Abre el chat para ver qué necesita' })
      }
      // Cualquier otra respuesta de oficina técnica a este capataz (validó, rechazó, Rito le escribió) también suena
      if (!d.pedido?.length && d.texto_capataz && d.chats?.includes(actual.current)) avisarCapataz({ chat: actual.current, titulo: 'Rito', cuerpo: d.texto_capataz })
    }
    window.addEventListener('edp-vivo', f)
    return () => window.removeEventListener('edp-vivo', f)
  }, [])
}

function RitoCard({ chat, tu }) {
  const { act } = useApp()
  const last = [...chat].reverse().find((m) => m.de === 'agente')
  const pose = act?.path === '/api/evidencia' ? 'piensa' : poseDe(last)
  const P = POSES[pose]
  const lineas = {
    saluda: `Hola ${tu.capataz.split(' ')[0]}. Cuéntame cuando termines algo, por escrito o con una nota de voz, y yo anoto el avance. Con una foto, el supervisor lo valida más rápido.`,
    piensa: 'Estoy revisando lo que me mandaste contra el criterio de la tarea.',
    celebra: 'Tarea cerrada y avance arriba. Sigamos con la próxima.',
    lluvia: 'Con lluvia no se iza, pero hay tareas bajo techo listas para hoy.',
    foto: 'Me falta una foto o un documento para cerrar la tarea.',
  }
  return (
    <div className="card rito-card" aria-live="polite">
      <img src={P.img} alt={P.alt} />
      <div><small className="muted">Rito</small><h3>{P.titulo}</h3><p>{lineas[pose]}</p></div>
    </div>
  )
}

function EntregaTurno({ c, tu }) {
  const { runAgent } = useApp()
  const otro = c.turnos.find((t) => t.id !== tu.id)
  return <button className="btn sm" onClick={() => runAgent('Preparando la entrega de turno', '/api/turno/entrega', { cuadrilla: c.id, turno: tu.id })}>Entregar turno a {otro.capataz.split(' ')[0]}</button>
}

// Rito respondiendo en otro dispositivo (el teléfono del capataz): sus pasos y el texto a medida que se escribe
const ESPERA_MAX_MS = 90000
function useEscribiendo(chat) {
  const [e, setE] = useState(null)
  useEffect(() => {
    let t
    const f = ({ detail: d }) => {
      if (d.chat !== chat) return
      clearTimeout(t)
      if (d.fin) return setE(null)
      setE((x) => ({ paso: d.paso || x?.paso || '', parcial: d.parcial || x?.parcial || '' }))
      t = setTimeout(() => setE(null), ESPERA_MAX_MS) // si se corta la conexión, no queda escribiendo para siempre
    }
    window.addEventListener('edp-escribiendo', f)
    return () => { window.removeEventListener('edp-escribiendo', f); clearTimeout(t); setE(null) }
  }, [chat])
  return e
}

// Lo que está en la cola de envío y si hay internet
function useCola() {
  const [e, setE] = useState(() => window.__ritoCola.estado())
  useEffect(() => {
    const f = (x) => setE(x.detail)
    window.addEventListener('rito-cola', f)
    setE(window.__ritoCola.estado())
    return () => window.removeEventListener('rito-cola', f)
  }, [])
  return e
}
function Pendiente({ p, sinSenal, enviando }) {
  const [borrar, setBorrar] = useState(false)
  return (
    <div className="mrow me">
      <div className="msg me pendiente">
        <Adjuntos m={{ adjuntos: p.archivos.map((a) => ({ nombre: a.nombre, tipo: tipoDe({ name: a.nombre, type: a.tipo }) })) }} />
        {p.texto && <Md text={p.texto} />}
        {p.seguridad && !enviando && <p className="seg-sinsenal" role="alert"><b>Este aviso todavía no sale.</b> Avisa por radio ahora.</p>}
        {p.seguridad === 'accidente' && <Llamar />}
        <p className="pend-estado" role="status">{enviando ? 'Enviando…' : p.fallo ? <><Icon n="alert" s={16} /> No se pudo mandar: {p.fallo}</> : sinSenal ? 'Guardado. Se manda cuando vuelva la señal.' : 'Por enviar'}</p>
        {!enviando && (borrar ? <>
          <p className="pend-estado">¿Borrar este reporte? No se puede recuperar.</p>
          <div className="pend-acc"><button className="btn" onClick={() => setBorrar(false)}>Conservar</button><button className="btn" onClick={() => window.__ritoCola.quitar(p.id)}>Sí, borrar</button></div>
        </> : <div className="pend-acc">
          {p.fallo && <button className="btn primary" onClick={() => window.__ritoCola.reintentar(p.id)}>Reintentar</button>}
          <button className="btn" onClick={() => setBorrar(true)}>No mandar</button>
        </div>)}
        <small className="time">{p.hora}</small>
      </div>
    </div>
  )
}

function Phone({ c, tu, chat, draft, setDraft, microLentes = false }) {
  const { s, act, run } = useApp()
  const [files, setFiles] = useState([])
  // Lo que sacó con los lentes queda en el mensaje, igual que una foto del teléfono: falta decir de qué tarea es
  const [deLentes, setDeLentes] = useState(false)
  const mandarDeLentes = useRef(null)
  const alAviso = useRef(null)
  const [lentesOyen, setLentesOyen] = useState(false)
  useEffect(() => {
    const vistos = new Set()
    const oyen = [
      Lentes?.addListener('capturas', async ({ id, archivos, voz: v }) => {
        if (vistos.has(id)) return
        vistos.add(id)
        const leer = async (a) => new File([await (await fetch(window.Capacitor.convertFileSrc(a.ruta))).blob()], a.nombre, { type: a.tipo })
        const rs = await Promise.allSettled(archivos.map(leer))
        const nuevos = rs.filter((r) => r.status === 'fulfilled').map((r) => r.value)
        // Con el aviso de peligro abierto, lo que sacan o cuentan los lentes es parte del aviso
        if (alAviso.current) alAviso.current(nuevos, v)
        else if (v) await mandarDeLentes.current(nuevos, v)
        else {
          setFiles((f) => [...f, ...nuevos])
          setDeLentes(true)
        }
        // Los lentes guardan todo hasta esta confirmación
        if (nuevos.length === rs.length) await Lentes.recibido({ id })
        else voz.setError('No se pudo leer una foto o un video de los lentes. Ábrelos de nuevo para volver a mandarlo.')
      }),
      // Mientras cuenta algo a los lentes, Rito se calla: su voz quedaría anotada en el reporte
      Lentes?.addListener('escuchando', ({ si }) => { setLentesOyen(si); if (si) callar() }),
    ]
    return () => { oyen.forEach((o) => o?.then((x) => x.remove())) }
  }, [])
  const [avisando, setAvisando] = useState(false)
  const tareas = s.tareas_hoy[c.id] || []
  const cola = useCola()
  // El que se está enviando desaparece de acá cuando ya se ve en el chat
  const pendientes = cola.pendientes.filter((p) => p.chat === `${c.id}-${tu.id}` && !chat.some((m) => m.cola === p.id))
  const encolar = async (fd) => {
    const { guardado } = await window.__ritoCola.agregar(fd, new Date().toTimeString().slice(0, 5))
    if (!guardado) voz.setError('Este teléfono no tiene espacio para guardar el mensaje. No cierres la app hasta que se mande.')
    window.__ritoCola.vaciar()
  }
  const voz = useNotaDeVoz()
  const [cerrandoVoz, setCerrandoVoz] = useState(false)
  const end = useRef(null)
  const input = useRef(null)
  const busy = act?.path === '/api/evidencia'
  const remoto = useEscribiendo(`${c.id}-${tu.id}`)
  const escribe = busy ? { paso: act.pasos.at(-1), parcial: act.parcial } : remoto
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [chat.length, pendientes.length, !!escribe, escribe?.paso, escribe?.parcial?.length])
  // Al abrir el teclado el chat se achica: se vuelve al último mensaje para que no quede tapado
  const msgs = useRef(null)
  useEffect(() => {
    if (!msgs.current || typeof ResizeObserver === 'undefined') return
    let alto = msgs.current.clientHeight
    const o = new ResizeObserver(([e]) => {
      const nuevo = e.target.clientHeight
      if (nuevo < alto) end.current?.scrollIntoView({ block: 'nearest' })
      alto = nuevo
    })
    o.observe(msgs.current)
    return () => o.disconnect()
  }, [])
  useEffect(() => { if (draft) input.current?.focus() }, [draft])
  // Si el capataz le habló con una nota de voz, Rito le responde también con voz (lo mismo que escribe, sin montos)
  const responderConVoz = useRef(null)
  const [hablando, setHablando] = useState('')
  useEffect(() => { alHablar(setHablando); return () => { callar() } }, [])
  useEffect(() => {
    if (responderConVoz.current === null || escribe || lentesOyen) return
    const respuesta = chat.slice(responderConVoz.current).filter((m) => m.de !== 'capataz' && m.texto).at(-1)
    if (!respuesta) return
    responderConVoz.current = null
    hablar(respuesta.texto)
  }, [chat.length, !!escribe, lentesOyen]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (texto = draft) => {
    let audio = null
    if (voz.grabando) {
      setCerrandoVoz(true)
      audio = await voz.terminar().finally(() => { setCerrandoVoz(false); input.current?.focus() })
    }
    if (audio && !audio.texto && !texto && !files.length) { voz.setError(cola.sinSenal ? 'Sin internet no puedo pasar tu voz a texto. Escribe el mensaje o manda una foto.' : 'No te entendí. Graba de nuevo más cerca del teléfono o escribe el mensaje.'); return }
    if (!texto && !files.length && !audio) return
    const fd = new FormData()
    fd.append('cuadrilla', c.id); fd.append('turno', tu.id); fd.append('texto', texto)
    files.forEach((f) => fd.append(tipoDe(f) === 'foto' ? 'fotos' : 'adjuntos', f))
    if (audio) { fd.append('audio_texto', audio.texto); fd.append('audio_segundos', audio.segundos); fd.append('audio_url', audio.url) }
    if (audio) { prepararVoz(); responderConVoz.current = chat.length } else { responderConVoz.current = null; callar() }
    setDraft(''); setFiles([]); setDeLentes(false)
    encolar(fd)
  }
  // Respuesta a un pedido de documentos: la foto o el PDF viaja con la tarea a la que corresponde
  const mandarDocumento = (d) => (e) => {
    const fs = [...(e.target.files || [])]
    e.target.value = ''
    if (!fs.length) return
    const fd = new FormData()
    fd.append('cuadrilla', c.id); fd.append('turno', tu.id); fd.append('pedido', d.step_id)
    fd.append('texto', `Te mando el ${minus(d.documento)} de ${d.nombre}`)
    fs.forEach((f) => fd.append(tipoDe(f) === 'foto' ? 'fotos' : 'adjuntos', f))
    encolar(fd)
  }
  // Reporte hablado desde los lentes: sale al tiro, y Rito contesta en voz alta para no tener que mirar el teléfono
  mandarDeLentes.current = async (archivos, v) => {
    const audio = await fetch(window.Capacitor.convertFileSrc(v.ruta)).then((r) => r.blob()).then((b) => URL.createObjectURL(b), () => '')
    const fd = new FormData()
    fd.append('cuadrilla', c.id); fd.append('turno', tu.id); fd.append('texto', '')
    // Las fotos que sacó antes de contarlo ya estaban en el mensaje: van en el mismo reporte
    const antes = deLentes ? files : []
    if (antes.length) { setFiles((f) => f.filter((x) => !antes.includes(x))); setDeLentes(false) }
    ;[...antes, ...archivos].forEach((f) => fd.append(tipoDe(f) === 'foto' ? 'fotos' : 'adjuntos', f))
    fd.append('audio_texto', v.texto); fd.append('audio_segundos', v.segundos); fd.append('audio_url', audio)
    responderConVoz.current = chat.length
    await encolar(fd)
  }
  const avisarSeguridad = (datos, texto, fotos) => {
    setAvisando(false)
    const fd = new FormData()
    fd.append('cuadrilla', c.id); fd.append('turno', tu.id); fd.append('texto', texto); fd.append('seguridad', JSON.stringify(datos))
    fotos.forEach((f) => fd.append(tipoDe(f) === 'foto' ? 'fotos' : 'adjuntos', f))
    encolar(fd)
  }
  const ultimoDelCaso = (m) => chat.findLast((x) => x.caso === m.caso)?.id === m.id
  const abiertos = new Set((s.pedidos || []).filter((p) => p.estado === 'pedido').map((p) => p.step_id))
  const [borrador, setBorrador] = useState(null)
  const elegir = (ev, step_id) => run(() => post('/api/evidencia/elegir', { ev, step_id }))
  const alternativa = (ev, step_id) => run(() => post('/api/cnc/alternativa', { ev, step_id }))
  const last = chat[chat.length - 1]

  return (
    <div className="phone">
      <div className="phone-top"><img className="rface" src={POSES[escribe ? 'piensa' : 'saluda'].cara} alt="" /><div><b>Rito, tu amigo de obra</b><small>{escribe ? 'escribiendo…' : hablando === 'preparando' ? 'preparando la voz…' : hablando ? 'hablando…' : cola.sinSenal ? 'sin internet, lo mando después' : 'en línea'}</small></div>
        {hablando && <button className="btn sm callar" onClick={() => callar()} aria-label="Callar a Rito"><Icon n="silencio" s={16} /> Callar</button>}
        {SOLO_CAPATAZ && !hablando && <Version corta />}</div>
      <div className="msgs" ref={msgs}>
        {chat.map((m, i) => (
          <React.Fragment key={m.id}>
          {m.fecha && m.fecha !== chat[i - 1]?.fecha && <div className="dia"><span>{diaChat(m.fecha, s.proyecto.hoy)}</span></div>}
          <div className={m.de === 'capataz' ? 'mrow me' : 'mrow bot'}>
          {m.de !== 'capataz' && <img className="rface" src={POSES[poseDe(m)].cara} alt="" title={POSES[poseDe(m)].titulo} />}
          <div className={'msg ' + (m.de === 'capataz' ? 'me' : 'bot') + (m.error ? ' bad' : '')}>
            {m.imagenes?.length > 0 && <div className="imgs">{m.imagenes.map((u, i) => <img key={i} src={u} alt="Foto enviada" onClick={() => verFoto(u)} />)}</div>}
            <Adjuntos m={m} />
            {m.texto && <Md text={m.texto} />}
            {m.card && <TaskCard k={m.card} />}
            {m.caso && <CasoEnChat caso={s.seguridad.find((x) => x.id === m.caso)} tareas={tareas} ultimo={ultimoDelCaso(m)} conectado={!s.vivo || s.vivo.conectado} run={run} />}
            {m.cnc && <div className="cnc"><span className="tag warn"><Icon n="rain" s={14} /> Causa registrada: {m.cnc.causa}</span></div>}
            {m.alternativas?.length > 0 && <div className="opts">{m.alternativas.map((a) => (
              <button key={a.step_id} onClick={() => alternativa(m.ev, a.step_id)}><b>{a.nombre}</b><small>{a.motivo}</small></button>))}</div>}
            {m.botones && <div className="opts">{m.botones.map((b) => <button key={b.step_id} onClick={() => elegir(m.ev, b.step_id)}><b>{b.texto}</b></button>)}</div>}
            {m.pedidos?.length > 0 && <div className="pedido-docs">{m.pedidos.map((d) => abiertos.has(d.step_id) ? (
              <div key={d.step_id} className="pedido-doc">
                <b>{d.documento}</b><small>{d.nombre}</small>
                <div className="pedido-acc">
                  <label className={'btn sm primary' + (busy ? ' off' : '')}><Icon n="camera" s={16} /> Mandar foto o PDF
                    <input type="file" className="sr-only" accept="image/*,application/pdf,.pdf" disabled={busy} aria-label={`Mandar ${d.documento} de ${d.nombre}`} onChange={mandarDocumento(d)} /></label>
                  <button className="btn sm" onClick={() => setBorrador(d)}><Icon n="pdf" s={16} /> Ver borrador</button>
                </div>
              </div>) : <div key={d.step_id} className="pedido-doc ok"><Icon n="check" s={16} /><span><b>{d.documento}</b><small>Recibido</small></span></div>)}</div>}
            <small className="time">{m.hora}{m.estado ? ` · ${m.estado}` : ''}{m.de === 'agente' && m.resultado ? <> · <Meta meta={m.meta} /></> : null}</small>
          </div>
          </div>
          </React.Fragment>
        ))}
        {pendientes.map((p) => <Pendiente key={p.id} p={p} sinSenal={cola.sinSenal} enviando={cola.enviando === p.id} />)}
        {escribe && <div className="mrow bot"><img className="rface" src={POSES.piensa.cara} alt="" /><div className={'msg bot typing' + (escribe.parcial ? ' con-texto' : '')}>
          {escribe.parcial ? <Md text={escribe.parcial} /> : <div className="dots"><i /><i /><i /></div>}
          <small className="muted">{escribe.parcial ? 'Rito está escribiendo…' : escribe.paso || 'Leyendo…'}</small></div></div>}
        <div ref={end} />
      </div>
      {last?.sugerencias?.length > 0 && !busy && <div className="quick sug">{last.sugerencias.map((q) => <button key={q} disabled={cerrandoVoz} onClick={() => send(q)}>{q}</button>)}</div>}
      {avisando && <AvisoSeguridad tareas={tareas.filter((t) => !t.detenida)} microLentes={microLentes} recibe={alAviso} onMandar={avisarSeguridad} onClose={() => setAvisando(false)} />}
      <div className="quick"><button className="seg-boton" disabled={cerrandoVoz} onClick={() => { callar(); setAvisando(true) }}><Icon n="alert" s={16} /> Avisar un peligro</button>{RAPIDAS.map(([l, t]) => <button key={l} disabled={cerrandoVoz} onClick={() => (t.endsWith('?') ? send(t) : setDraft(t))}>{l}</button>)}</div>
      <PorEnviar files={files} setFiles={setFiles} />
      {deLentes && files.length > 0 && !draft && <p className="de-lentes" role="status">Di de qué tarea es: elígela en Tareas o escríbela. Si la mandas así, Rito la busca.</p>}
      {voz.error && <p className="voz-error" role="alert">{voz.error}</p>}
      {borrador && <BorradorDoc d={borrador} onClose={() => setBorrador(null)} />}
      <span className="sr-only" role="status">{cerrandoVoz ? 'Transcribiendo tu nota de voz' : ''}</span>
      <div className="composer">
        {voz.grabando ? <>
          <button className="clip" aria-label="Descartar nota de voz" onClick={voz.cancelar}><Icon n="x" /></button>
          <Grabando voz={voz} />
        </> : <>
          <label className="clip" title="Sacar foto"><Icon n="camera" /><input type="file" accept="image/*" capture="environment" aria-label="Sacar foto" disabled={cerrandoVoz} onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = '' }} /></label>
          <label className="clip" title="Adjuntar foto, video, PDF o Excel"><Icon n="clip" /><input type="file" accept={ACEPTA} multiple aria-label="Adjuntar archivos" disabled={cerrandoVoz} onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = '' }} /></label>
          <input id="msg-capataz" ref={input} value={draft} placeholder={cerrandoVoz ? 'Transcribiendo…' : 'Escribe un mensaje'} readOnly={cerrandoVoz} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && !cerrandoVoz && send()} />
        </>}
        {!voz.grabando && !draft && !files.length && vozDisponible
          ? <button className="sendbtn" aria-label={!microLentes ? 'Grabar nota de voz' : lentesOyen ? 'Terminar y mandar lo que cuentas a los lentes' : 'Contar con los lentes lo que hice'} aria-pressed={microLentes ? lentesOyen : undefined} disabled={busy || cerrandoVoz} onClick={() => { callar(); if (microLentes) Lentes.contar(); else voz.grabar() }}><Icon n="mic" /></button>
          : <button className="sendbtn" aria-label={voz.grabando ? 'Enviar nota de voz' : 'Enviar'} disabled={busy || (!draft && !files.length && !voz.grabando)} onClick={() => send()}><Icon n="send" /></button>}
      </div>
    </div>
  )
}

function TaskCard({ k }) {
  return (
    <div className="taskcard">
      <b>{k.tarea}</b>
      <div className="tc-bar"><span>{pct(k.de)}</span><Bar v={k.a} /><span>{pct(k.a)}</span></div>
      <small>{k.estado === 'validada' ? <><b>Tarea cerrada.</b> Sube el avance de la obra.</> : <>Espera validación del supervisor.</>}</small>
    </div>
  )
}

/* ============================================================ OFICINA TÉCNICA */
/* ------------------------------------------------------------ validación del EDP (la corre el código) */
const ICO_VAL = { ok: 'check', obs: 'alert', bloq: 'x' }
const ETQ_LINEA = { lista: 'Lista', observada: 'Observada', bloqueada: 'Bloqueada' }
function Controles({ items }) {
  return <ul className="val-ctl">{items.map((c) => <li key={c.id} className={c.estado}><Icon n={ICO_VAL[c.estado]} s={16} /><span><b>{c.nombre}</b><small>{c.detalle}</small></span></li>)}</ul>
}
function Cargar({ destino, documento, texto = 'Cargar documento', onCargar }) {
  return (
    <label className="btn sm">
      {texto}
      <input type="file" className="sr-only" aria-label={`${texto}: ${documento}`} accept="image/*,application/pdf,.pdf" onChange={onCargar(destino)} />
    </label>
  )
}
function ValidacionEdp() {
  const { s, run, runAgent, ir, destino } = useApp()
  const v = s.validacion, r = v.resumen
  const porPedir = v.lineas.flatMap((l) => l.documentos).filter((d) => !d.pedido).length
  const recibidos = s.pedidos.filter((p) => p.estado === 'recibido' || p.estado === 'encontrado')
  const abiertos = s.pedidos.filter((p) => p.estado === 'pedido')
  const [aviso, setAviso] = useState('')
  const pedir = async (step_id) => {
    const x = await run(() => post('/api/edp/pedir-respaldo', { step_id }))
    if (x?.a?.length) setAviso(`Rito le escribió a ${x.a[0].capataz} por su chat y le llegó un aviso al teléfono.`)
  }
  const seguir = async () => {
    const x = await run(() => post('/api/edp/seguimiento', { forzar: true }))
    setAviso(x?.hechos?.length ? x.hechos.join('. ') + '.' : 'Nada que recordar por ahora.')
  }
  const faltanMandante = v.cumplimiento.filter((d) => d.estado !== 'ok').length
  const faltan = r.documentos_faltantes + faltanMandante
  const cargar = useCargarDocumento()
  // Las tarjetas de arriba filtran las partidas; al llegar desde otro lado se ven todas
  const [elegido, setFiltro] = useState('')
  // Si se resolvió todo lo filtrado, vuelven a verse todas
  const filtro = v.lineas.some((l) => l.estado === elegido) ? elegido : ''
  useEffect(() => { if (destino) setFiltro(destino.filtro || '') }, [destino])
  const [q, setQ] = useState('')
  useEffect(() => { if (destino) setQ('') }, [destino])
  const delEstado = filtro ? v.lineas.filter((l) => l.estado === filtro) : v.lineas
  const lineas = delEstado.filter((l) => coincide(q, l.codigo, l.descripcion, l.documentos.map((d) => `${d.documento} ${d.nombre}`)))
  const verPartidas = (f) => ir({ rol: 'ot', tab: 'edp', filtro: f, foco: 'val-partidas' })
  const docsPartidas = v.lineas.flatMap((l) => l.documentos.map((d) => ({ ...d, codigo: l.codigo })))
  const docsMandante = v.cumplimiento.filter((d) => d.estado !== 'ok')
  const delContrato = documentosDelContrato(s)
  const tarjeta = (f, n, texto, monto) => n > 0
    ? <button className={f} aria-pressed={filtro === f} onClick={() => (filtro === f ? setFiltro('') : verPartidas(f))}><b>{n}</b><span>{texto}</span><small>{mm(monto)}</small></button>
    : <div className={f}><b>{n}</b><span>{texto}</span><small>{mm(monto)}</small></div>
  const pedidoDe = (d) => d.pedido
    ? <span className="tag observada">{d.pedido.escalado ? 'Escalado a oficina técnica' : d.pedido.recordatorios ? `Recordado a ${d.pedido.capataz} · ${d.pedido.recordado}` : `Pedido a ${d.pedido.capataz || 'terreno'} · ${d.pedido.hora}`}</span>
    : <button className="btn sm" aria-label={`Pedir al capataz: ${d.documento} de ${d.nombre}`} onClick={() => pedir(d.step)}>Pedir al capataz</button>
  return (
    <section className="card val-edp" aria-labelledby="val-edp-h">
      <div className="card-h">
        <h3 id="val-edp-h">Validación del EDP N° {s.edp.numero}</h3>
        {porPedir > 0 && <button className="btn primary" onClick={() => runAgent('Rito está consiguiendo los documentos', '/api/edp/conseguir-documentos')}><Icon n="spark" s={16} /> Conseguir {porPedir} {porPedir === 1 ? 'documento' : 'documentos'} con Rito</button>}
        {porPedir === 0 && abiertos.length > 0 && <button className="btn" onClick={seguir} title="Rito recuerda al capataz y, si ya le recordó, se lo pide al otro turno">Hacer seguimiento ahora</button>}
      </div>
      <p className="muted">El código revisa cada partida antes de firmar: valores, respaldo en terreno y documentos que exige la BMP. Se actualiza en vivo con lo que mandan los capataces.</p>
      {aviso && <p className="val-aviso" role="status"><Icon n="check" s={16} /><span>{aviso}</span><button className="link" onClick={() => setAviso('')}>Cerrar</button></p>}
      <EstadoEmision />
      <div className="val-res">
        {tarjeta('lista', r.listas, r.listas === 1 ? 'partida lista' : 'partidas listas', r.monto_listo)}
        {tarjeta('observada', r.observadas, r.observadas === 1 ? 'observada' : 'observadas', r.monto_observado)}
        {tarjeta('bloqueada', r.bloqueadas, r.bloqueadas === 1 ? 'bloqueada' : 'bloqueadas', r.monto_bloqueado)}
        {faltan > 0
          ? <button onClick={() => ir({ rol: 'ot', tab: 'edp', foco: 'val-faltan' })}><b>{faltan}</b><span>{faltan === 1 ? 'documento falta' : 'documentos faltan'}</span><small>{r.documentos_faltantes} de partidas · {faltanMandante} del mandante</small><small>{r.documentos_pedidos} {r.documentos_pedidos === 1 ? 'pedido' : 'pedidos'} a terreno</small></button>
          : <div><b>0</b><span>documentos faltan</span><small>Está todo cargado</small></div>}
      </div>

      {faltan > 0 && <>
        <h4 id="val-faltan">Documentos que faltan</h4>
        <ul className="val-docs">
          {docsPartidas.map((d) => (
            <li key={d.step} id={`doc-${d.step}`}>
              <span><b>{d.documento}</b><small>{d.codigo} · {d.nombre}</small></span>
              {pedidoDe(d)}
              <Cargar destino={{ step_id: d.step }} documento={`${d.documento} de ${d.nombre}`} onCargar={cargar} />
            </li>))}
          {docsMandante.map((d) => (
            <li key={d.id} id={`doc-${d.id}`}>
              <span><b>{d.documento}</b><small>Lo exige el contrato. Lo carga oficina técnica</small></span>
              <Cargar destino={{ cumplimiento_id: d.id }} documento={d.documento} onCargar={cargar} />
            </li>))}
        </ul>
      </>}

      <h4>Valores calculados</h4>
      <Controles items={v.controles} />

      <div className="val-partidas" id="val-partidas">
        <h4>Partidas{filtro && ` ${{ lista: 'listas', observada: 'observadas', bloqueada: 'bloqueadas' }[filtro]}`}</h4>
        {filtro && <button className="link" onClick={() => verPartidas('')}>Ver todas</button>}
      </div>
      <Filtros etiqueta="Buscar partida" q={q} setQ={setQ} visibles={lineas.length} total={delEstado.length} />
      <ul className="val-lin">{lineas.map((l) => (
        <li key={l.codigo} id={`linea-${l.codigo}`} className={l.estado}>
          <details open={['observada', 'bloqueada'].includes(filtro) || undefined}>
            <summary><span className="chev"><Icon n="chev" s={16} /></span><span className={'tag ' + l.estado}>{ETQ_LINEA[l.estado]}</span><b>{l.codigo}</b><span className="desc">{l.descripcion}</span><span className="monto">{mm(l.monto)}</span></summary>
            <Controles items={l.checks} />
            {l.documentos.length > 0 && <ul className="val-docs">{l.documentos.map((d) => (
              <li key={d.step}>
                <span><b>{d.documento}</b><small>{d.nombre}</small></span>
                {pedidoDe(d)}
                <Cargar destino={{ step_id: d.step }} documento={`${d.documento} de ${d.nombre}`} onCargar={cargar} />
              </li>))}</ul>}
          </details>
        </li>))}</ul>

      <h4 id="val-mandante">Documentos del mandante</h4>
      <ul className="val-docs">{v.cumplimiento.map((d) => (
        <li key={d.id}>
          <span className={'tag ' + (d.estado === 'ok' ? 'lista' : 'bloqueada')}>{d.estado === 'ok' ? 'Cargado' : 'Falta'}</span>
          <span>{d.documento}</span>
          <AbrirDoc c={delContrato.find((c) => c.id === d.id)} />
          {d.estado !== 'ok' && <Cargar destino={{ cumplimiento_id: d.id }} documento={d.documento} texto="Cargar" onCargar={cargar} />}
        </li>))}</ul>

      {(v.documentos.length > 0 || recibidos.length > 0) && <>
        <h4>Documentos recibidos</h4>
        <ul className="val-ctl">
          {recibidos.map((p) => <li key={'p' + p.id} className="ok"><Icon n="check" s={16} /><span><b>{p.documento}</b><small>{s.steps.find((x) => x.id === p.step_id)?.nombre} · {p.estado === 'encontrado' ? `Rito lo encontró en una ${p.fuente}` : `recibido ${p.recibido}${p.capataz ? ` de ${p.capataz}` : ''}`}</small></span></li>)}
          {v.documentos.filter((d) => !d.aceptado).map((d) => <li key={'d' + d.id} className="obs"><Icon n="alert" s={16} /><span><b>{d.para}</b><small>{d.archivo} · {d.hora} · {d.observacion}</small></span></li>)}
        </ul>
      </>}
    </section>
  )
}

function AbrirDoc({ c }) {
  return (c?.abrir || []).map((a, i) => (
    <button key={i} className="btn sm" aria-label={`Ver PDF: ${a.texto}`} onClick={() => abrirArchivo(c.abrir, i)}>Ver {a.tipo === 'pdf' ? 'PDF' : 'foto'}{c.abrir.length > 1 && ` ${i + 1}`}</button>))
}
// El estado de pago se puede leer siempre. Mientras falte algo sale marcado como borrador; la carpeta sí espera
function VerEdp() {
  const { s } = useApp()
  const nombre = nombreEdp(s)
  return <button className="btn" onClick={() => abrirArchivo([{ clave: `edp|${Date.now()}`, nombre: `${nombre}.pdf`, tipo: 'pdf', texto: nombre, crear: () => edpPdf(s) }], 0)}>Ver el PDF{s.validacion.resumen.emitible ? '' : ' (borrador)'}</button>
}

// Pestañas accesibles (patrón WAI-ARIA): flechas, Inicio y Fin mueven la selección
function Pestanas({ id, etiqueta, tabs, actual, onCambiar }) {
  const refs = useRef({})
  // La pestaña activa siempre a la vista: se mueve la barra, no la página
  useEffect(() => {
    const t = refs.current[actual], barra = t?.parentElement
    if (!barra) return
    const a = t.getBoundingClientRect(), b = barra.getBoundingClientRect()
    if (a.left < b.left || a.right > b.right) barra.scrollLeft += a.left - b.left - (b.width - a.width) / 2
  }, [actual])
  const mover = (e) => {
    const ks = tabs.map((t) => t.id), i = ks.indexOf(actual)
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ks.length - 1 }[e.key]
    if (j === undefined) return
    e.preventDefault()
    const k = ks[(j + ks.length) % ks.length]
    onCambiar(k)
    refs.current[k]?.focus()
  }
  return (
    <div className="tabs" role="tablist" aria-label={etiqueta} onKeyDown={mover}>
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => (refs.current[t.id] = el)} role="tab" id={`${id}-t-${t.id}`} aria-controls={`${id}-p-${t.id}`}
          aria-selected={actual === t.id} tabIndex={actual === t.id ? 0 : -1} className={'tab' + (actual === t.id ? ' on' : '')} onClick={() => onCambiar(t.id)}>
          {t.texto}{t.n > 0 && <span className="tab-n" aria-label={`, ${t.unidad ? `${t.n} ${t.unidad}` : pendientes(t.n)}`}>{t.n}</span>}
        </button>))}
    </div>
  )
}
function Panel({ id, tab, children, ...mas }) {
  return <div {...mas} role="tabpanel" id={`${id}-p-${tab}`} aria-labelledby={`${id}-t-${tab}`} tabIndex={0} className="tab-panel">{children}</div>
}
function usePestana(clave, inicial) {
  const [t, setT] = useState(() => { try { return localStorage.getItem(clave) || inicial } catch { return inicial } })
  const cambiar = (x) => { setT(x); try { localStorage.setItem(clave, x) } catch { /* sin almacenamiento */ } }
  return [t, cambiar]
}

// Carga un documento de una tarea o del mandante; Rito lo revisa
function useCargarDocumento() {
  const { runAgent } = useApp()
  return (destino) => (e) => {
    const fs = [...(e.target.files || [])]
    e.target.value = ''
    if (!fs.length) return
    const fd = new FormData()
    Object.entries(destino).forEach(([k, x]) => fd.append(k, x))
    fs.forEach((f) => fd.append('archivo', f))
    runAgent('Rito está revisando el documento', '/api/edp/documento', fd)
  }
}

// Lo que el mandante devolvió u observó en una partida, y cómo lo gestiona oficina técnica
const ETQ_MANDANTE = { respaldo: 'El mandante pide más respaldo', rechazada: 'El mandante rechazó la partida', observada: 'Aprobada con observación' }
function GestionMandante({ r, linea, compacto, setAviso }) {
  const { s, run } = useApp()
  const cargar = useCargarDocumento()
  const leccion = (s.lecciones || []).find((x) => x.partida === r.codigo && x.comentario === r.comentario)
  const tarea = linea && r.para && [...linea.faltantes, ...linea.respaldos].find((x) => x.step === r.para.step)
  const pedido = r.gestion?.como === 'capataz' && s.pedidos.find((p) => p.step_id === r.gestion.step)
  const capataz = async () => {
    const x = await run(() => post(`/api/edp/gestion/${r.codigo}`, { como: 'capataz' }))
    if (x?.a?.length) setAviso(`Rito se lo pidió a ${x.a[0].capataz} por su chat. Cuando llegue, lo reenvías desde acá.`)
  }
  const reenviar = async () => {
    const t = await askText('¿Qué le respondes al mandante?', 'Va junto con la partida reenviada. Si hace falta, carga antes el documento.')
    if (t !== null) run(() => post(`/api/edp/gestion/${r.codigo}`, { como: 'reenviar', respuesta: t }))
  }
  const observada = r.estado === 'observada'
  return (
    <div id={compacto ? `mandante-${r.codigo}` : undefined} className={'item' + (r.estado === 'rechazada' ? ' alta' : '') + (compacto ? '' : ' apilado')}>
      <div className={'item-k ' + (observada ? 'val' : 'alerta')}>{r.llego ? 'Llegó el respaldo' : ETQ_MANDANTE[r.estado]}</div>
      <div className="item-b">
        <b>{r.codigo} · {linea?.descripcion}</b>
        {r.comentario && <p className="comment">“{r.comentario}”<small className="muted"> · mandante, {r.hora}</small></p>}
        {pedido && <p className="muted">{pedido.estado === 'pedido' ? `Pedido a ${r.gestion.capataz} a las ${r.gestion.hora}; Rito le hace seguimiento.` : `${r.gestion.capataz} lo mandó ${pedido.recibido ? `a las ${pedido.recibido}` : ''}. Revísalo y reenvía la partida al mandante.`}</p>}
        {leccion && !compacto && <p className="aprendio"><Icon n="spark" s={14} /> Rito aprendió la lección {leccion.id}: {leccion.prevencion}</p>}
      </div>
      <div className="item-a">
        {observada ? (!r.gestion && <button className="btn" onClick={() => run(() => post(`/api/edp/gestion/${r.codigo}`, { como: 'visto' }))}>Marcar como vista</button>) : <>
          {!r.gestion && tarea && <button className="btn primary" onClick={capataz}>Pedírselo a {r.para.capataz}</button>}
          {(!r.gestion || r.llego) && <button className={'btn' + (r.llego ? ' primary' : '')} onClick={reenviar}>{r.llego ? 'Reenviar al mandante' : 'Lo resuelvo yo'}</button>}
          {!r.gestion && tarea && !compacto && <Cargar destino={{ step_id: tarea.step }} documento={`${tarea.documento || 'respaldo'} de ${tarea.nombre}`} onCargar={cargar} />}
        </>}
      </div>
    </div>
  )
}

function MandanteOt() {
  const [q, setQ] = useState('')
  const { s } = useApp()
  const [aviso, setAviso] = useState('')
  const conRespaldo = s.edp.lineas.filter((l) => l.monto > 0)
  const calza = (l) => coincide(q, l.codigo, l.descripcion, respaldosDe(l, s).lista.map((x) => x.texto), l.respaldos.map((x) => x.nombre))
  const revisadas = s.edp.lineas.filter((l) => l.revision.estado !== 'pendiente' || l.revision.respuesta_ot)
  const pend = new Map(s.mandante_por_gestionar.map((r) => [r.codigo, r]))
  const lecciones = [...(s.lecciones || [])].reverse()
  return (
    <>
      <div className="card">
        <h3>Revisión del mandante · EDP N° {s.edp.numero}</h3>
        <p className="muted" role="status">{aviso}</p>
        {!revisadas.length && <p className="muted">El mandante aún no revisa este EDP. Cuando apruebe, observe, pida respaldo o rechace una partida, lo verás aquí para gestionarlo.</p>}
        {revisadas.map((l) => {
          const r = pend.get(l.codigo)
          if (r) return <GestionMandante key={l.codigo} r={r} linea={l} setAviso={setAviso} />
          const rv = l.revision
          return (
            <div key={l.codigo} className="item quieto">
              <div className="item-k">{rv.estado === 'pendiente' ? 'Reenviada' : EST[rv.estado]}</div>
              <div className="item-b"><b>{l.codigo} · {l.descripcion}</b>
                {rv.comentario && <p className="comment">“{rv.comentario}”</p>}
                {rv.respuesta_ot && <p className="muted">Respondiste: {rv.respuesta_ot}{rv.anterior?.comentario ? ` (el mandante había dicho: «${rv.anterior.comentario}»)` : ''}</p>}
                {rv.gestion?.como === 'capataz' && <p className="muted">Pedido a {rv.gestion.capataz} a las {rv.gestion.hora}; Rito le hace seguimiento.</p>}
              </div>
            </div>
          )
        })}
      </div>
      <DocumentosContrato s={s} />
      <div className="card">
        <h3>Respaldos que ve el mandante</h3>
        <div className="row-btns"><VerEdp /></div>
        <Filtros etiqueta="Buscar partida, tarea o documento" q={q} setQ={setQ} visibles={conRespaldo.filter(calza).length} total={conRespaldo.length} />
        {conRespaldo.filter(calza).map((l) => (
          <details key={l.codigo} className="resp-linea" open={q.trim().length > 1 || undefined}><summary>{l.codigo} · {l.descripcion}</summary><Respaldos linea={l} s={s} /></details>))}
      </div>
      <div className="card">
        <h3>Lo que Rito aprendió del mandante</h3>
        <p className="muted">Cada comentario del mandante queda como lección. Rito la usa al revisar el próximo EDP y te avisa antes del corte.</p>
        <ul className="lecciones">{lecciones.map((l) => (
          <li key={l.id} className={l.nueva ? 'nueva' : ''}>
            <span className="tag">{l.id}{l.nueva ? ' · nueva' : ''}</span>
            <div><b>{l.que}</b><small className="muted">{l.fuente} · {l.impacto}</small><small>Qué hace Rito: {l.prevencion}</small></div>
          </li>))}</ul>
      </div>
    </>
  )
}

function Oficina() {
  const { s, run, runAgent, ir, destino } = useApp()
  const e = s.edp, t = e.totales, a = s.analisis_edp
  const cargar = useCargarDocumento()
  const [pedido, setPedido] = useState(null)
  const siguiente = (b) => pasarFocoAlSiguiente(b, '#ot-p-revisar', '#ot-t-revisar')
  const step = (id) => s.steps.find((x) => x.id === id)
  const escalados = s.pedidos.filter((p) => p.escalado && p.estado === 'pedido')
  const { lentes, sinServicio } = useLentesEnrolados()
  const [abrir, setAbrir] = useState(false)
  const [tab, setTab] = usePestana('rito-ot-pestana', 'revisar')
  useEffect(() => { if (destino?.rol === 'ot' && destino.tab) setTab(destino.tab) }, [destino]) // eslint-disable-line react-hooks/exhaustive-deps
  const r = s.validacion.resumen
  const linea = (c) => e.lineas.find((l) => l.codigo === c)
  const [aviso, setAviso] = useState('')
  const seguridad = s.seguridad.filter(abierto)
  const [verIwp, setVerIwp] = useState(null)
  const graves = seguridad.filter((c) => c.grave && c.estado === 'nuevo')
  // El capataz necesita saber si su aviso llegó: cuenta como visto solo si de verdad está en esta pantalla
  const sinVer = seguridad.filter((c) => !c.visto && (tab === 'seguridad' || c.id === graves[0]?.id)).map((c) => c.id).join()
  useEffect(() => {
    if (!sinVer) return
    const ver = () => { if (document.visibilityState === 'visible') run(() => post('/api/seguridad/visto', { ids: sinVer.split(',') })) }
    ver()
    document.addEventListener('visibilitychange', ver)
    return () => document.removeEventListener('visibilitychange', ver)
  }, [sinVer]) // eslint-disable-line react-hooks/exhaustive-deps
  // Filtros de Por revisar. Al llegar desde otro lado se limpian, para que lo buscado esté a la vista
  const [q, setQ] = useState('')
  const [tipo, setTipo] = useState('')
  useEffect(() => { if (destino?.tab === 'revisar') { setQ(''); setTipo('') } }, [destino])
  const bandeja = listaPendientes(s)
  // Si el tipo elegido ya se resolvió entero, no puede esconder lo demás
  const elegido = bandeja.some((x) => x.tipo === tipo) ? tipo : ''
  const visibles = bandeja.filter((x) => (!elegido || x.tipo === elegido) && coincide(q, x.titulo, x.detalle, x.mas))
  const vistos = new Set(visibles.map((x) => x.id))
  const cuenta = (xs) => xs.filter((x) => !x.espera).length
  const esperando = visibles.length - cuenta(visibles)
  const ver = (t, id) => vistos.has(`${t}-${id}`)
  const cncs = s.cnc.filter((x) => ver('cnc', x.id))
  const avisos = (a?.alertas || []).filter((al) => vistos.has(idAviso(al)))
  const porVer = (xs) => xs.filter((x) => !x.pedido), enEspera = (xs) => xs.filter((x) => x.pedido)
  const tarjetaCnc = (x) => {
      const crew = s.cuadrillas.find((c) => c.nombre === x.cuadrilla)
      const suyo = crew && `${crew.id}-${crew.turnos.find((y) => y.capataz === x.capataz)?.id || 'D'}`
      const ev = step(s.evidencias.find((y) => y.id === x.id)?.step_id)
      return (
        <div key={x.id} id={`cnc-${x.id}`} className={'item apilado' + (x.pedido ? ' quieto' : ' media')}>
          <div className="item-k cnc">Sin avance</div>
          <div className="item-b">
            <b>{x.cuadrilla}, {x.turno.toLowerCase()}: {x.causa}</b>
            <p className="muted">“{x.texto}”</p>
            <div className="chips">{x.alternativa ? <span className="ok">Cambió a: {x.alternativa}</span> : <span>{x.n_alternativas} alternativas propuestas al capataz</span>}{x.imputable_mandante && <span className="warn">Respaldo para pedir aumento de plazo</span>}{x.pedido && <span className="ok">Le escribiste a {x.pedido.a} · {x.pedido.hora}</span>}</div>
          </div>
          <div className="item-a">
            {ev && <button className="btn" onClick={() => ir(irATarea(ev))}>Ver la tarea</button>}
            {!x.pedido && <button className="btn" onClick={(y) => setPedido({ boton: y.currentTarget, titulo: `${x.cuadrilla}: ${x.causa}`, chat: suyo, cnc: x.id, texto: `Vimos que no pudieron avanzar por ${minus(x.causa)}. ¿Cómo siguen? Si puedes, manda una foto de cómo quedó el frente.` })}>Pedir a la cuadrilla</button>}
            <button className="btn" onClick={() => run(() => post('/api/pendiente/listo', { cnc: x.id }))}>Ya lo vi</button>
          </div>
        </div>
      )
  }
  const tarjetaAviso = (al) => {
      const d = destinoDeAviso(s, al)
      return (
        <div key={al.mensaje} id={idAviso(al)} className={'item apilado ' + (al.pedido ? 'quieto' : al.severidad)}>
          <div className={'item-k ' + (al.severidad === 'alta' ? 'alerta' : 'cnc')}>Antes del corte</div>
          <div className="item-b"><b>{al.mensaje}</b><p className="muted">{al.accion}{al.leccion && <> · aprendido de la lección {al.leccion}</>}</p>
            {al.pedido && <div className="chips"><span className="ok">Le escribiste a {al.pedido.a} · {al.pedido.hora}</span></div>}</div>
          <div className="item-a">
            <button className="btn" aria-label={`Ver qué pasa: ${al.mensaje}`} onClick={() => ir(d.ir)}>Ver qué pasa</button>
            {d.contrato && <Cargar destino={{ cumplimiento_id: d.contrato.id }} documento={d.contrato.documento} onCargar={cargar} />}
            {!al.pedido && (d.falta
              ? <button className="btn primary" onClick={async () => { const x = await run(() => post('/api/edp/pedir-respaldo', { step_id: d.falta.step })); if (x) setAviso(x.a.length ? `Rito se lo pidió a ${x.a[0].capataz} por su chat.` : 'Ese documento ya estaba pedido. Rito le hace seguimiento.') }}>Pedir a la cuadrilla</button>
              : <button className="btn" onClick={(y) => setPedido({ boton: y.currentTarget, titulo: al.mensaje, step: d.step, chat: d.chat, aviso: al.mensaje })}>Pedir a la cuadrilla</button>)}
            <button className="btn" onClick={() => run(() => post('/api/pendiente/listo', { aviso: al.mensaje }))}>Ya lo vi</button>
          </div>
        </div>
      )
  }
  const irA = (k) => { setTab(k); setTimeout(() => document.getElementById(`ot-t-${k}`)?.focus(), 0) }
  const tabs = [
    { id: 'revisar', texto: 'Por revisar', n: s.bandeja_total },
    { id: 'seguridad', texto: 'Seguridad', n: seguridad.length },
    { id: 'proyeccion', texto: 'Proyección' },
    { id: 'bitacora', texto: 'Bitácora de terreno' },
    { id: 'edp', texto: 'Validación del EDP', n: r.bloqueadas },
    { id: 'mandante', texto: 'Mandante', n: s.mandante_por_gestionar.length },
    { id: 'avance', texto: 'Avance y BIM', n: s.montaje.filter((m) => m.estado === 'por_confirmar').length },
    { id: 'lentes', texto: 'Terreno en vivo', n: lentes?.filter((l) => l.transmite).length || 0 },
  ]
  return (
    <div className="ot">
      <div className="ot-main">
        <div className="hello">
          <h2>{s.bandeja_total
            ? <button className="h-link" onClick={() => ir({ rol: 'ot', tab: 'revisar', foco: '#ot-p-revisar .item:not(.quieto)' })}>Tienes {pendientes(s.bandeja_total)} por revisar <Icon n="chev" s={20} /></button>
            : 'Bandeja al día'}</h2>
          <p className="muted">Nadie armó planillas: el agente juntó solo lo que necesita una decisión humana.</p>
        </div>
        <Semaforo s={s} ir={ir} />
        {graves.length > 0 && tab !== 'seguridad' && <div className="seg-urgente" role="alert"><Icon n="alert" s={20} /><span><b>{graves[0].sigue ? 'El peligro sigue, según el capataz.' : graves.length === 1 ? 'Hay un aviso grave de seguridad sin tomar.' : `Hay ${graves.length} avisos graves de seguridad sin tomar.`}</b> {graves[0].capataz}: {graves[0].texto}</span><button className="btn" onClick={() => irA('seguridad')}>Ver el aviso</button></div>}
        <Pestanas id="ot" etiqueta="Oficina técnica" tabs={tabs} actual={tab} onCambiar={setTab} />
        <div role="status">{aviso && <p className="val-aviso"><Icon n="check" s={16} /><span>{aviso}</span><button className="link" onClick={() => setAviso('')}>Cerrar</button></p>}</div>

        {tab === 'revisar' && <Panel id="ot" tab="revisar" onClickCapture={(ev) => { const b = ev.target.closest('.item button'); if (b) siguiente(b) }}>
        {(bandeja.length > 1 || q || elegido) && <Filtros etiqueta="Buscar en mis pendientes" q={q} setQ={setQ} valor={elegido} setValor={setTipo} visibles={cuenta(visibles)} total={cuenta(bandeja)} nota={esperando ? `${esperando} esperando respuesta` : ''}
          opciones={Object.entries(TIPOS_PENDIENTE).filter(([id]) => bandeja.some((x) => x.tipo === id)).map(([id, texto]) => ({ id, texto, n: cuenta(bandeja.filter((x) => x.tipo === id)) }))} />}
        {bandeja.length > 0 && !vistos.size && <div className="item ghost"><div className="item-b"><b>Ningún pendiente coincide con tu búsqueda.</b></div></div>}
        {s.pendientes.filter((ev) => ver('avance', ev.id)).map((ev) => (
          <div key={ev.id} id={`avance-${ev.id}`} className="item">
            <div className="item-k val">Validar avance</div>
            {ev.imagenes?.[0] && <img src={ev.imagenes[0]} alt="Evidencia" onClick={() => verFoto(ev.imagenes[0])} />}
            <div className="item-b">
              <b>{step(ev.step_id)?.nombre}</b>
              <p className="muted">{ev.razon}</p>
              <div className="chips"><span>{pct(ev.avance)} de avance</span><span>confianza {pct(ev.confianza)}</span><span>{mm(ev.monto)}</span><span>{s.turnos[ev.turno]?.nombre.toLowerCase()}</span></div>
            </div>
            <div className="item-a">
              <button className="btn primary" onClick={() => run(() => post(`/api/validacion/${ev.id}`, { accion: 'confirmar' }))}><Icon n="check" s={16} /> Validar</button>
              <button className="btn" onClick={async () => { const motivo = await askText('¿Por qué la rechazas?', 'El motivo le llega al capataz por chat.'); if (motivo !== null) run(() => post(`/api/validacion/${ev.id}`, { accion: 'rechazar', motivo })) }}>Rechazar</button>
            </div>
          </div>
        ))}

        {s.mandante_por_gestionar.filter((m) => ver('mandante', m.codigo)).map((m) => <GestionMandante key={'m' + m.codigo} r={m} linea={linea(m.codigo)} compacto setAviso={setAviso} />)}

        {escalados.filter((p) => ver('documento', p.id)).map((p) => (
          <div key={'e' + p.id} id={`documento-${p.id}`} className="item alta">
            <div className="item-k alerta">Documento sin respuesta</div>
            <div className="item-b"><b>{p.documento}: {step(p.step_id)?.nombre}</b>
              <p className="muted">Rito se lo pidió a {p.capataz} a las {p.hora} y le recordó a las {p.recordado}. Llama al supervisor o carga el documento en la validación del EDP.</p></div>
            <div className="item-a"><button className="btn" onClick={() => ir({ rol: 'ot', tab: 'edp', foco: `doc-${p.step_id}` })}>Ver el documento</button></div>
          </div>
        ))}

        {porVer(cncs).map(tarjetaCnc)}

        {s.plan.propuestas.filter((x) => ver('nueva', x.id)).map((x) => (
          <div key={'p' + x.id} id={`nueva-${x.id}`} className="item">
            <div className="item-k val">Tarea nueva</div>
            <div className="item-b">
              <b>{x.nombre}</b>
              <p className="muted">{x.origen} · {x.motivo || 'sin motivo'}</p>
              <div className="chips"><span>{x.raf ? `Partida ${x.raf}` : 'Falta partida BMP'}</span><span>{x.cwp || 'Falta paquete'}</span><span className="warn">Quedará fuera del PBC</span></div>
            </div>
            <div className="item-a"><button className="btn primary" onClick={() => ir({ rol: 'plan', tab: 'nueva', foco: 'plan-nueva' })}>Revisar en planificación</button></div>
          </div>
        ))}

        {porVer(avisos).map(tarjetaAviso)}
        {(enEspera(cncs).length > 0 || enEspera(avisos).length > 0) && <h3 className="espera-t">Esperando respuesta</h3>}
        {enEspera(cncs).map(tarjetaCnc)}
        {enEspera(avisos).map(tarjetaAviso)}
        {!s.bandeja_total && <div className="item ghost"><div className="item-b"><b>No hay avances por validar ni pedidos del mandante.</b><p className="muted">Lo que reporten los capataces aparece aquí al tiro.</p></div></div>}
        {!a && <div className="item ghost"><div className="item-b"><b>El EDP del mes ya está calculado.</b><p className="muted">Pídele al agente financiero que lo revise: te dirá qué observaría el mandante y qué falta antes del corte.</p></div>
          <div className="item-a"><button className="btn primary" onClick={() => runAgent('El agente financiero está revisando el EDP', '/api/edp/generar')}><Icon n="spark" s={16} /> Revisar con IA</button></div></div>}
        </Panel>}

        {tab === 'edp' && <Panel id="ot" tab="edp"><ValidacionEdp /></Panel>}
        {tab === 'mandante' && <Panel id="ot" tab="mandante"><MandanteOt /></Panel>}
        {tab === 'lentes' && <Panel id="ot" tab="lentes"><LentesEnVivo lentes={lentes} sinServicio={sinServicio} cuadrillas={s.cuadrillas} /></Panel>}
        {tab === 'seguridad' && <Panel id="ot" tab="seguridad"><SeguridadOficina casos={s.seguridad} cuadrillas={s.cuadrillas} cwps={s.plan.cwps} run={run} /></Panel>}
        {tab === 'proyeccion' && <Panel id="ot" tab="proyeccion"><Proyeccion s={s} run={run} /></Panel>}
        {tab === 'bitacora' && <Panel id="ot" tab="bitacora"><BitacoraTerreno cuadrillas={s.cuadrillas} /></Panel>}
        {tab === 'avance' && <Panel id="ot" tab="avance">
          <div className="card">
            <div className="card-h"><h3>Modelo BIM por AWP</h3><small className="muted leyenda-foto"><Icon n="camera" s={14} /> fotos de terreno</small></div>
            <AgenteBim s={s} runAgent={runAgent} onVer={(id) => setVerIwp({ id })} />
            <Bim rollup={s.rollup} cwas={s.plan.cwas} partidas={s.partidas} fotos={s.fotos_iwp} onFoto={verFoto} montaje={s.montaje} run={run} ver={verIwp} />
          </div>
          <div className="card">
            <div className="card-h" id="avance-areas"><h3>Avance por área</h3><button className="link" onClick={() => setAbrir(!abrir)}>{abrir ? 'Ver menos' : 'Ver paquetes'}</button></div>
            <Areas abrir={abrir} />
          </div>
        </Panel>}
        {pedido && <PedirCuadrilla s={s} pedido={pedido} run={run} onClose={() => setPedido(null)} onListo={(t) => { setAviso(t); siguiente(pedido.boton) }} />}
      </div>

      <aside className="ot-side">
        <div className="card edpcard">
          <small className="muted">EDP N° {e.numero} · corte {fecha(e.corte)}</small>
          <div className="neto">{mm(t.neto)}</div>
          <small className="muted">netos a facturar · confección 0 HH</small>
          <dl>
            <dt>Bruto del período</dt><dd>{mm(t.bruto)}</dd>
            <dt>Reajuste UF</dt><dd>+{mm(t.reajuste)}</dd>
            <dt>Retención y anticipo</dt><dd>−{mm(t.retencion + t.anticipo)}</dd>
            <dt>Retención por documentos</dt><dd>−{mm(t.retencion_cumplimiento)}</dd>
          </dl>
          {a && <div className="ai-note"><Md text={a.resumen} /><Meta meta={a.meta} /></div>}
          <div className="stackbtn">
            <button className="btn primary" onClick={() => runAgent('El agente financiero está revisando el EDP', '/api/edp/generar')}><Icon n="spark" s={16} /> {a ? 'Volver a revisar con IA' : 'Revisar con IA'}</button>
            <DescargaEdp />
          </div>
        </div>
        <div className="card">
          <h3>Documentos del mandante</h3>
          <ul className="check">{s.validacion.cumplimiento.map((d) => <li key={d.id} className={'c-' + d.estado}><i /><span>{d.documento}{d.estado !== 'ok' && <small className="muted"> · falta</small>}</span>{d.estado === 'ok' ? <AbrirDoc c={documentosDelContrato(s).find((c) => c.id === d.id)} /> : <button className="btn sm" aria-label={`Ir a cargar: ${d.documento}`} onClick={() => ir({ rol: 'ot', tab: 'edp', foco: `doc-${d.id}` })}>Cargar</button>}</li>)}</ul>
        </div>
        <div className="card">
          <h3>Producción por turno hoy</h3>
          <ul className="turnlist">{s.produccion_turnos.map((p) => <li key={p.id}><span>{p.cuadrilla}<small>{p.turno.toLowerCase()} · {p.capataz}</small></span><b>{p.validadas}/{p.reportes}</b><b>{mm(p.monto)}</b></li>)}</ul>
          <p className="muted small">{s.restricciones_turno[0]}</p>
        </div>
      </aside>
    </div>
  )
}

// La carpeta del EDP (PDF + documentación) solo se descarga cuando la validación no tiene bloqueos
const faltaAvance = (r) => r.avance_faltante.map((a) => a.nombre.split(', ')[0].toLowerCase())
function motivoCorto(r) {
  if (r.avance_faltante.length) return `falta avance físico en ${faltaAvance(r).join(', ')}`
  return r.bloqueadas ? `${r.bloqueadas} ${r.bloqueadas === 1 ? 'partida bloqueada' : 'partidas bloqueadas'}` : 'hay controles bloqueados'
}

function DescargaEdp({ primary, compacto }) {
  const { s } = useApp()
  const r = s.validacion.resumen
  const id = useId()
  const [m, setM] = useState('')
  const [armando, setArmando] = useState(false)
  const base = `EDP-${s.edp.numero}-${s.proyecto.codigo}`
  const bajar = (zip) => async () => {
    setM('')
    setArmando(true)
    try {
      if (zip) {
        const { edpZip } = await import('./edpZip.js')
        await descargar(await edpZip(s), `${base}.zip`)
        setM('Carpeta del EDP descargada: PDF y documentación.')
      } else {
        await descargar(await edpPdf(s), `${base}${r.emitible ? '' : '-borrador'}.pdf`)
        setM('PDF listo.')
      }
    } catch (e) {
      setM(e?.code === 'declined' ? 'Descarga cancelada.' : 'No se pudo descargar en esta vista.')
    } finally {
      setArmando(false)
    }
  }
  const bloqueado = !r.emitible || armando
  return (
    <>
      <button className={'btn' + (primary ? ' primary' : '')} disabled={bloqueado} aria-describedby={!r.emitible ? id : undefined} onClick={bajar(true)}>
        <Icon n="down" s={16} /> {armando ? 'Armando la carpeta…' : 'Descargar EDP y documentación (.zip)'}
      </button>
      {!compacto && <button className="link" disabled={armando} onClick={bajar(false)}>Solo el PDF del EDP{r.emitible ? '' : ' (borrador)'}</button>}
      {!r.emitible && <small id={id} className="muted">La carpeta aún no se puede emitir: {motivoCorto(r)}.</small>}
      {m && <small className="muted" role="status">{m}</small>}
    </>
  )
}

function EstadoEmision() {
  const { s, runAgent } = useApp()
  const v = s.validacion, r = v.resumen
  const docsOk = r.documentos_faltantes === 0 && v.cumplimiento.every((d) => d.estado === 'ok')
  if (r.emitible)
    return (
      <div className="val-emision ok" role="status">
        <Icon n="check" s={20} />
        <div><b>EDP listo para emitir.</b><span>Avance validado y documentación completa: descarga la carpeta para el mandante.</span></div>
        <DescargaEdp primary compacto />
      </div>
    )
  return (
    <div className="val-emision bloq" role="status">
      <Icon n="alert" s={20} />
      {r.avance_faltante.length ? (
        <div>
          <b>Falta avance físico para emitir el EDP.</b>
          <ul>{r.avance_faltante.map((a) => <li key={a.step}>{a.nombre.split(', ')[0]} ({a.partida}): va en {pct(a.avance)}</li>)}</ul>
          <span>{docsOk ? 'La documentación está completa. ' : ''}Apenas el capataz reporte el avance con Rito, el EDP se libera.</span>
        </div>
      ) : r.documentos_faltantes > 0 ? (
        <div>
          <b>Faltan documentos para emitir el EDP.</b>
          <ul>{v.lineas.flatMap((l) => l.documentos).map((d) => <li key={d.step}>{d.documento} de {d.nombre}{d.pedido ? ` (pedido a ${d.pedido.capataz || 'terreno'})` : ''}</li>)}</ul>
          <span>El avance físico está completo. Rito los busca en lo que ya llegó y pide el resto al capataz del turno, con un borrador listo para firmar.</span>
        </div>
      ) : (
        <div><b>El EDP aún no se puede emitir.</b><ul>{r.motivos.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul></div>
      )}
      {r.documentos_faltantes > 0 && v.lineas.some((l) => l.documentos.some((d) => !d.pedido)) &&
        <button className="btn primary" onClick={() => runAgent('Rito está consiguiendo los documentos', '/api/edp/conseguir-documentos')}><Icon n="spark" s={16} /> Conseguir con Rito</button>}
    </div>
  )
}

function Areas({ abrir }) {
  const { s } = useApp()
  const r = s.rollup
  return (
    <div className="areas">
      {Object.values(r.cwa).map((a) => (
        <div key={a.id} className="area">
          <div className="arow big"><b>{a.nombre}</b><span>{pct(a.fisico)} <small className="muted">de {pct(a.programado)} programado</small></span></div>
          <Bar v={a.fisico} prog={a.programado} big />
          {a.cwps.map((cid) => { const c = r.cwp[cid]; const atras = c.programado - c.fisico > 0.15; return (
            <div key={cid} className="sub">
              <div className="arow"><span>{c.nombre}{atras && <span className="tag warn">atrasado</span>}</span><span>{pct(c.fisico)}</span></div>
              <Bar v={c.fisico} prog={c.programado} />
              {abrir && c.iwps.map((iid) => { const i = r.iwp[iid]; return <div key={iid} className="arow tiny"><span>{i.nombre}</span><span>{pct(i.fisico)}</span></div> })}
            </div>) })}
        </div>
      ))}
      <p className="muted small">Barra verde: avance real. Línea: lo programado a hoy.</p>
    </div>
  )
}

/* ============================================================ MANDANTE */
const ACC = [['aprobada', 'Aprobar'], ['observada', 'Aprobar con observación'], ['respaldo', 'Pedir más respaldo'], ['rechazada', 'Rechazar']]
const EST = { pendiente: 'Por revisar', aprobada: 'Aprobada', observada: 'Aprobada con observación', respaldo: 'Respaldo pedido', rechazada: 'Rechazada' }

function Mandante() {
  const { s, run, destino } = useApp()
  const e = s.edp, t = e.totales
  const lineas = e.lineas.filter((l) => l.monto > 0)
  const [q, setQ] = useState('')
  const [estado, setEstado] = useState('')
  useEffect(() => { if (destino) { setQ(''); setEstado('') } }, [destino])
  const cuantas = (x) => lineas.filter((l) => l.revision.estado === x).length
  const vistas = lineas.filter((l) => (!estado || !cuantas(estado) || l.revision.estado === estado) && coincide(q, l.codigo, l.descripcion, l.faltantes.map((x) => `${x.documento} ${x.nombre}`), l.respaldos.map((x) => [x.nombre, ...x.docs].join(' '))))
  const rev = lineas.filter((l) => l.revision.estado !== 'pendiente').length
  return (
    <div className="mand">
      <div className="doc-h">
        <div>
          <small className="muted">{s.proyecto.constructora} → {s.proyecto.mandante}</small>
          <h2>Estado de pago N° {e.numero}</h2>
          <p className="muted">Período {e.periodo.split(' a ').map(fecha).join(' al ')}. Cada partida trae su evidencia de terreno y su cálculo según la base de medición y pago.</p>
        </div>
        <div className="doc-tot" id="mand-carpeta">
          <small className="muted">Neto a facturar</small><div className="neto">{mm(t.neto)}</div>
          <small className="muted">Aprobable hoy (bruto): {mm(t.aprobable_hoy)}</small>
          <VerEdp />
          <DescargaEdp primary compacto />
        </div>
      </div>
      <DocumentosContrato s={s} />
      <div className="progress-rev"><Bar v={rev / (lineas.length || 1)} /><small className="muted">{rev} de {lineas.length} partidas revisadas. Puedes aprobar lo que está bien y facturar eso ya, sin devolver todo el EDP.</small></div>
      <Filtros etiqueta="Buscar partida, tarea o documento" q={q} setQ={setQ} valor={cuantas(estado) ? estado : ''} setValor={setEstado} visibles={vistas.length} total={lineas.length}
        opciones={Object.entries(EST).map(([id, texto]) => ({ id, texto, n: cuantas(id) })).filter((o) => o.n)} />
      <div className="lines">
        {vistas.map((l) => (
          <div key={l.codigo} id={`mand-${l.codigo}`} className={'line st-' + l.revision.estado}>
            <div className="line-a">
              <small className="muted">{l.codigo} · {l.tipo === 'suma_alzada' ? 'suma alzada' : 'precio unitario'}</small>
              <b>{l.descripcion}</b>
              <div className="calc">{num(l.periodo)} {l.unidad} × {clp(l.precio)} = <b>{clp(l.monto)}</b></div>
              <small className="muted">Acumulado {num(l.acumulado)} de {num(l.contratado)} {l.unidad} ({pct(l.pct_acumulado)}) · {l.respaldos.length} {l.respaldos.length === 1 ? 'tarea respaldada' : 'tareas respaldadas'}</small>
              {l.faltantes.length > 0 && <span className="tag warn">Falta {l.faltantes.map((f) => minus(f.documento)).join(', ')}</span>}
              {l.revision.comentario && <p className="comment">“{l.revision.comentario}”</p>}
              {l.revision.respuesta_ot && <p className="respuesta-ot"><b>Oficina técnica respondió:</b> {l.revision.respuesta_ot}{l.revision.anterior?.comentario ? <small className="muted"> · Tu comentario anterior: «{l.revision.anterior.comentario}»</small> : null}</p>}
            </div>
            <div className="line-b">
              <span className={'state ' + l.revision.estado}>{EST[l.revision.estado]}</span>
              <div className="acc">{ACC.map(([id, lab]) => (
                <button key={id} className={'btn sm ' + (l.revision.estado === id ? 'on ' + id : '')} onClick={async (ev) => {
                  const boton = ev.currentTarget
                  const c = id === 'aprobada' ? '' : await askText(lab, id === 'observada' ? 'Oficina técnica verá tu comentario y Rito lo tendrá en cuenta en los próximos EDP.' : 'Oficina técnica lo verá en su bandeja: lo resuelve o se lo pide a la cuadrilla.')
                  if (c === null) return
                  if (estado) pasarFocoAlSiguiente(boton, '.mand', '.mand .filtros input', '.line')
                  run(() => post(`/api/edp/linea/${l.codigo}`, { accion: id, comentario: c }))
                }}>{lab}</button>))}</div>
            </div>
            <Respaldos linea={l} s={s} />
          </div>
        ))}
      </div>
    </div>
  )
}

/* ============================================================ GERENCIA */
const SUG = ['¿Cuánto facturamos este mes y cuánto ahorramos en factoring?', '¿Por qué vamos atrasados y qué hacemos?', '¿Qué partidas puede observar el mandante?', 'Si llueve mañana, ¿qué conviene adelantar?']

const TABS_GER = [{ id: 'resumen', texto: 'Resumen' }, { id: 'indicadores', texto: 'Indicadores' }, { id: 'supuestos', texto: '¿Qué pasaría si…?' }, { id: 'informes', texto: 'Informes' }]
function Gerencia() {
  const { s } = useApp()
  const [tab, setTab] = usePestana('rito-ger-pestana', 'resumen')
  return (
    <div className="ger-wrap">
      <div className="hello"><h2>Gerencia</h2><p className="muted">Cómo va la obra, los indicadores de la reunión semanal y los informes para llevar.</p></div>
      <Pestanas id="ger" etiqueta="Gerencia" tabs={TABS_GER.map((t) => (t.id === 'indicadores' ? { ...t, n: s.warroom.tiles.filter((x) => x.estado === 'critico').length, unidad: 'en estado crítico' } : t))} actual={tab} onCambiar={setTab} />
      {tab === 'resumen' && <Panel id="ger" tab="resumen"><ResumenGerencia verInformes={() => { setTab('informes'); document.getElementById('ger-t-informes')?.focus() }} /></Panel>}
      {tab === 'indicadores' && <Panel id="ger" tab="indicadores"><Indicadores /></Panel>}
      {tab === 'supuestos' && <Panel id="ger" tab="supuestos"><WhatIf /></Panel>}
      {tab === 'informes' && <Panel id="ger" tab="informes"><Informes /></Panel>}
      {tab !== 'resumen' && <ChatFlotante rol="gerencia" />}
    </div>
  )
}

// Se leen en pantalla o se bajan en PDF
function BotonesInforme({ inf }) {
  const { s } = useApp()
  const [m, setM] = useState('')
  const bajar = async () => {
    setM('Armando el PDF…')
    try {
      await descargar(await inf.crear(s), `${inf.nombre.replace(/[()°]/g, '').replaceAll(' ', '-')}-${s.proyecto.hoy}.pdf`)
      setM('PDF descargado.')
    } catch (e) { setM(e?.code === 'declined' ? 'Descarga cancelada.' : 'No se pudo descargar. Prueba con Ver.') }
  }
  return (
    <>
      <div className="row-btns">
        <button className="btn primary" aria-label={`Descargar PDF: ${inf.nombre}`} onClick={bajar}><Icon n="down" s={16} /> Descargar PDF</button>
        <button className="btn" aria-label={`Ver: ${inf.nombre}`} onClick={() => abrirArchivo([{ clave: `${inf.id}|${Date.now()}`, nombre: `${inf.nombre}.pdf`, tipo: 'pdf', texto: inf.nombre, crear: () => inf.crear(s) }], 0)}>Ver</button>
      </div>
      <small className="muted" role="status">{m}</small>
    </>
  )
}
function Informes() {
  const { s } = useApp()
  return (
    <ul className="informes">{INFORMES.map((inf) => ({ ...inf, nombre: inf.titulo?.(s) || inf.nombre })).map((inf) => (
      <li key={inf.id} className="card">
        <h3>{inf.nombre}</h3>
        <small className="muted">{inf.para}</small>
        <p>{inf.trae}</p>
        <BotonesInforme inf={inf} />
      </li>))}</ul>
  )
}

function ResumenGerencia({ verInformes }) {
  const { s, runAgent } = useApp()
  const k = s.kpis, m = s.resumen_manana
  return (
    <div className="ger">
      <div className="ger-main">
        <div className="kpis">
          <div><small>Avance real</small><b>{pct(k.avance_real, 1)}</b><span>programado {pct(k.avance_programado, 1)}</span></div>
          <div><small>Desfase hoy</small><b>{k.dias_desfase_hoy} días</b><span>SPI {num(k.spi)}</span></div>
          <div><small>Término proyectado</small><b>{fecha(k.termino_proyectado)}</b><span>{k.dias_atraso} días sobre contrato</span></div>
          <div className="good"><small>EDP del mes</small><b>{mm(s.edp.totales.neto)}</b><span>confección 0 HH</span></div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Si el ritmo sigue, terminamos el {fecha(k.termino_proyectado)}</h3><button className="btn sm" onClick={verInformes}>Informes en PDF</button></div>
          <CurvaS data={s.curva_s} />
          <div className="impact">
            <div><small>Multas</small><b>{mm(k.impacto_multas)}</b></div>
            <div><small>Gastos generales</small><b>{mm(k.impacto_gg)}</b></div>
            <div><small>Factoring si el cobro se corre un mes</small><b>{mm(k.costo_factoring_mes_edp)}</b></div>
          </div>
          <p className="muted small">Desfase por earned schedule; impacto = días de atraso × multa diaria y gastos generales del contrato. Cifras de código, no del modelo.</p>
        </div>
        <div className="card">
          <div className="card-h"><h3>Resumen de las 7:30</h3><button className="btn sm" onClick={() => runAgent('El agente de notificaciones está redactando', '/api/manana')}><Icon n="play" s={14} /> Generar ahora</button></div>
          {!m && <p className="muted">Cada mañana el agente manda a cada nivel su versión: gerencia, jefe de terreno y cada capataz por turno.</p>}
          {m && <div className="morning">
            <div><h4>Gerencia</h4><Md text={m.gerencia} /></div>
            <div><h4>Jefe de terreno</h4><Md text={m.jefe_terreno} /></div>
            <div><h4>Capataces</h4>{m.capataces.slice(0, 7).map((c) => { const p = s.produccion_turnos.find((x) => x.id === c.cuadrilla); return <p key={c.cuadrilla}><b>{p ? `${p.capataz} (${p.turno.toLowerCase()})` : c.cuadrilla}:</b> {c.mensaje}</p> })}</div>
            <Meta meta={m.meta} />
          </div>}
        </div>
      </div>
      <ChatObra rol="gerencia" />
    </div>
  )
}

function CurvaS({ data }) {
  const ref = useRef(null)
  const [w, setW] = useState(640)
  useEffect(() => { const ro = new ResizeObserver(() => setW(ref.current?.clientWidth || 640)); ro.observe(ref.current); return () => ro.disconnect() }, [])
  const h = 260, pl = 40, pr = 12, pt = 14, pb = 26
  const n = data.length - 1
  const x = (i) => pl + (i / n) * (w - pl - pr)
  const y = (v) => pt + (1 - v) * (h - pt - pb)
  const path = (k) => data.map((d, i) => (d[k] == null ? null : `${x(i)},${y(d[k])}`)).filter(Boolean).join(' L')
  const hoy = data.findIndex((d) => d.hoy), last = data[hoy]
  const area = `M${x(0)},${y(0)} L` + path('real') + ` L${x(hoy)},${y(0)} Z`
  return (
    <div ref={ref} className="chart">
      <svg width={w} height={h} role="img" aria-label="Curva S programada y real">
        {[0, 0.5, 1].map((v) => <g key={v}><line x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} className="grid" /><text x={pl - 6} y={y(v) + 4} textAnchor="end">{v * 100}%</text></g>)}
        {data.map((d, i) => i % 5 === 0 && <text key={i} x={x(i)} y={h - 6} textAnchor="middle">{fecha(d.fecha).slice(0, 5)}</text>)}
        <path d={area} className="areaR" />
        <path d={'M' + path('programado')} className="lp" />
        <path d={'M' + path('real')} className="lr" />
        <circle cx={x(hoy)} cy={y(last.real)} r="5" className="dotr" />
        <text x={x(hoy) - 8} y={y(last.real) + 20} textAnchor="end" className="lab r">Real {pct(last.real)}</text>
        <text x={x(hoy) - 8} y={y(last.programado) - 8} textAnchor="end" className="lab p">Programado {pct(last.programado)}</text>
      </svg>
    </div>
  )
}

/* ============================================================ CONFIGURACIÓN */
function Config({ cfg, onClose }) {
  const [model, setModel] = useState(cfg.model)
  const [effort, setEffort] = useState(cfg.effort)
  const [key, setKey] = useState('')
  const [msg, setMsg] = useState('')
  const [hasKey, setHasKey] = useState(cfg.has_key)
  const save = async (extra = {}) => { const r = await post('/api/settings', { model, effort, ...(key ? { api_key: key } : {}), ...extra }); setKey(''); setHasKey(r.has_key); return r }
  const test = async () => { setMsg('Probando…'); try { await save(); const r = await post('/api/settings/test'); setMsg(`Conectado: ${shortModel(r.meta.modelo)} respondió en ${r.meta.segundos} s.`) } catch (e) { setMsg(e.message) } }
  const known = cfg.modelos.some((m) => m.id === model)
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-labelledby="cfg-t">
        <h3 id="cfg-t">Inteligencia artificial</h3>
        <label htmlFor="cfg-model">Modelo</label>
        <select id="cfg-model" value={known ? model : 'otro'} onChange={(e) => setModel(e.target.value === 'otro' ? '' : e.target.value)}>
          {cfg.modelos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          {!cfg.standalone && <option value="otro">Otro (escribir id)</option>}
        </select>
        {!known && <input id="cfg-model-otro" value={model} placeholder="claude-…" onChange={(e) => setModel(e.target.value)} />}
        <label>Esfuerzo</label>
        <div className="seg">{cfg.esfuerzos.map((x) => <button key={x} className={effort === x ? 'on' : ''} onClick={() => setEffort(x)}>{x}</button>)}</div>
        <p className="muted small">Más esfuerzo razona más y tarda más. Para la demo en vivo, medium.</p>
        {cfg.standalone
          ? <p className="muted small">En esta página Claude corre con la cuenta de quien la abre: no se necesita API key. La primera llamada pide permiso.</p>
          : cfg.sin_estado
          ? <p className="muted small">{hasKey ? 'La API key está configurada en el servidor publicado.' : 'Falta configurar ANTHROPIC_API_KEY en el servidor publicado; mientras tanto la demo corre en modo simulado.'} Modelo y esfuerzo se guardan en este navegador.</p>
          : <>
            <label htmlFor="cfg-key">API key de Anthropic</label>
            <input id="cfg-key" type="password" autoComplete="off" spellCheck="false" value={key} placeholder={hasKey ? 'Configurada (escribe otra para reemplazarla)' : 'sk-ant-…'} onChange={(e) => setKey(e.target.value)} />
            <p className="muted small">Queda solo en la memoria del servidor local. No se escribe en disco ni vuelve al navegador.</p>
          </>}
        {msg && <p className="msgline">{msg}</p>}
        <div className="row-btns">
          {hasKey && !cfg.standalone && !cfg.sin_estado && <button className="btn" onClick={async () => { await save({ borrar_key: true }); setMsg('Key borrada.') }}>Borrar key</button>}
          <button className="btn" onClick={test}>Probar</button>
          <button className="btn primary" onClick={async () => { try { await save(); onClose() } catch (e) { setMsg(e.message) } }}>Guardar</button>
        </div>
      </div>
    </div>
  )
}

/* ============================================================ PLANIFICACIÓN */
const EST_IMP = { igual: ['Sin cambios', ''], cambio: ['Cambió fecha', 'warn'], nueva: ['Nueva', 'ok'], sin_raf: ['Sin partida BMP', 'bad'], sin_cwp: ['Sin paquete', 'bad'], aplicada: ['Aplicada', 'ok'] }
function Planificacion() {
  const { s, run, runAgent, ir, destino } = useApp()
  const p = s.plan
  // El buscador es el mismo en Programa, Trisemanal y BMP: lo escrito se conserva al cambiar de pestaña
  const [q, setQ] = useState('')
  const [solo, setSolo] = useState('')
  const [cuad, setCuad] = useState('')
  const [tab, setTab] = useState('gantt')
  const [vistaGantt, setVistaGantt] = useState(VISTA_GANTT)
  const [abierta, setAbierta] = useState(null)
  useEffect(() => {
    if (destino?.rol !== 'plan') return
    setQ('')
    setSolo('')
    setCuad('')
    if (destino.tab) setTab(destino.tab)
    if (destino.iwp) setAbierta(destino.iwp)
  }, [destino])
  const [rafs, setRafs] = useState({})
  const [revTxt, setRevTxt] = useState('')
  const fileRef = useRef(null)
  // Actividades cuyo avance acaba de cambiar (llega en vivo desde el teléfono del capataz): se resaltan unos segundos
  const previo = useRef(null)
  const [recientes, setRecientes] = useState([])
  useEffect(() => {
    const ahora = Object.fromEntries(Object.entries(s.rollup.iwp).map(([k, v]) => [k, `${v.fisico}|${v.reportado}`]))
    if (previo.current) {
      const cambiadas = Object.keys(ahora).filter((k) => previo.current[k] !== ahora[k])
      if (cambiadas.length) setRecientes(cambiadas)
    }
    previo.current = ahora
  }, [s.rollup])
  useEffect(() => {
    if (!recientes.length) return
    const t = setTimeout(() => setRecientes([]), 5000)
    return () => clearTimeout(t)
  }, [recientes])
  const pr = s.rollup.proyecto
  const bajarXer = async (path) => { const r = await api(path); await descargar(new Blob([r.texto], { type: 'application/octet-stream' }), r.nombre) }
  const importar = (texto, nombre) => runAgent('El agente de planificación está leyendo el .xer', '/api/plan/importar', { texto, nombre })
  const onFile = async (e) => { const f = e.target.files[0]; if (!f) return; importar(await f.text(), f.name); e.target.value = '' }
  const imp = p.importacion
  const nPend = p.propuestas.filter((x) => x.estado === 'pendiente').length
  const acts = p.actividades.filter((a) => coincide(q, a.codigo, a.iwp, a.nombre, a.raf, a.cwp, s.steps.filter((x) => x.iwp === a.iwp).map((x) => `${x.id} ${x.etapa}`)))
  const items = p.trisemanal.semanas.flatMap((w) => w.items)
  const nombreCuadrilla = (id) => s.cuadrillas.find((c) => c.id === id)?.nombre || ''
  const deSolo = (i) => !solo || (solo === 'r') === i.restricciones.length > 0
  const triBase = (i) => (!cuad || i.cuadrilla === cuad) && coincide(q, i.id, i.nombre, i.sub, nombreCuadrilla(i.cuadrilla), i.restricciones)
  const triVe = (i) => deSolo(i) && triBase(i)
  const bmp = p.bmp.filter((f) => coincide(q, f.raf, f.componente, f.grupo, f.sub, f.etapa, f.evidencia))
  const TABS = [['gantt', 'Carta Gantt'], ['cadena', 'Programa → steps → EDP'], ['tri', 'Trisemanal'], ['nueva', `Tareas nuevas${nPend ? ` (${nPend})` : ''}`], ['bmp', 'BMP estándar'], ['contrato', 'Contrato']]
  return (
    <div className="plan">
      <div className="hello">
        <h2>El programa de la obra conversa con la BMP</h2>
        <p className="muted">Cada actividad de Primavera P6 (nivel 4, un IWP) se baja a <b>steps</b> con las sub-etapas de la BMP. El capataz reporta steps; los steps mueven el avance físico y el EDP.</p>
      </div>

      <div className="card pbc">
        <div className="pbc-info">
          <span className="tag ok">PBC rev. {p.pbc.revision}</span>
          <b>{p.actividades.length} actividades P6 → {s.steps.length} steps</b>
          <small className="muted">{p.pbc.software} · {p.pbc.nivel} · aprobado {fecha(p.pbc.aprobado)}</small>
          <small className="plan-vivo">Avance físico <b>{pct(pr.reportado)}</b>{porValidar(pr.reportado, pr.fisico) && <> · validado {pct(pr.fisico)}</>} · programado {pct(pr.programado)}. Se actualiza en vivo con lo que reporta el capataz.</small>
        </div>
        <div className="row-btns">
          <button className="btn primary" onClick={() => importar('', 'PBC rev. C (ejemplo).xer')}><Icon n="spark" s={16} /> Importar revisión C de ejemplo</button>
          <button className="btn" onClick={() => fileRef.current.click()}><Icon n="down" s={16} /> Subir mi .xer</button>
          <input ref={fileRef} type="file" accept=".xer,.txt" hidden onChange={onFile} />
          <button className="btn" onClick={() => run(() => bajarXer('/api/plan/xer-ejemplo'))}>Descargar .xer de ejemplo</button>
          <button className="btn" onClick={() => run(() => bajarXer('/api/plan/xer'))}>Exportar a P6</button>
        </div>
      </div>

      {imp && (
        <div className="card">
          <div className="card-h"><h3>Importación: {imp.archivo}</h3><span className="muted">{imp.resumen.total} actividades · {imp.resumen.nuevas} nuevas · {imp.resumen.cambios} con fechas distintas</span></div>
          <table className="tbl stack">
            <thead><tr><th>Actividad P6</th><th>Paquete</th><th>Fechas</th><th>Partida BMP</th><th>Estado</th></tr></thead>
            <tbody>{imp.filas.filter((f) => f.estado !== 'igual').map((f) => (
              <tr key={f.codigo}>
                <td><b>{f.codigo}</b><br /><small>{f.nombre}</small></td>
                <td>{f.cwp}</td>
                <td><small>{fecha(f.inicio)} a {fecha(f.fin)}</small></td>
                <td>{f.estado === 'sin_raf'
                  ? <select value={rafs[f.codigo] || ''} onChange={(e) => setRafs({ ...rafs, [f.codigo]: e.target.value })}><option value="">Elegir partida…</option>{s.partidas.map((x) => <option key={x.codigo} value={x.codigo}>{x.codigo} {x.descripcion}</option>)}</select>
                  : f.raf}</td>
                <td><span className={'tag ' + EST_IMP[f.estado][1]}>{EST_IMP[f.estado][0]}</span>{f.detalle && <><br /><small className="muted">{f.detalle}</small></>}{f.steps_a_generar > 0 && <><br /><small>Genera {f.steps_a_generar} steps</small></>}</td>
              </tr>))}</tbody>
          </table>
          <p className="muted small">{imp.resumen.iguales} actividades sin cambios no se muestran. Los steps con avance no se reprograman.</p>
          <div className="row-btns"><button className="btn primary" disabled={imp.filas.every((f) => ['igual', 'aplicada', 'sin_cwp'].includes(f.estado))} onClick={() => run(() => post('/api/plan/aplicar', { rafs }))}><Icon n="check" s={16} /> Aplicar al plan</button></div>
        </div>
      )}

      <nav className="subtabs">{TABS.map(([id, l]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}</nav>

      {tab === 'gantt' && <Gantt s={s} recientes={recientes} vista={vistaGantt} setVista={setVistaGantt} onVer={(iwp) => ir({ rol: 'plan', tab: 'cadena', iwp, foco: `act-${iwp}` })} />}

      {tab === 'cadena' && (
        <div className="card">
          <p className="muted">Toca una actividad para ver cómo se baja a steps, cuánto pesa cada uno en avance físico y en pago, y qué evidencia pide el mandante. El porcentaje incluye lo que reportó el capataz; en ámbar, lo que aún espera validación del supervisor.</p>
          <Filtros etiqueta="Buscar actividad, step o partida" q={q} setQ={setQ} visibles={acts.length} total={p.actividades.length} />
          <div className="acts">{p.cwps.map((c) => {
            const suyas = acts.filter((a) => a.cwp === c.id)
            return suyas.length > 0 && (
              <div key={c.id} className="act-g">
                <div className="act-gh"><b>{c.id}</b> {c.nombre} <small className="muted">· {c.cwa}</small></div>
                {suyas.map((a) => {
                  const ss = s.steps.filter((x) => x.iwp === a.iwp), r = s.rollup.iwp[a.iwp]
                  const open = abierta === a.iwp
                  return (
                    <div key={a.iwp} className={'act' + (open ? ' open' : '') + (recientes.includes(a.iwp) ? ' vivo' : '')}>
                      <button className="act-h" id={`act-${a.iwp}`} aria-expanded={open} onClick={() => setAbierta(open ? null : a.iwp)}>
                        <span className="code">{a.codigo}</span>
                        <span className="act-n"><b>{a.nombre}</b><small>{a.iwp} · {a.raf} · {num(a.cantidad)} {s.partidas.find((x) => x.codigo === a.raf)?.unidad} · {fecha(a.inicio)} a {fecha(a.fin)}</small></span>
                        {a.fuera_pbc && <span className="tag warn">Fuera del PBC</span>}
                        <span className="act-p">
                          <b>{pct(r?.reportado ?? r?.fisico)}</b>
                          {porValidar(r?.reportado, r?.fisico) && <small>validado {pct(r.fisico)}</small>}
                          <Bar v={r?.fisico} rep={r?.reportado} />
                        </span>
                      </button>
                      {open && (
                        <table className="tbl steps stack">
                          <thead><tr><th>Step</th><th>Sub-etapa</th><th>Físico</th><th>Pago</th><th>Evidencia</th><th>Fechas</th><th>Avance</th><th>Valor</th></tr></thead>
                          <tbody>{ss.map((x) => {
                            const valor = a.cantidad * (s.partidas.find((q) => q.codigo === x.partida)?.precio || 0) * x.credito_pct / 100
                            return (
                              <tr key={x.id} id={`step-${x.id}`}><td><b>{x.etapa}</b><br /><small className="muted">{x.id}</small></td><td>{x.sub}</td><td>{x.peso_hh}%</td><td>{x.credito_pct}%</td><td><small>{x.evidencia_exigida}</small></td><td><small>{fecha(x.inicio)} a {fecha(x.fin)}</small></td><td><Bar v={x.avance} rep={x.reportado} /><small>{pct(x.reportado ?? x.avance)}{porValidar(x.reportado, x.avance) && ` · validado ${pct(x.avance)}`}</small></td><td>{mm(valor)}</td></tr>)
                          })}</tbody>
                        </table>
                      )}
                    </div>)
                })}
              </div>)
          })}</div>
        </div>
      )}

      {tab === 'tri' && (
        <div className="tri-wrap">
          <div className="card tri-top">
            <div><b>PPC de las últimas 2 semanas: {pct(p.trisemanal.ppc.valor)}</b><small className="muted"> {p.trisemanal.ppc.cumplidas} de {p.trisemanal.ppc.programadas} tareas comprometidas, {fecha(p.trisemanal.ppc.desde)} a {fecha(p.trisemanal.ppc.hasta)}</small></div>
            <button className="btn primary" onClick={() => { setRevTxt(''); runAgent('El agente de planificación revisa restricciones', '/api/plan/revisar', {}, setRevTxt) }}><Icon n="spark" s={16} /> Revisar con IA</button>
          </div>
          {(revTxt || p.revision_plan) && <div className="card ai-out"><Md text={revTxt || p.revision_plan.texto} />{!revTxt && <Meta meta={p.revision_plan.meta} />}</div>}
          <Filtros etiqueta="Buscar tarea o restricción" q={q} setQ={setQ} activo={Boolean(cuad)} alLimpiar={() => setCuad('')} valor={solo} setValor={setSolo} visibles={items.filter(triVe).length} total={items.length}
            opciones={[{ id: 'l', texto: 'Listas', n: items.filter((i) => triBase(i) && !i.restricciones.length).length }, { id: 'r', texto: 'Con restricción', n: items.filter((i) => triBase(i) && i.restricciones.length).length }]}>
            <select aria-label="Cuadrilla" value={cuad} onChange={(e) => setCuad(e.target.value)}><option value="">Todas las cuadrillas</option>{s.cuadrillas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
          </Filtros>
          <div className="tri">{p.trisemanal.semanas.map((w, k) => (
            <div key={k} className="tri-col">
              <div className="tri-h"><b>Semana {k + 1}</b><small>{fecha(w.desde)} a {fecha(w.hasta)}</small><small>{((n) => `${n} ${n === 1 ? 'lista' : 'listas'}`)(w.items.filter((i) => triVe(i) && !i.restricciones.length).length)} · {w.items.filter((i) => triVe(i) && i.restricciones.length).length} con restricción</small></div>
              {w.items.filter(triVe).map((i) => (
                <button key={i.id} className={'tri-i' + (i.restricciones.length ? ' r' : '')} onClick={() => ir(irATarea(i))}>
                  <b>{i.nombre}</b>
                  <small className="muted">{s.cuadrillas.find((c) => c.id === i.cuadrilla)?.nombre} · {i.sub} · {pct(i.reportado ?? i.avance)}{porValidar(i.reportado, i.avance) && ` (validado ${pct(i.avance)})`}</small>
                  {i.restricciones.map((r, j) => <small key={j} className="rx">{r}</small>)}
                </button>))}
            </div>))}</div>
        </div>
      )}

      {tab === 'nueva' && <div id="plan-nueva"><NuevaTarea /></div>}

      {tab === 'bmp' && (
        <div className="card">
          <p className="muted">Cada mandante manda su BMP en su propio formato. El agente la deja en esta tabla estándar, que es la que usan el programa, el chat de terreno y el EDP.</p>
          <Filtros etiqueta="Buscar en la BMP" q={q} setQ={setQ} visibles={bmp.length} total={p.bmp.length} />
          <table className="tbl stack bmp">
            <thead><tr><th>RAF</th><th>Componente</th><th>Un.</th><th>Etapa</th><th>Sub</th><th>Descripción</th><th>% físico</th><th>% pago</th><th>Evidencia</th></tr></thead>
            <tbody>{bmp.map((f, i) => (
              <tr key={i} className={i > 0 && bmp[i - 1].raf !== f.raf ? 'sep' : ''}><td><b>{f.raf}</b></td><td>{f.componente}</td><td>{f.unidad}</td><td>{f.grupo}</td><td>{f.sub}</td><td>{f.etapa}</td><td>{f.fisico}%</td><td>{f.pago}%</td><td><small>{f.evidencia}</small></td></tr>))}</tbody>
          </table>
        </div>
      )}

      {tab === 'contrato' && (
        <div className="card">
          <h3>{p.contrato.titulo}</h3>
          <p className="muted">Reglas del contrato que leen los agentes. Todo es ficticio.</p>
          <dl className="claus">{p.contrato.clausulas.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
        </div>
      )}
    </div>
  )
}

function NuevaTarea() {
  const { s, run } = useApp()
  const p = s.plan
  const vacia = { nombre: '', raf: 'E-01', cwp: 'CWP-110', cantidad: 10, cuadrilla: 'C1', inicio: '2026-12-28', fin: '2027-01-08', motivo: '' }
  const [f, setF] = useState(vacia)
  const [edit, setEdit] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const part = s.partidas.find((x) => x.codigo === f.raf)
  return (
    <div className="nueva">
      <div className="card">
        <h3>Crear una tarea que no está en el programa</h3>
        <p className="muted">Se baja a steps con la BMP de la partida y llega a la bandeja de oficina técnica. Al aprobarla queda <b>fuera del PBC</b> hasta que el mandante la autorice por escrito, y sale en el próximo .xer.</p>
        <div className="form">
          <label>Nombre<input value={f.nombre} placeholder="Ej.: Escalera de acceso a correa CV-101" onChange={set('nombre')} /></label>
          <label>Partida BMP<select value={f.raf} onChange={set('raf')}>{s.partidas.map((x) => <option key={x.codigo} value={x.codigo}>{x.codigo} {x.descripcion}</option>)}</select></label>
          <label>Paquete (CWP)<select value={f.cwp} onChange={set('cwp')}>{p.cwps.map((c) => <option key={c.id} value={c.id}>{c.id} {c.nombre}</option>)}</select></label>
          <label>Cantidad ({part?.unidad})<input type="number" value={f.cantidad} onChange={set('cantidad')} /></label>
          <label>Cuadrilla<select value={f.cuadrilla} onChange={set('cuadrilla')}>{s.cuadrillas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
          <label>Inicio<input type="date" value={f.inicio} onChange={set('inicio')} /></label>
          <label>Término<input type="date" value={f.fin} onChange={set('fin')} /></label>
          <label className="wide">Motivo<input value={f.motivo} placeholder="Ej.: pedido del ITO en reunión semanal" onChange={set('motivo')} /></label>
        </div>
        {part && <p className="small">Se generarán {part.etapas.length} steps: {part.etapas.map((e) => `${e[0]} (${e[1]}%)`).join(' · ')}. Valor estimado <b>{mm(f.cantidad * part.precio)}</b>.</p>}
        <div className="row-btns"><button className="btn primary" disabled={!f.nombre} onClick={() => run(async () => { await post('/api/plan/proponer', f); setF(vacia) })}>Enviar a oficina técnica</button></div>
      </div>
      {p.propuestas.length > 0 && (
        <div className="card">
          <h3>Propuestas</h3>
          {p.propuestas.map((x) => {
            const e = { raf: x.raf, cwp: x.cwp, cantidad: x.cantidad, ...edit[x.id] }
            const up = (k) => (ev) => setEdit({ ...edit, [x.id]: { ...e, [k]: ev.target.value } })
            return (
              <div key={x.id} className="prop">
                <div><b>{x.nombre}</b> <span className={'tag ' + (x.estado === 'aprobada' ? 'ok' : x.estado === 'rechazada' ? 'bad' : 'warn')}>{x.estado}</span>
                  <small className="muted"> · {x.origen} · {x.motivo}</small>{x.iwp && <small> · creada como {x.iwp}</small>}</div>
                {x.estado === 'pendiente' && (
                  <div className="prop-a">
                    <select value={e.raf} onChange={up('raf')}><option value="">Partida…</option>{s.partidas.map((q) => <option key={q.codigo} value={q.codigo}>{q.codigo}</option>)}</select>
                    <select value={e.cwp} onChange={up('cwp')}><option value="">Paquete…</option>{p.cwps.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}</select>
                    <input type="number" value={e.cantidad} onChange={up('cantidad')} aria-label="Cantidad" />
                    <button className="btn primary sm" disabled={!e.raf || !e.cwp} onClick={() => run(() => post(`/api/plan/propuesta/${x.id}`, { accion: 'aprobar', extra: { ...e, cantidad: Number(e.cantidad) } }))}><Icon n="check" s={14} /> Aprobar</button>
                    <button className="btn sm" onClick={async () => { const m = await askText('¿Por qué la rechazas?', 'El motivo queda registrado.'); if (m !== null) run(() => post(`/api/plan/propuesta/${x.id}`, { accion: 'rechazar', motivo: m })) }}>Rechazar</button>
                  </div>)}
              </div>)
          })}
        </div>
      )}
    </div>
  )
}

/* ============================================================ CHAT IA (gerencia y oficina técnica) */
const SUG_ROL = {
  gerencia: SUG,
  ot: ['¿Qué tengo que validar hoy?', '¿Qué documentos retienen el EDP?', '¿Qué restricciones tiene el programa?', '¿Cómo vamos en costo?'],
}
function ChatObra({ rol = 'gerencia', flotante = false, onClose }) {
  const { s, runAgent, act, ir } = useApp()
  const k = s.kpis
  const [q, setQ] = useState('')
  const [files, setFiles] = useState([])
  const [live, setLive] = useState(null)
  const end = useRef(null)
  const voz = useNotaDeVoz()
  const busy = act?.path === '/api/gerencia'
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [s.chat_gerencia.length, live])
  // Flotante: al abrir, el foco va a la pregunta (en pantallas táctiles no, para no abrir el teclado) y Escape lo cierra
  const cerrar = useRef(onClose)
  cerrar.current = onClose
  useEffect(() => {
    if (!flotante) return
    if (window.matchMedia?.('(pointer: fine)').matches) document.getElementById('pregunta-flot')?.focus()
    // Si hay una foto abierta encima (lightbox), Escape cierra solo la foto y el chat sigue abierto
    const esc = (e) => e.key === 'Escape' && !document.querySelector('[role="dialog"]') && cerrar.current?.()
    // En captura, para mirar antes de que la foto se cierre con su propio Escape
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [flotante])
  const ask = async (text) => {
    if (busy) return
    const audio = voz.grabando ? await voz.terminar() : null
    if (audio && !audio.texto && !text && !files.length) { voz.setError('No te entendí. Graba de nuevo más cerca del micrófono o escribe la pregunta.'); return }
    if (!text && !files.length && !audio) return
    const adjuntos = files, rotulo = text || audio?.texto || `${files.length} adjunto${files.length > 1 ? 's' : ''}`
    setQ(''); setFiles([]); setLive({ pregunta: rotulo, texto: '' })
    await runAgent('El agente de control de gestión está consultando', '/api/gerencia', { pregunta: text, rol, adjuntos, audio }, (t) => setLive({ pregunta: rotulo, texto: t }))
    setLive(null)
  }
  const ultimo = s.chat_gerencia.at(-1)
  const sugerencias = !busy && ultimo?.sugerencias?.length ? ultimo.sugerencias : SUG_ROL[rol] || SUG
  const docs = s.validacion.resumen.documentos_faltantes
  const saludo = rol === 'ot'
    ? `Hola. Tengo la bandeja, el EDP, el programa y los documentos. Hoy hay **${pendientes(s.bandeja_total)} por revisar** y ${docs} ${docs === 1 ? 'documento de terreno que retiene' : 'documentos de terreno que retienen'} cobro. ¿Partimos por ahí?`
    : `Hola. Tengo el avance, los costos, la seguridad, el EDP y el programa. Hoy destaco dos temas: vamos **${k.dias_desfase_hoy} días detrás**, sobre todo por mecánica, y el EDP N° ${s.edp.numero} ${s.validacion.resumen.emitible ? 'está listo para salir' : 'todavía no se puede emitir'}: suma **${mm(s.edp.totales.neto)}** netos. ¿Por dónde partimos?`
  return (
    <aside className={'ger-chat card' + (flotante ? ' flot' : '')} aria-label="Chat con Rito">
      <div className="card-h"><h3 className="chat-rito"><img src={RITO_LOGO} alt="" />Pregúntale a Rito</h3>{flotante && <button className="btn icon sm" aria-label="Cerrar chat" onClick={onClose}><Icon n="x" s={16} /></button>}</div>
      <div className="gchat">
        {s.chat_gerencia.length === 0 && !live && <div className="gmsg assistant"><Md text={saludo} />{rol === 'ot' && s.bandeja_total > 0 && <button className="btn sm" onClick={() => { onClose?.(false); ir({ rol: 'ot', tab: 'revisar', foco: '#ot-p-revisar .item:not(.quieto)' }) }}>Ver {s.bandeja_total === 1 ? 'el pendiente' : 'los pendientes'}</button>}</div>}
        {s.chat_gerencia.map((m, i) => <div key={i} className={'gmsg ' + m.role}>{m.role === 'user' ? <>
          {m.imagenes?.length > 0 && <div className="imgs">{m.imagenes.map((u, j) => <img key={j} src={u} alt="Foto enviada" onClick={() => verFoto(u)} />)}</div>}
          <Adjuntos m={m} />{m.texto && <p>{m.texto}</p>}</> : <><Md text={m.texto} /><Meta meta={m.meta} /></>}</div>)}
        {live && <>
          <div className="gmsg user"><p>{live.pregunta}</p></div>
          <div className="gmsg assistant">{live.texto ? <Md text={live.texto} /> : <div className="thinking"><div className="dots"><i /><i /><i /></div><small className="muted">{act?.pasos.at(-1) || 'Pensando…'}</small></div>}</div>
        </>}
        <div ref={end} />
      </div>
      <div className="quick sug">{sugerencias.map((x) => <button key={x} disabled={busy} onClick={() => ask(x)}>{x}</button>)}</div>
      <PorEnviar files={files} setFiles={setFiles} />
      {voz.error && <p className="voz-error" role="alert">{voz.error}</p>}
      <div className="composer">
        {voz.grabando ? <>
          <button className="clip" aria-label="Descartar nota de voz" onClick={voz.cancelar}><Icon n="x" /></button>
          <Grabando voz={voz} />
        </> : <>
          <label className="clip" title="Adjuntar foto, video, PDF o Excel"><Icon n="clip" /><input type="file" accept={ACEPTA} multiple aria-label="Adjuntar archivos" onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = '' }} /></label>
          <input id={flotante ? 'pregunta-flot' : 'pregunta-gerencia'} value={q} placeholder="Escribe tu pregunta" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask(q)} />
        </>}
        {!voz.grabando && !q && !files.length && vozDisponible
          ? <button className="sendbtn" aria-label="Grabar nota de voz" disabled={busy} onClick={voz.grabar}><Icon n="mic" /></button>
          : <button className="sendbtn" aria-label={voz.grabando ? 'Enviar nota de voz' : 'Preguntar'} disabled={busy || (!q && !files.length && !voz.grabando)} onClick={() => ask(q)}><Icon n="send" /></button>}
      </div>
    </aside>
  )
}
// Rito flotante: solo su cara; al cerrar el chat el foco vuelve al botón
function ChatFlotante({ rol }) {
  const [open, setOpen] = useState(false)
  const boton = useRef(null)
  const volver = useRef(false)
  useEffect(() => { if (!open && volver.current) { volver.current = false; boton.current?.focus() } }, [open])
  const cerrar = (conFoco = true) => { volver.current = conFoco !== false; setOpen(false) }
  return open ? <ChatObra rol={rol} flotante onClose={cerrar} />
    : <button ref={boton} className="fab-rito" aria-label="Pregúntale a Rito" title="Pregúntale a Rito" onClick={() => setOpen(true)}><img src={RITO_LOGO} alt="" /></button>
}

/* ============================================================ FICHA DEL PROYECTO */
function Org({ n }) {
  return (
    <li>
      <div className="org-n"><img className="org-av" src={avatar(n.nombre, n.cargo)} alt="" /><div><b>{n.nombre}</b><small>{n.cargo}</small>{n.detalle && <small className="muted">{n.detalle}</small>}</div></div>
      {Array.isArray(n.hijos) && n.hijos.length > 0 && <ul>{n.hijos.map((h, i) => <Org key={i} n={h} />)}</ul>}
    </li>
  )
}
function Ficha() {
  const { s } = useApp()
  const f = s.ficha, p = s.proyecto, d = f.dotacion
  const [vista, setVista] = useState('grafico')
  const [orgFallo, setOrgFallo] = useState(false)
  return (
    <div className="ficha">
      <div className="hello"><h2>{p.nombre}</h2><p className="muted">{p.codigo} · {p.mandante} · {p.constructora}</p></div>
      <div className="ficha-g">
        <div className="card">
          <h3>Datos del contrato</h3>
          <dl className="claus">
            <dt>Contrato</dt><dd>{p.contrato}</dd>
            <dt>Monto</dt><dd>{mm(f.presupuesto)} neto, más reajuste UF</dd>
            <dt>Plazo</dt><dd>{fecha(p.inicio)} a {fecha(p.termino_contractual)}</dd>
            <dt>Alcance</dt><dd>{f.alcance}</dd>
            <dt>Dirección</dt><dd>{f.direccion}</dd>
            <dt>Ubicación</dt><dd>{f.coordenadas} · {f.altitud}</dd>
            <dt>Régimen</dt><dd>{f.regimen}</dd>
            <dt>Campamento</dt><dd>{f.campamento}</dd>
          </dl>
        </div>
        <div className="card">
          <h3>Plano de la faena</h3>
          <Plano />
        </div>
      </div>
      <div className="ficha-g">
        <div className="card">
          <div className="card-h"><h3>Dotación</h3><b className="big-n">{d.total} personas</b></div>
          <p className="muted small">{d.total_directos} directos en cuadrillas y {d.total_indirectos} indirectos.</p>
          <table className="tbl"><thead><tr><th>Cuadrilla</th><th>Turno</th><th>Personas</th></tr></thead>
            <tbody>{d.directos.map((x, i) => <tr key={i}><td>{x.cuadrilla}</td><td>{x.turno}</td><td>{x.personas}</td></tr>)}
              {d.indirectos.map(([n, v]) => <tr key={n}><td>{n}</td><td>Indirecto</td><td>{v}</td></tr>)}</tbody></table>
        </div>
        <div className="card">
          <div className="card-h"><h3>Organigrama de terreno</h3>
            <div className="seg sm" role="group" aria-label="Vista del organigrama">{[['grafico', 'Gráfico'], ['lista', 'Lista']].map(([id, l]) => <button key={id} className={vista === id ? 'on' : ''} onClick={() => setVista(id)}>{l}</button>)}</div>
          </div>
          {vista === 'grafico' && !orgFallo ? <OrgBalkan raiz={f.organigrama} onFail={() => setOrgFallo(true)} /> : <>{orgFallo && vista === 'grafico' && <p className="muted small">El gráfico de BALKAN (versión de prueba) calcula el dibujo en sus servidores y no hubo conexión; se muestra la lista. Con Docker e internet, o con licencia, se ve el gráfico.</p>}<ul className="org"><Org n={f.organigrama} /></ul></>}
          <div className="cascos">{CASCOS.map(([id, nom, color, borde]) => <span key={id}><i style={{ background: color, borderColor: borde }} />{nom}</span>)}<small className="muted">Color del casco. Avatares ilustrados, no son fotos.</small></div>
        </div>
      </div>
      <p className="muted small">Todos los datos, nombres, teléfonos y la ubicación son ficticios.</p>
    </div>
  )
}
function Plano() {
  // plano esquemático de la faena (ficticio)
  return (
    <svg className="plano" viewBox="0 0 400 260" role="img" aria-label="Plano esquemático de la faena con áreas 100 y 200, campamento y accesos">
      <rect x="0" y="0" width="400" height="260" rx="12" className="pl-bg" />
      <path d="M0 210 C 80 200, 150 230, 400 215" className="pl-road" />
      <text x="300" y="238" className="pl-t">Ruta B-385 →</text>
      <path d="M120 207 L150 150" className="pl-road thin" />
      <rect x="40" y="60" width="130" height="90" rx="6" className="pl-a a1" /><text x="105" y="100" className="pl-l">Área 100</text><text x="105" y="116" className="pl-s">Chancado secundario</text>
      <rect x="210" y="50" width="150" height="110" rx="6" className="pl-a a2" /><text x="285" y="100" className="pl-l">Área 200</text><text x="285" y="116" className="pl-s">Molienda y bombeo</text>
      <path d="M150 85 L230 70" className="pl-belt" /><text x="190" y="66" className="pl-s">CV-101</text>
      <rect x="226" y="175" width="108" height="26" rx="4" className="pl-o" /><text x="280" y="192" className="pl-s">Instalación de faena</text>
      <rect x="40" y="170" width="70" height="26" rx="4" className="pl-o" /><text x="75" y="187" className="pl-s">Bodega</text>
      <circle cx="355" cy="30" r="14" className="pl-n" /><text x="355" y="35" className="pl-l">N</text>
      <text x="16" y="24" className="pl-s left">Campamento Los Aromos a 9 km ↙</text>
    </svg>
  )
}

/* ============================================================ INDICADORES (antes War room) */
const ESTADO_KPI = { critico: ['Crítico', '✕', 'críticos'], atencion: ['Atención', '!', 'en atención'], bien: ['Bien', '✓', 'bien'] }
function Indicadores() {
  const { s } = useApp()
  const [estado, setEstado] = useState('')
  const [ayuda, setAyuda] = useState(false)
  const w = s.warroom, sem = w.series.semanas.map((d) => fecha(d).slice(0, 5))
  const cuantos = (e) => w.tiles.filter((t) => t.estado === e).length
  const tiles = estado && cuantos(estado) ? w.tiles.filter((t) => t.estado === estado) : w.tiles
  const grupos = [...new Set(tiles.map((t) => t.grupo))]
  return (
    <div className="war">
      <div className="war-filtros" role="group" aria-label="Filtrar indicadores por estado">
        {Object.entries(ESTADO_KPI).filter(([e]) => cuantos(e)).map(([e, [, ic, varios]]) => (
          <button key={e} className={'war-f ' + e} aria-pressed={estado === e} onClick={() => setEstado(estado === e ? '' : e)}><i aria-hidden="true">{ic}</i><b>{cuantos(e)}</b> {cuantos(e) === 1 && e === 'critico' ? 'crítico' : varios}</button>))}
        <button className="link" aria-pressed={ayuda} onClick={() => setAyuda(!ayuda)}>{ayuda ? 'Ocultar cómo se calculan' : 'Cómo se calculan'}</button>
        <BotonesInforme inf={INFORMES.find((x) => x.id === 'indicadores')} />
      </div>
      {grupos.map((g) => (
        <section key={g} className="war-g">
          <h3>{g}</h3>
          <div className="tiles">{tiles.filter((t) => t.grupo === g).map((t) => (
            <div key={t.nombre} className={'tile ' + t.estado}>
              <small>{t.nombre}</small><b>{t.valor}</b><span>{t.detalle}</span>
              <em><i aria-hidden="true">{ESTADO_KPI[t.estado][1]}</i>{ESTADO_KPI[t.estado][0]}</em>
              {ayuda && <span className="tile-ayuda">{t.ayuda}</span>}
            </div>))}</div>
        </section>))}
      <h3 className="war-t">Semana a semana</h3>
      <div className="war-charts">
        <div className="card"><h3>SPI y CPI por semana</h3><Lineas x={sem} series={[{ n: 'SPI', v: w.series.spi_cpi.spi, c: 'var(--s1)' }, { n: 'CPI', v: w.series.spi_cpi.cpi, c: 'var(--s2)' }]} min={0.6} max={1.1} ref1={1} fmt={(v) => v.toFixed(2).replace('.', ',')} /></div>
        <div className="card"><h3>Dotación real y planificada</h3><Lineas x={sem} series={[{ n: 'Plan', v: w.series.dotacion.plan, c: 'var(--s2)' }, { n: 'Real', v: w.series.dotacion.real, c: 'var(--s1)' }]} min={40} max={Math.max(140, ...w.series.dotacion.plan, ...w.series.dotacion.real)} fmt={(v) => Math.round(v)} /></div>
        <div className="card"><h3>PPC semanal</h3><Barras x={sem} v={w.series.ppc} meta={0.8} /></div>
      </div>
      <p className="muted small">Se calculan desde el chat de terreno, el programa y el estado de pago. Costo, HH, seguridad y calidad son datos sintéticos.</p>
    </div>
  )
}
function Lineas({ x, series, min, max, ref1, fmt }) {
  const [h, setH] = useState(null)
  const W = 420, H = 190, L = 34, R = 70, T = 12, B = 24
  const px = (i) => L + (i * (W - L - R)) / (x.length - 1), py = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B)
  const ticks = [min, (min + max) / 2, max]
  return (
    <div className="chart">
      <div className="leg">{series.map((s) => <span key={s.n}><i style={{ background: s.c }} />{s.n}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => `${s.n}: ${s.v.map(fmt).join(', ')}`).join('. ')} onMouseLeave={() => setH(null)}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={py(t)} y2={py(t)} className="grid" /><text x={L - 6} y={py(t) + 4} className="ax" textAnchor="end">{fmt(t)}</text></g>)}
        {ref1 && <line x1={L} x2={W - R} y1={py(ref1)} y2={py(ref1)} className="refl" />}
        {x.map((l, i) => (i % 2 === 0 || i === x.length - 1) && <text key={i} x={px(i)} y={H - 6} className="ax" textAnchor="middle">{l}</text>)}
        {h != null && <line x1={px(h)} x2={px(h)} y1={T} y2={H - B} className="cross" />}
        {series.map((s) => <g key={s.n}>
          <polyline points={s.v.map((v, i) => `${px(i)},${py(v)}`).join(' ')} fill="none" stroke={s.c} strokeWidth="2" strokeLinejoin="round" />
          <text x={px(x.length - 1) + 6} y={py(s.v.at(-1)) + 4} className="lab">{s.n} {fmt(s.v.at(-1))}</text>
          {h != null && <circle cx={px(h)} cy={py(s.v[h])} r="4" fill={s.c} stroke="var(--card)" strokeWidth="2" />}
        </g>)}
        {x.map((_, i) => <rect key={i} x={px(i) - (W - L - R) / (x.length - 1) / 2} y={T} width={(W - L - R) / (x.length - 1)} height={H - T - B} fill="transparent" onMouseEnter={() => setH(i)} />)}
      </svg>
      {h != null && <div className="ctip">Semana del {x[h]}: {series.map((s) => `${s.n} ${fmt(s.v[h])}`).join(' · ')}</div>}
    </div>
  )
}
function Barras({ x, v, meta }) {
  const [h, setH] = useState(null)
  const W = 420, H = 190, L = 34, T = 12, B = 24, bw = (W - L - 10) / x.length
  const py = (p) => T + (1 - p) * (H - T - B)
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`PPC por semana: ${v.map((p) => Math.round(p * 100) + '%').join(', ')}; meta ${meta * 100}%`} onMouseLeave={() => setH(null)}>
        {[0, 0.5, 1].map((t) => <g key={t}><line x1={L} x2={W - 10} y1={py(t)} y2={py(t)} className="grid" /><text x={L - 6} y={py(t) + 4} className="ax" textAnchor="end">{t * 100}%</text></g>)}
        {v.map((p, i) => <g key={i} onMouseEnter={() => setH(i)}>
          <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
          <path d={`M${L + i * bw + 4},${py(0)} V${py(p) + 4} q0,-4 4,-4 h${bw - 16} q4,0 4,4 V${py(0)} Z`} fill={h === i ? 'var(--s1d)' : 'var(--s1)'} />
          {(i % 2 === 0 || i === v.length - 1) && <text x={L + i * bw + bw / 2} y={H - 6} className="ax" textAnchor="middle">{x[i]}</text>}
        </g>)}
        <line x1={L} x2={W - 10} y1={py(meta)} y2={py(meta)} className="refl" />
        <text x={W - 12} y={py(meta) - 5} className="lab" textAnchor="end">meta {meta * 100}%</text>
      </svg>
      {h != null && <div className="ctip">Semana del {x[h]}: PPC {Math.round(v[h] * 100)}%</div>}
    </div>
  )
}

/* ============================================================ QUÉ PASARÍA SI */
const sm = (x) => (Math.round(x / 1e5) === 0 ? '$0' : (x < 0 ? '−' : '+') + mm(Math.abs(x)))
function WhatIf() {
  const { s, runAgent } = useApp()
  const base = useMemo(() => ({
    avance: s.kpis.avance_real, hoy: s.proyecto.hoy, termino_proyectado: s.kpis.termino_proyectado, termino_contractual: s.kpis.termino_contractual,
    multa_diaria: s.proyecto.multa_diaria, gg_diarios: s.proyecto.gg_diarios, contrato: s.ficha.presupuesto, ev: s.warroom.ev, ac: s.warroom.ac, cpi: s.warroom.cpi,
    dotacion: s.ficha.dotacion.total, edp_neto: s.edp.totales.neto, tasa_mensual: s.proyecto.factoring_mensual,
  }), [s])
  const [v, setV] = useState({})
  const [txt, setTxt] = useState('')
  const b = escenario(base, {}), r = escenario(base, v)
  const tor = useMemo(() => tornado(base), [base])
  const dd = (a, c) => { const d = a - c; return d === 0 ? 'igual que hoy' : `${d > 0 ? '+' : '−'}${Math.abs(d) >= 1e6 ? mm(Math.abs(d)) : Math.abs(d)}${Math.abs(d) >= 1e6 ? '' : ' días'} vs hoy` }
  const cls = (a, c) => (a > c ? 'peor' : a < c ? 'mejor' : '')
  const out = [
    ['Término', fecha(r.termino), dd(r.dias, b.dias), cls(r.dias, b.dias)],
    ['Atraso vs contrato', `${r.atraso} días`, dd(r.atraso, b.atraso), cls(r.atraso, b.atraso)],
    ['Multas', mm(r.multas), dd(r.multas, b.multas), cls(r.multas, b.multas)],
    ['Gastos generales extra', mm(r.gg), dd(r.gg, b.gg), cls(r.gg, b.gg)],
    ['Costo de dotación extra', mm(r.extra), dd(r.extra, b.extra), cls(r.extra, b.extra)],
    ['Costo financiero del cobro', mm(r.financiero), dd(r.financiero, b.financiero), cls(r.financiero, b.financiero)],
    ['EAC', mm(r.eac), dd(r.eac, b.eac), cls(r.eac, b.eac)],
  ]
  const delta = r.total - b.total
  const max = Math.max(...tor.map((t) => Math.max(Math.abs(t.lo), Math.abs(t.hi)))) || 1
  const activos = VARIABLES.filter((a) => (v[a.id] ?? a.base) !== a.base)
  return (
    <section className="card whatif">
      <div className="card-h"><h3>¿Qué pasaría si…?</h3><small className="muted">Mueve los supuestos y mira el efecto en plazo y plata frente a la proyección actual</small></div>
      <div className="presets">{PRESETS.map(([n, p]) => <button key={n} className={JSON.stringify(p) === JSON.stringify(v) ? 'on' : ''} onClick={() => { setV(p); setTxt('') }}>{n}</button>)}</div>
      <div className="wi">
        <div className="wi-in">
          {VARIABLES.map((a) => {
            const val = v[a.id] ?? a.base
            return (
              <label key={a.id} className="sl">
                <span><b>{a.nombre}</b><em>{a.id === 'prod' && val > 0 ? '+' : ''}{val} {a.unidad}</em></span>
                <input type="range" min={a.min} max={a.max} step={a.paso} value={val} onChange={(e) => { setV({ ...v, [a.id]: Number(e.target.value) }); setTxt('') }} aria-label={a.nombre} />
                <small className="muted">{a.ayuda}</small>
              </label>)
          })}
        </div>
        <div className="wi-out">
          <div className={'wi-total ' + (delta > 0 ? 'peor' : delta < 0 ? 'mejor' : '')}>
            <small>Impacto total frente a hoy</small>
            <b>{delta === 0 ? 'Sin cambio' : `${delta > 0 ? 'Cuesta' : 'Ahorra'} ${mm(Math.abs(delta))}`}</b>
            <span>{activos.length ? activos.map((a) => a.nombre.toLowerCase().replace('edp', 'EDP')).join(', ') : 'proyección actual'}</span>
          </div>
          <div className="wi-grid">{out.map(([n, val, d, c]) => <div key={n} className={c}><small>{n}</small><b>{val}</b><span>{d}</span></div>)}</div>
          <div className="row-btns">
            <button className="btn primary" onClick={() => { setTxt(''); runAgent('El agente de control de gestión analiza el escenario', '/api/whatif', { variables: r.x, resultado: r, base: b }, setTxt) }}><Icon n="spark" s={16} /> Analizar con IA</button>
          </div>
          {txt && <div className="ai-out wi-ai"><Md text={txt} /></div>}
        </div>
      </div>
      <h4>Sensibilidad: qué variable mueve más la plata</h4>
      <div className="leg"><span><i style={{ background: 'var(--s1)' }} />Ahorra</span><span><i style={{ background: 'var(--s2)' }} />Cuesta más</span></div>
      <div className="tornado" role="img" aria-label={tor.map((t) => `${t.nombre}: de ${mm(t.lo)} a ${mm(t.hi)}`).join('. ')}>
        {tor.map((t) => (
          <div key={t.id} className="tor-r" title={`${t.nombre}: en ${t.min} ${t.unidad} ${t.lo <= 0 ? 'ahorra' : 'cuesta'} ${mm(Math.abs(t.lo))}; en ${t.max} ${t.unidad} ${t.hi <= 0 ? 'ahorra' : 'cuesta'} ${mm(Math.abs(t.hi))}`}>
            <span className="tor-n">{t.nombre}<small>{t.min} a {t.max} {t.unidad}</small></span>
            <span className="tor-bar">
              {[t.lo, t.hi].map((x, i) => x !== 0 && <i key={i} className={x < 0 ? 'ah' : 'co'} style={x < 0 ? { right: '50%', width: css(Math.abs(x) / max / 2) } : { left: '50%', width: css(x / max / 2) }} />)}
              <em className="mid" />
            </span>
            <span className="tor-v">{sm(Math.min(t.lo, t.hi))} … {sm(Math.max(t.lo, t.hi))}</span>
          </div>))}
      </div>
      <p className="muted small">Modelo simple y a la vista: ritmo actual de avance (earned schedule), dotación nueva al 70% de rendimiento, 0,8 días de ruta crítica perdidos por día de lluvia, la mitad del atraso de suministro en la ruta crítica, multas topadas al 10% del contrato y costo financiero a la tasa de factoring del contrato. Costos de personal sintéticos.</p>
    </section>
  )
}

// ---------------------------------------------------------------- fotos: separador por día y visor
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
function diaChat(iso, hoy) {
  const d = new Date(iso + 'T12:00:00Z'), dd = Math.round((Date.parse(hoy + 'T12:00:00Z') - d) / 864e5)
  if (dd === 0) return 'Hoy'
  if (dd === 1) return 'Ayer'
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`
}
function verFoto(url, texto) { window.dispatchEvent(new CustomEvent('verfoto', { detail: { url, texto } })) }
function Lightbox() {
  const [f, setF] = useState(null)
  const caja = useRef(null)
  useFocoDentro(caja, Boolean(f))
  const mover = (d) => setF((x) => { const i = x?.lista ? x.i + d : -1; return x?.lista?.[i] ? { ...x.lista[i], lista: x.lista, i } : x })
  useEffect(() => {
    const on = (e) => setF(e.detail), esc = (e) => (e.key === 'Escape' ? setF(null) : e.key === 'ArrowRight' ? mover(1) : e.key === 'ArrowLeft' ? mover(-1) : null)
    window.addEventListener('verfoto', on); window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('verfoto', on); window.removeEventListener('keydown', esc) }
  }, [])
  // Un PDF guardado como texto se abre como archivo: así lo muestra el visor del navegador
  const [pdf, setPdf] = useState('')
  const [fallo, setFallo] = useState(false)
  const esPdf = Boolean(f?.crear || f?.url?.startsWith('data:application/pdf'))
  useEffect(() => {
    setPdf(''); setFallo(false)
    if (!esPdf) return
    let url = '', vivo = true
    const armar = async () => {
      if (f.crear) return f.crear()
      return new Blob([Uint8Array.from(atob(f.url.split(',')[1]), (c) => c.charCodeAt(0))], { type: 'application/pdf' })
    }
    armar().then((b) => { if (vivo) setPdf(url = URL.createObjectURL(b)) }, () => vivo && setFallo(true))
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [f?.url, f?.clave]) // eslint-disable-line react-hooks/exhaustive-deps
  // Chrome en Android no muestra PDF dentro de la página, y iPhone muestra solo la primera hoja
  const seVeAqui = navigator.pdfViewerEnabled !== false && !matchMedia('(pointer: coarse)').matches
  const cerrar = useRef(null)
  const abierta = Boolean(f)
  useEffect(() => {
    if (!abierta) return
    const antes = document.activeElement
    cerrar.current?.focus()
    return () => antes?.focus?.()
  }, [abierta])
  if (!f) return null
  const varias = f.lista?.length > 1
  return (
    <div ref={caja} className="lightbox" onClick={() => setF(null)} role="dialog" aria-modal="true" aria-label={esPdf ? 'Documento' : 'Foto'}>
      <figure className={esPdf ? 'con-pdf' : ''} onClick={(e) => e.stopPropagation()}>
        {esPdf && <button ref={cerrar} className="btn" onClick={() => setF(null)}>Cerrar</button>}
        {esPdf ? (pdf && seVeAqui ? <iframe src={`${pdf}#navpanes=0`} title={f.texto || 'Documento'} />
          : <p className="pdf-aviso" role="status">{fallo ? 'No se pudo abrir este documento. Pídelo a oficina técnica.' : pdf ? 'Toca «Ver documento» para leerlo completo.' : 'Abriendo el documento…'}</p>) : <img src={f.url} alt={f.texto || 'Foto de terreno'} />}
        {f.texto && <figcaption>{f.texto}</figcaption>}
        <div className="row-btns">
          {varias && <button className="btn" aria-disabled={f.i === 0} onClick={() => mover(-1)}>Anterior</button>}
          {varias && <span role="status">{f.i + 1} de {f.lista.length} {f.grupo || 'de esta partida'}</span>}
          {varias && <button className="btn" aria-disabled={f.i === f.lista.length - 1} onClick={() => mover(1)}>Siguiente</button>}
          {pdf && <a className={seVeAqui ? 'btn' : 'btn primary'} href={pdf} target="_blank" rel="noreferrer">{seVeAqui ? 'Abrir en otra pestaña' : 'Ver documento'}</a>}
          {pdf && <a className="btn" href={pdf} download={f.nombre}>Descargar</a>}
          {!esPdf && <button ref={cerrar} className="btn" onClick={() => setF(null)}>Cerrar</button>}
        </div>
      </figure>
    </div>
  )
}
