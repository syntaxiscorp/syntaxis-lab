// La voz de Rito: si el capataz la calla mientras el audio se está pidiendo, no debe sonar después.
import { beforeEach, expect, test, vi } from 'vitest'

let sonidos, estados, entregar, voz
beforeEach(async () => {
  vi.resetModules()
  sonidos = []
  estados = []
  globalThis.window = { __ritoVoz: () => new Promise((r) => (entregar = r)) }
  globalThis.Audio = class {
    play() {
      sonidos.push(this.src)
      return Promise.resolve()
    }
    pause() {}
  }
  URL.createObjectURL = () => 'blob:rito'
  URL.revokeObjectURL = () => {}
  voz = await import('../src/hablar.js')
  voz.alHablar((e) => estados.push(e))
})

test('prepara y después habla', async () => {
  const p = voz.hablar('**Hola** Ana')
  await vi.waitFor(() => expect(estados.at(-1)).toBe('preparando'))
  entregar(new Blob(['x']))
  await p
  expect(sonidos).toEqual(['blob:rito'])
  expect(estados.at(-1)).toBe('hablando')
})

test('callar mientras se pide el audio evita que suene', async () => {
  const p = voz.hablar('Hola Ana')
  await vi.waitFor(() => expect(estados.at(-1)).toBe('preparando'))
  await voz.callar()
  entregar(new Blob(['x']))
  await p
  expect(sonidos).toEqual([])
  expect(estados.at(-1)).toBe('')
})
