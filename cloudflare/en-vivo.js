// Video y conversación en vivo de los lentes: el iPhone del jefe de cuadrilla manda cuadros JPEG y lo que oye su
// micrófono; oficina técnica lo ve, lo escucha y le habla.
// Hay un Durable Object por sala. Recuerda qué capataces tienen lentes enrolados (solo cuadrilla y turno, sin nombres)
// y pasa imagen y sonido de un socket al otro; nada de eso se guarda en ninguna parte. Ver docs/adr/0007-lentes-en-vivo.md
//
// POST { sala, capataz, quien, enrolado }  el teléfono avisa que tiene (o ya no) lentes
// WebSocket ?sala&rol=lista                qué capataces tienen lentes y quién transmite, al tiro
// WebSocket ?sala&rol=emite&capataz&quien  manda cuadros y audio; recibe "viendo:N" y la voz de oficina
// WebSocket ?sala&rol=ve&capataz           recibe cuadros y audio; contesta "ok" cuando ya dibujó el último, y
//                                          manda su voz. Recibe "ocupado" si otra persona está hablando
// El audio es PCM de 16 bits a 16 kHz y parte con el byte 1; un JPEG parte con FF
import { DurableObject } from 'cloudflare:workers'
import { cors, json, preflight } from '../api/_comun.js'

const CAPATAZ = /^[\w]{1,12}-[\w]{1,4}$/
const MAX_CUADRO = 400_000 // bytes
const MAX_AUDIO = 40_000 // bytes: poco más de un segundo
const TURNO_VOZ = 1000 // ms sin hablar para que pueda hablar otra persona de oficina
const MAX_VIENDO = 5
const MAX_ENROLADOS = 50
const ESPERA_OK = 5000 // si quien mira no confirma el cuadro anterior, igual se intenta de nuevo
const DIAS_60 = 60 * 24 * 3600 * 1000 // el teléfono se enrola cada vez que abre los lentes: uno sin uso sale solo

const cerrar = (ws, codigo, motivo) => {
  try {
    ws.close(codigo, motivo)
  } catch {
    /* ya estaba cerrado */
  }
}

export class SalaLentes extends DurableObject {
  voces = new Map() // capataz → quién le habla

  abiertos(tag, menos) {
    return this.ctx.getWebSockets(tag).filter((w) => w !== menos && w.readyState === WebSocket.OPEN)
  }

  avisarCuantos(capataz, menos) {
    const n = this.abiertos(`ve:${capataz}`, menos).length
    for (const w of this.abiertos(`emite:${capataz}`)) w.send(`viendo:${n}`)
  }

  async enrolados() {
    const todos = await this.ctx.storage.list({ prefix: 'lentes:' })
    return [...todos].filter(([, v]) => Date.now() - v.t < DIAS_60).map(([k, v]) => [k.slice(7), v])
  }

  async avisarLista(menos) {
    const lentes = (await this.enrolados())
      .map(([capataz]) => ({ capataz, transmite: this.abiertos(`emite:${capataz}`, menos).length > 0 }))
      .sort((a, b) => a.capataz.localeCompare(b.capataz))
    const m = JSON.stringify({ lentes })
    for (const w of this.abiertos('lista')) w.send(m)
  }

  // Un teléfono tiene un solo par de lentes: al enrolarse con otro capataz deja de figurar en el anterior
  async enrolar({ capataz, quien, enrolado }) {
    const antes = await this.enrolados()
    for (const [c, v] of antes)
      if (v.quien === quien && (c !== capataz || !enrolado)) await this.ctx.storage.delete(`lentes:${c}`)
    if (enrolado) {
      if (antes.length >= MAX_ENROLADOS && !antes.some(([c]) => c === capataz)) return false
      await this.ctx.storage.put(`lentes:${capataz}`, { quien, t: Date.now() })
    }
    await this.avisarLista()
    return true
  }

  async fetch(request) {
    const q = new URL(request.url).searchParams
    const rol = q.get('rol'),
      capataz = q.get('capataz') || '',
      quien = q.get('quien') || ''
    const [cliente, ws] = Object.values(new WebSocketPair())
    const respuesta = new Response(null, { status: 101, webSocket: cliente })
    // El navegador no puede leer un rechazo HTTP de un WebSocket: se acepta y se cierra con el motivo
    const rechazar = (codigo, motivo) => {
      ws.accept()
      ws.close(codigo, motivo)
      return respuesta
    }
    if (rol === 'emite') {
      const antes = this.abiertos(`emite:${capataz}`)
      if (antes.some((w) => w.deserializeAttachment()?.quien !== quien))
        return rechazar(4409, 'Ya transmite otro teléfono')
      antes.forEach((w) => cerrar(w, 4408, 'Reconectado')) // el mismo teléfono volvió después de un corte
    } else if (rol === 've') {
      if (!this.abiertos(`emite:${capataz}`).length) return rechazar(4404, 'No está transmitiendo')
      if (this.abiertos(`ve:${capataz}`).length >= MAX_VIENDO)
        return rechazar(4429, 'Ya hay demasiadas personas mirando')
    }
    this.ctx.acceptWebSocket(ws, [rol === 'lista' ? 'lista' : `${rol}:${capataz}`])
    ws.serializeAttachment(rol === 'emite' ? { quien } : { listo: true, t: 0 })
    if (rol === 'emite') await this.enrolar({ capataz, quien, enrolado: true })
    else if (rol === 'lista') await this.avisarLista()
    if (rol !== 'lista') this.avisarCuantos(capataz)
    return respuesta
  }

