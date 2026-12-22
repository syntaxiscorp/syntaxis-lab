// Utilidades compartidas por las funciones de Vercel (los archivos con _ no se publican como función).
// La clave de Anthropic vive solo en la variable de entorno ANTHROPIC_API_KEY del proyecto en Vercel:
// nunca llega al navegador ni se puede cambiar desde el panel.
export const MODELOS = [
  { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', nombre: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', nombre: 'Claude Haiku 5.5' },
  { id: 'claude-fable-5-2', nombre: 'Claude Fable 5.2' },
]
export const ESFUERZOS = ['low', 'medium', 'high', 'xhigh', 'max']
// Modelos que aceptan el fallback del lado del servidor ante un rechazo de seguridad
export const CON_FALLBACK = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2'])

const MODELO_BASE = process.env.EDP_MODEL || 'claude-opus-5-5'
const ESFUERZO_BASE = process.env.EDP_EFFORT || 'medium'

// La función no guarda estado entre llamadas: el navegador manda modelo y esfuerzo en cada pedido.
export function elegir(body = {}) {
  const model = MODELOS.some((m) => m.id === body.model) ? body.model : MODELO_BASE
  const effort = ESFUERZOS.includes(body.effort) ? body.effort : ESFUERZO_BASE
  return { model, effort }
}

export function publico(body = {}) {
  const hay = Boolean(process.env.ANTHROPIC_API_KEY)
  return {
    ...elegir(body),
    has_key: hay,
    voz: Boolean(process.env.GOOGLE_TTS_KEY),
    key_source: hay ? 'entorno' : null,
    sin_estado: true,
    modelos: MODELOS,
    esfuerzos: ESFUERZOS,
    vivo: vivo(),
  }
}

// Avances en vivo entre dispositivos (Firebase Realtime Database). Solo se entrega la URL de la base, que es
// pública: el acceso lo limitan las reglas de database.rules.json. Ninguna credencial de servicio sale del servidor.
const URL_FIREBASE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+\.firebasedatabase\.app|\.firebaseio\.com)$/

export function vivo() {
  const databaseURL = (process.env.FIREBASE_DATABASE_URL || '').replace(/\/+$/, '')
  return URL_FIREBASE.test(databaseURL) ? { databaseURL } : null
}

// La app Android (Capacitor) carga la web desde https://localhost y llama a estas funciones desde otro origen
const ORIGENES = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  ...(process.env.RITO_ORIGENES || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
])

export function cors(request) {
  const origen = request.headers.get('origin')
  if (!origen || !ORIGENES.has(origen)) return {}
  return {
    'Access-Control-Allow-Origin': origen,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export const preflight = (request) => new Response(null, { status: 204, headers: cors(request) })

export const json = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
