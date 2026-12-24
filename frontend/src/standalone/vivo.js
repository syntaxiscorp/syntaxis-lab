// Avances en vivo entre dispositivos. La lógica de la demo corre en cada navegador; para que lo que reporta el
// capataz en la APK aparezca al tiro en la web (y al revés), cada cambio del estado se manda como parche:
// solo lo nuevo o cambiado, por id. Viaja por Firebase Realtime Database (mensajes de vida corta) entre
// dispositivos y por BroadcastChannel entre pestañas del mismo navegador.

const conId = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => x && typeof x === 'object' && 'id' in x)
const deArrays = (o) =>
  o &&
  typeof o === 'object' &&
  !Array.isArray(o) &&
  Object.keys(o).length > 0 &&
  Object.values(o).every((x) => Array.isArray(x) && (!x.length || conId(x)))

export const instantanea = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, JSON.stringify(v)]))

// up: lo nuevo o cambiado; orden: los ids como quedaron; fuera: los que este dispositivo sacó
function difArray(viejo, nuevo) {
  const antes = new Map((Array.isArray(viejo) ? viejo : []).map((x) => [String(x?.id), JSON.stringify(x)]))
  const quedan = new Set(nuevo.map((x) => String(x.id)))
  return {
    up: nuevo.filter((x) => antes.get(String(x.id)) !== JSON.stringify(x)),
    orden: nuevo.map((x) => x.id),
    fuera: [...antes.keys()].filter((id) => !quedan.has(id)),
  }
}

// Diferencias entre una instantánea anterior y el estado actual
export function parche(antes, s) {
  const ops = []
  for (const [k, v] of Object.entries(s)) {
    if (antes[k] === JSON.stringify(v)) continue
    const viejo = antes[k] === undefined ? undefined : JSON.parse(antes[k])
    if (conId(v)) ops.push({ k, ...difArray(viejo, v) })
    else if (deArrays(v)) {
      for (const [sub, arr] of Object.entries(v)) {
        if (JSON.stringify(viejo?.[sub]) !== JSON.stringify(arr)) ops.push({ k, sub, ...difArray(viejo?.[sub], arr) })
      }
    } else ops.push({ k, v })
  }
  return ops
}

export function aplicarParche(s, ops) {
  for (const op of ops) {
    if ('v' in op) {
      s[op.k] = op.v
      continue
    }
    if (op.sub !== undefined && (!s[op.k] || typeof s[op.k] !== 'object' || Array.isArray(s[op.k]))) s[op.k] = {}
    const base = (op.sub !== undefined ? s[op.k][op.sub] : s[op.k]) || []
    const m = new Map((Array.isArray(base) ? base : []).map((x) => [String(x.id), x]))
    for (const x of op.up) m.set(String(x.id), x)
    // Lo que se agregó acá mientras el otro dispositivo cambiaba la misma lista no se pierde: va al final
    const enOrden = new Set(op.orden.map(String)),
      fuera = new Set((op.fuera || []).map(String))
    const propios = (Array.isArray(base) ? base : []).filter(
      (x) => !enOrden.has(String(x.id)) && !fuera.has(String(x.id)),
    )
    const arr = [...op.orden.map((id) => m.get(String(id))).filter(Boolean), ...propios]
    if (op.sub !== undefined) s[op.k][op.sub] = arr
    else s[op.k] = arr
  }
  return s
}

// Las fotos y los PDF (data URL) se mandan una sola vez aunque aparezcan en el chat y en la evidencia
const MARCA = '\u0000img'
export function empacar(obj) {
  const imgs = [],
    idx = new Map()
  const txt = JSON.stringify(obj, (_, v) => {
    if (typeof v !== 'string' || !/^data:(image|application\/pdf)/.test(v)) return v
    if (!idx.has(v)) idx.set(v, imgs.push(v) - 1)
    return MARCA + idx.get(v)
  })
  return { txt, imgs }
}
export const desempacar = ({ txt, imgs = [] }) =>
  JSON.parse(txt, (_, v) => (typeof v === 'string' && v.startsWith(MARCA) ? imgs[+v.slice(MARCA.length)] || '' : v))
export const pesoDe = (p) => p.txt.length + p.imgs.reduce((a, x) => a + x.length, 0)

