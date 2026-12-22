import { expect, test } from 'vitest'

test('iOS: distingue una corrección del dictado de un tramo que empezó de cero (RF-MOV-03)', async () => {
  globalThis.window ??= globalThis
  const { empezoDeCero } = await import('../src/voz.js')
  expect(empezoDeCero('terminamos la instalacion de', 'terminamos la instalación de luminarias')).toBe(false)
  expect(empezoDeCero('terminamos la instalación de luminarias', 'terminamos la instalación de luminaria')).toBe(false)
  expect(empezoDeCero('terminamos la instalación de luminarias', 'falta la')).toBe(true)
  expect(empezoDeCero('hola', 'ho')).toBe(false)
  expect(empezoDeCero(undefined, 'hola')).toBe(false)
})
