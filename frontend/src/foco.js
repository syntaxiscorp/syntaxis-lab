import { useEffect } from 'react'

// Mientras un diálogo está abierto, Tab da vueltas dentro de él y no llega a lo que quedó detrás
export function useFocoDentro(ref, abierto = true) {
  useEffect(() => {
    if (!abierto) return
    const alTab = (e) => {
      const caja = ref.current
      if (e.key !== 'Tab' || !caja) return
      const van = [...caja.querySelectorAll('button, a[href], input, select, textarea, iframe')].filter((x) => !x.disabled && x.getClientRects().length)
      if (!van.length) return
      const primero = van[0]
      const ultimo = van.at(-1)
      const aqui = document.activeElement
      const fuera = !caja.contains(aqui)
      if (e.shiftKey ? fuera || aqui === primero || !van.includes(aqui) : fuera || aqui === ultimo) {
        e.preventDefault()
        ;(e.shiftKey ? ultimo : primero).focus()
      }
    }
    window.addEventListener('keydown', alTab, true)
    return () => window.removeEventListener('keydown', alTab, true)
  }, [ref, abierto])
}

// Lleva a un elemento que quizá aún no se dibuja (cambió la pantalla o la pestaña): espera a que aparezca, abre los
// desplegables que lo tapan, lo deja a la vista con el foco y lo destaca un momento. Devuelve cómo cancelar
export function llevarA(foco, alTerminar) {
  const buscar = () => (foco.startsWith('#') ? document.querySelector(foco) : document.getElementById(foco))
  let intentos = 0
  const id = setInterval(() => {
    const llegamos = buscar()
    if (!llegamos && ++intentos < 30) return
    clearInterval(id)
    // Si ya lo resolvieron, al menos queda en la pestaña correcta
    const el = llegamos || document.querySelector('[role="tabpanel"]')
    if (el) {
      for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true
      const propio = el.querySelector(':scope > details')
      if (propio) propio.open = true
      if (!el.matches('button, a[href], input, select, textarea, [tabindex]')) el.tabIndex = -1
      el.scrollIntoView({ block: el.offsetHeight > window.innerHeight * 0.7 ? 'start' : 'center' })
      el.focus({ preventScroll: true })
      el.dataset.destacado = ''
      setTimeout(() => delete el.dataset.destacado, 2500)
    }
    alTerminar?.()
  }, 50)
  return () => clearInterval(id)
}

// Al resolver un pendiente su tarjeta sale de la lista y se llevaría el foco: pasa al siguiente, o a la pestaña
export function pasarFocoAlSiguiente(boton, panel, siNoQueda, tarjeta = '.item') {
  const siguientes = []
  for (let x = boton.closest(tarjeta)?.nextElementSibling; x; x = x.nextElementSibling) siguientes.push(x)
  let intentos = 0
  const id = setInterval(() => {
    const caja = document.querySelector(panel)
    if (!caja || ++intentos > 60) return clearInterval(id)
    if (boton.isConnected) return
    clearInterval(id)
    if (document.activeElement !== document.body) return
    const sirve = (x) => x.isConnected && x.matches(`${tarjeta}:not(.quieto)`)
    const el = siguientes.find(sirve) || caja.querySelector(`${tarjeta}:not(.quieto)`) || document.querySelector(siNoQueda)
    if (el?.matches(tarjeta)) el.tabIndex = -1
    el?.focus()
  }, 50)
}
