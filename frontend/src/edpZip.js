// Carpeta del EDP para el mandante (RF-EDP): un .zip con el PDF del EDP, los documentos que exige la BMP para
// cada avance del período, los documentos de cumplimiento del contrato y las fotos de terreno.
// En la demo los documentos se generan aquí como PDF sintéticos, marcados como tales.
import { strToU8, zipSync } from 'fflate'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { clp, edpPdf, fecha, num } from './lib.js'

const slug = (t) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60)

// Números estables por documento: el mismo EDP siempre produce el mismo contenido
function azar(semilla) {
  let h = 2166136261
  for (const c of semilla) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

// Lo que va en la carpeta: documentos de partidas (respaldos del período), de cumplimiento y fotos
export function contenidoCarpeta(s) {
  const e = s.edp
  const docs = []
  for (const l of e.lineas)
    for (const r of l.respaldos)
      for (const d of r.docs) {
        const st = s.steps.find((x) => x.id === r.step)
        docs.push({
          tipo: 'partida',
          partida: l.codigo,
          descripcion: l.descripcion,
          step: r.step,
          iwp: st?.iwp || '',
          tarea: r.nombre,
          documento: d,
          cuadrilla: st?.cuadrilla || '',
          real: r.docs.length === 1 && (r.archivos || []).find((a) => a.tipo === 'pdf' && a.url?.startsWith('data:'))?.url,
          archivo: `documentos/${l.codigo}/${r.step}-${slug(d)}.pdf`,
        })
      }
  for (const c of s.validacion.cumplimiento)
    docs.push({
      tipo: 'cumplimiento',
      id: c.id,
      documento: c.documento,
      cargado: c.estado === 'ok',
      archivo: `cumplimiento/${c.id}-${slug(c.documento)}.pdf`,
    })
  const fotos = e.lineas.flatMap((l) =>
    l.respaldos.flatMap((r) =>
      (r.imagenes || []).map((f) => ({ ...f, partida: l.codigo, step: r.step, tarea: r.nombre })),
    ),
  )
  fotos.forEach((f, i) => (f.archivo = `fotos/${f.partida}/${String(i + 1).padStart(2, '0')}-${f.step}.jpg`))
  return { docs, fotos }
}

// ---------------------------------------------------------------- contenido de cada documento sintético
function cuerpo(d, rnd) {
  const n = (k, f) => Array.from({ length: k }, (_, i) => f(i + 1))
  const t = d.documento.toLowerCase()
  const ok = 'Conforme'
  if (/torque/.test(t))
    return {
      head: ['Marca', 'Perno', 'Torque especificado (N·m)', 'Torque aplicado (N·m)', 'Resultado'],
      body: n(10, (i) => {
        const m = i % 3 ? 280 : 400
        return [
          `${d.iwp}-M${String(i).padStart(2, '0')}`,
          m === 280 ? 'M20 A325' : 'M24 A325',
          m,
          Math.round(m * (1 + rnd() * 0.05)),
          ok,
        ]
      }),
      nota: 'Torque aplicado con llave calibrada (certificado vigente). Pernos marcados con pintura tras el apriete.',
    }
  if (/topogr/.test(t))
    return {
      head: ['Punto', 'Cota de proyecto (m)', 'Cota medida (m)', 'Desviación (mm)', 'Tolerancia', 'Resultado'],
      body: n(8, (i) => {
        const c = 6 + (i % 2) * 0.35,
          dv = Math.round((rnd() - 0.5) * 6)
        return [`P-${i}`, num(c), (c + dv / 1000).toFixed(3).replace('.', ','), dv, '±5 mm', ok]
      }),
      nota: 'Medición con estación total. Verticalidad de columnas dentro de H/1000.',
    }
  if (/end\b|reporte de end/.test(t))
    return {
      head: ['Junta', 'Diámetro', 'Método', 'Informe', 'Resultado'],
      body: n(10, (i) => [
        `J-${100 + i}`,
        ['6"', '8"', '10"', '12"'][i % 4],
        i % 3 ? 'RT' : 'UT',
        `END-${String(Math.floor(rnd() * 900) + 100)}`,
        'Aceptada',
      ]),
      nota: 'Ensayos no destructivos por inspector nivel II. Criterio de aceptación según el procedimiento de soldadura aprobado.',
    }
  if (/vulcaniz/.test(t))
    return {
      head: ['Empalme', 'Temperatura (°C)', 'Tiempo (min)', 'Presión (bar)', 'Resultado'],
      body: n(4, (i) => [`E-${i}`, 145 + Math.round(rnd() * 5), 40 + Math.round(rnd() * 6), num(10 + rnd() * 2), ok]),
    }
  if (/alineamiento/.test(t))
    return {
      head: ['Medición', 'Lectura', 'Tolerancia', 'Resultado'],
      body: [
        ['Desalineamiento paralelo', `${num(rnd() * 0.05)} mm`, '0,05 mm', ok],
        ['Desalineamiento angular', `${num(rnd() * 0.04)} mm/100 mm`, '0,05 mm/100 mm', ok],
        ['Pata coja', `${num(rnd() * 0.04)} mm`, '0,05 mm', ok],
        ['Prueba en vacío', '2 h sin vibraciones anormales', 'Sin hallazgos', ok],
      ],
    }
  if (/acta/.test(t))
    return {
      head: ['Parámetro', 'Valor', 'Resultado'],
      body: [
        ['Presión de prueba', '15 bar', ok],
        ['Duración', '2 h', ok],
        ['Caída de presión', '0,0 bar', ok],
        ['Inspección visual', 'Sin filtraciones', ok],
      ],
    }
  if (/entrega/.test(t))
    return {
      head: ['Observación del punch list', 'Responsable', 'Estado'],
      body: n(6, (i) => [
        [
          'Pintura de retoque en uniones',
          'Retiro de pernos provisorios',
          'Limpieza del área',
          'Placas de identificación',
          'Topes y lainas',
          'Señalética de seguridad',
        ][i - 1],
        'Constructora',
        'Cerrada',
      ]),
    }
  if (/f30/.test(t))
    return {
      head: ['Período', 'Trabajadores declarados', 'Cotizaciones', 'Remuneraciones', 'Estado'],
      body: [['Noviembre 2026', 180 + Math.round(rnd() * 40), 'Pagadas', 'Pagadas', 'Sin deudas registradas']],
      nota: 'Ejemplo sintético del certificado de cumplimiento de obligaciones laborales y previsionales.',
    }
  if (/charla/.test(t))
    return {
      head: ['Semana', 'Fecha', 'Tema', 'Asistentes'],
      body: n(4, (i) => [
        `${47 + i}`,
        fecha(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'][i - 1]),
        ['Izaje seguro', 'Trabajo en altura', 'Bloqueo y etiquetado', 'Orden y aseo'][i - 1],
        150 + Math.round(rnd() * 30),
      ]),
    }
  if (/inspecci/.test(t))
    return {
      head: ['Equipo', 'Fecha', 'Resultado', 'Próxima inspección'],
      body: [
        ['Andamio multidireccional sector chancado', fecha('2026-12-02'), 'Apto', fecha('2027-01-02')],
        ['Andamio sector molienda', fecha('2026-12-02'), 'Apto', fecha('2027-01-02')],
        ['Grúa móvil 90 t', fecha('2026-12-03'), 'Apta', fecha('2027-01-03')],
        ['Elementos de izaje (eslingas y grilletes)', fecha('2026-12-03'), 'Aptos', fecha('2027-01-03')],
      ],
    }
  if (/incidente/.test(t))
    return {
      head: ['Indicador', 'Noviembre 2026'],
      body: [
        ['Horas hombre trabajadas', (40000 + Math.round(rnd() * 5000)).toLocaleString('es-CL')],
        ['Accidentes con tiempo perdido', '0'],
        ['Incidentes sin lesión', `${1 + Math.round(rnd() * 2)}`],
        ['Tasa de frecuencia', '0,0'],
      ],
    }
  return {
    head: ['Ítem verificado', 'Resultado'],
    body: [
      ['Trabajo ejecutado según plano vigente', ok],
      ['Materiales con certificado', ok],
      ['Área limpia y segura', ok],
    ],
  }
}

// Borrador para firmar: Rito prellena el documento con los datos de la tarea y deja en blanco lo que se mide
const MEDIDO = /aplicado|medida|desviaci|resultado|lectura|informe|estado|temperatura|tiempo|presi|valor|asistentes/i
export function borrador(s, stepId) {
  const st = s.steps.find((x) => x.id === stepId)
  const l = s.edp.lineas.find((x) => x.codigo === st.partida)
  const d = { tipo: 'partida', partida: st.partida, descripcion: l?.descripcion || '', step: st.id, iwp: st.iwp, tarea: st.nombre,
    documento: st.evidencia_exigida, cuadrilla: st.cuadrilla, archivo: `borrador-${st.id}` }
  const c = cuerpo(d, azar(d.archivo))
  const blancas = c.head.map((h) => MEDIDO.test(h))
  return { ...d, head: c.head, body: c.body.map((fila) => fila.map((v, i) => (blancas[i] ? '' : v))), nota: c.nota || '' }
}

// El mismo PDF de ejemplo que va en la carpeta, para abrirlo en pantalla. `cual`: { step, documento } o { id }
export function ejemploPdf(s, cual) {
  const d = contenidoCarpeta(s).docs.find((x) => (cual.id ? x.id === cual.id : x.step === cual.step && x.documento === cual.documento))
  if (!d) throw new Error('Ese documento no está en el estado de pago')
  return new Blob([documentoPdf(s, d)], { type: 'application/pdf' })
}

export async function borradorPdf(s, stepId) {
  return new Blob([documentoPdf(s, borrador(s, stepId), true)], { type: 'application/pdf' })
}

function documentoPdf(s, d, esBorrador = false) {
  const P = s.proyecto
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  doc.setProperties({ title: d.documento })
  const W = doc.internal.pageSize.getWidth()
  doc.setFillColor(14, 26, 43)
  doc.rect(0, 0, W, 64, 'F')
  doc.setFillColor(242, 180, 0)
  doc.rect(0, 64, W, 4, 'F')
  doc.setTextColor(255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text(doc.splitTextToSize(d.documento, W - 200)[0], 40, 40)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.text(esBorrador ? 'Borrador para firmar, prellenado por Rito' : 'Documento sintético de demostración', W - 40, 40, { align: 'right' })
  doc.setTextColor(20)
  const info =
    d.tipo === 'partida'
      ? [
          ['Proyecto', P.nombre],
          ['Contrato', P.contrato],
          ['Partida', `${d.partida} · ${d.descripcion}`],
          ['Tarea', d.tarea],
          ['Paquete de trabajo', d.iwp],
          ['Cuadrilla', d.cuadrilla],
          ['Fecha', fecha(P.hoy)],
        ]
      : [
          ['Proyecto', P.nombre],
          ['Contrato', P.contrato],
          ['Empresa', P.constructora],
          ['Documento', d.documento],
          ['Fecha', fecha(P.hoy)],
        ]
  autoTable(doc, {
    startY: 86,
    body: info,
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 120 } },
  })
  const c = esBorrador ? d : cuerpo(d, azar(d.archivo))
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 14,
    head: [c.head],
    body: c.body,
    styles: { fontSize: 8.5, cellPadding: 4 },
    headStyles: { fillColor: [14, 26, 43] },
  })
  let y = doc.lastAutoTable.finalY + 18
  if (c.nota) {
    doc.setFontSize(8.5)
    doc.setTextColor(90)
    doc.text(doc.splitTextToSize(c.nota, W - 80), 40, y)
    doc.setTextColor(20)
    y += 24
  }
  y = Math.max(y + 40, 600)
  const firmas =
    d.tipo === 'partida'
      ? [
          ['Supervisor de terreno', 40],
          ['ITO del mandante', W / 2 + 20],
        ]
      : [
          ['Prevención de riesgos', 40],
          ['Administrador de contrato', W / 2 + 20],
        ]
  doc.setFontSize(9)
  firmas.forEach(([rol, x]) => {
    if (esBorrador) {
      doc.setDrawColor(20)
      doc.setLineWidth(0.6)
      doc.line(x, y, x + 200, y)
      doc.text(rol, x, y + 14)
      return
    }
    // rúbrica dibujada: deja claro que el documento viene firmado sin imitar a nadie
    doc.setDrawColor(31, 79, 209)
    doc.setLineWidth(1.2)
    doc.lines(
      [
        [18, -16],
        [10, 14],
        [14, -20],
        [12, 18],
        [30, -8],
      ],
      x + 30,
      y - 6,
    )
    doc.setDrawColor(20)
    doc.setLineWidth(0.6)
    doc.line(x, y, x + 200, y)
    doc.text(rol, x, y + 14)
    doc.setTextColor(19, 122, 67)
    doc.text('Firmado', x + 200, y + 14, { align: 'right' })
    doc.setTextColor(20)
  })
  doc.setFontSize(8)
  doc.setTextColor(120)
  doc.text('Documento de demostración con datos sintéticos. No corresponde a un documento real.', 40, 770)
  return new Uint8Array(doc.output('arraybuffer'))
}

