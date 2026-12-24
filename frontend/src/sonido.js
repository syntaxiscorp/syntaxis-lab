// Sonido de la conversación con el capataz que lleva los lentes: PCM de 16 bits y 16 kHz en trozos cortos.
// Cada trozo parte con 2 bytes (1, 0) para distinguirlo de una imagen. No se guarda en ninguna parte.
export const HZ = 16000
const VOZ = 0.012 // volumen desde el que se considera que alguien habla
const COLA_VOZ = 500 // ms que se sigue mandando después, para no cortar el final de las palabras
const ATRASO = 0.8 // segundos en espera desde los que se bota sonido, para no conversar atrasados

export const esAudio = (b) => b.byteLength > 2 && new Uint8Array(b, 0, 1)[0] === 1

export function empacar(x) {
  const v = new DataView(new ArrayBuffer(2 + x.length * 2))
  v.setUint8(0, 1)
  x.forEach((n, i) => v.setInt16(2 + i * 2, Math.max(-1, Math.min(1, n)) * 32767, true))
  return v.buffer
}

export function desempacar(b) {
  const v = new DataView(b, 2)
  return Float32Array.from({ length: Math.floor(v.byteLength / 2) }, (_, i) => v.getInt16(i * 2, true) / 32768)
}

// El micrófono del computador viene a 44,1 o 48 kHz: promedia para llegar a 16
export function bajar(x, hz) {
  const paso = hz / HZ
  return Float32Array.from({ length: Math.floor(x.length / paso) }, (_, i) => {
    const de = Math.floor(i * paso)
    const a = Math.max(de + 1, Math.floor((i + 1) * paso))
    let s = 0
    for (let j = de; j < a; j++) s += x[j]
    return s / (a - de)
  })
}

export const volumen = (x) => Math.sqrt(x.reduce((s, n) => s + n * n, 0) / (x.length || 1))

// Hay que crearlo durante un clic, o el navegador lo deja en silencio
export function crearParlante() {
  const ctx = new AudioContext({ sampleRate: HZ })
  const salida = ctx.createGain()
  salida.connect(ctx.destination)
  let sigue = 0
  ctx.resume().catch(() => {})
  return {
    tocar(b) {
      const x = desempacar(b)
      if (!x.length || ctx.state !== 'running') return
      if (sigue < ctx.currentTime) sigue = ctx.currentTime + 0.12 // un colchón para los saltos de la red
      if (sigue - ctx.currentTime > ATRASO) return
      const buf = ctx.createBuffer(1, x.length, HZ)
      buf.copyToChannel(x, 0)
      const n = ctx.createBufferSource()
      n.buffer = buf
      n.connect(salida)
      n.start(sigue)
      sigue += buf.duration
    },
    silenciar(si) {
      salida.gain.value = si ? 0 : 1
    },
    cerrar() {
      ctx.close().catch(() => {})
    },
  }
}

const TROZOS = `registerProcessor('trozos', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(Math.round(sampleRate / 10)); this.n = 0 }
  process([[x]]) {
    for (const v of x || []) {
      this.b[this.n++] = v
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0 }
    }
    return true
  }
})`

// Entrega un trozo cada 0,1 s, solo mientras la persona habla
export async function abrirMicrofono({ alTrozo, alHablar, alCortarse }) {
  const flujo = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  const ctx = new AudioContext()
  const cerrar = () => {
    flujo.getTracks().forEach((t) => t.stop())
    if (ctx.state !== 'closed') ctx.close().catch(() => {})
  }
  try {
    const url = URL.createObjectURL(new Blob([TROZOS], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
    const nodo = new AudioWorkletNode(ctx, 'trozos', { numberOfOutputs: 0 })
    let hasta = 0
    let previo = null // el comienzo de una palabra suele venir antes de pasar el umbral
    nodo.port.onmessage = ({ data }) => {
      const x = bajar(data, ctx.sampleRate)
      if (volumen(x) > VOZ) hasta = Date.now() + COLA_VOZ
      const habla = Date.now() < hasta
      alHablar(habla)
      if (habla) {
        if (previo) alTrozo(empacar(previo))
        alTrozo(empacar(x))
        previo = null
      } else previo = x
    }
    flujo.getTracks()[0].onended = alCortarse
    ctx.createMediaStreamSource(flujo).connect(nodo)
    await ctx.resume()
  } catch (e) {
    cerrar()
    throw e
  }
  return cerrar
}
