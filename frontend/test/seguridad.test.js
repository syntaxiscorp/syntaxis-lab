// RF-SEG: avisos de seguridad desde terreno
import { beforeAll, describe, expect, it } from 'vitest'
import { cuidado, detectar } from '../src/standalone/seguridad.js'

describe('reconoce un aviso de seguridad', () => {
  it.each([
    ['Un compañero se cayó del andamio', 'accidente'], ['el soldador se quemó la mano', 'accidente'], ['me corté con el esmeril', 'accidente'],
    ['casi se cae una viga, no hubo lesionados', 'casi'], ['se soltó una eslinga', 'casi'], ['por poco le pega la carga', 'casi'],
    ['falta la baranda en el nivel 6', 'riesgo'], ['están trabajando sin arnés', 'riesgo'], ['hay una fuga de aceite', 'riesgo'],
    ['terminamos el apernado y torque', ''], ['instalamos las barandas del nivel 6', ''], ['se cortó la luz, no pudimos avanzar', ''],
    ['¿qué riesgos tiene mi tarea?', ''], ['no pudimos avanzar por lluvia', ''], ['listas las vigas del eje B izadas', ''], ['casi terminamos las bandejas', ''],
  ])('%s → %s', (t, tipo) => expect(detectar(t)).toBe(tipo))
  it('el cuidado del izaje avisa del viento', () => {
    expect(cuidado('Izaje y montaje', 'rachas de viento de 25 km/h desde las 15:00')).toMatch(/señalero.*desde las 15:00/)
  })
})

describe('una tarea detenida solo parte con las dos confirmaciones', () => {
  let llamar, estado
  beforeAll(async () => {
    globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
    await (await import('../src/standalone/api.js')).install({ server: false })
    llamar = async (ruta, body) => {
      const opts = body instanceof FormData ? { method: 'POST', body } : body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}
      const r = await window.fetch(ruta, opts), j = await r.json()
      if (!r.ok) throw new Error(j.detail)
      return j
    }
    estado = () => llamar('/api/state')
  })
  const manda = (texto, extra = {}) => {
    const fd = new FormData()
    for (const [k, v] of Object.entries({ cuadrilla: 'C1', turno: 'D', texto, ...extra })) fd.append(k, v)
    return llamar('/api/evidencia', fd)
  }
  it('recorre el aviso completo', async () => {
    const tarea = (await estado()).tareas_hoy.C1[0]
    await manda('Eslinga dañada en la grúa', { seguridad: JSON.stringify({ tipo: 'riesgo', ahora: true, detener: true, step_id: tarea.id }) })
    let s = await estado()
    const id = s.seguridad[0].id
    expect(s.seguridad[0]).toMatchObject({ estado: 'nuevo', grave: true, detenida: true })
    expect(s.tareas_hoy.C1.find((t) => t.id === tarea.id).detenida).toBe(true)
    // El avance de una tarea detenida nunca se valida solo
    await expect(llamar(`/api/seguridad/terreno/${id}`, { accion: 'confirmar' })).rejects.toThrow(/todavía no/)
    await expect(llamar(`/api/seguridad/oficina/${id}`, { accion: 'controlado', medida: ' ' })).rejects.toThrow(/Falta/)
    await llamar(`/api/seguridad/oficina/${id}`, { accion: 'tomar', responsable: 'Prevención' })
    await llamar(`/api/seguridad/oficina/${id}`, { accion: 'controlado', medida: 'Se cambió la eslinga' })
    s = await estado()
    expect(s.tareas_hoy.C1.find((t) => t.id === tarea.id).detenida).toBe(true)
    await llamar(`/api/seguridad/terreno/${id}`, { accion: 'sigue' })
    expect((await estado()).seguridad[0].estado).toBe('nuevo')
    await llamar(`/api/seguridad/oficina/${id}`, { accion: 'controlado', medida: 'Se cambió la eslinga y se probó' })
    await llamar(`/api/seguridad/terreno/${id}`, { accion: 'confirmar' })
    s = await estado()
    expect(s.seguridad[0].estado).toBe('cerrado')
    expect(s.tareas_hoy.C1.find((t) => t.id === tarea.id).detenida).toBe(false)
  })
  it('una persona lesionada: primero pedir ayuda, y el contador de días se detiene', async () => {
    await manda('un compañero se cayó del andamio')
    const s = await estado()
    expect(s.chats['C1-D'].at(-1).texto).toMatch(/Primero la persona.*131/s)
    expect(s.warroom.tiles.find((t) => t.nombre === 'Días sin accidentes CTP').valor).toBe('En revisión')
  })
})

describe('lo que pasa después del aviso', () => {
  it('cambiar el responsable no quita la confirmación, y visto queda registrado', async () => {
    globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
    const { install } = await import('../src/standalone/api.js')
    await install({ server: false })
    const llamar = async (ruta, b) => (await window.fetch(ruta, b && { method: 'POST', body: b instanceof FormData ? b : JSON.stringify(b), headers: b instanceof FormData ? {} : { 'Content-Type': 'application/json' } })).json()
    await llamar('/api/reset', {})
    let s = await llamar('/api/state')
    const st = s.tareas_hoy.C1[0]
    const fd = new FormData()
    for (const [k, v] of Object.entries({ cuadrilla: 'C1', turno: 'D', texto: 'Andamio suelto', seguridad: JSON.stringify({ tipo: 'riesgo', ahora: true, detener: true, step_id: st.id }) })) fd.append(k, v)
    await llamar('/api/evidencia', fd)
    const caso = async () => (await llamar('/api/state')).seguridad[0]
    const c = await caso()
    expect((await llamar('/api/state')).chats['C1-D'].at(-1).texto).not.toMatch(/ya le avisé/i)
    await llamar('/api/seguridad/visto', { ids: [String(c.id)] })
    expect((await caso()).visto).toBeTruthy()
    await llamar(`/api/seguridad/oficina/${c.id}`, { accion: 'controlado', medida: 'Se afianzó' })
    await llamar(`/api/seguridad/oficina/${c.id}`, { accion: 'tomar', responsable: 'Prevención' })
    expect((await caso()).estado).toBe('por_confirmar')
    await llamar(`/api/seguridad/terreno/${c.id}`, { accion: 'sigue' })
    expect(await caso()).toMatchObject({ estado: 'nuevo', sigue: true, visto: '', detenida: true })
  })
})
