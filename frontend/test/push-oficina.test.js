// Qué hace sonar los teléfonos con la app cerrada: lo que hace oficina técnica, no lo que manda el capataz.
import { beforeAll, expect, it } from 'vitest'

const avisos = []
beforeAll(async () => {
  globalThis.document = {}
  globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
  const m = await import('../src/standalone/api.js')
  await m.install({ server: false })
  window.__ritoPush = async (d) => avisos.push(d)
})

it('pedir documentos avisa a los teléfonos, sin mandar textos', async () => {
  const pedir = (ruta, b) => window.fetch(ruta, { method: 'POST', body: JSON.stringify(b) })
  await pedir('/api/escenario', { id: 'documentos' })
  expect(avisos).toEqual([]) // cambiar de escenario no es un aviso
  expect((await pedir('/api/edp/pedir-respaldo', { step_id: 'IWP-211-S5' })).ok).toBe(true)
  expect(avisos).toHaveLength(1)
  expect(avisos[0]).toEqual({ aviso: 'pedido', chat: 'C2-D' })
})

it('lo que reporta el capataz no avisa', async () => {
  avisos.length = 0
  const fd = new FormData()
  fd.append('cuadrilla', 'C4')
  fd.append('turno', 'D')
  fd.append('texto', 'terminamos la instalación de luminarias del techo')
  await window.__edpStream('/api/evidencia', fd, () => {})
  expect(avisos).toEqual([])
})
