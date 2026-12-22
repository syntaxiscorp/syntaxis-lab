// Rito responde con voz cuando el capataz le habló con una nota de voz. Primero pide el audio al servidor
// (Google Cloud TTS, /api/voz); si no hay servidor, clave o red, usa la voz del teléfono: en la app el
// motor de voz del sistema (plugin de Capacitor) y en el navegador la Web Speech API. Lee lo mismo que muestra
// el chat del capataz, que nunca trae montos.

const NATIVA = Boolean(window.Capacitor?.isNativePlatform?.())
// Un instante de silencio: reproducirlo durante el toque del capataz deja el audio habilitado para la respuesta,
// que llega segundos después (los navegadores y el WebView de Android bloquean el audio sin un gesto)
const SILENCIO =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

let reproductor = null
// Cada respuesta hablada es un turno. Callar (o empezar otra) abre uno nuevo, y así un audio que todavía se estaba
// pidiendo no suena después
let turno = 0
// Avisa en qué está: 'preparando' (pidiendo el audio), 'hablando' o '' (callado)
let alCambiar = () => {}
export const alHablar = (f) => (alCambiar = f)

export function prepararVoz() {
  turno++
  alCambiar('')
  reproductor ||= new Audio()
  reproductor.src = SILENCIO
  reproductor.play().catch(() => {})
  window.speechSynthesis?.cancel()
}

// Del markdown del chat a texto para leer en voz alta
export function textoParaVoz(md = '') {
  return String(md)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~>|#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function callar() {
  turno++
  alCambiar('')
  if (reproductor) reproductor.pause()
  window.speechSynthesis?.cancel()
  if (NATIVA) {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    await TextToSpeech.stop().catch(() => {})
  }
}

async function deLaNube(texto, vigente) {
  const blob = await window.__ritoVoz?.(texto).catch(() => null)
  if (!vigente()) return true
  if (!blob) return false
  reproductor ||= new Audio()
  const url = URL.createObjectURL(blob)
  reproductor.src = url
  reproductor.onended = reproductor.onerror = () => {
    URL.revokeObjectURL(url)
    if (vigente()) alCambiar('')
  }
  try {
    await reproductor.play()
    if (vigente()) alCambiar('hablando')
    return true
  } catch {
    URL.revokeObjectURL(url)
    return !vigente()
  }
}

async function delTelefono(texto, vigente) {
  const fin = () => vigente() && alCambiar('')
  if (NATIVA) {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    if (!vigente()) return
    alCambiar('hablando')
    await TextToSpeech.speak({ text: texto, lang: 'es-US', rate: 1.0 }).catch(() => {})
    fin()
    return
  }
  const ss = window.speechSynthesis
  if (!ss) return fin()
  const u = new SpeechSynthesisUtterance(texto)
  const voces = ss.getVoices().filter((v) => v.lang.startsWith('es'))
  u.voice = voces.find((v) => /CL|419|US|MX/.test(v.lang)) || voces[0] || null
  u.lang = u.voice?.lang || 'es-US'
  u.onend = u.onerror = fin
  alCambiar('hablando')
  ss.speak(u)
}

export async function hablar(md) {
  const texto = textoParaVoz(md)
  if (!texto) return
  const callado = callar()
  const mio = turno
  const vigente = () => mio === turno
  await callado
  if (!vigente()) return
  alCambiar('preparando')
  if (!(await deLaNube(texto, vigente))) await delTelefono(texto, vigente)
}
