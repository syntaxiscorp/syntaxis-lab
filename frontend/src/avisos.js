// Avisos al capataz cuando Rito le escribe desde oficina técnica (por ejemplo, un pedido de documentos).
// En la APK es una notificación del sistema (plugin de notificaciones locales de Capacitor); en la web,
// vibración y, si el navegador ya dio permiso y la pestaña no está a la vista, una notificación del navegador.
const NATIVA = Boolean(window.Capacitor?.isNativePlatform?.())
const IOS = window.Capacitor?.getPlatform?.() === 'ios'
// Rito Lentes es otra app para Apple: el servidor tiene que saber a cuál le escribe
const APP = window.Capacitor?.isPluginAvailable?.('Lentes') ? 'lentes' : 'rito'
let conPush = false // el servidor tiene este iPhone registrado: con la app en segundo plano avisa él
// Entrega el módulo y no el plugin: los plugins de Capacitor responden a cualquier método, también a then(), y una
// promesa que devuelve el plugin directo no termina nunca
const cargar = () => import('@capacitor/local-notifications')

// Pide permiso una vez al abrir la app (Android 13 o superior lo exige para mostrar notificaciones)
export async function prepararAvisos(alTocar) {
  if (!NATIVA) return
  try {
    const { LocalNotifications: n } = await cargar()
    const p = await n.checkPermissions()
    if (p.display !== 'granted') await n.requestPermissions()
    await n.addListener('localNotificationActionPerformed', (a) => alTocar?.(a.notification?.extra?.chat))
    await ponerNumero() // antes del permiso el iPhone no lo muestra
    if (IOS) await prepararPush(alTocar)
  } catch {
    // sin plugin o sin permiso: queda el aviso dentro de la app
  }
}

// Número en el icono de la app: cuántas cosas esperan al capataz. En Android lo muestra solo si el inicio del teléfono
// sabe hacerlo (Samsung, Huawei, Sony…); los demás ponen un punto cuando hay una notificación
let numero = 0
export async function ponerNumero(n = numero) {
  numero = n
  if (!NATIVA) return
  try {
    const { Badge } = await import('@capawesome/capacitor-badge')
    await Badge.set({ count: n })
  } catch {
    // sin permiso o sin soporte: los pendientes se ven igual dentro de la app
  }
}

// Push de Apple: el aviso llega aunque la app esté cerrada. Lo manda el servidor (api/push.js)
async function prepararPush(alTocar) {
  const { PushNotifications } = await import('@capacitor/push-notifications')
  if ((await PushNotifications.checkPermissions()).receive !== 'granted') return
  await PushNotifications.addListener('registration', async ({ value }) => {
    // Al abrir la app el servidor puede no estar detectado todavía: se reintenta un par de veces
    for (let i = 0; i < 4 && !conPush; i++) {
      conPush = Boolean(await window.__ritoPush?.({ token: value, app: APP }))
      if (!conPush) await new Promise((r) => setTimeout(r, 3000))
    }
  })
  await PushNotifications.addListener('pushNotificationActionPerformed', (a) => alTocar?.(a.notification?.data?.chat))
  await PushNotifications.register()
}

export async function avisarCapataz({ titulo, cuerpo, chat }) {
  try {
    navigator.vibrate?.([150, 80, 150])
  } catch {
    // sin vibración
  }
  try {
    if (NATIVA) {
      if (conPush && document.hidden) return // ya le llega por push
      const { LocalNotifications: n } = await cargar()
      await n.schedule({
        notifications: [{ id: Math.floor(Math.random() * 2e9), title: titulo, body: cuerpo, extra: { chat } }],
      })
    } else if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification(titulo, { body: cuerpo })
    }
  } catch {
    // la notificación es un extra: el mensaje ya está en el chat
  }
}

// Avisos al supervisor en la web de oficina técnica: suena, vibra y muestra una notificación cuando entra algo a su
// bandeja. El navegador exige un toque para dar permiso y para poder sonar, por eso se activan con un botón.
let audio = null
const hayNotificaciones = () => typeof Notification !== 'undefined'
// Activos = el sonido quedó armado con un toque en esta página. Tras recargar hay que tocar de nuevo para que suene,
// aunque el permiso de notificaciones siga dado
export const avisosSupervisorActivos = () => Boolean(audio) && audio.state === 'running'
export async function activarAvisosSupervisor() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)()
    await audio.resume()
  } catch {
    // sin audio
  }
  if (hayNotificaciones() && Notification.permission === 'default') {
    try {
      await Notification.requestPermission()
    } catch {
      // el navegador no deja pedir permiso
    }
  }
  sonar()
  return avisosSupervisorActivos()
}
// Dos tonos cortos, generados en el navegador (sin archivos de audio)
function sonar() {
  if (!audio) return
  const t = audio.currentTime
  for (const [i, f] of [
    [0, 880],
    [0.2, 1175],
  ]) {
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = f
    o.connect(g)
    g.connect(audio.destination)
    g.gain.setValueAtTime(0.0001, t + i)
    g.gain.exponentialRampToValueAtTime(0.3, t + i + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i + 0.18)
    o.start(t + i)
    o.stop(t + i + 0.2)
  }
}
export async function avisarSupervisor({ titulo, cuerpo }) {
  sonar()
  try {
    navigator.vibrate?.([200, 100, 200])
  } catch {
    // sin vibración
  }
  if (!hayNotificaciones() || Notification.permission !== 'granted') return
  const opciones = {
    body: cuerpo,
    tag: 'rito-ot',
    renotify: true,
    icon: '/icons/rito-192.png',
    badge: '/icons/rito-192.png',
  }
  try {
    // En el teléfono (Chrome de Android) solo el service worker puede mostrar notificaciones
    const reg = await navigator.serviceWorker?.getRegistration?.()
    if (reg) await reg.showNotification(titulo, opciones)
    else new Notification(titulo, opciones)
  } catch {
    // sin notificación: queda el sonido y el contador de la bandeja
  }
}
