// Notificaciones push a la app de iPhone, para que Rito avise con la app cerrada (Apple Push Notification service).
// POST { token, app, sala }  guarda el teléfono en la sala; app dice cuál de las dos apps es (APPS)
// POST { aviso, chat, n, sala } avisa a los teléfonos de la sala; n es el número que queda en el icono de la app
// Los textos son fijos y viven acá: quien llame a la ruta elige cuál se manda, no qué dice, y nunca llevan montos.
// Los teléfonos se guardan en Workers KV (env.PUSH) y no se devuelven. Sin KV o sin la clave de Apple responde 501.
import { cors, json, preflight } from './_comun.js'

const AVISOS = {
  pedido: ['Te pidieron documentos', 'Abre Rito para ver cuáles faltan y mandarlos.'],
  validada: ['Rito', 'El supervisor validó tu avance.'],
  rechazada: ['Rito', 'El supervisor no validó tu avance: el motivo está en el chat.'],
  mensaje: ['Rito', 'Rito te escribió.'],
  numero: null, // solo cambia el número del icono: no muestra nada ni suena
}
// Apple exige el identificador de la app en cada envío. Sin app es Rito, como se registraban antes
const APPS = { rito: 'cl.syntaxislab.rito', lentes: 'cl.syntaxislab.rito.lentes' }
const DIAS_60 = 60 * 24 * 3600 // la app se registra cada vez que se abre: un teléfono sin uso sale solo
const MAX_TELEFONOS = 50
const MINUTOS_40 = 40 * 60 * 1000 // Apple acepta la misma firma hasta por una hora

const b64url = (x) => Buffer.from(x).toString('base64url')

let firma = null
async function firmaApple() {
  if (firma && Date.now() - firma.t < MINUTOS_40) return firma.jwt
  const der = Buffer.from(process.env.APNS_KEY.replace(/-----[^-]+-----|\s/g, ''), 'base64')
  const alg = { name: 'ECDSA', namedCurve: 'P-256' }
  const clave = await crypto.subtle.importKey('pkcs8', der, alg, false, ['sign'])
  const datos = [
    { alg: 'ES256', kid: process.env.APNS_KEY_ID },
    { iss: process.env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) },
  ]
  const cuerpo = datos.map((x) => b64url(JSON.stringify(x))).join('.')
  const sello = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, new TextEncoder().encode(cuerpo))
  firma = { t: Date.now(), jwt: `${cuerpo}.${b64url(sello)}` }
  return firma.jwt
}

// TestFlight y App Store usan el servicio de producción; la app instalada desde Xcode, el de pruebas
const SERVIDORES = ['https://api.push.apple.com', 'https://api.sandbox.push.apple.com']

async function mandar(token, app, aviso, chat, badge) {
  const texto = AVISOS[aviso]
  const aps = texto ? { alert: { title: texto[0], body: texto[1] }, sound: 'default', badge } : { badge }
  let motivo = ''
  for (const servidor of SERVIDORES) {
    const r = await fetch(`${servidor}/3/device/${token}`, {
      method: 'POST',
      headers: {
        authorization: `bearer ${await firmaApple()}`,
        'apns-topic': (app === 'rito' && process.env.APNS_TOPIC) || APPS[app],
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
      },
      body: JSON.stringify({ aps, chat }),
    })
    if (r.ok) return { ok: true }
    motivo = (await r.json().catch(() => ({}))).reason || `HTTP ${r.status}`
    if (motivo !== 'BadDeviceToken' && motivo !== 'BadEnvironmentKeyInToken') break
  }
  return { ok: false, motivo }
}

export function OPTIONS(request) {
  return preflight(request)
}

export async function POST(request, env = {}) {
  const h = cors(request)
  const { APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID } = process.env
  if (!env.PUSH?.put || !APNS_KEY || !APNS_KEY_ID || !APNS_TEAM_ID)
    return json({ detail: 'Las notificaciones push no están configuradas.' }, 501, h)
  const b = (await request.json().catch(() => null)) || {}
  const sala = typeof b.sala === 'string' && b.sala.length <= 64 ? encodeURIComponent(b.sala) : ''
  if (!sala) return json({ detail: 'Falta la sala.' }, 400, h)
  if (env.LIMITE_PUSH) {
    const quien = request.headers.get('cf-connecting-ip') || 'local'
    const { success } = await env.LIMITE_PUSH.limit({ key: quien })
    if (!success) return json({ detail: 'Demasiados avisos seguidos.' }, 429, h)
  }
  const prefix = `tel:${sala}:`

  if (b.token !== undefined) {
    if (typeof b.token !== 'string' || !/^[0-9a-f]{64,200}$/i.test(b.token))
      return json({ detail: 'Teléfono no válido.' }, 400, h)
    const app = b.app === undefined ? 'rito' : b.app
    if (typeof app !== 'string' || !Object.hasOwn(APPS, app)) return json({ detail: 'App no válida.' }, 400, h)
    await env.PUSH.put(prefix + b.token.toLowerCase(), '1', { expirationTtl: DIAS_60, metadata: { app } })
    return json({ ok: true }, 200, h)
  }

  if (!Object.hasOwn(AVISOS, b.aviso)) return json({ detail: 'Aviso no válido.' }, 400, h)
  const chat = typeof b.chat === 'string' && /^[\w-]{1,40}$/.test(b.chat) ? b.chat : undefined
  const n = Number.isInteger(b.n) && b.n >= 0 && b.n <= 99 ? b.n : undefined
  if (!AVISOS[b.aviso] && n === undefined) return json({ detail: 'Número no válido.' }, 400, h)
  const { keys } = await env.PUSH.list({ prefix, limit: MAX_TELEFONOS })
  const r = await Promise.all(
    keys.map(async ({ name, metadata }) => {
      const e = await mandar(name.slice(prefix.length), metadata?.app || 'rito', b.aviso, chat, n).catch(() => ({
        ok: false,
        motivo: 'sin conexión',
      }))
      // Apple dice que el teléfono ya no tiene la app: se saca de la sala
      if (e.motivo === 'Unregistered' || e.motivo === 'BadDeviceToken') await env.PUSH.delete(name)
      else if (!e.ok) console.error('push:', e.motivo)
      return e.ok
    }),
  )
  return json({ enviados: r.filter(Boolean).length, fallidos: r.filter((x) => !x).length }, 200, h)
}
