// Lado del teléfono de la bitácora de terreno (cloudflare/bitacora.js). Todo reporte se anota también ahí, con sus
// archivos, por una cola propia: así una falla de la bitácora no frena el reporte, y sin señal sale después.
import { achicarFoto, tipoDe } from './adjuntos.js'
import { crearCola } from './cola.js'

const MAX_ARCHIVO = 25 * 1024 * 1024
const SEMANA = 7 * 24 * 3600 * 1000
const sinRed = () => Object.assign(new Error('La bitácora no responde'), { sinRed: true })
// Los ids de la cola parten con la hora en que se hizo el reporte
const horaDe = (id) => Number(id.split('-')[0]) || Date.now()

// Las fotos van más livianas, igual que las que revisa Rito. Lo que no se puede achicar va como está
async function liviana(f) {
  if (tipoDe(f) !== 'foto') return f
  try {
    const { blob } = await achicarFoto(f)
    return new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return f
  }
}

export function crearBitacora({ api = '', sala, pedir, haySenal }) {
  const ruta = `${api}/api/bitacora`
  // Sin red corta la vuelta y espera. Otra falla deja ese envío para después y sigue con los demás
  async function post(campos, plazo = 30000) {
    const fd = new FormData()
    for (const [k, v] of Object.entries({ sala, ...campos })) fd.append(k, v)
    let r
    try {
      r = await pedir(ruta, { method: 'POST', body: fd, signal: AbortSignal.timeout(plazo) })
    } catch (e) {
      if (e?.name === 'TimeoutError') throw new Error('La bitácora tardó demasiado')
      throw sinRed()
    }
    if (r.status === 429) throw sinRed()
    if (r.status >= 500 && r.status !== 507) throw new Error(`La bitácora falló (${r.status})`)
    return r.ok && r.json().catch(() => null)
  }
  async function mandar(fd) {
    const id = fd.get('ref')
    if (fd.has('resultado')) return post({ id, resultado: fd.get('resultado'), cuando: fd.get('cuando') })
    const archivos = fd.getAll('archivos')
    const campos = Object.fromEntries(['capataz', 't', 'texto', 'voz', 'segundos'].map((k) => [k, fd.get(k) || '']))
    const listo = await post({ id, ...campos, total: archivos.length })
    // Sin servicio (Vercel, Docker) contesta 404 o 405: no hay bitácora y no se insiste
    if (!listo) return undefined
    for (const [n, f] of archivos.entries()) {
      if (listo.tiene?.includes(n)) continue
      const a = await liviana(f)
      if (a.size && a.size <= MAX_ARCHIVO) await post({ id, n, archivo: a }, 180000)
    }
    return window.dispatchEvent(new Event('rito-bitacora'))
  }
  const cola = crearCola({ sala, nombre: 'bitacora', haySenal, mandar })
  // Lo que falló se intenta de nuevo cada tanto, hasta una semana
  async function repetirFallidos() {
    for (const { id, fallo } of cola.estado().pendientes) {
      if (!fallo) continue
      if (Date.now() - horaDe(id) > SEMANA) await cola.quitar(id)
      else await cola.reintentar(id)
    }
  }
  let n = 0
  return {
    revisar: () => cola.estado().pendientes.some((x) => !x.fallo) && cola.vaciar(),
    repetirFallidos,
    async anotar(id, fd) {
      const audio = fd.get('audio')
      const b = new FormData()
      const campos = {
        ref: id,
        t: horaDe(id),
        capataz: `${fd.get('cuadrilla')}-${fd.get('turno')}`,
        texto: fd.get('texto') || '',
        voz: fd.get('audio_texto') || '',
        segundos: fd.get('audio_segundos') || '',
      }
      for (const [k, v] of Object.entries(campos)) b.append(k, v)
      if (audio?.size) {
        const ext = /webm/.test(audio.type) ? 'webm' : /ogg/.test(audio.type) ? 'ogg' : 'm4a'
        b.append('archivos', new File([audio], `nota-de-voz.${ext}`, { type: audio.type || 'audio/mp4' }))
      }
      for (const f of [...fd.getAll('fotos'), ...fd.getAll('adjuntos')]) b.append('archivos', f)
      await cola.agregar(b, '', id)
      cola.vaciar().catch(() => {})
    },
    // Qué tarea era, cuánto avanzó, qué contestó Rito y si se validó
    async resultado(id, datos) {
      const b = new FormData()
      b.append('ref', id)
      b.append('resultado', JSON.stringify(datos))
      b.append('cuando', Date.now())
      await cola.agregar(b, '', `${id}-r${Date.now()}-${n++}`)
      await cola.vaciar()
      window.dispatchEvent(new Event('rito-bitacora'))
    },
    async listar(antes) {
      const r = await pedir(`${ruta}?${new URLSearchParams({ sala, ...(antes && { antes }) })}`)
      if (r.status === 401) return { conClave: true }
      const esJson = r.headers.get('content-type')?.includes('json')
      if (r.status === 404 || r.status === 405 || (r.ok && !esJson)) return { sinServicio: true }
      if (!r.ok) throw new Error('No se pudo abrir la bitácora')
      return r.json()
    },
    async entrar(clave) {
      const r = await pedir(`${ruta}/entrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave }),
      })
      return r.ok
    },
    archivo: (id, i) => `${ruta}/archivo?${new URLSearchParams({ sala, id, n: i })}`,
  }
}
