// Ajusta el proyecto Android generado:
// - permiso de cámara, para que el capataz saque fotos desde el chat (el micrófono, RECORD_AUDIO, lo declara el
//   plugin de reconocimiento de voz y llega al fusionar los manifiestos);
// - acceso al motor de voz del sistema, para que Rito responda con voz aunque no haya internet;
// - versión de la APK: versionName sale de frontend/package.json y versionCode del número de compilación
//   (RITO_BUILD, que en GitHub Actions es el número de ejecución del workflow).
import { readFileSync, writeFileSync } from 'node:fs'

const manifiesto = new URL('./android/app/src/main/AndroidManifest.xml', import.meta.url)
const xml = readFileSync(manifiesto, 'utf8')
const permiso = '<uses-permission android:name="android.permission.CAMERA" />'
let nuevo = xml.includes(permiso) ? xml : xml.replace('</manifest>', `    ${permiso}\n</manifest>`)
// Android 11+ solo deja ver el motor de voz del sistema (voz de Rito sin internet) si la app lo declara
const voz = '<queries><intent><action android:name="android.intent.action.TTS_SERVICE" /></intent></queries>'
if (!nuevo.includes('TTS_SERVICE')) nuevo = nuevo.replace('</manifest>', `    ${voz}\n</manifest>`)
if (nuevo !== xml) writeFileSync(manifiesto, nuevo)

const { version } = JSON.parse(readFileSync(new URL('../frontend/package.json', import.meta.url), 'utf8'))
const build = Number.parseInt(process.env.RITO_BUILD, 10) || 1
const gradle = new URL('./android/app/build.gradle', import.meta.url)
const g = readFileSync(gradle, 'utf8')
  .replace(/versionCode \d+/, `versionCode ${build}`)
  .replace(/versionName "[^"]*"/, `versionName "${version}"`)
writeFileSync(gradle, g)
console.log(`APK versión ${version} (compilación ${build})`)
