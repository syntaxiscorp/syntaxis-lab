// Cada pendiente lleva a su lugar, se le puede pedir a una cuadrilla sin hablar de plata, y el semáforo y los
// informes salen de las cifras del código
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { INFORMES } from '../src/informes.js'
import { borradorPedido, destinoDeAviso, hablaDePlata, irATarea, pendientes, semaforo } from '../src/pendientes.js'

let llamar
beforeAll(async () => {
  globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
  const m = await import('../src/standalone/api.js')
  await m.install({ server: false })
  llamar = async (ruta, body, metodo = 'POST') => {
    const r = await window.fetch(ruta, { method: metodo, ...(body ? { body: JSON.stringify(body) } : {}) })
    const j = await r.json()
    if (!r.ok) throw new Error(j.detail)
    return j
  }
})
const estado = () => llamar('/api/state', null, 'GET')
beforeEach(() => llamar('/api/reset'))

describe('a dónde lleva cada pendiente', () => {
  it('dice pendiente en singular y en plural', () => {
    expect([pendientes(1), pendientes(3)]).toEqual(['1 pendiente', '3 pendientes'])
  })

  it('todos los avisos de la revisión tienen un destino, también los amarillos', async () => {
    await llamar('/api/escenario', { id: 'documentos' })
    await llamar('/api/edp/generar', {})
    const s = await estado()
    expect(s.analisis_edp.alertas.some((a) => a.severidad !== 'alta')).toBe(true)
    for (const al of s.analisis_edp.alertas) {
      const d = destinoDeAviso(s, al)
      expect(d.ir.foco).toBeTruthy()
      if (d.falta) expect(s.validacion.lineas.flatMap((l) => l.documentos).map((x) => `doc-${x.step}`)).toContain(d.ir.foco)
    }
  })

  it('un aviso que nombra una tarea o un paquete lleva a esa tarea; uno de partida, a la partida', async () => {
    const s = await estado()
    const x = s.steps.find((y) => y.avance < 1)
    const aviso = (partida, mensaje) => destinoDeAviso(s, { partida, mensaje, accion: '' })
    expect(aviso(x.iwp, 'Conviene cerrarla').ir).toMatchObject({ rol: 'plan', iwp: x.iwp })
    expect(aviso(x.iwp, 'Conviene cerrarla').chat).toBe(`${x.cuadrilla}-D`)
    const l = s.edp.lineas.find((y) => y.monto > 0)
    expect(aviso(l.codigo, 'Ojo').ir).toEqual({ rol: 'ot', tab: 'edp', foco: `linea-${l.codigo}` })
    expect(aviso('General', 'Algo suelto').ir.foco).toBe('val-edp-h')
  })

  it('cada tarea del trisemanal existe en el programa', async () => {
    const s = await estado()
    for (const i of s.plan.trisemanal.semanas.flatMap((w) => w.items)) {
      const d = irATarea(i)
      expect(s.plan.actividades.some((a) => a.iwp === d.iwp)).toBe(true)
      expect(s.steps.some((x) => `step-${x.id}` === d.foco)).toBe(true)
    }
  })
})

