// Voz de Rito: convierte en audio (MP3) lo que Rito le responde al capataz cuando este le habló con una nota de voz.
// Usa Google Cloud Text-to-Speech; la clave vive solo en la variable GOOGLE_TTS_KEY del despliegue (restringida a
// esa API) y nunca llega al navegador. Sin clave responde 501 y el teléfono usa su propia voz.
import { cors, json, preflight } from './_comun.js'

export const config = { maxDuration: 30 }

const MAX_CARACTERES = 900 // las respuestas de Rito son cortas; el tope acota el gasto si alguien abusa de la ruta
const VOZ = () => process.env.TTS_VOZ || 'es-US-Chirp3-HD-Charon'

export function OPTIONS(request) {
  return preflight(request)
}

export async function POST(request) {
  const h = cors(request)
  const key = process.env.GOOGLE_TTS_KEY
  if (!key) return json({ detail: 'La voz de Rito no está configurada (GOOGLE_TTS_KEY).' }, 501, h)
  const body = await request.json().catch(() => ({}))
  const texto = typeof body.texto === 'string' ? body.texto.trim().slice(0, MAX_CARACTERES) : ''
  if (!texto) return json({ detail: 'Falta el texto.' }, 400, h)
  const voz = VOZ()
  const r = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text: texto },
      voice: { languageCode: voz.split('-').slice(0, 2).join('-'), name: voz },
      audioConfig: { audioEncoding: 'MP3' },
    }),
  })
  if (!r.ok) {
    const e = await r.json().catch(() => ({}))
    return json({ detail: `Error de la voz: ${e.error?.message || r.status}` }, 502, h)
  }
  const { audioContent } = await r.json()
  return new Response(Buffer.from(audioContent, 'base64'), {
    headers: { ...h, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' },
  })
}
