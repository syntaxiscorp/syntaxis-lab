// Notas de voz en los chats. Claude no recibe audio: la nota se transcribe en el mismo teléfono y a Rito le llega
// el texto. En el navegador se usa el dictado de Chrome (Web Speech API); en la app (Android y iOS), el reconocedor de voz
// del sistema con el plugin de Capacitor. Donde se puede, además se graba el audio para escucharlo en el chat.
import { useEffect, useRef, useState } from 'react'

const NATIVA = Boolean(window.Capacitor?.isNativePlatform?.())
const SR = window.SpeechRecognition || window.webkitSpeechRecognition
const ANDROID = /Android/i.test(navigator.userAgent)
const IOS = window.Capacitor?.getPlatform?.() === 'ios'

export const vozDisponible =
  NATIVA || Boolean(SR) || Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
export const vozTranscribe = NATIVA || Boolean(SR)

// Dictado en el navegador. Chrome corta tras un silencio: se reinicia mientras siga grabando.
function dictadoWeb(onTexto) {
  let final = '',
    vivo = true
  const sr = new SR()
  sr.lang = 'es-CL'
  sr.continuous = true
  sr.interimResults = true
  sr.onresult = (e) => {
    let parcial = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript
      if (e.results[i].isFinal) final += (final ? ' ' : '') + t.trim()
      else parcial += t
    }
    onTexto(`${final} ${parcial}`.trim())
  }
  sr.onend = () => {
    if (vivo)
      try {
        sr.start()
      } catch {
        /* ya partió */
      }
  }
  sr.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') vivo = false
  }
  sr.start()
  return {
    parar: () =>
      new Promise((r) => {
        vivo = false
        sr.onend = () => r(final)
        try {
          sr.stop()
        } catch {
          r(final)
        }
        setTimeout(() => r(final), 1500)
      }),
    texto: () => final,
  }
}

// El reconocedor de iOS a veces, tras una pausa, empieza de cero dentro del mismo tramo: el texto se acorta de golpe.
// Una corrección normal casi no cambia el largo; si queda en menos de la mitad es habla nueva, no una corrección.
export const empezoDeCero = (antes = '', ahora = '') => antes.length >= 12 && ahora.length < antes.length / 2

// Dictado en la app con el reconocedor del sistema. Android corta tras un silencio: se vuelve a partir
// mientras siga grabando y cada tramo se suma al texto.
async function dictadoNativo(onTexto) {
  const { SpeechRecognition } = await import('@capacitor-community/speech-recognition')
  const p = await SpeechRecognition.requestPermissions()
  if (p.speechRecognition !== 'granted')
    throw new Error(
      IOS
        ? 'Falta un permiso para las notas de voz. En Ajustes, Rito, activa Micrófono y Reconocimiento de voz.'
        : 'Sin permiso de micrófono. Actívalo en los ajustes de la app.',
    )
  const { available } = await SpeechRecognition.available()
  if (!available) throw new Error('Este teléfono no tiene reconocimiento de voz. Escribe el mensaje.')
  // Cada tramo de habla es una entrada. Un tramo nuevo parte cuando el capataz vuelve a hablar ('started'):
  // así el resultado final de un tramo, que llega después de que Android lo cierra, lo corrige y no se repite.
  const tramos = []
  let i = 0,
    vivo = true
  const texto = () => tramos.filter(Boolean).join(' ').trim()
  const empezar = () =>
    SpeechRecognition.start({ language: 'es-CL', partialResults: true, popup: false, maxResults: 1 }).catch(() => {})
  await SpeechRecognition.removeAllListeners()
  await SpeechRecognition.addListener('partialResults', (d) => {
    const t = d.matches?.[0]
    if (!t) return
    if (IOS && empezoDeCero(tramos[i], t)) i = tramos.length
    tramos[i] = t
    onTexto(texto())
  })
  await SpeechRecognition.addListener('listeningState', (d) => {
    if (d.status === 'started') {
      if (tramos[i]) i = tramos.length
    } else if (d.status === 'stopped' && vivo) {
      // Se deja llegar el resultado final del tramo antes de volver a escuchar
      setTimeout(() => vivo && empezar(), 300)
    }
  })
  empezar()
  return {
    parar: async () => {
      vivo = false
      // En Android, stop() del plugin nunca responde: no se espera, solo se da tiempo al resultado final
      SpeechRecognition.stop().catch(() => {})
      await new Promise((r) => setTimeout(r, 700))
      SpeechRecognition.removeAllListeners().catch(() => {})
      return texto()
    },
    texto,
  }
}

async function grabadora() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const rec = new MediaRecorder(stream)
  const partes = []
  rec.ondataavailable = (e) => e.data.size && partes.push(e.data)
  rec.start()
  return {
    parar: () =>
      new Promise((r) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          r(partes.length ? URL.createObjectURL(new Blob(partes, { type: rec.mimeType || 'audio/webm' })) : '')
        }
        rec.stop()
      }),
  }
}

const conTope = (promesa, porDefecto, ms = 2500) =>
  Promise.race([promesa.catch(() => porDefecto), new Promise((r) => setTimeout(() => r(porDefecto), ms))])

// Hook: grabar() empieza; terminar() devuelve { texto, segundos, url }; cancelar() descarta.
export function useNotaDeVoz() {
  const [grabando, setGrabando] = useState(null) // { inicio, texto }
  const [error, setError] = useState('')
  const [, tic] = useState(0)
  const ref = useRef(null)
  useEffect(() => {
    if (!grabando) return
    const t = setInterval(() => tic((x) => x + 1), 500)
    return () => clearInterval(t)
  }, [grabando])
  useEffect(
    () => () => {
      ref.current?.cancelar?.()
    },
    [],
  )

  const grabar = async () => {
    setError('')
    const onTexto = (texto) => setGrabando((g) => g && { ...g, texto })
    try {
      const d = NATIVA ? await dictadoNativo(onTexto) : SR ? dictadoWeb(onTexto) : null
      // En Android el dictado de Chrome ocupa el micrófono: ahí solo se transcribe, sin guardar el audio
      let g = null
      if (!NATIVA && !(SR && ANDROID)) g = await grabadora().catch(() => null)
      if (!d && !g) throw new Error('No pude usar el micrófono. Revisa el permiso del navegador.')
      ref.current = {
        d,
        g,
        cancelar: () => {
          d?.parar()
          g?.parar()
        },
      }
      setGrabando({ inicio: Date.now(), texto: '' })
    } catch (e) {
      setError(e.message || 'No pude usar el micrófono.')
    }
  }
  const terminar = async () => {
    const r = ref.current,
      g = grabando
    ref.current = null
    setGrabando(null)
    if (!r || !g) return null
    // Si el dictado o la grabadora no responden, igual se manda lo que se alcanzó a transcribir
    const [texto, url] = await Promise.all([r.d ? conTope(r.d.parar(), '') : '', r.g ? conTope(r.g.parar(), '') : ''])
    const segundos = Math.max(1, Math.round((Date.now() - g.inicio) / 1000))
    return { texto: (texto || g.texto || '').trim(), segundos, url }
  }
  const cancelar = () => {
    ref.current?.cancelar()
    ref.current = null
    setGrabando(null)
  }
  const segundos = grabando ? Math.floor((Date.now() - grabando.inicio) / 1000) : 0
  return {
    grabando: Boolean(grabando),
    parcial: grabando?.texto || '',
    segundos,
    error,
    setError,
    grabar,
    terminar,
    cancelar,
  }
}

export const reloj = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
