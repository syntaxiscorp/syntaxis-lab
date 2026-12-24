// Bitácora de terreno: todo lo que mandan los capataces (textos, notas de voz, fotos, videos y documentos) queda
// guardado para oficina técnica. Un Durable Object por sala, con SQLite. Ver docs/adr/0010-bitacora-de-terreno.md
//
// POST /api/bitacora         formulario, uno de tres: el reporte { sala, id, capataz, t, texto, voz, segundos, total },
//                            cada archivo suyo { sala, id, n, archivo } o lo que pasó después { sala, id, resultado }.
//                            Van por separado para que con mala señal no se repita todo. Repetir un envío no lo duplica
// GET  /api/bitacora?sala    reportes, del más nuevo al más antiguo; &antes=<cursor> trae los anteriores
// GET  /api/bitacora/archivo?sala&id&n   una foto, video o audio (acepta Range, que Safari exige para los videos)
// POST /api/bitacora/entrar  { clave } deja una cookie. Solo si existe el secret BITACORA_CLAVE
import { DurableObject } from 'cloudflare:workers'
import { cors, json, preflight } from '../api/_comun.js'

const MB = 1024 * 1024
const TROZO = MB // SQLite acepta hasta 2 MB por fila
const MAX_ARCHIVO = 25 * MB
const MAX_ARCHIVOS = 40
const MAX_SALA = 1024 * MB
const DIAS_90 = 90 * 24 * 3600 * 1000
const PAGINA = 50
const COOKIE = 'rito-bitacora'
// Lo que el navegador puede abrir en la página. Lo demás se descarga, para que un archivo no corra como página web
const VISIBLES = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime)|audio\/(mp4|x-m4a|aac|mpeg|webm|ogg|wav))$/

export class SalaBitacora extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS reportes (id TEXT PRIMARY KEY, t INTEGER, llego INTEGER, capataz TEXT, texto TEXT, voz TEXT, segundos INTEGER, total INTEGER);
      CREATE TABLE IF NOT EXISTS resultados (id TEXT PRIMARY KEY, cuando INTEGER, datos TEXT, llego INTEGER);
      CREATE INDEX IF NOT EXISTS por_hora ON reportes (t, id);
      CREATE TABLE IF NOT EXISTS archivos (id TEXT, n INTEGER, nombre TEXT, tipo TEXT, peso INTEGER, PRIMARY KEY (id, n));
      CREATE TABLE IF NOT EXISTS trozos (id TEXT, n INTEGER, parte INTEGER, datos BLOB, PRIMARY KEY (id, n, parte));
    `)
  }

  async guardar({ id, t, capataz, texto, voz, segundos, total }) {
    this.sql.exec(
      'INSERT OR IGNORE INTO reportes (id, t, llego, capataz, texto, voz, segundos, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ...[id, t, Date.now(), capataz, texto, voz, segundos, total],
    )
    await this.programarLimpieza()
    // Los archivos que ya están, para que un reintento no los suba de nuevo
    return this.sql
      .exec('SELECT n FROM archivos WHERE id = ?', id)
      .toArray()
      .map((a) => a.n)
  }

  // Devuelve el código HTTP. Todo o nada: un archivo a medio guardar se daría por bueno en el reintento
  guardarArchivo(id, n, { nombre, tipo, datos }) {
    const [reporte] = this.sql.exec('SELECT total FROM reportes WHERE id = ?', id).toArray()
    if (!reporte || n >= Math.min(reporte.total, MAX_ARCHIVOS)) return 404
    if (this.archivo(id, n)) return 200
    if (this.sql.databaseSize + datos.byteLength > MAX_SALA) return 507
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        'INSERT INTO archivos (id, n, nombre, tipo, peso) VALUES (?, ?, ?, ?, ?)',
        ...[id, n, nombre, tipo, datos.byteLength],
      )
      for (let i = 0; i * TROZO < datos.byteLength; i++)
        this.sql.exec(
          'INSERT INTO trozos (id, n, parte, datos) VALUES (?, ?, ?, ?)',
          ...[id, n, i, datos.slice(i * TROZO, (i + 1) * TROZO)],
        )
    })
    return 200
  }

  // Tarea, avance y validación. Lo mandan varios equipos y puede llegar desordenado, incluso antes que su reporte:
  // se guarda aparte y manda lo más nuevo. Lo atrasado solo completa lo que falte
  async resultado(id, cuando, r) {
    const [fila] = this.sql.exec('SELECT cuando, datos FROM resultados WHERE id = ?', id).toArray()
    const antes = JSON.parse(fila?.datos || '{}')
    const datos = JSON.stringify(cuando >= (fila?.cuando ?? 0) ? { ...antes, ...r } : { ...r, ...antes })
    this.sql.exec(
      'INSERT OR REPLACE INTO resultados (id, cuando, datos, llego) VALUES (?, ?, ?, ?)',
      ...[id, Math.max(cuando, fila?.cuando ?? 0), datos, Date.now()],
    )
    await this.programarLimpieza()
  }

  async programarLimpieza() {
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 24 * 3600 * 1000)
  }

  listar(antes) {
    const [t, id] = antes || [Number.MAX_SAFE_INTEGER, '']
    const filas = this.sql
      .exec(
        'SELECT r.*, x.datos AS resultado FROM reportes r LEFT JOIN resultados x ON x.id = r.id WHERE t < ? OR (t = ? AND r.id < ?) ORDER BY t DESC, r.id DESC LIMIT ?',
        t,
        t,
        id,
        PAGINA + 1,
      )
      .toArray()
    const reportes = filas.slice(0, PAGINA).map((r) => ({
      id: r.id,
      t: r.t,
      capataz: r.capataz,
      texto: r.texto,
      voz: r.voz,
      segundos: r.segundos,
      total: r.total,
      resultado: JSON.parse(r.resultado || 'null'),
      archivos: this.sql.exec('SELECT n, nombre, tipo, peso FROM archivos WHERE id = ? ORDER BY n', r.id).toArray(),
    }))
    const u = reportes.at(-1)
    return { reportes, sigue: filas.length > PAGINA ? `${u.t}_${u.id}` : null }
  }

  archivo(id, n) {
    return this.sql.exec('SELECT nombre, tipo, peso FROM archivos WHERE id = ? AND n = ?', id, n).toArray()[0] || null
  }

  // Un trozo a la vez: así un video no pasa entero por la memoria
  trozo(id, n, parte) {
    return this.sql.exec('SELECT datos FROM trozos WHERE id = ? AND n = ? AND parte = ?', id, n, parte).toArray()[0]
      ?.datos
  }

  async alarm() {
    const limite = Date.now() - DIAS_90
    this.ctx.storage.transactionSync(() => {
      for (const tabla of ['trozos', 'archivos'])
        this.sql.exec(`DELETE FROM ${tabla} WHERE id IN (SELECT id FROM reportes WHERE llego < ?)`, limite)
      for (const tabla of ['reportes', 'resultados']) this.sql.exec(`DELETE FROM ${tabla} WHERE llego < ?`, limite)
    })
    if (this.sql.exec('SELECT 1 FROM reportes UNION SELECT 1 FROM resultados LIMIT 1').toArray().length)
      await this.ctx.storage.setAlarm(Date.now() + 24 * 3600 * 1000)
  }
}

const huella = async (x) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)))
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('')
async function iguales(a, b) {
  return crypto.subtle.timingSafeEqual(await huella(a), await huella(b))
}
const llave = async (env) => hex(await huella(`rito-bitacora:${env.BITACORA_CLAVE}`))

async function puedeVer(request, env) {
  if (!env.BITACORA_CLAVE) return true
  const c = (request.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`))
  return !!c && iguales(c.slice(COOKIE.length + 1), await llave(env))
}

