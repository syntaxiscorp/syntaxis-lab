// Utilidades compartidas: formato, llamadas a la API (normales y en streaming), PDF del EDP.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

export const clp = (n) => '$' + Math.round(n || 0).toLocaleString('es-CL')
export const mm = (n) => '$' + (Math.round((n || 0) / 1e5) / 10).toLocaleString('es-CL') + ' MM'
export const pct = (x, d = 0) => ((x || 0) * 100).toFixed(d).replace('.', ',') + '%'
export const css = (x) => Math.max(0, Math.min(1, x || 0)) * 100 + '%'
export const num = (x) => (Math.round((x || 0) * 100) / 100).toLocaleString('es-CL')
// Pasa a minúsculas sin tocar siglas (END, PDF, BMP)
export const minus = (t) => (t || '').replace(/\S+/g, (w) => (/^(?=.*[A-ZÁÉÍÓÚÑ])[A-ZÁÉÍÓÚÑ0-9/-]+[,;.)]*$/.test(w) ? w : w.toLowerCase()))
export const fecha = (iso) => { const [y, m, d] = iso.split('-'); return `${d}-${m}-${y}` }
export const shortModel = (m) => (m || '').replace('claude-', '').replace(/-(\d)-(\d)$/, ' $1.$2').replace(/^./, (c) => c.toUpperCase())

export async function api(path, opts = {}) {
  const r = await fetch(path, opts)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.detail || `Error ${r.status}`)
  return j
}
export const post = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })

// Streaming: eventos {type:'step'|'delta'|'done'|'error', ...}. En la versión publicada lo atiende el navegador;
// en la versión local, el backend responde text/event-stream.
export async function stream(path, body, onEvent) {
  if (window.__edpStream) return window.__edpStream(path, body, onEvent)
  const isForm = body instanceof FormData
  const r = await fetch(path, { method: 'POST', body: isForm ? body : JSON.stringify(body || {}), headers: isForm ? {} : { 'Content-Type': 'application/json' } })
  if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.detail || `Error ${r.status}`) }
  const reader = r.body.getReader(), dec = new TextDecoder()
  let buf = '', result
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2)
      const line = chunk.split('\n').find((l) => l.startsWith('data: '))
      if (!line) continue
      const ev = JSON.parse(line.slice(6))
      if (ev.type === 'error') throw new Error(ev.message)
      if (ev.type === 'done') result = ev.data
      onEvent?.(ev)
    }
  }
  return result
}

// ---------------------------------------------------------------- PDF del EDP para el mandante
const aDataUrl = async (u) => {
  if (u.startsWith('data:')) return u
  const b = await (await fetch(u)).blob()
  return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b) })
}

