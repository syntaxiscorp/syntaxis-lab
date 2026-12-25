// Informes de gerencia en PDF. Las cifras salen del mismo estado que las pantallas; nada lo escribe la IA
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { edpPdf, fecha, mm, nombreEdp, num, pct } from './lib.js'
import { NIVEL, semaforo } from './pendientes.js'

const TINTA = [14, 26, 43]
const COLOR = { bien: [19, 122, 67], atencion: [138, 97, 0], critico: [196, 43, 43] }
const MARGEN = 40

function hoja(s, titulo) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const W = doc.internal.pageSize.getWidth()
  doc.setProperties({ title: titulo })
  doc.setFillColor(...TINTA).rect(0, 0, W, 64, 'F')
  doc.setFillColor(242, 180, 0).rect(0, 64, W, 4, 'F')
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(18).text(titulo, MARGEN, 40)
  doc.setFont('helvetica', 'normal').setFontSize(9).text(`Al ${fecha(s.proyecto.hoy)}`, W - MARGEN, 40, { align: 'right' })
  doc.setTextColor(60).text(`${s.proyecto.nombre} · ${s.proyecto.codigo}`, MARGEN, 86)
  doc.setTextColor(...TINTA)
  return { doc, W, y: 104 }
}
function seccion(h, texto) {
  if (h.y > 690) { h.doc.addPage(); h.y = 60 }
  h.doc.setFont('helvetica', 'bold').setFontSize(12).text(texto, MARGEN, h.y + 8)
  h.doc.setFont('helvetica', 'normal')
  h.y += 18
}
function tabla(h, head, body, extra = {}) {
  autoTable(h.doc, { startY: h.y, margin: { left: MARGEN, right: MARGEN, bottom: 50 }, head: [head], body, styles: { fontSize: 9, cellPadding: 4 }, headStyles: { fillColor: TINTA }, ...extra })
  h.y = h.doc.lastAutoTable.finalY + 20
}
// La columna de estado va escrita y en color, para que se lea igual en blanco y negro
const conColor = (col, niveles) => ({
  didParseCell: (d) => {
    if (d.section === 'body' && d.column.index === col) Object.assign(d.cell.styles, { textColor: COLOR[niveles[d.row.index]], fontStyle: 'bold' })
  },
})
function cerrar({ doc, W }) {
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    doc.setFontSize(8).setTextColor(110)
    doc.text('Documento de demostración con datos sintéticos. Preparado por Rito.', MARGEN, 770)
    doc.text(`${i} de ${n}`, W - MARGEN, 770, { align: 'right' })
  }
  return doc.output('blob')
}

function curva(h, datos) {
  const { doc, W } = h
  if (h.y > 560) { doc.addPage(); h.y = 60 }
  const x0 = MARGEN + 28, x1 = W - MARGEN, y0 = h.y + 150, alto = 140
  const x = (i) => x0 + (i / (datos.length - 1)) * (x1 - x0)
  const y = (v) => y0 - v * alto
  doc.setFontSize(8).setLineWidth(0.5)
  for (const v of [0, 0.5, 1]) {
    doc.setDrawColor(210).line(x0, y(v), x1, y(v))
    doc.setTextColor(90).text(`${v * 100}%`, x0 - 5, y(v) + 3, { align: 'right' })
  }
  datos.forEach((d, i) => { if (i % 5 === 0) doc.text(fecha(d.fecha).slice(0, 5), x(i), y0 + 12, { align: 'center' }) })
  const linea = (k, color) => {
    doc.setDrawColor(...color).setLineWidth(1.6)
    for (let i = 1; i < datos.length; i++) if (datos[i][k] != null && datos[i - 1][k] != null) doc.line(x(i - 1), y(datos[i - 1][k]), x(i), y(datos[i][k]))
  }
  linea('programado', [224, 112, 31])
  linea('real', [31, 79, 209])
  const i = datos.findIndex((d) => d.hoy)
  if (i >= 0) {
    doc.setTextColor(168, 78, 12).text(`Programado ${pct(datos[i].programado)}`, x(i) - 6, y(datos[i].programado) - 6, { align: 'right' })
    doc.setTextColor(31, 79, 209).text(`Real ${pct(datos[i].real)}`, x(i) + 6, y(datos[i].real) + 12)
  }
  doc.setTextColor(...TINTA)
  h.y = y0 + 30
}

