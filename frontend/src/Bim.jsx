import React, { useEffect, useMemo, useRef, useState } from 'react'
import { pct } from './lib.js'
import BimFotos from './BimFotos.jsx'
import { piezasMontadas } from './elementos.js'
import { llego } from './Respaldos.jsx'

// Visor BIM de ejemplo: un modelo procedural (ficticio) de la planta, donde cada elemento
// pertenece a un IWP. Al pasar sobre un nivel AWP (CWA, CWP o IWP) se aísla en el modelo.

const ESTADOS = {
  hecho: { color: 0x137a43, css: '#137a43', label: 'Terminado' },
  curso: { color: 0xf2b400, css: '#f2b400', label: 'En curso' },
  atraso: { color: 0xc42b2b, css: '#c42b2b', label: 'Atrasado' },
  nada: { color: 0xc9d2de, css: '#c9d2de', label: 'Sin iniciar' },
}
const CAMARA = 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'
const Camara = ({ s = 14 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d={CAMARA} /></svg>
const estadoDe = (i) => (i.fisico >= 0.999 ? 'hecho' : i.programado - i.fisico > 0.15 ? 'atraso' : i.fisico > 0 ? 'curso' : 'nada')

// Vista "según las fotos": montado, por montar y lo que nadie ha fotografiado o falta confirmar
const MONTAJE = {
  si: { ...ESTADOS.hecho, label: 'Montado, se ve en la foto' },
  no: { color: 0x5b8def, css: '#5b8def', label: 'Falta montar', opacity: 0.35 },
  sin: { ...ESTADOS.nada, label: 'Sin confirmar con foto' },
}

// Geometría por IWP: lista de cajas [x, y, z, ancho, alto, largo, rotZ?] en metros
export function piezas(id, partida, k) {
  const B = []
  const col = (x, z, h = 6) => B.push([x, h / 2, z, 0.4, h, 0.4])
  const viga = (x1, x2, y, z) => B.push([(x1 + x2) / 2, y, z, Math.abs(x2 - x1), 0.35, 0.3])
  const vigaZ = (x, z1, z2, y) => B.push([x, y, (z1 + z2) / 2, 0.3, 0.35, Math.abs(z2 - z1)])
  const placa = (x, y, z, w, l) => B.push([x, y, z, w, 0.08, l])
  switch (id) {
    case 'IWP-111': for (const x of [0, 6, 12, 18]) { col(x, 0); col(x, 8) } for (const x of [0, 6, 12, 18]) vigaZ(x, 0, 8, 3); break
    case 'IWP-112': for (const z of [0, 8]) { viga(0, 6, 6, z); viga(6, 12, 6, z); viga(12, 18, 6, z) } for (const x of [0, 6, 12, 18]) vigaZ(x, 0, 8, 6); break
    case 'IWP-113': for (const x of [0, 12]) { B.push([x + 3, 3, 0, 0.2, 0.2, 0.2]); B.push([x + 3, 3, 0, 6.7, 0.18, 0.18, 0.78]); B.push([x + 3, 3, 8, 6.7, 0.18, 0.18, -0.78]) } for (const x of [3, 9, 15]) vigaZ(x, 0, 8, 6); break
    case 'IWP-114': for (const x of [3, 9, 15]) placa(x, 6.25, 4, 5.8, 7.8); for (const z of [0, 8]) B.push([9, 7.2, z, 18, 0.06, 0.06]); break
    case 'IWP-121': B.push([8, 2, 16, 6, 4, 5]); B.push([8, 5.2, 16, 4, 2.4, 3.4]); B.push([8, 0.4, 16, 8, 0.8, 7]); break
    case 'IWP-122': for (let i = 0; i < 6; i++) { const x = 13 + i * 3.5, y = 3 + i * 0.9; B.push([x, y, 16, 3.6, 0.5, 1.6, 0.25]); col(x, 15.4, y); col(x, 16.6, y) } break
    case 'IWP-123': for (let i = 6; i < 12; i++) { const x = 13 + i * 3.5, y = 3 + i * 0.9; B.push([x, y, 16, 3.6, 0.5, 1.6, 0.25]); col(x, 15.4, y); col(x, 16.6, y) } break
    case 'IWP-131': B.push([9, 4.6, 8.6, 18, 0.12, 0.6]); B.push([9, 4.6, -0.6, 18, 0.12, 0.6]); break
    case 'IWP-132': for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) B.push([1.5 + i * 3, 5.6, 1 + j * 2, 1.2, 0.08, 0.3]); break
    case 'IWP-211': for (const x of [58, 64, 70]) { col(x, 0, 8); col(x, 10, 8) } for (const x of [58, 64, 70]) vigaZ(x, 0, 10, 8); break
    case 'IWP-212': for (const x of [76, 82, 88]) { col(x, 0, 8); col(x, 10, 8) } for (const x of [76, 82, 88]) vigaZ(x, 0, 10, 8); viga(58, 88, 8, 0); viga(58, 88, 8, 10); break
    case 'IWP-213': for (let x = 56; x <= 96; x += 6) { col(x, 18, 7); col(x, 21, 7); vigaZ(x, 18, 21, 7); vigaZ(x, 18, 21, 4.5) } viga(56, 96, 7, 18); viga(56, 96, 7, 21); break
    case 'IWP-214': for (let x = 61; x <= 85; x += 6) placa(x, 8.25, 5, 5.8, 9.8); break
    case 'IWP-221': for (let i = 0; i < 4; i++) { B.push([60 + i * 4, 0.8, 28, 2.4, 1.6, 1.4]); B.push([60 + i * 4, 0.2, 28, 3, 0.4, 2]) } break
    case 'IWP-222': for (let i = 0; i < 4; i++) { B.push([78 + i * 4, 0.8, 28, 2.4, 1.6, 1.4]); B.push([78 + i * 4, 0.2, 28, 3, 0.4, 2]) } break
    case 'IWP-223': for (const z of [18.6, 19.3, 20.0]) B.push([76, 7.45, z, 40, 0.4, 0.4]); B.push([62, 3.5, 24, 0.4, 7, 0.4]); break
    case 'IWP-224': for (const z of [20.6, 20.2]) B.push([76, 4.95, z, 40, 0.5, 0.5]); B.push([70, 2.5, 25, 0.5, 5, 0.5]); break
    case 'IWP-225': for (const x of [60, 70, 80, 90]) B.push([x, 8, 19.3, 0.8, 0.8, 0.8]); break
    case 'IWP-231': B.push([76, 7.9, 21.2, 40, 0.12, 0.6]); B.push([76, 7.9, 17.8, 40, 0.12, 0.6]); break
    default: {
      // IWP creado en el sistema o importado: un bloque genérico junto a su área
      const x0 = partida.startsWith('E') ? 30 : partida.startsWith('EL') ? 96 : 100
      for (let i = 0; i < 4; i++) B.push([x0 + (k % 3) * 4, 1 + i * 1.6, -8 - i * 0.2, 2.6, 1.2, 2.6])
    }
  }
  return B
}

// fotos: { [iwp]: [{ url, step, capataz, fecha, hora }] } con lo que mandaron los capataces; onFoto(url, texto) la abre
export default function Bim({ rollup, cwas, partidas, fotos = {}, onFoto, montaje = [], run, ver }) {
  const host = useRef(null)
  const api = useRef(null)
  const [foco, setFoco] = useState(null) // { tipo, id }
  const [fijo, setFijo] = useState(null)
  const [tip, setTip] = useState(null)
  const [error, setError] = useState('')
  const [modo, setModo] = useState('avance')
  const [listo, setListo] = useState(0)
  const [elegida, setElegida] = useState(null)
  const [encima, setEncima] = useState(0)
  // Desde "Por confirmar" se abre un paquete directo, con los colores de las fotos
  useEffect(() => { if (ver) { setFijo({ tipo: 'iwp', id: ver.id }); setModo('fotos') } }, [ver])
  useEffect(() => { setElegida(null); setEncima(0) }, [fijo?.id])
  const iwps = useMemo(() => Object.values(rollup.iwp), [rollup])
  const conFotos = Object.keys(fotos).filter((k) => fotos[k]?.length && rollup.iwp[k]).sort().join()

  useEffect(() => {
    let dead = false, cleanup = () => {}
    ;(async () => {
      try {
        const THREE = await import('three')
        const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
        if (dead) return
        const el = host.current
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        el.appendChild(renderer.domElement)
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600)
        camera.position.set(40, 48, 72)
        const controls = new OrbitControls(camera, renderer.domElement)
        controls.target.set(50, 3, 12); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.05
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a92, 1.6))
        const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(40, 80, 50); scene.add(sun)
        // terreno y losas de cada área
        const suelo = new THREE.Mesh(new THREE.PlaneGeometry(220, 120), new THREE.MeshStandardMaterial({ color: 0xd9cfbf, roughness: 1 }))
        suelo.rotation.x = -Math.PI / 2; suelo.position.set(50, -0.01, 12); scene.add(suelo)
        for (const [x, w] of [[12, 44], [77, 52]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, 44), new THREE.MeshStandardMaterial({ color: 0xc4c9c6 })); l.position.set(x, 0.1, 12); scene.add(l) }

        const mats = {}, faltan = {}, porIwp = {}, meshes = []
        const box = new THREE.BoxGeometry(1, 1, 1)
        iwps.forEach((i, k) => {
          const m = new THREE.MeshStandardMaterial({ color: ESTADOS[estadoDe(i)].color, roughness: 0.6, metalness: 0.2, transparent: true, opacity: 1 })
          mats[i.id] = m
          faltan[i.id] = m.clone(); porIwp[i.id] = []
          for (const [x, y, z, w, h, l, rz] of piezas(i.id, i.partida, k)) {
            const mesh = new THREE.Mesh(box, m)
            mesh.position.set(x, y, z); mesh.scale.set(w, h, l); if (rz) mesh.rotation.z = rz
            mesh.userData.iwp = i.id; scene.add(mesh); meshes.push(mesh); porIwp[i.id].push(mesh)
          }
        })
        // Marca sobre cada IWP con fotos de terreno: un alfiler con el color primario de la marca
        const primario = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()
        const matPin = new THREE.MeshStandardMaterial({ color: new THREE.Color(primario), roughness: 0.4 })
        const bola = new THREE.SphereGeometry(0.7, 16, 12), palo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8)
        const pins = []
        for (const id of conFotos ? conFotos.split(',') : []) {
          const bb = new THREE.Box3(); meshes.filter((m) => m.userData.iwp === id).forEach((m) => bb.expandByObject(m))
          if (bb.isEmpty()) continue
          const c = bb.getCenter(new THREE.Vector3())
          const pin = new THREE.Group(); pin.userData.iwp = id
          const b = new THREE.Mesh(bola, matPin); b.position.y = 2.6; b.userData.iwp = id
          const t = new THREE.Mesh(palo, matPin); t.position.y = 1.1; t.userData.iwp = id
          pin.add(b, t); pin.position.set(c.x, bb.max.y + 0.3, c.z); scene.add(pin); pins.push(pin)
        }
        const tocables = [...meshes, ...pins.flatMap((p) => p.children)]
        const ray = new THREE.Raycaster(), mouse = new THREE.Vector2()
        const tocado = (e) => {
          const r = renderer.domElement.getBoundingClientRect()
          mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
          ray.setFromCamera(mouse, camera)
          const hit = ray.intersectObjects(tocables).find((h) => h.object.visible && h.object.parent?.visible !== false)
          return hit && { id: hit.object.userData.iwp, x: e.clientX - r.left, y: e.clientY - r.top }
        }
        const onMove = (e) => setTip(tocado(e) || null)
        // Clic (sin arrastrar) sobre un elemento: deja fijo su IWP y muestra sus fotos
        let abajo = null
        renderer.domElement.addEventListener('pointerdown', (e) => { abajo = [e.clientX, e.clientY] })
        renderer.domElement.addEventListener('pointerup', (e) => {
          if (!abajo || Math.hypot(e.clientX - abajo[0], e.clientY - abajo[1]) > 5) return
          const h = tocado(e)
          if (h) setFijo((f) => (f?.id === h.id ? null : { tipo: 'iwp', id: h.id }))
        })
        renderer.domElement.addEventListener('pointermove', onMove)
        renderer.domElement.addEventListener('pointerleave', () => setTip(null))
        const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix() }
        const ro = new ResizeObserver(resize); ro.observe(el); resize()
        let raf, target = null, camTo = null
        const loop = () => {
          if (target) { controls.target.lerp(target, 0.12); if (camTo) camera.position.lerp(camTo, 0.12); if (controls.target.distanceTo(target) < 0.05) { target = null; camTo = null } }
          controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop)
        }
        loop()
        const base = {}
        api.current = {
          // Colores: por avance, o por lo que se ve montado en las fotos
          pintar(modo, montaje) {
            for (const i of iwps) {
              const m = modo === 'fotos' && montaje.find((x) => x.id === i.id && x.estado === 'marcado')
              const si = m && piezasMontadas(i.id, m.grupos.map((g) => g.montados))
              mats[i.id].color.setHex(modo !== 'fotos' ? ESTADOS[estadoDe(i)].color : m ? MONTAJE.si.color : MONTAJE.sin.color)
              faltan[i.id].color.setHex(MONTAJE.no.color)
              base[i.id] = MONTAJE.no.opacity
              porIwp[i.id].forEach((mesh, k) => { mesh.material = si && !si[k] ? faltan[i.id] : mats[i.id] })
            }
          },
          aislar(ids) {
            for (const [id, m] of Object.entries(mats)) { const on = !ids || ids.includes(id); m.opacity = on ? 1 : 0.1; m.depthWrite = on; m.emissive.setHex(ids && on ? 0x1a1a1a : 0); faltan[id].opacity = on ? base[id] ?? 1 : 0.05; faltan[id].depthWrite = false }
            for (const p of pins) p.visible = !ids || ids.includes(p.userData.iwp)
            if (ids) {
              const bb = new THREE.Box3(); meshes.filter((m) => ids.includes(m.userData.iwp)).forEach((m) => bb.expandByObject(m))
              if (!bb.isEmpty()) { target = bb.getCenter(new THREE.Vector3()); const r = bb.getSize(new THREE.Vector3()).length(); camTo = target.clone().add(new THREE.Vector3(-0.35, 0.55, 0.75).normalize().multiplyScalar(Math.max(r * 1.3, 22))) }
            } else { target = new THREE.Vector3(50, 3, 12); camTo = new THREE.Vector3(40, 48, 72) }
          },
        }
        setListo((n) => n + 1)
        cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); box.dispose(); bola.dispose(); palo.dispose(); matPin.dispose(); [...Object.values(mats), ...Object.values(faltan)].forEach((m) => m.dispose()); el.innerHTML = '' }
      } catch (e) { setError('Este navegador no pudo abrir el visor 3D.') }
    })()
    return () => { dead = true; cleanup() }
  }, [iwps.map((i) => i.id + estadoDe(i)).join(), conFotos])

  const activo = fijo || foco
  useEffect(() => {
    if (!api.current) return
    api.current.pintar(modo, montaje)
    if (!activo) return api.current.aislar(null)
    const ids = activo.tipo === 'iwp' ? [activo.id] : activo.tipo === 'cwp' ? rollup.cwp[activo.id].iwps : rollup.cwa[activo.id].cwps.flatMap((c) => rollup.cwp[c].iwps)
    api.current.aislar(ids)
  }, [activo, rollup, modo, montaje, listo])

  const nodo = (tipo, id) => ({
    onMouseEnter: () => setFoco({ tipo, id }), onMouseLeave: () => setFoco(null), onFocus: () => setFoco({ tipo, id }), onBlur: () => setFoco(null),
    onClick: () => setFijo(fijo?.id === id ? null : { tipo, id }), 'aria-pressed': fijo?.id === id,
    className: 'bim-n ' + tipo + (activo?.id === id ? ' on' : ''),
  })
  const t = tip && rollup.iwp[tip.id]
  const fijoIwp = fijo?.tipo === 'iwp' ? fijo.id : null
  const tira = ((fijoIwp && fotos[fijoIwp]) || []).filter((f) => !f.doc).slice(-6).reverse()
  const foto = Math.min(elegida ?? 0, Math.max(tira.length - 1, 0))
  return (
    <div className="bim">
      <div className="bim-modo" role="group" aria-label="Colorear el modelo según">
        <button className="btn sm" aria-pressed={modo === 'avance'} onClick={() => setModo('avance')}>Según el avance</button>
        <button className="btn sm" aria-pressed={modo === 'fotos'} onClick={() => setModo('fotos')}>Según las fotos</button>
        <small className="muted">Modelo de ejemplo, ficticio. Elige un paquete en la lista para ver sus fotos. Arrastra el modelo para girarlo.</small>
      </div>
      <div className="bim-tree" aria-label="Árbol AWP">
        {cwas.map((a) => {
          const ca = rollup.cwa[a.id]
          return (
            <div key={a.id}>
              <button {...nodo('cwa', a.id)}><b>{a.id}</b><span>{a.nombre}</span><em>{pct(ca.fisico)}</em></button>
              {ca.cwps.map((c) => (
                <div key={c}>
                  <button {...nodo('cwp', c)}><b>{c}</b><span>{rollup.cwp[c].nombre}</span><em>{pct(rollup.cwp[c].fisico)}</em></button>
                  {rollup.cwp[c].iwps.map((i) => { const w = rollup.iwp[i]; return (
                    <button key={i} {...nodo('iwp', i)} aria-label={`${i} ${w.nombre}, ${pct(w.fisico)}${fotos[i]?.length ? `, ${fotos[i].length} ${fotos[i].length === 1 ? 'foto' : 'fotos'} de terreno` : ''}`}>
                      <i style={{ background: ESTADOS[estadoDe(w)].css }} /><b>{i}</b><span>{w.nombre}</span>
                      {fotos[i]?.length ? <small className="bim-foto" title={`${fotos[i].length} ${fotos[i].length === 1 ? 'foto' : 'fotos'} de terreno`}><Camara s={13} />{fotos[i].length}</small> : <small />}
                      <em>{pct(w.fisico)}</em></button>) })}
                </div>))}
            </div>)
        })}
      </div>
      <div className="bim-view">
        <div ref={host} className="bim-canvas" />
        {encima > 0 && llego(tira[foto]?.url) && <img className="bim-sobre" src={tira[foto].url} alt="" style={{ opacity: encima / 100 }} />}
        {error && <p className="bim-err">{error}</p>}
        {t && <div className="bim-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}><b>{t.id} · {t.nombre}</b><small>{partidas.find((p) => p.codigo === t.partida)?.descripcion} · {t.cwp}</small><small>Avance {pct(t.fisico)} · programado {pct(t.programado)} · {ESTADOS[estadoDe(t)].label}</small>{fotos[t.id]?.length > 0 && <small className="bim-tip-foto"><Camara s={13} /> {fotos[t.id].length} {fotos[t.id].length === 1 ? 'foto' : 'fotos'} de terreno: haz clic para verlas</small>}</div>}
        <div className="bim-leg">{Object.values(modo === 'fotos' ? MONTAJE : ESTADOS).map((e) => <span key={e.label}><i style={{ background: e.css }} />{e.label}</span>)}</div>
        {tira.length > 0 && <label className="bim-encima">
          <span>Foto sobre el modelo: súbela y gira el modelo hasta que calce</span>
          <input type="range" min={0} max={90} step={5} value={encima} onChange={(e) => setEncima(Number(e.target.value))} aria-valuetext={encima ? `${encima}% visible` : 'sin foto encima'} />
        </label>}
      </div>
      {tira.length > 0 && <BimFotos iwp={rollup.iwp[fijoIwp]} fotos={tira} elegida={foto} onElegir={setElegida} enfocar={ver?.id === fijoIwp ? ver : null} montaje={montaje.find((m) => m.id === fijoIwp)} onFoto={onFoto} run={run} />}
    </div>
  )
}
