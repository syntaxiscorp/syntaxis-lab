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
  it('los documentos que trae la demo se abren como PDF, y lo que registra una persona no recibe uno de ejemplo', async () => {
    const { ejemploPdf } = await import('../src/edpZip.js')
    const s = await llamar('/api/state')
    const con = s.edp.lineas.flatMap((l) => l.respaldos).filter((r) => r.ejemplos.length)
    expect(con.length).toBeGreaterThan(0)
    for (const r of con) for (const d of r.ejemplos) expect(await ejemploPdf(s, { step: r.step, documento: d }).slice(0, 5).text()).toBe('%PDF-')
    const f = s.validacion.lineas.flatMap((l) => l.documentos)[0]
    if (!f) return
    const fd = new FormData()
    fd.append('step_id', f.step)
    fd.append('archivo', new File(['%PDF-1.4 real'], 'real.pdf', { type: 'application/pdf' }))
    await llamar('/api/edp/documento', fd)
    const r = (await llamar('/api/state')).edp.lineas.flatMap((l) => l.respaldos).find((x) => x.step === f.step)
    expect(r.docs).toContain(f.documento)
    expect(r.ejemplos).toEqual([])
    expect(r.archivos.at(-1).nombre).toBe('real.pdf')
  })
  it('los documentos del contrato que están al día se pueden abrir, y el que falta no', async () => {
    const { ejemploPdf } = await import('../src/edpZip.js')
    const s = await llamar('/api/state')
    for (const c of s.cumplimiento) {
      expect(c.ejemplo).toBe(c.estado === 'ok')
      if (c.ejemplo) expect(ejemploPdf(s, { id: c.id }).size).toBeGreaterThan(1000)
    }
  })
  it('la carpeta del EDP lleva el PDF que cargó una persona, no el de ejemplo', async () => {
    const { edpZip } = await import('../src/edpZip.js')
    const { unzipSync } = await import('fflate')
    const r = (await llamar('/api/state')).edp.lineas.flatMap((l) => l.respaldos).find((x) => x.docs.length === 1)
    const fd = new FormData()
    fd.append('step_id', r.step)
    fd.append('archivo', new File(['%PDF-1.4 el de verdad'], 'verdadero.pdf', { type: 'application/pdf' }))
    await llamar('/api/edp/documento', fd)
    const zip = unzipSync(new Uint8Array(await (await edpZip(await llamar('/api/state'))).arrayBuffer()))
    const nombre = Object.keys(zip).find((n) => n.includes(`/${r.step}-`) && n.endsWith('.pdf'))
    expect(new TextDecoder().decode(zip[nombre])).toBe('%PDF-1.4 el de verdad')
  })
})