function ejecutivo(s) {
  const h = hoja(s, 'Informe ejecutivo')
  const luces = semaforo(s)
  const k = s.kpis
  seccion(h, 'Cómo está la obra hoy')
  tabla(h, ['Tema', 'Estado', 'Qué pasa'], luces.map((l) => [l.titulo, NIVEL[l.nivel], `${l.frase}. ${l.detalle}`]), { columnStyles: { 0: { cellWidth: 110 }, 1: { cellWidth: 70 } }, ...conColor(1, luces.map((l) => l.nivel)) })
  seccion(h, 'Avance real y programado')
  curva(h, s.curva_s)
  seccion(h, 'Plazo y plata')
  tabla(h, ['Indicador', 'Valor', 'Detalle'], [
    ['Término proyectado', fecha(k.termino_proyectado), `${k.dias_atraso} días sobre el contrato (${fecha(k.termino_contractual)})`],
    ['Multas si no cambia el ritmo', mm(k.impacto_multas), 'Días de atraso por la multa diaria del contrato'],
    ['Gastos generales por el atraso', mm(k.impacto_gg), 'Días de atraso por el gasto diario'],
    ['Estado de pago del mes', mm(s.edp.totales.neto), `Neto, corte ${fecha(s.edp.corte)}`],
  ])
  const mal = s.warroom.tiles.filter((t) => t.estado === 'critico')
  if (mal.length) {
    seccion(h, 'Indicadores críticos')
    tabla(h, ['Indicador', 'Valor', 'Detalle'], mal.map((t) => [t.nombre, t.valor, t.detalle]))
  }
  return cerrar(h)
}

function indicadores(s) {
  const h = hoja(s, 'Indicadores de la obra')
  for (const g of [...new Set(s.warroom.tiles.map((t) => t.grupo))]) {
    const ts = s.warroom.tiles.filter((t) => t.grupo === g)
    seccion(h, g)
    tabla(h, ['Indicador', 'Valor', 'Detalle', 'Estado'], ts.map((t) => [t.nombre, t.valor, t.detalle, NIVEL[t.estado]]), { columnStyles: { 0: { cellWidth: 150 }, 1: { cellWidth: 95 }, 3: { cellWidth: 65 } }, ...conColor(3, ts.map((t) => t.estado)) })
  }
  const { semanas, spi_cpi, dotacion, ppc } = s.warroom.series
  const c = (v) => v.toFixed(2).replace('.', ',')
  seccion(h, 'Semana a semana')
  tabla(h, ['Semana', 'SPI', 'CPI', 'Dotación real', 'Dotación plan', 'PPC'], semanas.map((d, i) => [fecha(d), c(spi_cpi.spi[i]), c(spi_cpi.cpi[i]), num(dotacion.real[i]), num(dotacion.plan[i]), pct(ppc[i])]))
  return cerrar(h)
}

function avance(s) {
  const h = hoja(s, 'Avance de la obra')
  h.doc.setFontSize(10).text(`Avance validado ${pct(s.kpis.avance_real, 1)}, programado ${pct(s.kpis.avance_programado, 1)}.`, MARGEN, h.y + 6)
  h.y += 22
  for (const a of Object.values(s.rollup.cwa)) {
    seccion(h, `${a.nombre}: ${pct(a.fisico)} de ${pct(a.programado)} programado`)
    tabla(h, ['Paquete', 'Actividad', 'Real', 'Programado', 'Diferencia'], a.cwps.flatMap((c) => s.rollup.cwp[c].iwps.map((i) => {
      const x = s.rollup.iwp[i]
      const d = Math.round((x.fisico - x.programado) * 100)
      return [s.rollup.cwp[c].nombre, x.nombre, pct(x.fisico), pct(x.programado), `${d > 0 ? '+' : ''}${d} puntos`]
    })))
  }
  return cerrar(h)
}

export const INFORMES = [
  { id: 'ejecutivo', nombre: 'Informe ejecutivo', para: 'Para la reunión de gerencia', trae: 'Semáforo, curva S, plazo, multas e indicadores críticos.', crear: async (s) => ejecutivo(s) },
  { id: 'indicadores', nombre: 'Indicadores de la obra', para: 'Para la reunión semanal', trae: 'Plazo, costo, recursos, seguridad y calidad, con su historia por semana.', crear: async (s) => indicadores(s) },
  { id: 'avance', nombre: 'Avance de la obra', para: 'Para revisar el programa', trae: 'Cada actividad: avance real, programado y diferencia.', crear: async (s) => avance(s) },
  { id: 'edp', nombre: 'Estado de pago', titulo: nombreEdp, para: 'Para administración y finanzas', trae: 'Partidas, montos, retenciones, respaldos y fotos.', crear: (s) => edpPdf(s) },
]
