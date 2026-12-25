// RF-PRG-01, 06, 07 y 10: la carta muestra el programa completo, con el avance que llega de terreno
import { beforeAll, describe, expect, it } from 'vitest'
import { armarGantt, estadoDe, mesesDe, rangoGantt } from '../src/gantt.js'
import { criticas, dias, evaluar, prepararObra, simular, sumarDias } from '../src/proyeccion.js'

let s, obra, hasta
beforeAll(async () => {
  globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
  await (await import('../src/standalone/api.js')).install({ server: false })
  s = await (await window.fetch('/api/state')).json()
  obra = prepararObra({ steps: s.steps.map((x) => ({ ...x, ...s.valores[x.id] })), cuadrillas: s.cuadrillas, partidas: s.partidas, proyecto: s.proyecto, corte_anterior: s.corte_anterior, corte: s.edp.corte })
  hasta = Object.fromEntries(simular(obra).tareas.filter((t) => t.hasta != null).map((t) => [t.id, sumarDias(s.proyecto.hoy, t.hasta)]))
})
const armar = (x = {}) => armarGantt({ plan: s.plan, steps: s.steps, rollup: s.rollup, hoy: s.proyecto.hoy, hasta, ...x }).flatMap((g) => g.actividades)

describe('carta Gantt', () => {
  it('trae todas las actividades y sus steps', () => {
    expect(armar().map((a) => a.id).sort()).toEqual(s.plan.actividades.map((a) => a.iwp).sort())
    expect(armar().flatMap((a) => a.steps).length).toBe(s.steps.length)
  })
  it('los filtros se combinan', () => {
    const r = armar({ cuadrilla: 'C1', estado: 'atrasado' })
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((a) => a.cuadrilla === 'C1' && a.estado === 'atrasado')).toBe(true)
  })
  it('el rango parte un lunes, son semanas enteras y cabe todo', () => {
    const r = rangoGantt({ actividades: s.plan.actividades, termino: s.proyecto.termino_contractual, hasta })
    expect(new Date(`${r.desde}T00:00:00Z`).getUTCDay()).toBe(1)
    expect(r.dias % 7).toBe(0)
    expect(sumarDias(r.desde, r.dias) > evaluar(obra).termino).toBe(true)
    expect(mesesDe(r).reduce((a, m) => a + m.dias, 0)).toBe(r.dias)
  })
  it('lo último que termina es de una actividad que mueve la obra, y no todas la mueven', () => {
    const c = criticas(obra)
    const ultima = armar().filter((a) => a.proyectado).sort((a, b) => dias(b.proyectado, a.proyectado))[0]
    expect(c.has(ultima.id)).toBe(true)
    expect(c.size).toBeLessThan(armar().filter((a) => a.fisico < 1).length)
  })
  it('una actividad terminada no se proyecta ni se marca atrasada', () => {
    expect(armar().find((a) => a.fisico >= 0.999)).toMatchObject({ estado: 'hecho', proyectado: null })
    expect(estadoDe({ fisico: 0.5, programado: 0.52 })).toBe('curso')
  })
})
