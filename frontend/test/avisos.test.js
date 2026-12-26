// Avisos nativos: el plugin de Capacitor responde a cualquier método, incluso then(), y eso colgaba la carga.
import { expect, test, vi } from 'vitest'

const llamadas = []
const comoCapacitor = (nombre, respuestas) =>
  new Proxy(
    {},
    {
      get:
        (_, m) =>
        (...a) => (llamadas.push(`${nombre}.${String(m)}`), Promise.resolve(respuestas[m]?.(...a))),
    },
  )

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: comoCapacitor('local', { checkPermissions: () => ({ display: 'prompt' }) }),
}))
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: comoCapacitor('push', {
    checkPermissions: () => ({ receive: 'granted' }),
    addListener: (ev, f) => ev === 'registration' && f({ value: 'abc123' }),
  }),
}))
const puestos = []
vi.mock('@capawesome/capacitor-badge', () => ({
  Badge: comoCapacitor('icono', { set: ({ count }) => void puestos.push(count) }),
}))

test('iPhone: pide permiso, registra el teléfono y muestra el aviso', async () => {
  const registro = vi.fn(async () => true)
  globalThis.document = { hidden: false }
  globalThis.window = {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (p) => p === 'Lentes' },
    __ritoPush: registro,
  }
  const { avisarCapataz, ponerNumero, prepararAvisos } = await import('../src/avisos.js')
  await ponerNumero(2)
  await prepararAvisos()
  expect(puestos).toEqual([2, 2]) // se repite cuando ya hay permiso
  expect(llamadas).toContain('local.requestPermissions')
  expect(llamadas).toContain('push.register')
  expect(registro).toHaveBeenCalledWith({ token: 'abc123', app: 'lentes' })
  await avisarCapataz({ titulo: 'Rito', cuerpo: 'Hola', chat: 'c1' })
  expect(llamadas).toContain('local.schedule')
  // En segundo plano avisa el servidor: no se repite
  llamadas.length = 0
  document.hidden = true
  await avisarCapataz({ titulo: 'Rito', cuerpo: 'Hola', chat: 'c1' })
  expect(llamadas).not.toContain('local.schedule')
})
