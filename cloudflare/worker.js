// Worker de Cloudflare para la versión publicada en rito.syntaxis.cl.
// Sirve la web compilada (frontend/dist) como assets y reutiliza las mismas funciones de api/ que usa Vercel.
// La clave de Anthropic va como secret del Worker (ANTHROPIC_API_KEY); con nodejs_compat llega a process.env.
import * as llm from '../api/llm.js'
import * as push from '../api/push.js'
import * as settings from '../api/settings.js'
import * as voz from '../api/voz.js'

const RUTAS = { '/api/llm': llm, '/api/settings': settings, '/api/voz': voz, '/api/push': push }

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    const modulo = RUTAS[pathname]
    if (!modulo) return env.ASSETS.fetch(request)
    const handler = modulo[request.method]
    if (!handler) return new Response('Método no permitido', { status: 405 })
    return handler(request, env)
  },
}
