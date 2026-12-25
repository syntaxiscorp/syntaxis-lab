import { dias, sumarDias } from './proyeccion.js'

export const ESTADOS = { hecho: 'Terminada', atrasado: 'Atrasada', curso: 'En curso', nada: 'Sin iniciar' }
// Atrasada: debería llevar al menos 5 puntos más de avance que los que tiene
export const estadoDe = ({ fisico, programado }) =>
  fisico >= 0.999 ? 'hecho' : programado - fisico > 0.05 ? 'atrasado' : fisico > 0 ? 'curso' : 'nada'

// Lo que el programa pide que esté hecho hoy, contando días corridos
const programadoHoy = (x, hoy) => Math.min(Math.max((dias(hoy, x.inicio) + 1) / (dias(x.fin, x.inicio) + 1), 0), 1)

// Filas de la carta: paquete > actividad > step. `hasta` es cuándo termina cada step al ritmo de hoy
export function armarGantt({ plan, steps, rollup, hoy, hasta, criticas = new Set(), cuadrilla = '', estado = '', soloCriticas = false }) {
  const grupos = []
  for (const c of plan.cwps) {
    const actividades = plan.actividades
      .filter((a) => a.cwp === c.id && rollup.iwp[a.iwp])
      .map((a) => {
        const r = rollup.iwp[a.iwp]
        const suyos = steps.filter((x) => x.iwp === a.iwp)
        const fines = suyos.map((x) => hasta[x.id]).filter(Boolean)
        return {
          id: a.iwp, codigo: a.codigo, nombre: a.nombre, cuadrilla: a.cuadrilla, inicio: a.inicio, fin: a.fin,
          fisico: r.fisico, reportado: r.reportado ?? r.fisico, programado: r.programado, estado: estadoDe(r),
          proyectado: r.fisico < 0.999 && fines.length ? fines.reduce((m, f) => (f > m ? f : m)) : null,
          critica: criticas.has(a.iwp),
          steps: suyos.map((x) => {
            const programado = programadoHoy(x, hoy)
            return { id: x.id, nombre: x.etapa, inicio: x.inicio, fin: x.fin, fisico: x.avance, reportado: x.reportado ?? x.avance, programado,
              estado: estadoDe({ fisico: x.avance, programado }), proyectado: x.avance < 0.999 ? hasta[x.id] || null : null }
          }),
        }
      })
      .filter((a) => (!cuadrilla || a.cuadrilla === cuadrilla) && (!estado || a.estado === estado) && (!soloCriticas || a.critica))
    if (!actividades.length) continue
    const min = (k) => actividades.reduce((m, a) => (a[k] < m ? a[k] : m), actividades[0][k])
    const max = (k) => actividades.reduce((m, a) => (a[k] > m ? a[k] : m), actividades[0][k])
    grupos.push({ id: c.id, nombre: c.nombre, inicio: min('inicio'), fin: max('fin'), actividades })
  }
  return grupos
}

// Desde el lunes de la primera semana hasta después de lo último que se dibuja
export function rangoGantt({ actividades, termino, hasta }) {
  const primero = actividades.reduce((m, a) => (a.inicio < m ? a.inicio : m), actividades[0].inicio)
  const ultimo = [termino, ...actividades.map((a) => a.fin), ...Object.values(hasta)].filter(Boolean).reduce((m, f) => (f > m ? f : m))
  const lunes = sumarDias(primero, -((new Date(`${primero}T00:00:00Z`).getUTCDay() + 6) % 7))
  return { desde: lunes, dias: Math.ceil((dias(ultimo, lunes) + 8) / 7) * 7 }
}

export function mesesDe({ desde, dias: total }) {
  const meses = []
  for (let d = 0; d < total;) {
    const f = sumarDias(desde, d)
    const [y, m] = f.split('-').map(Number)
    const sigue = `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, '0')}-01`
    const n = Math.min(dias(sigue, f), total - d)
    meses.push({ clave: f.slice(0, 7), mes: m, anio: y, desde: d, dias: n })
    d += n
  }
  return meses
}
