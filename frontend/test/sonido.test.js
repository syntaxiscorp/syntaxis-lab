import { describe, expect, it } from 'vitest'
import { bajar, desempacar, empacar, esAudio, volumen } from '../src/sonido.js'

describe('sonido de la conversación', () => {
  it('ida y vuelta conserva la voz y se distingue de una imagen', () => {
    const b = empacar(Float32Array.from([0, 0.5, -0.5, 2]))
    expect(b.byteLength).toBe(10)
    expect(esAudio(b)).toBe(true)
    expect(esAudio(Uint8Array.from([0xff, 0xd8, 0xff]).buffer)).toBe(false)
    const x = desempacar(b)
    expect(x[1]).toBeCloseTo(0.5, 3)
    expect(x[2]).toBeCloseTo(-0.5, 3)
    expect(x[3]).toBeCloseTo(1, 3) // recorta en vez de dar la vuelta
  })
  it('0,1 s de micrófono quedan en 1600 muestras, sea a 48 o a 44,1 kHz', () => {
    expect(bajar(new Float32Array(4800).fill(0.3), 48000)).toHaveLength(1600)
    const x = bajar(new Float32Array(4410).fill(0.3), 44100)
    expect(x).toHaveLength(1600)
    expect(volumen(x)).toBeCloseTo(0.3, 3)
  })
})
