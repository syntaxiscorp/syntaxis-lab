// El agente del BIM cuenta elementos; el código los pinta. Las cuentas tienen que calzar con el modelo
import { describe, expect, it } from 'vitest'
import D from '../src/standalone/seed.json'
import { elementosDe, piezasMontadas } from '../src/elementos.js'

describe('elementos del modelo', async () => {
  globalThis.window ||= Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
  const { piezas } = await import('../src/Bim.jsx')
  it.each(D.IWPS.map((i) => [i[0], i[3]]))('%s: los elementos suman las piezas dibujadas', (id, partida) => {
    expect(elementosDe(id).reduce((a, g) => a + g.total * g.piezas, 0)).toBe(piezas(id, partida, 0).length)
  })
  it('pinta solo lo montado', () => {
    expect(piezasMontadas('IWP-111', [6, 0]).filter(Boolean).length).toBe(6)
    expect(piezasMontadas('IWP-122', [2]).filter(Boolean).length).toBe(6)
  })
})

describe('sin IA no se marca nada solo', () => {
  it('todo queda por confirmar y confirmar respeta el total', async () => {
    globalThis.window = Object.assign(new EventTarget(), { fetch: async () => new Response('{}') })
    await (await import('../src/standalone/api.js')).install({ server: false })
    const llamar = async (ruta, body) => (await window.fetch(ruta, body && { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })).json()
    const antes = await llamar('/api/state')
    await llamar('/api/bim/analizar', {})
    let s = await llamar('/api/state')
    expect(s.montaje.length).toBeGreaterThan(0)
    expect(s.montaje.every((m) => m.estado === 'por_confirmar')).toBe(true)
    const m = s.montaje[0]
    await llamar(`/api/bim/confirmar/${m.id}`, { montados: m.grupos.map(() => 999) })
    s = await llamar('/api/state')
    expect(s.montaje.find((x) => x.id === m.id).grupos.every((g) => g.montados === g.total)).toBe(true)
    expect(s.edp.totales).toEqual(antes.edp.totales)
    expect(s.kpis.avance_real).toBe(antes.kpis.avance_real)
  })
})