// Mientras no se pueda emitir, el estado de pago se llama borrador en todas partes: PDF, visor y archivo
export const nombreEdp = (s) => `Estado de pago N° ${s.edp.numero}${s.validacion.resumen.emitible ? '' : ' (borrador)'}`
export async function edpPdf(s, { adjuntos = [] } = {}) {
  const e = s.edp, t = e.totales, P = s.proyecto
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const W = doc.internal.pageSize.getWidth()
  doc.setFillColor(14, 26, 43); doc.rect(0, 0, W, 70, 'F'); doc.setFillColor(242, 180, 0); doc.rect(0, 70, W, 4, 'F')
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(20)
  doc.setProperties({ title: nombreEdp(s) })
  doc.text(nombreEdp(s), 40, 44)
  doc.setFontSize(10); doc.setFont('helvetica', 'normal')
  doc.text(`Período ${e.periodo.split(' a ').map(fecha).join(' al ')}`, W - 40, 44, { align: 'right' })
  doc.setTextColor(20)
  const info = [['Proyecto', P.nombre], ['Mandante', P.mandante], ['Contratista', P.constructora], ['Contrato', P.contrato], ['Fecha de emisión', fecha(P.hoy)]]
  autoTable(doc, { startY: 90, body: info, theme: 'plain', styles: { fontSize: 9, cellPadding: 2 }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 110 } } })
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 14,
    head: [['Partida', 'Descripción', 'Un.', 'Contratado', 'Anterior', 'Período', 'Acumulado', 'P. unitario', 'Monto período']],
    body: e.lineas.map((l) => [l.codigo, l.descripcion, l.unidad, num(l.contratado), num(l.anterior), num(l.periodo), num(l.acumulado), clp(l.precio), clp(l.monto)]),
    styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: [14, 26, 43] },
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' } },
  })
  const tot = [
    ['Total bruto del período', clp(t.bruto)],
    [`Reajuste UF (${num(P.uf_base)} a ${num(P.uf_corte)})`, clp(t.reajuste)],
    ['Retención 5%', '-' + clp(t.retencion)],
    ['Devolución anticipo 10%', '-' + clp(t.anticipo)],
    ['Retención por documentos de cumplimiento', '-' + clp(t.retencion_cumplimiento)],
    ['Total neto a facturar', clp(t.neto)],
  ]
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 10, body: tot, theme: 'plain', margin: { left: W / 2 }, styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }, didParseCell: (d) => { if (d.row.index === tot.length - 1) { d.cell.styles.fillColor = [230, 237, 251]; d.cell.styles.fontStyle = 'bold' } } })
  const resp = e.lineas.flatMap((l) => l.respaldos.map((r) => [l.codigo, r.nombre, `${Math.round(r.delta * 100)}%`, r.docs.join(', ') || 'Fotos de terreno']))
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 18, head: [['Partida', 'Respaldo del avance', 'Avance', 'Documentos']], body: resp,
    styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: [31, 79, 209] } })
  let y = doc.lastAutoTable.finalY + 50
  if (y > 700) { doc.addPage(); y = 80 }
  doc.setFontSize(9)
  ;[['Administrador de contrato', 40], ['ITO del mandante', W / 2 + 20]].forEach(([n, x]) => { doc.line(x, y, x + 200, y); doc.text(n, x, y + 14) })
  // Índice de la carpeta del EDP: los documentos y fotos que viajan junto a este PDF en el .zip
  if (adjuntos.length) {
    doc.addPage(); doc.setFillColor(14, 26, 43); doc.rect(0, 0, W, 50, 'F'); doc.setFillColor(242, 180, 0); doc.rect(0, 50, W, 3, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(14)
    doc.text(`Documentación adjunta al EDP N° ${e.numero}`, 40, 32); doc.setTextColor(20); doc.setFont('helvetica', 'normal')
    autoTable(doc, { startY: 70, head: [['Archivo en la carpeta', 'Contenido', 'Estado']], body: adjuntos, styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: [31, 79, 209] },
      columnStyles: { 0: { cellWidth: 190 }, 2: { cellWidth: 60 } } })
  }
  // Anexo: registro fotográfico de los avances del período (las fotos que mandaron los capataces)
  const fotos = e.lineas.flatMap((l) => l.respaldos.flatMap((r) => (r.imagenes || []).map((f) => ({ ...f, partida: l.codigo, tarea: r.nombre }))))
  if (fotos.length) {
    const cw = (W - 100) / 2, ch = cw * 0.75
    for (let i = 0; i < fotos.length; i++) {
      if (i % 4 === 0) {
        doc.addPage(); doc.setFillColor(14, 26, 43); doc.rect(0, 0, W, 50, 'F'); doc.setFillColor(242, 180, 0); doc.rect(0, 50, W, 3, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(14)
        doc.text(`Anexo: registro fotográfico del EDP N° ${e.numero}`, 40, 32); doc.setTextColor(20)
      }
      const f = fotos[i], x = 40 + (i % 2) * (cw + 20), y0 = 75 + (Math.floor(i % 4 / 2)) * (ch + 70)
      try { doc.addImage(await aDataUrl(f.url), 'JPEG', x, y0, cw, ch) } catch { doc.rect(x, y0, cw, ch) }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(`${f.partida} · ${f.tarea}`, x, y0 + ch + 13, { maxWidth: cw })
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(90)
      doc.text(doc.splitTextToSize(`${fecha(f.fecha)} ${f.hora || ''} · "${f.texto || ''}"`, cw).slice(0, 3), x, y0 + ch + 25); doc.setTextColor(20)
    }
  }
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120)
    doc.text('Documento de demostración con datos sintéticos. Confeccionado automáticamente por Rito: 0 HH de confección.', 40, 770)
    doc.text(`${i} / ${n}`, W - 40, 770, { align: 'right' })
  }
  return doc.output('blob')
}

// En la APK el WebView no descarga: el archivo se guarda en la caché de la app y se abre el menú de compartir
// del teléfono (guardar en Archivos o Drive, abrir con el visor de PDF, mandar por WhatsApp)
async function compartirEnTelefono(blob, filename) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const data = await new Promise((ok, mal) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1])
    r.onerror = () => mal(r.error)
    r.readAsDataURL(blob)
  })
  const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache })
  await Share.share({ title: filename, files: [uri], dialogTitle: 'Guardar o abrir el documento' })
}
export const enTelefono = () => Boolean(window.Capacitor?.isNativePlatform?.())
export async function descargar(blob, filename) {
  if (enTelefono()) return compartirEnTelefono(blob, filename)
  const dl = window.claude?.use ? await window.claude.use('downloads') : null
  if (dl) { await dl.save({ filename, data: blob }); return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
