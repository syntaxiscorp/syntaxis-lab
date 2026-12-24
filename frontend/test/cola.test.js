// Sin internet el reporte del capataz queda guardado y sale solo, una vez y en orden, cuando vuelve la señal
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { crearCola, desempaquetar, empaquetar } from '../src/standalone/cola.js'

const reporte = (texto, archivo) => {
  const fd = new FormData()
  fd.append('cuadrilla', 'C4')
  fd.append('turno', 'D')
  fd.append('texto', texto)
  if (archivo) fd.append('fotos', archivo)
  return fd
}

describe('cola de envío', () => {
  it('guarda archivos y los devuelve iguales', async () => {
    const f = new File([new Uint8Array([1, 2, 3])], 'foto.jpg', { type: 'image/jpeg' })
    const v = desempaquetar(await empaquetar(reporte('hola', f))).get('fotos')
    expect([v.name, v.type, [...new Uint8Array(await v.arrayBuffer())]]).toEqual(['foto.jpg', 'image/jpeg', [1, 2, 3]])
  })

  it('espera sin señal, sobrevive a cerrar la app y manda en orden', async () => {
    let senal = false
    const enviados = []
    const nueva = () =>
      crearCola({ haySenal: async () => senal, mandar: async (fd) => enviados.push([fd.get('texto'), fd.get('hora')]) })
    const a = nueva()
    await a.agregar(reporte('uno'), '10:00')
    await a.agregar(reporte('dos'), '10:05')
    await a.vaciar()
    expect(enviados).toEqual([])
    expect(a.estado()).toMatchObject({ sinSenal: true, enviando: null })
    const b = nueva() // se abrió de nuevo
    await b.lista
    expect(b.estado().pendientes.map((p) => p.texto)).toEqual(['uno', 'dos'])
    senal = true
    await Promise.all([b.vaciar(), b.vaciar()])
    expect(enviados).toEqual([
      ['uno', '10:00'],
      ['dos', '10:05'],
    ])
    expect(b.estado().pendientes).toEqual([])
    const c = nueva()
    await c.lista
    expect(c.estado().pendientes).toEqual([])
  })

  it('un corte lo deja en la cola; otra falla lo conserva sin reintentar hasta que lo pidan', async () => {
    let falla = Object.assign(new Error('corte'), { sinRed: true })
    const mandar = vi.fn(async () => {
      if (falla) throw falla
    })
    const nueva = () => crearCola({ haySenal: async () => true, mandar })
    const q = nueva()
    await q.agregar(reporte('x'), '10:00')
    await q.vaciar()
    expect(q.estado()).toMatchObject({ sinSenal: true, pendientes: [{ texto: 'x', fallo: undefined }] })
    falla = new Error('límite de uso')
    await q.vaciar()
    await q.vaciar()
    expect(mandar).toHaveBeenCalledTimes(2)
    const otra = nueva() // sigue ahí al abrir de nuevo
    await otra.lista
    expect(otra.estado().pendientes[0].fallo).toBe('límite de uso')
    falla = null
    await otra.reintentar(otra.estado().pendientes[0].id)
    expect(mandar).toHaveBeenCalledTimes(3)
    expect(otra.estado().pendientes).toEqual([])
  })

  it('lo que otra pestaña ya mandó no se manda de nuevo, y cada sala tiene su cola', async () => {
    const enviados = []
    let senal = false
    const nueva = (sala) =>
      crearCola({ sala, haySenal: async () => senal, mandar: async (fd) => enviados.push(fd.get('texto')) })
    const a = nueva('a'),
      b = nueva('a'),
      c = nueva('c')
    await a.agregar(reporte('una vez'), '10:00')
    await Promise.all([b.vaciar(), c.vaciar()])
    expect(b.estado().pendientes).toHaveLength(1)
    expect(c.estado().pendientes).toHaveLength(0)
    senal = true
    await a.vaciar()
    await b.vaciar()
    expect(enviados).toEqual(['una vez'])
  })
})

describe('reporte de la cola en la obra', () => {
  let red, m
  const respuesta = {
    resultado: 'consulta',
    step_id: '',
    avance_reportado: 0,
    confianza: 1,
    candidatos: [],
    alternativas: [],
    sugerencias: [],
    causa: '',
    razon: '',
    respuesta: 'Listo',
  }
  beforeAll(async () => {
    red = 'ok'
    globalThis.document = {}
    globalThis.window = Object.assign(new EventTarget(), {
      fetch: async (u) => {
        if (red === 'corte') throw new TypeError('Failed to fetch')
        if (u.endsWith('/api/settings'))
          return Response.json({ has_key: true, sin_estado: true, model: 'm', effort: 'low' })
        return new Response(`data: ${JSON.stringify({ type: 'done', text: JSON.stringify(respuesta), meta: {} })}\n\n`)
      },
    })
    m = await import('../src/standalone/api.js')
    await m.install({ server: true })
  })
  beforeEach(() => {
    red = 'ok'
  })
  const chat = async () => (await (await window.fetch('/api/state')).json()).chats['C4-D']
  const mandar = (id, texto) => {
    const fd = reporte(texto)
    fd.append('cola', id)
    fd.append('hora', '09:15')
    return window.__edpStream('/api/evidencia', fd, () => {})
  }

  it('un corte no deja el mensaje a medias, y al reintentar entra una sola vez con su hora', async () => {
    const antes = (await chat()).length
    red = 'corte'
    await expect(mandar('q1', 'terminamos')).rejects.toMatchObject({ sinRed: true })
    expect(await chat()).toHaveLength(antes)
    red = 'ok'
    await mandar('q1', 'terminamos')
    await mandar('q1', 'terminamos')
    const c = await chat()
    expect(c).toHaveLength(antes + 2)
    expect(c.at(-2)).toMatchObject({ de: 'capataz', hora: '09:15', texto: 'terminamos' })
    expect(c.at(-1).texto).toBe('Listo')
  })

  it('lo hecho sin conexión llega a los demás al volver, y un reinicio de la demo manda', async () => {
    const { empacar, desempacar } = await import('../src/standalone/vivo.js')
    const otro = new BroadcastChannel('rito-vivo-obra-demo')
    const oidos = []
    otro.onmessage = (e) => oidos.push(e.data)
    const esperar = () => new Promise((r) => setTimeout(r, 60))
    const yo = async () => {
      otro.postMessage({ tipo: 'hola', de: 'web' })
      await new Promise((r) => setTimeout(r, 900))
      return oidos.find((m) => m.tipo === 'estado')?.de
    }
    const de = await yo()
    oidos.length = 0
    otro.postMessage({ tipo: 'estado', de: 'web', para: de, escenario: 'fisico', p: empacar([]) })
    await esperar()
    const mio = oidos.filter((m) => m.tipo === 'parche').flatMap((m) => desempacar(m.p))
    const mandado = mio.find((o) => o.k === 'chats' && o.sub === 'C4-D')
    expect(mandado.up.map((x) => x.texto)).toEqual(['terminamos', 'Listo'])
    otro.postMessage({ tipo: 'reset', de: 'web', escenario: 'fisico', reinicio: Date.now() })
    await esperar()
    expect((await chat()).some((x) => x.texto === 'terminamos')).toBe(false)
    otro.close()
  })
})
