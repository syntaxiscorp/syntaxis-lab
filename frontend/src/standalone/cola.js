// Modo sin internet (RF-MOV-08). Todo reporte del capataz se guarda primero en el teléfono y recién después se manda:
// si no hay señal, o se cierra la app, queda en la cola y sale solo cuando vuelve la conexión, en el mismo orden.
// Vive en IndexedDB (las fotos y videos no caben en localStorage). Sin IndexedDB queda en memoria.

let abierta = null
// Qué se está avisando: riesgo, casi o accidente. Vacío si es un reporte normal
const tipoDeAviso = (json) => { try { return json ? JSON.parse(json).tipo || 'riesgo' : '' } catch { return 'riesgo' } }
const memoria = new Map()
function base() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return (abierta ||= new Promise((ok) => {
    const p = indexedDB.open('rito', 1)
    p.onupgradeneeded = () => p.result.createObjectStore('datos')
    p.onsuccess = () => ok(p.result)
    p.onerror = () => ok(null)
  }))
}
async function pedir(modo, f) {
  const db = await base()
  if (!db) return null
  return new Promise((ok, mal) => {
    const t = db.transaction('datos', modo)
    const r = f(t.objectStore('datos'))
    t.oncomplete = () => ok(r.result)
    t.onerror = t.onabort = () => mal(t.error)
  })
}
const enMemoria = async () => !(await base())
export async function guardar(clave, valor) {
  if (await enMemoria()) return void memoria.set(clave, valor)
  await pedir('readwrite', (o) => o.put(valor, clave))
}
export async function leer(clave) {
  if (await enMemoria()) return memoria.get(clave)
  return pedir('readonly', (o) => o.get(clave))
}
export async function borrar(clave) {
  if (await enMemoria()) return void memoria.delete(clave)
  await pedir('readwrite', (o) => o.delete(clave))
}
async function claves(prefijo) {
  const ks = (await enMemoria()) ? [...memoria.keys()] : await pedir('readonly', (o) => o.getAllKeys())
  return ks.filter((k) => k.startsWith(prefijo)).sort()
}

// Los archivos se guardan como bytes: WebKit a veces pierde los File guardados al cerrar la app
export async function empaquetar(fd) {
  const campos = []
  for (const [k, v] of fd.entries()) {
    if (typeof v === 'string') campos.push([k, v])
    else campos.push([k, { nombre: v.name, tipo: v.type, datos: await v.arrayBuffer() }])
  }
  return campos
}
export function desempaquetar(campos) {
  const fd = new FormData()
  for (const [k, v] of campos) fd.append(k, typeof v === 'string' ? v : new File([v.datos], v.nombre, { type: v.tipo }))
  return fd
}

// Lo que muestra el chat de un reporte que todavía no sale
const resumen = ({ id, hora, campos, fallo }) => {
  const de = (k) => campos.find(([c]) => c === k)?.[1] || ''
  const archivos = campos
    .filter(([k, v]) => typeof v !== 'string' && k !== 'audio')
    .map(([, v]) => ({ nombre: v.nombre, tipo: v.tipo }))
  return {
    id,
    hora,
    fallo,
    seguridad: tipoDeAviso(de('seguridad')),
    chat: `${de('cuadrilla')}-${de('turno')}`,
    texto: de('texto') || de('audio_texto'),
    archivos,
  }
}

export function crearCola({ mandar, haySenal, sala = 'obra-demo', nombre = 'cola', alCambiar = () => {} }) {
  const prefijo = `${nombre}:${sala}:`
  let items = [],
    corriendo = null,
    n = 0
  const estado = { pendientes: [], enviando: null, sinSenal: false }
  const cambio = (x = {}) => {
    Object.assign(estado, x, { pendientes: items.map(resumen) })
    alCambiar({ ...estado })
  }
  // La cola es una sola aunque haya varias pestañas: lo que otra ya mandó o agregó se ve en el almacenamiento
  async function sincronizar() {
    const ids = (await claves(prefijo)).map((k) => k.slice(prefijo.length))
    items = items.filter((x) => !x.guardado || ids.includes(x.id))
    for (const id of ids) {
      if (items.some((x) => x.id === id)) continue
      const item = await leer(prefijo + id)
      if (!item) continue
      // El audio vive en una dirección temporal de la página que lo grabó; queda su transcripción
      const campos = item.campos.map(([k, v]) => [k, k === 'audio_url' ? '' : v])
      items.push({ ...item, campos, guardado: true })
    }
    items.sort((a, b) => a.id.localeCompare(b.id))
    cambio()
  }
  const lista = sincronizar().catch(() => {})
  // Un aviso de seguridad se salta la fila
  const urgente = (x) => x.campos.some(([k]) => k === 'seguridad')
  const siguiente = () => items.find((x) => !x.fallo && urgente(x)) || items.find((x) => !x.fallo)
  const persistir = ({ id, hora, campos, fallo }) => guardar(prefijo + id, { id, hora, campos, fallo })

  async function agregar(fd, hora, propio) {
    await lista
    // El orden de las claves es el orden de envío
    const id =
      propio ||
      `${String(Date.now()).padStart(15, '0')}-${String(n++).padStart(4, '0')}-${Math.random().toString(36).slice(2, 10)}`
    const item = { id, hora, campos: await empaquetar(fd), guardado: false }
    items.push(item)
    cambio()
    // Sin espacio en el teléfono igual se intenta mandar; si no hay señal, dura mientras la app siga abierta
    try {
      await persistir(item)
      item.guardado = true
    } catch {
      /* queda en memoria */
    }
    return { id, guardado: item.guardado }
  }
  async function quitar(id) {
    if (estado.enviando === id) return
    items = items.filter((x) => x.id !== id)
    cambio()
    await borrar(prefijo + id).catch(() => {})
  }
  async function reintentar(id) {
    const item = items.find((x) => x.id === id)
    if (!item) return undefined
    item.fallo = undefined
    cambio()
    await persistir(item).catch(() => {})
    return vaciar()
  }
  async function vuelta() {
    await sincronizar().catch(() => {})
    for (let item; (item = siguiente());) {
      if (!(await haySenal())) return cambio({ sinSenal: true })
      if (!items.includes(item)) continue // lo descartaron mientras se probaba la señal
      cambio({ sinSenal: false, enviando: item.id })
      const fd = desempaquetar(item.campos)
      fd.append('cola', item.id)
      fd.append('hora', item.hora)
      let falla = null
      try {
        await mandar(fd)
      } catch (e) {
        falla = e
      }
      estado.enviando = null
      if (falla?.sinRed) return cambio({ sinSenal: true })
      if (!falla) await quitar(item.id)
      else {
        // No se reintenta solo (gastaría IA en algo que puede fallar siempre), pero tampoco se pierde
        item.fallo = falla.message
        cambio()
        await persistir(item).catch(() => {})
      }
    }
    return cambio()
  }
  // Una sola vuelta a la vez, también entre pestañas: dos envíos juntos repetirían el reporte
  const conTurno = (f) => globalThis.navigator?.locks?.request(`rito-${nombre}-${sala}`, f) ?? f()
  const vaciar = () => (corriendo ||= Promise.resolve(conTurno(vuelta)).finally(() => (corriendo = null)))
  const revisar = async () => {
    if (siguiente()) return vaciar()
    return cambio({ sinSenal: !(await haySenal()) })
  }
  return { agregar, quitar, reintentar, vaciar, revisar, lista, estado: () => ({ ...estado }) }
}
