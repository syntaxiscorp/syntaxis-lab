// Qué hace sonar los teléfonos con la app cerrada: lo que hace oficina técnica, no lo que manda el capataz.
import { beforeAll, describe, expect, it } from 'vitest'
import { pendientesCapataz } from '../src/pendientes.js'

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
  expect(avisos[0]).toEqual({ aviso: 'pedido', chat: 'C2-D', n: 1 })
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

describe('número en el icono de la app', () => {
  const pedir = async (ruta, b, method = 'POST') => {
    const r = await window.fetch(ruta, { method, ...(b ? { body: JSON.stringify(b) } : {}) })
    expect(r.ok).toBe(true)
    return r.json()
  }
  const estado = () => pedir('/api/state', null, 'GET')
  const reportar = async (cuadrilla, texto) => {
    const fd = new FormData()
    for (const [k, v] of Object.entries({ cuadrilla, turno: 'D', texto })) fd.append(k, v)
    await window.__edpStream('/api/evidencia', fd, () => {})
  }

  it('un mensaje de oficina cuenta hasta que el capataz contesta, y baja sin sonar', async () => {
    await pedir('/api/reset')
    await pedir('/api/escenario', { id: 'documentos' })
    expect(pendientesCapataz(await estado(), 'C2-D')).toBe(0)
    avisos.length = 0
    await pedir('/api/pendiente/pedir', { chat: 'C2-D', texto: 'Hola. ¿Cómo va el montaje?' })
    expect(avisos).toEqual([{ aviso: 'pedido', chat: 'C2-D', n: 1 }])
    await reportar('C2', '¿Qué tareas me tocan hoy?')
    expect(pendientesCapataz(await estado(), 'C2-D')).toBe(0)
    expect(avisos.slice(1)).toEqual([{ aviso: 'numero', n: 0 }])
  })

  it('reiniciar la demo desde la web borra el número', async () => {
    await pedir('/api/escenario', { id: 'documentos' })
    await pedir('/api/edp/pedir-respaldo', { step_id: 'IWP-211-S5' })
    avisos.length = 0
    await pedir('/api/reset')
    expect(avisos).toEqual([{ aviso: 'numero', n: 0 }])
  })

  it('cuenta lo que espera respuesta y solo lo de ese capataz', () => {
    const s = {
      chats: { a: [{ de: 'agente', tipo: 'pedido', pedidos: [{}] }] }, // el documento ya cuenta por su pedido
      pedidos: [{ chat: 'a', estado: 'pedido' }, { chat: 'a', estado: 'recibido' }, { chat: 'b', estado: 'pedido' }],
      seguridad: [{ chat: 'a', estado: 'por_confirmar' }, { chat: 'a', estado: 'nuevo' }],
      evidencias: [
        { chat: 'a', step_id: '1', estado: 'rechazada' }, // la volvió a mandar
        { chat: 'a', step_id: '1', estado: 'pendiente' },
        { chat: 'a', step_id: '2', estado: 'rechazada' },
        { chat: 'a', step_id: '', estado: 'esperando_capataz' },
      ],
    }
    expect(pendientesCapataz(s, 'a')).toBe(4)
    expect(pendientesCapataz(s, 'b')).toBe(1)
    expect(pendientesCapataz(s, 'c')).toBe(0)
  })
})