// Salas que existen. Sin esta lista, cualquiera podría inventar salas y llenar cada una
const abierta = (sala, env) => (env.BITACORA_SALAS || 'obra-demo').split(',').includes(sala)

const ID = /^[\w-]{1,80}$/
const CAPATAZ = /^[\w]{1,12}-[\w]{1,4}$/
const corto = (x, max) => (typeof x === 'string' ? x.slice(0, max) : '')

async function recibir(request, env, h) {
  if (Number(request.headers.get('content-length')) > MAX_ARCHIVO + MB)
    return json({ detail: 'Pesa demasiado.' }, 413, h)
  const fd = await request.formData().catch(() => null)
  const sala = fd?.get('sala')
  const id = fd?.get('id')
  if (!abierta(sala, env)) return json({ detail: 'La sala no existe.' }, 404, h)
  if (!ID.test(id || '')) return json({ detail: 'Datos no válidos.' }, 400, h)
  const obra = env.BITACORA.get(env.BITACORA.idFromName(sala))
  if (fd.has('resultado')) {
    let r = null
    try {
      r = JSON.parse(corto(fd.get('resultado'), 8000))
    } catch {
      /* se rechaza abajo */
    }
    if (!r || typeof r !== 'object') return json({ detail: 'Datos no válidos.' }, 400, h)
    const limpio = {}
    for (const k of ['tarea', 'estado', 'respuesta']) if (typeof r[k] === 'string') limpio[k] = r[k].slice(0, 4000)
    if (Number.isFinite(r.avance)) limpio.avance = r.avance
    const cuando = Number(fd.get('cuando')) || Date.now()
    await obra.resultado(id, Math.min(cuando, Date.now()), limpio)
    return json({ ok: true }, 200, h)
  }
  if (fd.has('archivo')) {
    const a = fd.get('archivo')
    const n = Number(fd.get('n'))
    if (typeof a === 'string' || !a.size || !Number.isInteger(n) || n < 0)
      return json({ detail: 'Datos no válidos.' }, 400, h)
    if (a.size > MAX_ARCHIVO) return json({ detail: 'El archivo pesa demasiado.' }, 413, h)
    const estado = await obra.guardarArchivo(id, n, {
      nombre: corto(a.name, 120) || 'archivo',
      tipo: corto(a.type, 80).split(';')[0].toLowerCase(),
      datos: await a.arrayBuffer(),
    })
    return json({ ok: estado === 200 }, estado, h)
  }
  const capataz = fd.get('capataz') || ''
  const total = Number(fd.get('total')) || 0
  if (!CAPATAZ.test(capataz) || !Number.isInteger(total) || total < 0)
    return json({ detail: 'Datos no válidos.' }, 400, h)
  // La hora la pone el teléfono, porque sin internet el reporte llega después. No puede ser del futuro
  const ahora = Date.now()
  const t = Number(fd.get('t'))
  const tiene = await obra.guardar({
    id,
    capataz,
    total,
    t: Number.isFinite(t) && t > ahora - DIAS_90 ? Math.min(t, ahora) : ahora,
    texto: corto(fd.get('texto'), 8000),
    voz: corto(fd.get('voz'), 8000),
    segundos: Math.min(Math.max(Math.round(Number(fd.get('segundos')) || 0), 0), 3600),
  })
  return json({ ok: true, tiene }, 200, h)
}

