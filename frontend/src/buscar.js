// Buscar sin importar tildes ni mayúsculas. Todas las palabras escritas tienen que estar, en cualquier orden
import { fecha, minus } from './lib.js'
import { irATarea } from './pendientes.js'
import { archivosDe } from './archivos.js'

const plano = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
export const coincide = (buscado, ...textos) => {
  const donde = plano(textos.flat().join(' '))
  return plano(buscado).split(/\s+/).every((p) => donde.includes(p))
}

// Lo que se puede encontrar desde cualquier pantalla. El mandante solo ve sus partidas y documentos
export function indice(s, rol) {
  const enCobro = s.edp.lineas.filter((l) => l.monto > 0)
  const partidas = enCobro.map((l) => ({
    clave: `l${l.codigo}`, grupo: 'Partidas', titulo: `${l.codigo} · ${l.descripcion}`, detalle: `EDP N° ${s.edp.numero}`,
    ir: rol === 'mandante' ? { rol, foco: `mand-${l.codigo}` } : { rol: 'ot', tab: 'edp', foco: `linea-${l.codigo}` },
  }))
  const documentos = archivosDe(s).map((a, i) => ({ clave: `d${i}`, grupo: 'Documentos', titulo: a.documento || a.nombre, detalle: a.de, archivo: a }))
  if (rol === 'mandante') {
    const faltan = enCobro.flatMap((l) => l.faltantes.map((f) => ({ clave: `f${f.step}`, grupo: 'Documentos', titulo: f.documento, detalle: `Falta en ${l.codigo}, de ${minus(f.nombre)}`, ir: { rol, foco: `mand-${l.codigo}` } })))
    return [...partidas, ...documentos, ...faltan]
  }
  // Una partida sin cobro no está en el estado de pago del mes: lleva a su actividad en el programa
  for (const l of s.edp.lineas.filter((x) => !enCobro.includes(x))) {
    const a = s.plan.actividades.find((x) => x.raf === l.codigo)
    if (a) partidas.push({ clave: `l${l.codigo}`, grupo: 'Partidas', titulo: `${l.codigo} · ${l.descripcion}`, detalle: 'Sin cobro este mes', ir: { rol: 'plan', tab: 'cadena', iwp: a.iwp, foco: `act-${a.iwp}` } })
  }
  const cuadrilla = (id) => s.cuadrillas.find((c) => c.id === id)
  const gente = (id) => (cuadrilla(id)?.turnos || []).map((t) => t.capataz).join(' ')
  return [
    ...s.steps.map((x) => ({ clave: x.id, grupo: 'Tareas', titulo: x.nombre, detalle: `${x.id} · ${cuadrilla(x.cuadrilla)?.nombre || ''} · ${fecha(x.inicio)} a ${fecha(x.fin)}`, mas: gente(x.cuadrilla), ir: irATarea(x) })),
    ...s.plan.actividades.map((a) => ({ clave: a.iwp, grupo: 'Actividades del programa', titulo: a.nombre, detalle: `${a.codigo} · ${a.iwp} · ${a.raf}`, ir: { rol: 'plan', tab: 'cadena', iwp: a.iwp, foco: `act-${a.iwp}` } })),
    ...partidas,
    ...documentos,
    ...s.validacion.lineas.flatMap((l) => l.documentos).map((d) => ({ clave: `f${d.step}`, grupo: 'Documentos', titulo: d.documento, detalle: `Falta, de ${minus(d.nombre)}`, ir: { rol: 'ot', tab: 'edp', foco: `doc-${d.step}` } })),
    ...s.validacion.cumplimiento.filter((d) => d.estado !== 'ok').map((d) => ({ clave: `f${d.id}`, grupo: 'Documentos', titulo: d.documento, detalle: 'Falta, lo exige el contrato', ir: { rol: 'ot', tab: 'edp', foco: `doc-${d.id}` } })),
  ]
}
export const buscarEn = (lista, q) => (q.trim() ? lista.filter((x) => coincide(q, x.titulo, x.detalle, x.mas)) : [])
