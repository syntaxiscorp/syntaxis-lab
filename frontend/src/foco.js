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