async function entregar(request, env, ctx, q) {
  const id = q.get('id') || ''
  const n = Number(q.get('n'))
  if (!ID.test(id) || !Number.isInteger(n)) return new Response('Datos no válidos', { status: 400 })
  const obra = env.BITACORA.get(env.BITACORA.idFromName(q.get('sala')))
  const a = await obra.archivo(id, n)
  if (!a) return new Response('No existe', { status: 404 })
  let [de, hasta] = [0, a.peso - 1]
  const rango = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '')
  if (rango && (rango[1] || rango[2])) {
    if (rango[1]) [de, hasta] = [Number(rango[1]), rango[2] ? Math.min(Number(rango[2]), hasta) : hasta]
    else de = Math.max(0, a.peso - Number(rango[2]))
    if (de > hasta) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${a.peso}` } })
  }
  // Con largo conocido: sin Content-Length, Safari no deja avanzar el video
  const { readable, writable } = new FixedLengthStream(hasta - de + 1)
  const mandar = async () => {
    const w = writable.getWriter()
    try {
      for (let pos = de; pos <= hasta;) {
        const parte = Math.floor(pos / TROZO)
        const x = await obra.trozo(id, n, parte)
        if (!x) throw new Error('Falta una parte del archivo')
        const base = parte * TROZO
        const u = new Uint8Array(x).subarray(pos - base, hasta + 1 - base)
        pos += u.byteLength
        await w.write(u)
      }
      await w.close()
    } catch (e) {
      await w.abort(e).catch(() => {}) // quien miraba cerró, o falta un trozo
    }
  }
  ctx.waitUntil(mandar())
  const visible = VISIBLES.test(a.tipo)
  return new Response(readable, {
    status: rango ? 206 : 200,
    headers: {
      'Content-Type': visible ? a.tipo : 'application/octet-stream',
      'Content-Disposition': `${visible ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
      'Accept-Ranges': 'bytes',
      ...(rango && { 'Content-Range': `bytes ${de}-${hasta}/${a.peso}` }),
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Robots-Tag': 'noindex',
    },
  })
}

export async function bitacora(request, env, ctx) {
  if (request.method === 'OPTIONS') return preflight(request)
  const h = cors(request)
  const { pathname, searchParams: q, protocol } = new URL(request.url)
  const ip = request.headers.get('cf-connecting-ip') || 'local'
  if (request.method === 'POST' && env.LIMITE_BITACORA) {
    const { success } = await env.LIMITE_BITACORA.limit({ key: `${pathname}:${ip}` })
    if (!success) return json({ detail: 'Demasiados envíos seguidos.' }, 429, h)
  }
  if (pathname === '/api/bitacora/entrar' && request.method === 'POST') {
    const { clave } = (await request.json().catch(() => null)) || {}
    if (!env.BITACORA_CLAVE || typeof clave !== 'string' || !(await iguales(clave, env.BITACORA_CLAVE)))
      return json({ detail: 'La clave no es correcta.' }, 401)
    const seguro = protocol === 'https:' ? '; Secure' : ''
    return json({ ok: true }, 200, {
      'Set-Cookie': `${COOKIE}=${await llave(env)}; Path=/api/bitacora; HttpOnly; SameSite=Strict; Max-Age=2592000${seguro}`,
    })
  }
  if (pathname === '/api/bitacora' && request.method === 'POST') return recibir(request, env, h)
  if (request.method !== 'GET') return json({ detail: 'Método no permitido' }, 405, h)
  const sala = q.get('sala') || ''
  if (!abierta(sala, env)) return json({ detail: 'La sala no existe.' }, 404)
  if (!(await puedeVer(request, env))) return json({ detail: 'Escribe la clave para ver la bitácora.' }, 401)
  if (pathname === '/api/bitacora/archivo') return entregar(request, env, ctx, q)
  if (pathname !== '/api/bitacora') return json({ detail: 'No existe' }, 404)
  const m = /^(\d{1,16})_([\w-]{1,80})$/.exec(q.get('antes') || '')
  const lista = await env.BITACORA.get(env.BITACORA.idFromName(sala)).listar(m && [Number(m[1]), m[2]])
  return json(lista, 200, { 'Cache-Control': 'no-store' })
}