const bytes = async (url) => {
  const b = await (await fetch(url)).blob()
  return {
    data: new Uint8Array(await b.arrayBuffer()),
    ext: b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg',
  }
}

export async function edpZip(s) {
  const e = s.edp,
    P = s.proyecto
  const base = `EDP-${e.numero}-${P.codigo}`
  const { docs, fotos } = contenidoCarpeta(s)
  const files = {}
  const indice = []
  for (const d of docs) {
    if (d.tipo === 'cumplimiento' && !d.cargado) {
      indice.push([d.archivo, d.documento, 'Falta'])
      continue
    }
    // Si alguien cargó el documento de verdad, va ese y no el de ejemplo
    files[`${base}/${d.archivo}`] = [d.real ? (await bytes(d.real)).data : documentoPdf(s, d), { level: 0 }]
    indice.push([d.archivo, d.tipo === 'partida' ? `${d.documento} · ${d.tarea}` : d.documento, 'Incluido'])
  }
  for (const f of fotos) {
    try {
      const { data, ext } = await bytes(f.url)
      const archivo = f.archivo.replace(/\.jpg$/, `.${ext}`)
      files[`${base}/${archivo}`] = [data, { level: 0 }]
      indice.push([archivo, `Foto de terreno · ${f.tarea} · ${fecha(f.fecha)} ${f.hora || ''}`.trim(), 'Incluido'])
    } catch {
      indice.push([f.archivo, `Foto de terreno · ${f.tarea}`, 'No se pudo copiar'])
    }
  }
  const pdf = await edpPdf(s, { adjuntos: indice })
  files[`${base}/${base}.pdf`] = [new Uint8Array(await pdf.arrayBuffer()), { level: 0 }]
  const leeme = [
    `Estado de pago N° ${e.numero} · ${P.nombre}`,
    `Período ${e.periodo.split(' a ').map(fecha).join(' al ')} · neto a facturar ${clp(e.totales.neto)}`,
    `${P.constructora} → ${P.mandante}`,
    '',
    `${base}.pdf: estado de pago con el detalle por partida, totales y el índice de esta carpeta.`,
    '',
    'Documentación adjunta:',
    ...indice.map(([a, d, est]) => `- ${a}: ${d}${est === 'Incluido' ? '' : ` (${est.toLowerCase()})`}`),
    '',
    'Documento de demostración con datos sintéticos. Confeccionado automáticamente por Rito: 0 HH de confección.',
  ].join('\r\n')
  files[`${base}/LEEME.txt`] = strToU8(leeme)
  return new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' })
}