describe('pedir a la cuadrilla', () => {
  it('el mensaje llega al chat del capataz, sin plata, y el aviso deja de contar como pendiente', async () => {
    await llamar('/api/edp/generar', {})
    let s = await estado()
    const al = s.analisis_edp.alertas[0]
    const antes = s.bandeja_total
    const texto = borradorPedido(s, { step: s.steps[0].id, chat: 'C1-D' })
    expect(hablaDePlata(texto)).toBe(false)
    const r = await llamar('/api/pendiente/pedir', { chat: 'C1-D', texto, aviso: al.mensaje })
    s = await estado()
    expect(s.chats['C1-D'].at(-1)).toMatchObject({ de: 'agente', texto })
    expect(s.analisis_edp.alertas[0].pedido.a).toBe(r.a)
    expect(s.bandeja_total).toBe(antes - 1)
  })

  it('no deja mandarle montos ni el estado de pago al capataz', async () => {
    for (const texto of ['Faltan $3 millones', 'Es para el EDP', 'Así podemos cobrar la partida', '  '])
      await expect(llamar('/api/pendiente/pedir', { chat: 'C1-D', texto })).rejects.toThrow()
    await expect(llamar('/api/pendiente/pedir', { chat: 'no-existe', texto: 'Hola' })).rejects.toThrow(/capataz/)
  })

  it('deja pasar palabras de obra que se parecen a las de plata', () => {
    for (const t of ['Revisa los pernos de 20 mm', '¿Llegó el cable de cobre?', 'Anota los pesos de las vigas', 'Se aprecia bien'])
      expect(hablaDePlata(t)).toBe(false)
    for (const t of ['Son 20 MM', 'para cobrarla', 'el cobro', '500 pesos', 'el precio']) expect(hablaDePlata(t)).toBe(true)
  })

  it('volver a revisar no reabre lo pedido ni lo visto, y el aviso se cierra cuando llega el documento', async () => {
    await llamar('/api/escenario', { id: 'documentos' })
    await llamar('/api/edp/generar', {})
    let s = await estado()
    const [uno, dos] = s.analisis_edp.alertas.filter((a) => a.step)
    await llamar('/api/edp/pedir-respaldo', { step_id: uno.step })
    await llamar('/api/pendiente/listo', { aviso: dos.mensaje })
    const antes = (await estado()).bandeja_total
    await llamar('/api/edp/generar', {})
    s = await estado()
    expect(s.bandeja_total).toBe(antes)
    const aviso = () => s.analisis_edp.alertas.find((a) => a.step === uno.step)
    expect(aviso().pedido.a).toBeTruthy()
    const fd = new FormData()
    fd.append('step_id', uno.step)
    fd.append('archivo', new File(['%PDF-1.4'], 'protocolo.pdf', { type: 'application/pdf' }))
    await window.fetch('/api/edp/documento', { method: 'POST', body: fd })
    s = await estado()
    expect(aviso().lista).toBe(true)
  })

  it('un aviso visto sale de la bandeja', async () => {
    await llamar('/api/edp/generar', {})
    const s = await estado()
    await llamar('/api/pendiente/listo', { aviso: s.analisis_edp.alertas[0].mensaje })
    expect((await estado()).bandeja_total).toBe(s.bandeja_total - 1)
  })
})

describe('semáforo e informes', () => {
  it('el pago se pone rojo si faltan documentos que bloquean una partida', async () => {
    await llamar('/api/escenario', { id: 'documentos' })
    const s = await estado()
    const [pago, avance, seguridad] = semaforo(s)
    expect(pago.nivel).toBe(s.validacion.resumen.bloqueadas ? 'critico' : 'atencion')
    expect(pago.ir.foco).toMatch(/^doc-/)
    expect(avance.nivel).not.toBe('bien') // la obra de la demo va atrasada
    expect(seguridad.nivel).toBe('bien')
  })

  it('si lo que falta es avance, el semáforo nombra la tarea y no habla de plata bloqueada', async () => {
    await llamar('/api/escenario', { id: 'fisico' })
    const [pago] = semaforo(await estado())
    expect(pago).toMatchObject({ nivel: 'atencion', ir: { foco: 'linea-EL-02' } })
    expect(pago.frase).toMatch(/^Falta terminar/)
  })

  it('lo aprobable hoy no incluye partidas sin sus documentos', async () => {
    await llamar('/api/escenario', { id: 'documentos' })
    const { edp } = await estado()
    expect(edp.faltantes.length).toBeGreaterThan(0)
    const sinDocs = edp.lineas.filter((l) => l.faltantes.length).reduce((a, l) => a + l.monto, 0)
    expect(edp.totales.aprobable_hoy).toBe(edp.totales.bruto - sinDocs)
  })

  it('cada informe se arma como PDF', async () => {
    const s = await estado()
    for (const inf of INFORMES) {
      const b = await inf.crear(s)
      expect(new TextDecoder().decode((await b.arrayBuffer()).slice(0, 5))).toBe('%PDF-')
    }
  })
})
