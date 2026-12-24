// RF-PRO: la proyección usa las mismas reglas de cobro que el EDP y no promete imposibles
import { beforeAll, describe, expect, it } from 'vitest'
import { PLAN_BASE, adelantos, evaluar, prepararObra, pronosticar, recomendar } from '../src/proyeccion.js'

let s, obra, llamar
beforeAll(async () => {
  globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
  await (await import('../src/standalone/api.js')).install({ server: false })
  llamar = async (ruta, body) => (await window.fetch(ruta, body && { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })).json()
  s = await llamar('/api/state')
  obra = armar()
})
const armar = (extra = {}) => prepararObra({ steps: s.steps.map((x) => ({ ...x, ...s.valores[x.id] })), cuadrillas: s.cuadrillas, partidas: s.partidas, proyecto: s.proyecto, corte_anterior: s.corte_anterior, corte: s.edp.corte, ...extra })

describe('proyección de la obra', () => {
  it('todo lo que falta cobrar se reparte entre los cortes, igual que en el EDP', () => {
    const { pagos } = evaluar(obra)
    const previo = s.edp.lineas.reduce((a, l) => a + l.anterior * l.precio, 0)
    const total = s.partidas.reduce((a, p) => a + p.cantidad * p.precio, 0)
    const cubierto = s.steps.reduce((a, x) => a + s.valores[x.id].valor, 0)
    expect(cubierto).toBeLessThanOrEqual(total + 1)
    expect(Math.abs(pagos.reduce((a, p) => a + p.bruto, 0) + previo - cubierto)).toBeLessThan(100)
    expect(pagos[0].bruto).toBeGreaterThanOrEqual(s.edp.totales.bruto - 1)
  })
  it('sumar gente donde no está el atasco no adelanta el término', () => {
    const base = evaluar(obra)
    const critica = Object.entries(base.finCrew).sort((a, b) => b[1] - a[1])[0][0]
    const otra = obra.crews.find((c) => c.id !== critica).id
    expect(evaluar(obra, { ...PLAN_BASE, personas: { [critica]: 4 } }).dias).toBeLessThan(base.dias)
    expect(evaluar(obra, { ...PLAN_BASE, personas: { [otra]: 4 } }).dias).toBe(base.dias)
  })
  it('el plan recomendado cuesta menos que no hacer nada y sube la probabilidad de cumplir', () => {
    const plan = recomendar(obra)
    expect(evaluar(obra, plan).total).toBeLessThan(evaluar(obra).total)
    expect(pronosticar(obra, plan).a_tiempo).toBeGreaterThan(pronosticar(obra).a_tiempo)
  })
  it('es repetible y no propone horas extra a quien tiene un peligro grave', () => {
    expect(pronosticar(obra)).toEqual(pronosticar(obra))
    const plan = recomendar(obra, { sinHoras: obra.crews.map((c) => c.id) })
    expect(Object.values(plan.horas).some(Boolean)).toBe(false)
  })
  it('una tarea detenida no avanza mientras no se libera', () => {
    const abierta = s.steps.filter((x) => x.avance > 0 && x.avance < 1).map((x) => x.id)
    expect(evaluar(armar({ detenidas: abierta })).dias).toBeGreaterThanOrEqual(evaluar(obra).dias)
  })
  it('guardar el plan avisa a los capataces sin hablar de plata', async () => {
    const plan = { ...PLAN_BASE, cobrar: true }
    const suben = adelantos(obra, evaluar(obra), evaluar(obra, plan)).filter((t) => t.valor > 0).map((t) => t.id)
    const { avisados } = await llamar('/api/proyeccion/plan', { plan, termino: '2027-04-25', atraso: 30, prioridades: suben })
    expect(avisados.length).toBeGreaterThan(0)
    const nuevos = Object.values((await llamar('/api/state')).chats).map((c) => c.at(-1).texto).filter((t) => /pidió partir/.test(t))
    expect(nuevos.length).toBe(avisados.length)
    for (const t of nuevos) expect(t).not.toMatch(/\$|\bMM\b|\bEDP\b|estado de pago|cobr|monto|millones|pesos/i)
  })
})
