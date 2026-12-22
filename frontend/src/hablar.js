// Rito responde con voz cuando el capataz le habló con una nota de voz. Primero pide el audio al servidor
// (Google Cloud TTS, /api/voz); si no hay servidor, clave o red, usa la voz del teléfono: en la app Android el
// motor de voz del sistema (plugin de Capacitor) y en el navegador la Web Speech API. Lee lo mismo que muestra
// el chat del capataz, que nunca trae montos.

const NATIVA = Boolean(window.Capacitor?.isNativePlatform?.())
// Un instante de silencio: reproducirlo durante el toque del capataz deja el audio habilitado para la respuesta,
// que llega segundos después (los navegadores y el WebView de Android bloquean el audio sin un gesto)
const SILENCIO = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

let reproductor = null
let alCambiar = () => {}
export const alHablar = (f) => (alCambiar = f)

export function prepararVoz() {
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
  if (reproductor) reproductor.pause()
  window.speechSynthesis?.cancel()
  if (NATIVA) {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    await TextToSpeech.stop().catch(() => {})
  }
  alCambiar(false)
}

async function deLaNube(texto) {
  const blob = await window.__ritoVoz?.(texto).catch(() => null)
  if (!blob) return false
  reproductor ||= new Audio()
  const url = URL.createObjectURL(blob)
  reproductor.src = url
  reproductor.onended = reproductor.onerror = () => { URL.revokeObjectURL(url); alCambiar(false) }
  try {
    await reproductor.play()
    return true
  } catch {
    URL.revokeObjectURL(url)
    return false
  }
}

async function delTelefono(texto) {
  if (NATIVA) {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    await TextToSpeech.speak({ text: texto, lang: 'es-US', rate: 1.0 }).catch(() => {})
    alCambiar(false)
    return
  }
  const ss = window.speechSynthesis
  if (!ss) return alCambiar(false)
  const u = new SpeechSynthesisUtterance(texto)
  const voces = ss.getVoices().filter((v) => v.lang.startsWith('es'))
  u.voice = voces.find((v) => /CL|419|US|MX/.test(v.lang)) || voces[0] || null
  u.lang = u.voice?.lang || 'es-US'
  u.onend = u.onerror = () => alCambiar(false)
  ss.speak(u)
}

export async function hablar(md) {
  const texto = textoParaVoz(md)
  if (!texto) return
  await callar()
  alCambiar(true)
  if (!(await deLaNube(texto))) await delTelefono(texto)
}
