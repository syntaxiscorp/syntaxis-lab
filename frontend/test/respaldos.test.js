// El mandante valida mirando los respaldos: las fotos y los PDF tienen que llegarle, aunque pesen
import { beforeAll, describe, expect, it } from 'vitest'
import { completar, desempacar, empacar, partir, pesoDe } from '../src/standalone/vivo.js'

describe('archivos pesados entre equipos', () => {
  const foto = (c, n) => `data:image/jpeg;base64,${c.repeat(n)}`
  it('lo que no cabe viaja después y queda en su lugar', () => {
    const s = { a: [{ id: 1, imagenes: [foto('a', 900), foto('b', 900)] }], b: { url: `data:application/pdf;base64,${'c'.repeat(900)}` } }
    const { p, extras } = partir(empacar(s), 1500)
    expect(extras.length).toBe(2)
    expect(pesoDe(p)).toBeLessThan(1600)
    const llego = desempacar(p)
    expect(llego.b.url).toMatch(/^falta:/)
    for (const x of extras) completar(llego, x)
    expect(llego).toEqual(s)
  })
  it('si cabe, va en un solo mensaje', () => {
    expect(partir(empacar({ x: foto('a', 10) }), 1500).extras).toEqual([])
  })
})

describe('respaldos de la partida', () => {
  let llamar
  beforeAll(async () => {
    globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
    await (await import('../src/standalone/api.js')).install({ server: false })
    llamar = async (ruta, body) => {
      const r = await window.fetch(ruta, body ? { method: 'POST', body } : {})
      const j = await r.json()
      if (!r.ok) throw new Error(j.detail)
      return j
    }
  })
  it('el PDF que carga oficina técnica se puede abrir desde la partida', async () => {
    const antes = await llamar('/api/state')
    const l = antes.edp.lineas.find((x) => x.respaldos.length)
    const fd = new FormData()
    fd.append('step_id', l.respaldos[0].step)
    fd.append('archivo', new File(['%PDF-1.4 prueba'], 'protocolo.pdf', { type: 'application/pdf' }))
    await llamar('/api/edp/documento', fd)
    const r = (await llamar('/api/state')).edp.lineas.find((x) => x.codigo === l.codigo).respaldos[0]
    expect(r.archivos).toEqual([{ nombre: 'protocolo.pdf', tipo: 'pdf', url: `data:application/pdf;base64,${btoa('%PDF-1.4 prueba')}` }])
  })
})