  // Le habla una persona a la vez: dos voces mezcladas no se entienden en los lentes
  hablarle(ws, capataz, m) {
    const ahora = Date.now()
    const otra = this.voces.get(capataz)
    if (otra && otra.ws !== ws && ahora - otra.t < TURNO_VOZ) return ws.send('ocupado')
    this.voces.set(capataz, { ws, t: ahora })
    for (const w of this.abiertos(`emite:${capataz}`)) w.send(m)
  }

  webSocketMessage(ws, m) {
    const [rol, capataz] = this.ctx.getTags(ws)[0].split(':')
    if (rol === 've' && m === 'ok') ws.serializeAttachment({ listo: true, t: 0 })
    const audio = typeof m !== 'string' && m.byteLength > 2 && new Uint8Array(m, 0, 1)[0] === 1
    if (audio && m.byteLength > MAX_AUDIO) return
    if (rol === 've' && audio) return this.hablarle(ws, capataz, m)
    // El capataz está haciendo un reporte: oficina sabe que por ahora no la escucha
    if (rol === 'emite' && (m === 'reporte:1' || m === 'reporte:0'))
      return this.abiertos(`ve:${capataz}`).forEach((w) => w.send(m))
    if (rol !== 'emite' || typeof m === 'string' || m.byteLength > MAX_CUADRO) return
    // A quien va lento se le saltan cuadros, así siempre ve lo último y no un video atrasado
    for (const w of this.abiertos(`ve:${capataz}`)) {
      const { listo, t } = w.deserializeAttachment()
      if (audio) {
        // Un visor que dejó de contestar no acumula sonido atrasado
        if (listo || Date.now() - t < ESPERA_OK) w.send(m)
        continue
      }
      if (!listo && Date.now() - t < ESPERA_OK) continue
      w.serializeAttachment({ listo: false, t: Date.now() })
      w.send(m)
    }
  }

  async webSocketClose(ws) {
    const [rol, capataz] = this.ctx.getTags(ws)[0].split(':')
    if (this.voces.get(capataz)?.ws === ws) this.voces.delete(capataz)
    if (rol === 've') this.avisarCuantos(capataz, ws)
    if (rol !== 'emite' || this.abiertos(`emite:${capataz}`, ws).length) return
    for (const w of this.abiertos(`ve:${capataz}`)) cerrar(w, 4410, 'Terminó')
    await this.avisarLista(ws)
  }

  webSocketError(ws) {
    return this.webSocketClose(ws)
  }
}

export async function lentes(request, env) {
  if (request.method === 'OPTIONS') return preflight(request)
  const h = cors(request)
  const socket = request.headers.get('upgrade') === 'websocket'
  if (!socket && request.method !== 'POST') return json({ detail: 'Método no permitido' }, 405, h)
  const p = new URL(request.url).searchParams
  const b = socket
    ? { sala: p.get('sala'), capataz: p.get('capataz'), quien: p.get('quien') }
    : (await request.json().catch(() => null)) || {}
  const rol = p.get('rol')
  const texto = (x, max) => typeof x === 'string' && x.length > 0 && x.length <= max
  const conCapataz = !socket || rol === 'emite' || rol === 've'
  if (
    !texto(b.sala, 64) ||
    (socket && !['lista', 'emite', 've'].includes(rol)) ||
    (conCapataz && !(texto(b.capataz, 20) && CAPATAZ.test(b.capataz))) ||
    ((!socket || rol === 'emite') && !texto(b.quien, 64))
  )
    return json({ detail: 'Datos no válidos.' }, 400, h)
  if (env.LIMITE_LENTES) {
    const { success } = await env.LIMITE_LENTES.limit({ key: request.headers.get('cf-connecting-ip') || 'local' })
    if (!success) return json({ detail: 'Demasiados intentos seguidos.' }, 429, h)
  }
  const sala = env.LENTES.get(env.LENTES.idFromName(b.sala))
  if (socket) return sala.fetch(request)
  const ok = await sala.enrolar({ capataz: b.capataz, quien: b.quien, enrolado: b.enrolado === true })
  return json({ ok }, ok ? 200 : 409, h)
}
