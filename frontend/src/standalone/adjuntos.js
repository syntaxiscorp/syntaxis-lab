// Prepara los archivos que se adjuntan en los chats para mandarlos a Claude.
// Claude lee fotos y PDF; no escucha audio ni ve video. Por eso: el video se manda como cuadros (fotos),
// el audio llega ya transcrito desde el teléfono y las planillas se convierten a texto aquí mismo.
import readXlsxFile from 'read-excel-file/browser'

export const ACEPTA = 'image/*,video/*,application/pdf,.pdf,.xlsx,.csv,.txt'
export const LIMITES = { fotos: 4, cuadros: 4, pdf: 2, pdfMb: 3, filas: 150, columnas: 25, caracteres: 30000 }

export function tipoDe(f) {
  const n = (f.name || '').toLowerCase(),
    t = f.type || ''
  if (t.startsWith('audio/')) return 'audio'
  if (t.startsWith('image/')) return 'foto'
  if (t.startsWith('video/')) return 'video'
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (n.endsWith('.xlsx')) return 'planilla'
  if (n.endsWith('.xls')) return 'xls'
  if (t === 'text/csv' || n.endsWith('.csv') || t === 'text/plain' || n.endsWith('.txt')) return 'texto'
  return 'otro'
}

async function aB64(b) {
  const bytes = new Uint8Array(await b.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function lienzoAJpeg(src, ancho, alto, lado, calidad) {
  const k = Math.min(1, lado / Math.max(ancho, alto))
  const c = document.createElement('canvas')
  c.width = Math.round(ancho * k)
  c.height = Math.round(alto * k)
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
  // Miniatura para el chat y para sincronizar en vivo; a Claude va el JPEG grande
  const m = Math.min(1, 560 / Math.max(c.width, c.height))
  const mini = document.createElement('canvas')
  mini.width = Math.round(c.width * m)
  mini.height = Math.round(c.height * m)
  mini.getContext('2d').drawImage(c, 0, 0, mini.width, mini.height)
  return new Promise((r) =>
    c.toBlob((blob) => r({ blob, url: mini.toDataURL('image/jpeg', 0.6) }), 'image/jpeg', calidad),
  )
}

// Fotos a 1568 px de lado mayor (lo que Claude aprovecha) en JPEG
export async function achicarFoto(file) {
  const bmp = await createImageBitmap(file)
  return lienzoAJpeg(bmp, bmp.width, bmp.height, 1568, 0.85)
}

const esperar = (el, ev, ms = 8000) =>
  new Promise((r, x) => {
    const t = setTimeout(() => x(new Error('tiempo')), ms)
    el.addEventListener(ev, () => (clearTimeout(t), r()), { once: true })
    el.addEventListener('error', () => (clearTimeout(t), x(new Error('video'))), { once: true })
  })

// Saca cuadros repartidos a lo largo del video, más chicos que una foto para no pasar el límite de envío
export async function cuadrosDeVideo(file, n = LIMITES.cuadros) {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  v.src = url
  try {
    // iOS no baja el video hasta que se reproduce, menos aún con la pantalla de los lentes encima
    const cargado = esperar(v, 'loadeddata', 15000)
    v.load()
    v.play().then(() => v.pause(), () => {})
    await cargado
    v.pause()
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 1
    const cuadros = []
    for (let i = 0; i < n; i++) {
      const t = dur * ((i + 0.5) / n)
      v.currentTime = Math.min(t, Math.max(0, dur - 0.05))
      await esperar(v, 'seeked')
      const c = await lienzoAJpeg(v, v.videoWidth, v.videoHeight, 1024, 0.75)
      cuadros.push({ ...c, segundo: Math.round(t) })
    }
    return { cuadros, segundos: Math.round(dur) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

const celda = (v) =>
  v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).replace(/\s+/g, ' ').trim()

// Regla del capataz (RF-ROL-07, RF-MOV-11): de lo que él adjunta no pasan columnas de plata ni cifras en pesos
const COLUMNA_PLATA = /precio|monto|valor|costo|total|importe|tarifa|neto|iva|pesos|\$|\bclp\b|\buf\b|\busd\b/i
const CIFRA_PLATA = /(\$|\bclp\b|\busd\b|\buf\b)\s*-?\d[\d.,]*|-?\d[\d.,]*\s*(\$|clp|usd|uf|pesos|mm|millones)\b/gi
export const ocultarMontos = (t) => t.replace(CIFRA_PLATA, '[monto oculto]')

export function tablaATexto(
  filas,
  { filas: maxF = LIMITES.filas, columnas: maxC = LIMITES.columnas, sinMontos = false } = {},
) {
  let limpias = filas.filter((f) => f.some((v) => celda(v)))
  if (sinMontos && limpias.length) {
    const fuera = new Set(limpias[0].map((v, i) => (COLUMNA_PLATA.test(celda(v)) ? i : -1)).filter((i) => i >= 0))
    limpias = limpias.map((f) => f.filter((_, i) => !fuera.has(i)))
  }
  const txt = limpias
    .slice(0, maxF)
    .map((f) => f.slice(0, maxC).map(celda).join(' | '))
    .join('\n')
  const resto = limpias.length - maxF
  return resto > 0 ? `${txt}\n(… ${resto} filas más no incluidas)` : txt
}

// CSV simple: detecta ; o , como separador y respeta comillas
export function leerCsv(texto) {
  const lineas = texto.replace(/\r/g, '').split('\n')
  const sep = (lineas[0].match(/;/g) || []).length > (lineas[0].match(/,/g) || []).length ? ';' : ','
  return lineas.map((l) => {
    const out = []
    let cur = '',
      q = false
    for (let i = 0; i < l.length; i++) {
      const ch = l[i]
      if (ch === '"') {
        if (q && l[i + 1] === '"') ((cur += '"'), i++)
        else q = !q
      } else if (ch === sep && !q) (out.push(cur), (cur = ''))
      else cur += ch
    }
    out.push(cur)
    return out
  })
}

async function planillaATexto(file, sinMontos) {
  const hojas = await readXlsxFile(file)
  return hojas
    .slice(0, 4)
    .map((h) => `Hoja "${h.sheet}":\n${tablaATexto(h.data, { sinMontos })}`)
    .join('\n\n')
}

const leerTexto = (f) => (f.text ? f.text() : new Response(f).text())

// Devuelve lo que se manda a Claude (imagenes, documentos, texto extra) y lo que se muestra en el chat
export async function prepararAdjuntos(files, { audios = [], sinMontos = false } = {}) {
  const r = { imagenes: [], documentos: [], textos: [], chips: [], avisos: [], audios: [] }
  let fotos = 0,
    pdfs = 0
  for (const f of files) {
    const tipo = tipoDe(f),
      nombre = f.name || 'archivo'
    try {
      if (tipo === 'foto') {
        if (fotos >= LIMITES.fotos) {
          r.avisos.push(`Solo se mandan ${LIMITES.fotos} fotos por mensaje: dejé fuera ${nombre}.`)
          continue
        }
        const c = await achicarFoto(f)
        r.imagenes.push({ ...c, nombre, origen: 'foto' })
        fotos++
      } else if (tipo === 'video') {
        const { cuadros, segundos } = await cuadrosDeVideo(f)
        cuadros.forEach((c) => r.imagenes.push({ ...c, nombre: `${nombre} (segundo ${c.segundo})`, origen: 'video' }))
        r.chips.push({ tipo, nombre, detalle: `video de ${segundos} s, ${cuadros.length} cuadros` })
      } else if (tipo === 'pdf') {
        if (pdfs >= LIMITES.pdf) {
          r.avisos.push(`Solo se mandan ${LIMITES.pdf} PDF por mensaje: dejé fuera ${nombre}.`)
          continue
        }
        if (f.size > LIMITES.pdfMb * 1024 * 1024) {
          r.avisos.push(`${nombre} pesa más de ${LIMITES.pdfMb} MB: no lo pude mandar.`)
          continue
        }
        r.documentos.push({ nombre, data: await aB64(f) })
        r.chips.push({ tipo, nombre, detalle: `PDF de ${Math.max(1, Math.round(f.size / 1024))} KB` })
        pdfs++
      } else if (tipo === 'planilla' || tipo === 'texto') {
        const t =
          tipo === 'planilla'
            ? await planillaATexto(f, sinMontos)
            : nombre.toLowerCase().endsWith('.csv') || f.type === 'text/csv'
              ? tablaATexto(leerCsv(await leerTexto(f)), { sinMontos })
              : await leerTexto(f)
        r.textos.push({ nombre, texto: (sinMontos ? ocultarMontos(t) : t).slice(0, LIMITES.caracteres) })
        r.chips.push({ tipo, nombre, detalle: tipo === 'planilla' ? 'planilla Excel' : 'texto' })
      } else if (tipo === 'xls') {
        r.avisos.push(`${nombre} es Excel antiguo (.xls): guárdalo como .xlsx o .csv y vuelve a mandarlo.`)
      } else if (tipo === 'audio') {
        r.avisos.push(`Para audios usa el micrófono del chat: así Rito recibe la transcripción. ${nombre} no se mandó.`)
      } else r.avisos.push(`No sé leer ${nombre}. Manda fotos, videos, PDF, Excel (.xlsx) o CSV.`)
    } catch {
      r.avisos.push(
        tipo === 'video'
          ? `No pude abrir el video ${nombre} en este teléfono. Prueba con una foto o un video .mp4.`
          : `No pude leer ${nombre}.`,
      )
    }
  }
  for (const a of audios) {
    r.audios.push(a)
    if (!a.texto)
      r.avisos.push(
        'No pude transcribir la nota de voz en este teléfono. Escribe el mensaje o usa el micrófono del teclado.',
      )
  }
  return r
}

// Texto que acompaña al mensaje para que el modelo sepa qué recibió
export function describirAdjuntos(p) {
  const partes = []
  const fotos = p.imagenes.filter((i) => i.origen === 'foto').length
  const cuadros = p.imagenes.filter((i) => i.origen === 'video')
  if (fotos) partes.push(`${fotos} foto${fotos > 1 ? 's' : ''}`)
  if (cuadros.length) partes.push(`cuadros de video: ${cuadros.map((c) => c.nombre).join(', ')}`)
  if (p.documentos.length) partes.push(`PDF: ${p.documentos.map((d) => d.nombre).join(', ')}`)
  let txt = partes.length ? `Adjuntos: ${partes.join('; ')}.` : ''
  for (const a of p.audios)
    txt += `\nNota de voz (${a.segundos} s), transcrita en el teléfono: ${a.texto ? `"${a.texto}"` : '(no se pudo transcribir)'}`
  for (const t of p.textos) txt += `\n\nContenido del archivo ${t.nombre}:\n${t.texto}`
  return txt.trim()
}
