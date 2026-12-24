// Qué elementos tiene cada paquete en el modelo BIM de ejemplo: [nombre, cuántos, piezas del modelo por elemento].
// Van en el mismo orden en que Bim.jsx dibuja las piezas, así "6 de 8 columnas" se puede pintar en el modelo.
const E = {
  'IWP-111': [['Columnas', 8], ['Vigas nivel +3,0', 4]],
  'IWP-112': [['Vigas longitudinales', 6], ['Vigas transversales', 4]],
  'IWP-113': [['Cruces de arriostramiento', 2, 3], ['Vigas transversales', 3]],
  'IWP-114': [['Paños de grating', 3], ['Barandas', 2]],
  'IWP-121': [['Cuerpo del chancador', 1], ['Tolva', 1], ['Base', 1]],
  'IWP-122': [['Tramos de correa con sus apoyos', 6, 3]],
  'IWP-123': [['Tramos de correa con sus apoyos', 6, 3]],
  'IWP-131': [['Bandejas', 2]],
  'IWP-132': [['Luminarias', 24]],
  'IWP-211': [['Columnas', 6], ['Vigas transversales', 3]],
  'IWP-212': [['Columnas', 6], ['Vigas transversales', 3], ['Vigas longitudinales', 2]],
  'IWP-213': [['Marcos del rack', 7, 4], ['Vigas longitudinales', 2]],
  'IWP-214': [['Paños de grating', 5]],
  'IWP-221': [['Bombas con su base', 4, 2]],
  'IWP-222': [['Bombas con su base', 4, 2]],
  'IWP-223': [['Líneas sobre el rack', 3], ['Bajada', 1]],
  'IWP-224': [['Líneas sobre el rack', 2], ['Bajada', 1]],
  'IWP-225': [['Puntos de prueba', 4]],
  'IWP-231': [['Bandejas', 2]],
}
export const elementosDe = (iwp) => (E[iwp] || [['Elementos', 4]]).map(([nombre, total, piezas = 1]) => ({ nombre, total, piezas }))
// Para cada pieza del modelo, si su elemento ya está montado. La foto dice cuántos, no cuáles: se pintan en orden
export const piezasMontadas = (iwp, montados = []) =>
  elementosDe(iwp).flatMap((g, i) => Array.from({ length: g.total * g.piezas }, (_, k) => Math.floor(k / g.piezas) < (montados[i] || 0)))
// El avance incluye torque y protocolos, así que puede ser menor que lo montado. Lo raro es reportar más de lo que se ve
export const DUDA_BIM = 0.25
export const fraccion = (grupos) => {
  const total = grupos.reduce((a, g) => a + g.total, 0) || 1
  return grupos.reduce((a, g) => a + g.montados, 0) / total
}
