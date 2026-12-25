// La campana, los filtros y el buscador salen de los mismos datos que las pantallas
import { beforeAll, describe, expect, it } from 'vitest'
import { buscarEn, coincide, indice } from '../src/buscar.js'
import { listaPendientes, notificaciones } from '../src/pendientes.js'

let llamar
const estado = () => llamar('/api/state', null, 'GET')
beforeAll(async () => {
  globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
  const m = await import('../src/standalone/api.js')
  await m.install({ server: false })
  llamar = async (ruta, body, metodo = 'POST') => {
    const r = await window.fetch(ruta, { method: metodo, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) })
    const j = await r.json()
    if (!r.ok) throw new Error(j.detail)
    return j
  }
  await llamar('/api/escenario', { id: 'documentos' })
  const l = (await estado()).edp.lineas.find((x) => x.monto > 0)
  await llamar(`/api/edp/linea/${l.codigo}`, { accion: 'respaldo', comentario: 'Falta la foto de la placa' })
  await llamar('/api/edp/generar', {})
  const fd = new FormData()
  fd.append('cuadrilla', 'C1')
  fd.append('turno', 'D')
  fd.append('texto', 'No pudimos avanzar hoy por lluvia')
  await window.__edpStream('/api/evidencia', fd, () => {})
})

describe('bandeja y campana', () => {
  it('lo que lista la bandeja calza con el contador, también después de pedir algo', async () => {
    let s = await estado()
    expect(new Set(listaPendientes(s).map((x) => x.tipo)).size).toBeGreaterThanOrEqual(4)
    expect(listaPendientes(s).filter((x) => !x.espera)).toHaveLength(s.bandeja_total)
    await llamar('/api/pendiente/pedir', { chat: 'C1-D', texto: '¿Cómo siguen?', cnc: s.cnc[0].id })
    s = await estado()
    expect(listaPendientes(s).filter((x) => !x.espera)).toHaveLength(s.bandeja_total)
    expect(new Set(listaPendientes(s).map((x) => x.id)).size).toBe(listaPendientes(s).length)
  })

  it('cada notificación tiene un destino, y el mandante solo recibe las suyas', async () => {
    const s = await estado()
    for (const x of notificaciones(s, 'ot')) expect(x.ir.foco).toBeTruthy()
    const suyas = notificaciones(s, 'mandante')
    expect(suyas.length).toBeGreaterThan(0)
    for (const x of suyas) expect(x.ir.rol).toBe('mandante')
  })
})

describe('buscador', () => {
  it('ignora tildes, mayúsculas y el orden de las palabras', () => {
    expect(coincide('TOPOGRAFICO protocolo', 'Protocolo topográfico')).toBe(true)
    expect(coincide('', 'algo')).toBe(true)
    expect(coincide('grúa', 'Protocolo')).toBe(false)
  })

  it('encuentra tareas, partidas, capataces y documentos; al mandante no le muestra las tareas', async () => {
    const s = await estado()
    const todo = indice(s, 'ot')
    expect(new Set(todo.map((x) => x.clave)).size).toBe(todo.length)
    for (const q of ['vigas eje b', 'E-01', 'pedro soto', 'F30-1', 'protocolo torque']) expect(buscarEn(todo, q).length, q).toBeGreaterThan(0)
    for (const x of todo) expect(x.ir?.foco || x.archivo).toBeTruthy()
    const enValidacion = s.validacion.lineas.map((l) => `linea-${l.codigo}`)
    for (const x of todo.filter((y) => y.ir?.foco.startsWith('linea-'))) expect(enValidacion).toContain(x.ir.foco)
    expect(buscarEn(todo, 'E-02')[0].ir.foco).toMatch(/^act-/)
    expect(buscarEn(indice(s, 'mandante'), 'torque')[0].ir.foco).toBe('mand-E-01')
    expect(new Set(indice(s, 'mandante').map((x) => x.grupo))).toEqual(new Set(['Partidas', 'Documentos']))
  })
})
