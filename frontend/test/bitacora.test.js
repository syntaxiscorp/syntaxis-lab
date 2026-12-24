import { beforeEach, describe, expect, it, vi } from 'vitest'
import { filtrar, porDia, tipoDeArchivo } from '../src/bitacora.js'
import { crearBitacora } from '../src/standalone/bitacora.js'

const r = (x) => ({ id: '1', t: 0, capataz: 'C4-D', texto: '', voz: '', segundos: 0, archivos: [], ...x })

describe('bitácora de terreno', () => {
  it('filtra por capataz, tipo y palabras, sin importar tildes', () => {
    const a = r({ id: 'a', voz: 'Terminé las luminarias', segundos: 4, archivos: [{ tipo: 'image/jpeg' }] })
    const b = r({ id: 'b', capataz: 'C2-D', texto: 'falta el informe', archivos: [{ tipo: 'video/mp4' }] })
    const ids = (f) => filtrar([a, b], f).map((x) => x.id)
    expect(ids({})).toEqual(['a', 'b'])
    expect(ids({ capataz: 'C2-D' })).toEqual(['b'])
    expect([ids({ tipo: 'foto' }), ids({ tipo: 'video' }), ids({ tipo: 'audio' }), ids({ tipo: 'texto' })]).toEqual([
      ['a'],
      ['b'],
      ['a'],
      ['b'],
    ])
    expect(ids({ buscar: 'termine LUMIN' })).toEqual(['a'])
  })
  it('agrupa por día', () => {
    const hoy = new Date(2026, 11, 24, 15)
    const d = porDia([r({ t: +hoy }), r({ t: +hoy - 1000 }), r({ t: +hoy - 86400000 })], hoy)
    expect(d.map((x) => [x.titulo.split(',')[0], x.reportes.length])).toEqual([
      ['Hoy', 2],
      ['Ayer', 1],
    ])
  })

  let pedidos, estado, tiene
  const vaciado = () => new Promise((r) => setTimeout(r, 50))
  const crear = (sala) =>
    crearBitacora({
      sala,
      haySenal: async () => estado !== 'sin red',
      pedir: vi.fn(async (_, { body }) => {
        pedidos.push(Object.fromEntries(body.entries()))
        if (estado === 'caido') return new Response('', { status: 503 })
        return new Response(JSON.stringify({ ok: true, tiene }), { status: estado === 'no existe' ? 404 : 200 })
      }),
    })
  const reporte = () => {
    const fd = new FormData()
    fd.append('cuadrilla', 'C4')
    fd.append('turno', 'D')
    fd.append('texto', 'listo')
    fd.append('adjuntos', new File(['x'], 'v.mp4', { type: 'video/mp4' }))
    return fd
  }
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    pedidos = []
    estado = 'bien'
    tiene = []
  })
  it('manda el reporte y después cada archivo', async () => {
    await crear('s1').anotar('id1', reporte())
    await vaciado()
    expect(pedidos).toHaveLength(2)
    expect(pedidos[0]).toMatchObject({ sala: 's1', id: 'id1', capataz: 'C4-D', texto: 'listo', total: '1' })
    expect(pedidos[1]).toMatchObject({ id: 'id1', n: '0' })
    expect(pedidos[1].archivo.name).toBe('v.mp4')
  })
  it('un reporte que falla no frena a los demás y se intenta después, sin repetir archivos', async () => {
    const b = crear('s2')
    estado = 'caido'
    await b.anotar('id2', reporte())
    await vaciado()
    estado = 'bien'
    pedidos = []
    await b.anotar('id3', reporte())
    await vaciado()
    expect(pedidos.map((p) => p.id)).toEqual(['id3', 'id3'])
    pedidos = []
    tiene = [0]
    await b.repetirFallidos()
    expect(pedidos.map((p) => p.id)).toEqual(['id2'])
  })
  it('sin señal espera', async () => {
    const b = crear('s4')
    estado = 'sin red'
    await b.anotar('id4', reporte())
    await vaciado()
    expect(pedidos).toHaveLength(0)
    estado = 'bien'
    await b.revisar()
    expect(pedidos).toHaveLength(2)
  })
  it('sin el servicio no insiste', async () => {
    const b = crear('s3')
    estado = 'no existe'
    await b.anotar('id3', reporte())
    await vaciado()
    await b.revisar()
    await b.repetirFallidos()
    expect(pedidos).toHaveLength(1)
  })
  it('lo que el navegador no abre se ofrece para descargar', () => {
    expect(['image/heic', 'video/3gpp', 'image/jpeg'].map((tipo) => tipoDeArchivo({ tipo }))).toEqual([
      'documento',
      'documento',
      'foto',
    ])
  })
})