// Lo que no cabe en un mensaje viaja después, en otros: mientras tanto queda una marca en su lugar, que se cambia por
// el archivo cuando llega. Antes, si el estado pesaba mucho, el otro equipo se quedaba sin ninguna foto.
export function partir(p, max, id = Math.random().toString(36).slice(2, 10)) {
  if (pesoDe(p) <= max) return { p, extras: [] }
  const extras = []
  let queda = max - p.txt.length,
    peso = 0
  const imgs = p.imgs.map((x, i) => {
    if (x.length <= queda) {
      queda -= x.length
      return x
    }
    if (x.length > max) return ''
    if (!extras.length || peso + x.length > max) {
      extras.push({})
      peso = 0
    }
    peso += x.length
    const marca = `falta:${id}-${i}`
    extras.at(-1)[marca] = x
    return marca
  })
  return { p: { ...p, imgs }, extras }
}
// Pone en su lugar los archivos que llegaron después
export function completar(x, archivos) {
  for (const k of Object.keys(x)) {
    const v = x[k]
    if (typeof v === 'string') {
      if (v.startsWith('falta:') && archivos[v]) x[k] = archivos[v]
    } else if (v && typeof v === 'object') completar(v, archivos)
  }
  return x
}

const VIDA_MS = 30000 // cuánto queda cada mensaje en Firebase antes de que su autor lo borre
// Las rutas de Realtime Database no aceptan . # $ [ ] /
export const nombreSala = (sala) => String(sala || 'obra-demo').replace(/[.#$[\]/]/g, '-').slice(0, 64)

// Canales: BroadcastChannel siempre; Firebase Realtime Database si /api/settings entrega su URL
export function crearCanales({ alRecibir, alCambiarEstado, sala = 'obra-demo' }) {
  const yo = Math.random().toString(36).slice(2, 8)
  const estado = { conectado: false, via: [], yo }
  const salidas = []
  const recibir = (m) => m && m.de !== yo && alRecibir(m)
  if (typeof BroadcastChannel !== 'undefined') {
    const bc = new BroadcastChannel(`rito-vivo-${sala}`)
    bc.onmessage = (e) => recibir(e.data)
    salidas.push((m) => bc.postMessage(m))
    estado.via.push('pestañas')
  }
  const enviar = (m) => {
    const msg = { ...m, de: yo }
    for (const s of salidas) {
      try {
        s(msg)
      } catch {
        /* canal caído: el próximo cambio vuelve a intentar */
      }
    }
  }
  // Firebase Realtime Database como canal: cada mensaje se escribe en salas/<sala>/msgs y los demás lo leen al tiro.
  // No es un registro: el que lo manda lo borra a los pocos segundos (o al desconectarse), así la sala no crece.
  async function firebase({ databaseURL, sala }) {
    const { initializeApp } = await import('firebase/app')
    const db = await import('firebase/database')
    const app = initializeApp({ databaseURL }, `rito-${yo}`)
    const base = db.getDatabase(app)
    const msgs = db.ref(base, `salas/${nombreSala(sala)}/msgs`)
    // Solo lo que llega desde ahora, medido con la hora del servidor de Firebase y no la del teléfono
    const desfase = await new Promise((ok) =>
      db.onValue(db.ref(base, '.info/serverTimeOffset'), (s) => ok(Number(s.val()) || 0), { onlyOnce: true }),
    )
    db.onChildAdded(db.query(msgs, db.orderByChild('t'), db.startAt(Date.now() + desfase - 2000)), (s) => {
      try {
        recibir(JSON.parse(s.val()?.m))
      } catch {
        /* mensaje ajeno o roto: se ignora */
      }
    })
    db.onValue(db.ref(base, '.info/connected'), (s) => {
      const antes = estado.conectado
      estado.conectado = s.val() === true
      if (estado.conectado && !estado.via.includes('Firebase')) estado.via.push('Firebase')
      if (estado.conectado !== antes) {
        alCambiarEstado?.(estado)
        if (estado.conectado) enviar({ tipo: 'hola' })
      }
    })
    // Va como texto: Realtime Database borra los arreglos vacíos y los parches los necesitan
    salidas.push((m) => {
      const nuevo = db.push(msgs)
      db.onDisconnect(nuevo).remove()
      db.set(nuevo, { de: yo, t: db.serverTimestamp(), m: JSON.stringify(m) })
        .then(() => setTimeout(() => db.remove(nuevo).catch(() => {}), VIDA_MS))
        .catch(() => {})
    })
  }
  return { enviar, firebase, estado }
}

// Texto de la respuesta de Rito mientras se escribe. Rito contesta un JSON (tarea, avance, respuesta…); de lo que va
// llegando se saca el campo "respuesta", aunque esté a medias, para mostrarlo letra a letra.
export function respuestaParcial(json) {
  const m = /"respuesta"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(json || '')
  if (!m) return ''
  const crudo = m[1].replace(/\\u[0-9a-fA-F]{0,3}$|\\$/, '') // un escape cortado al final se deja para el próximo trozo
  try {
    return JSON.parse(`"${crudo}"`)
  } catch {
    return crudo.replace(/\\n/g, '\n').replace(/\\"/g, '"')
  }
}
