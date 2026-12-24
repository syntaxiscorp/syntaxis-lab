// Filtros y agrupación de la bitácora de terreno
// Lo que el navegador no sabe abrir (HEIC, 3GP) se ofrece para descargar. La misma lista está en cloudflare/bitacora.js
export function tipoDeArchivo({ tipo = '', nombre = '' }) {
  if (/^image\/(jpeg|png|webp|gif)$/.test(tipo)) return 'foto'
  if (/^video\/(mp4|webm|quicktime)$/.test(tipo)) return 'video'
  if (tipo.startsWith('audio/') || /^nota-de-voz\./.test(nombre)) return 'audio'
  return 'documento'
}

const plano = (x) =>
  String(x || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

export function filtrar(reportes, { capataz = '', tipo = '', buscar = '' }, nombreDe = (x) => x) {
  const palabras = plano(buscar).split(/\s+/).filter(Boolean)
  return reportes.filter((r) => {
    if (capataz && r.capataz !== capataz) return false
    if (tipo === 'texto' && !r.texto) return false
    if (tipo === 'audio' && !r.segundos && !r.voz) return false
    if (tipo && !['texto', 'audio'].includes(tipo) && !r.archivos.some((a) => tipoDeArchivo(a) === tipo)) return false
    const todo = plano([r.texto, r.voz, r.resultado?.tarea, r.resultado?.respuesta, nombreDe(r.capataz)].join(' '))
    return palabras.every((p) => todo.includes(p))
  })
}

const clave = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Vienen del más nuevo al más antiguo y quedan así dentro de cada día
export function porDia(reportes, ahora = new Date()) {
  const ayer = new Date(ahora)
  ayer.setDate(ayer.getDate() - 1)
  const dias = new Map()
  for (const r of reportes) {
    const d = new Date(r.t)
    const dia = clave(d)
    if (!dias.has(dia)) {
      const largo = d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })
      const titulo = dia === clave(ahora) ? `Hoy, ${largo}` : dia === clave(ayer) ? `Ayer, ${largo}` : largo
      dias.set(dia, { dia, titulo, reportes: [] })
    }
    dias.get(dia).reportes.push(r)
  }
  return [...dias.values()]
}
