// Los documentos y fotos que respaldan el estado de pago, listos para abrir. Los usan el mandante y el buscador
import { fecha } from './lib.js'

export const llego = (url) => Boolean(url) && !url.startsWith('falta:')
export const cuando = (f) => [f.fecha && fecha(f.fecha), f.hora].filter(Boolean).join(' ')
// Los documentos que la demo trae cargados se arman al abrirlos, iguales a los de la carpeta del estado de pago
const deEjemplo = (s, cual, nombre) => ({
  clave: `${cual.id || cual.step}|${nombre}`, nombre: `${nombre}.pdf`, tipo: 'pdf',
  crear: async () => (await import('./edpZip.js')).ejemploPdf(s, cual),
})

// Lo que exige el contrato en cada estado de pago, no por partida
export function documentosDelContrato(s) {
  const docs = s.cumplimiento.map((c) => ({ ...c, abrir: c.archivos.filter((a) => llego(a.url)).map((a) => ({ ...a, texto: `${c.documento} · ${a.nombre}` })) }))
  for (const c of docs) if (!c.abrir.length && c.ejemplo) c.abrir = [{ ...deEjemplo(s, { id: c.id }, c.documento), texto: `${c.documento} · documento de ejemplo` }]
  return docs
}

// Lo que respalda una partida, tarea por tarea. lista: todo lo que se puede abrir, en orden
export function respaldosDe(linea, s) {
  const tareas = linea.respaldos.map((r) => ({
    ...r, archivos: r.archivos || [], imagenes: r.imagenes || [],
    ejemplos: r.archivos?.length ? [] : (r.ejemplos || []).map((d) => ({ ...deEjemplo(s, { step: r.step, documento: d }, d), documento: d })),
  }))
  const con = tareas.filter((r) => r.imagenes.length || r.archivos.length || r.docs.length)
  const sin = tareas.filter((r) => !con.includes(r))
  const lista = con.flatMap((r) => [
    ...r.imagenes.map((f) => ({ ...f, texto: [r.nombre, cuando(f), f.texto].filter(Boolean).join(' · ') })),
    ...r.archivos.map((a) => ({ ...a, de: r.nombre, texto: `${r.nombre} · ${a.nombre}` })),
    ...r.ejemplos.map((a) => ({ ...a, de: r.nombre, texto: `${r.nombre} · ${a.documento} · documento de ejemplo` })),
  ]).filter((x) => x.crear || llego(x.url))
  return { con, sin, lista }
}

// Todos los documentos que se pueden abrir, sin las fotos
export const archivosDe = (s) => [
  ...documentosDelContrato(s).flatMap((c) => c.abrir.map((a) => ({ ...a, documento: c.documento, de: 'Del contrato' }))),
  ...s.edp.lineas.flatMap((l) => respaldosDe(l, s).lista.filter((a) => a.de).map((a) => ({ ...a, de: `${l.codigo} · ${a.de}` }))),
]
